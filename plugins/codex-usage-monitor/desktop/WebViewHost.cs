// Codex Usage & Speed Monitor • GPL-3.0. Local WebView2 companion.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.Json;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace CodexMonitor;

static partial class Program
{
    static async Task Init()
    {
        try
        {
            html = File.ReadAllText(Path.Combine(root, "panel.html"));
            var nodePath = File.Exists(Path.Combine(root, "node-path.txt")) ? File.ReadAllText(Path.Combine(root, "node-path.txt")).Trim() : "node.exe";
            if (!File.Exists(nodePath)) nodePath = "node.exe";
            var info = new ProcessStartInfo(nodePath) { WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardInputEncoding = new UTF8Encoding(false) };
            info.ArgumentList.Add("--no-warnings"); info.ArgumentList.Add(Path.Combine(root, "server.mjs")); info.ArgumentList.Add("--desktop");
            service = Process.Start(info)!; service.ErrorDataReceived += (_, e) => { if (e.Data != null) Log("Node " + e.Data.Substring(0, Math.Min(140, e.Data.Length))); }; service.BeginErrorReadLine();
            _ = ReadReplies();
            env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "WebView"));
            await InitSurface(cap); await InitSurface(panel); ready = true;
            Log("Ready / titlebar + panel");
            if (verify) { Track(); await Check(); return; }
            Track(); if (!follow) Open(true);
        }
        catch (Exception e) { Log("Init failed " + e.GetType().Name + " " + e.Message); Environment.ExitCode = 1; Application.ExitThread(); }
    }
    static async Task InitSurface(Glass w)
    {
        if (w.IsCap)
        {
            // Suppress all non-client decoration on the strip only. Leave the
            // interactive popover with its normal Windows rounded corners.
            int noRound = 1, noBorder = unchecked((int)0xfffffffe), noFrame = 1;
            DwmSetWindowAttribute(w.Handle, 33, ref noRound, 4);
            DwmSetWindowAttribute(w.Handle, 34, ref noBorder, 4);
            DwmSetWindowAttribute(w.Handle, 2, ref noFrame, 4);
        }
        else { int round = 2; DwmSetWindowAttribute(w.Handle, 33, ref round, 4); }
        await w.Web.EnsureCoreWebView2Async(env);
        var core = w.Web.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false; core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false; core.Settings.IsZoomControlEnabled = false; core.Settings.IsSwipeNavigationEnabled = false;
        core.PermissionRequested += (_, a) => a.State = a.PermissionKind == CoreWebView2PermissionKind.ClipboardRead ? CoreWebView2PermissionState.Deny : CoreWebView2PermissionState.Default;
        core.NavigationStarting += (_, e) => { if (!e.Uri.StartsWith("data:text/html") && e.Uri != "about:blank") e.Cancel = true; };
        core.NewWindowRequested += (_, a) => a.Handled = true;
        core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, a) => { if (a.Request.Uri.StartsWith("http", StringComparison.OrdinalIgnoreCase)) a.Response = env.CreateWebResourceResponse(null, 403, "Local only", ""); };
        core.DownloadStarting += (_, a) => { if (!a.DownloadOperation.Uri.StartsWith("blob:") || !new HashSet<string> { ".xlsx", ".md", ".json", ".txt", ".csv" }.Contains(Path.GetExtension(a.ResultFilePath).ToLowerInvariant())) a.Cancel = true; };
        core.WebMessageReceived += (_, e) => Message(w, e.WebMessageAsJson);
        await core.AddScriptToExecuteOnDocumentCreatedAsync("window.__surface='" + (w.IsCap ? "capsule" : "panel") + "';");
        core.NavigateToString(html);
    }
    static async Task ReadReplies()
    {
        try
        {
            while (!exiting)
            {
                var line = await service.StandardOutput.ReadLineAsync(); if (line == null) break;
                using var doc = JsonDocument.Parse(line); var r = doc.RootElement;
                if (r.TryGetProperty("method", out var method) && method.GetString() == "routeChanged")
                {
                    nextLayout = 0;
                    var route = r.GetProperty("params");
                    Send(cap, "routeChanged", route);
                    Send(panel, "routeChanged", route);
                    continue;
                }
                if (method.ValueKind == JsonValueKind.String && method.GetString() is "usageChanged" or "preferencesChanged")
                {
                    if (cap.Visible || method.GetString() == "preferencesChanged") Send(cap, "usageChanged", new { });
                    if (panel.Visible) Send(panel, "usageChanged", new { });
                    continue;
                }
                if (!r.TryGetProperty("id", out var ident) || !ident.TryGetInt32(out int id) || !waiting.Remove(id, out var pair)) continue;
                var (w, webId) = pair; string key = r.TryGetProperty("result", out var res) ? "result" : "error";
                if (key == "error") res = r.GetProperty("error");
                w.Web.CoreWebView2.PostWebMessageAsJson("{\"id\":" + webId + ",\"" + key + "\":" + res.GetRawText() + "}");
            }
        }
        catch (Exception e) { Log("Read " + e.GetType().Name); }
        if (!exiting) { Log("Backend exited"); Application.ExitThread(); }
    }
    static void Message(Glass w, string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json); var msg = doc.RootElement;
            if (msg.ValueKind != JsonValueKind.Object || !msg.TryGetProperty("method", out var verb) || verb.ValueKind != JsonValueKind.String || !msg.TryGetProperty("params", out var p) || p.ValueKind != JsonValueKind.Object) return;
            var method = verb.GetString();
            switch (method)
            {
                case "panel":
                    int id = ++number; waiting[id] = (w, msg.GetProperty("id").GetInt32());
                    service.StandardInput.WriteLine("{\"id\":" + id + ",\"method\":\"panel\",\"params\":" + p.GetRawText() + "}"); break;
                case "ready": lastReady = Now; Log("UI ready"); break;
                case "following": if (w.IsCap) Log("Capsule follows selected chat"); break;
                case "resize":
                    var width = Math.Clamp(p.GetProperty("width").GetInt32(), 30, 720); visible = p.GetProperty("enabled").GetBoolean();
                    hoverMode = p.GetProperty("hover").GetString() ?? "slot"; interactive = p.GetProperty("interactive").GetBoolean();
                    var wanted = p.GetProperty("panelWidth").GetInt32(); panelWidth = wanted > 0 ? Math.Clamp(wanted, 380, 1080) : 540;
                    if (capWidth != width || !opened) { capWidth = width; if (!opened) Log("Capsule ready " + width); opened = true; }
                    break;
                case "slot":
                    slot = p.GetProperty("slot").GetString() ?? "";
                    slotCenter = p.TryGetProperty("center", out var center) ? center.GetInt32() : 0;
                    if (peek && !retracting) ShowPeek(true);
                    break;
                case "hoverFrame":
                    if (w != panel || !peek || p.GetProperty("sequence").GetInt32() != hoverSequence) break;
                    var progress = Math.Clamp(p.GetProperty("progress").GetDouble(), 0, 1);
                    if (retracting)
                    {
                        if (progress >= 1) HidePanel();
                        else panel.Opacity = 1 - progress;
                    }
                    else { motionProgress = progress; SetBounds(); }
                    break;
                case "peekSize":
                    peekHeight = Math.Clamp(p.GetProperty("height").GetInt32(), 38, 680); peekWidth = Math.Clamp(p.GetProperty("width").GetInt32(), 200, 730);
                    if (peek || multiPinned) SetBounds(); break;
                case "pop":
                    if (pinned && !p.TryGetProperty("force", out _)) HidePanel();
                    else Open(false, p.TryGetProperty("view", out var v) ? v.GetString() : null, p.TryGetProperty("multi", out var multi) && multi.GetBoolean());
                    break;
                case "reload": Refresh(); break;
                case "close": HidePanel(); break;
                case "shift": Shift(15 * p.GetProperty("dir").GetInt32(), 0); break;
                case "menu": menu.Show(Cursor.Position); break;
                case "downloads": Process.Start(new ProcessStartInfo("explorer.exe", Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads")) { UseShellExecute = true }); break;
            }
        }
        catch (Exception e) { Log("Message " + e.GetType().Name + " " + e.TargetSite?.Name); }
    }
    static void Send(Glass g, string m, object p) { if (ready) g.Web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { method = m, @params = p })); }
    static void Refresh() { Send(cap, "refresh", new { }); Send(panel, "refresh", new { }); }
}
