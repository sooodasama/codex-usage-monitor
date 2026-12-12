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
    static bool AliveWindow(IntPtr w)
    {
        if (w == IntPtr.Zero || !IsWindowVisible(w) || IsIconic(w) || GetWindow(w, 4) != IntPtr.Zero) return false;
        GetWindowThreadProcessId(w, out var pid);
        if (!processes.Contains(pid) || (GetWindowLong(w, -20) & 0x80) != 0) return false;
        var name = new StringBuilder(96); GetClassName(w, name, 96);
        if (name.ToString() != "Chrome_WidgetWin_1") return false;
        if (GetCloaked(w, 14, out int cloaked, 4) == 0 && cloaked != 0) return false;
        if (!GetWindowRect(w, out var rect)) return false;
        var scale = GetDpiForWindow(w) / 96.0;
        return rect.R - rect.L >= 440 * scale && rect.B - rect.T >= 290 * scale;
    }
    static void ChooseWindow(IntPtr fg)
    {
        var previous = host;
        long largest = 0;
        if (!AliveWindow(host))
        {
            host = IntPtr.Zero;
            EnumWindows((w, _) =>
            {
                if (AliveWindow(w) && GetWindowRect(w, out var r))
                {
                    long area = (long)(r.R - r.L) * (r.B - r.T);
                    if (area > largest) { largest = area; host = w; }
                }
                return true;
            }, IntPtr.Zero);
        }
        if (host != fg && AliveWindow(fg))
        {
            // Ignore the client's small utility windows, even if they take focus.
            if (GetWindowRect(fg, out var f) && GetWindowRect(host, out var h) &&
               ((f.R - f.L) >= GetDpiForWindow(fg) * 680 / 96.0 || (f.R - f.L) * 2 >= h.R - h.L)) host = fg;
        }
        if (previous != host && host != IntPtr.Zero) { Log("Main window DPI=" + GetDpiForWindow(host) + " area=" + Bounds()); }
    }
    static void StackAboveHost()
    {
        // Keep the capsule immediately above this window, below unrelated windows.
        // SWP_NOACTIVATE | SWP_NOSIZE | SWP_NOMOVE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS
        var prev = GetWindow(host, 3);
        if (prev == cap.Handle || prev == panel.Handle || menu.Visible) return;
        if (prev != IntPtr.Zero && (GetWindowLong(prev, -20) & 8) != 0)
        {
            if (GetForegroundWindow() != host) return;
            prev = IntPtr.Zero;
        }
        SetWindowPos(cap.Handle, prev, 0, 0, 0, 0, 0x4013 | 0x200);
    }
    static bool HostValid() => host != IntPtr.Zero && IsWindowVisible(host) && !IsIconic(host);
    static void Position(Glass w, Rectangle r) { if (w.Bounds != r) w.Bounds = r; }
    static Rectangle Bounds()
    {
        if (!HostValid()) return Screen.FromPoint(Cursor.Position).WorkingArea;
        if (DwmGetWindowAttribute(host, 9, out RECT rect, 16) != 0) GetWindowRect(host, out rect);
        return Rectangle.FromLTRB(rect.L, rect.T, rect.R, rect.B);
    }
    static async Task MeasureTitle(IntPtr target, Rectangle area, double scale)
    {
        locating = true;
        try
        {
            var result = await Task.Run(() => TitleBar.Locate(target, area, scale));
            if (exiting || host != target || manual || !HostValid() || Bounds() != area || scale != anchorScale) return;
            if (result is { } a && anchor != a)
            {
                anchor = a; nextColor = 0;
                Log("Title buttons margin=" + a.Margin + " top=" + a.Top + " room=" + a.Room);
                SetBounds();
            }
        }
        finally { locating = false; }
    }
    // Sample only the blank gutter adjoining our own bar in the foreground
    // Codex window. Never sample an overlapping app or the chat body.
    static void SyncCaption()
    {
        if (Now < nextColor || !cap.Visible || GetForegroundWindow() != host || manual) return;
        nextColor = Now + 1600;
        var p = new Point(cap.Right + 2, cap.Top + cap.Height / 2);
        if (GetAncestor(WindowFromPoint(p), 2) != host) return;
        var dc = GetDC(IntPtr.Zero); if (dc == IntPtr.Zero) return;
        uint pixel;
        try { pixel = GetPixel(dc, p.X, p.Y); } finally { ReleaseDC(IntPtr.Zero, dc); }
        int r = (byte)pixel, g = (byte)(pixel >> 8), b = (byte)(pixel >> 16);
        if (Math.Max(r, Math.Max(g, b)) > 80 || Math.Abs(r - b) > 18 || Math.Abs(g - b) > 18) return;
        string value = $"#{r:x2}{g:x2}{b:x2}";
        if (value != captionColor) { captionColor = value; Send(cap, "mode", new { kind = "caption", color = value }); }
    }
    static void SetBounds()
    {
        var area = Bounds(); var scale = HostValid() ? GetDpiForWindow(host) / 96.0 : panel.DeviceDpi / 96.0;
        int U(int v) => (int)Math.Round(v * scale);
        if (host != anchorHost || anchorSize != area.Size || scale != anchorScale)
        {
            anchorHost = host; anchorSize = area.Size; anchorScale = scale; anchor = null; nextLayout = nextColor = 0;
        }
        if (!manual && !locating && HostValid() && !embedded && Now >= nextLayout)
        {
            nextLayout = Now + 8000; _ = MeasureTitle(host, area, scale);
        }
        var offset = manual ? margin : anchor?.Margin ?? 144;
        var inset = manual ? top : anchor?.Top ?? 4;
        int right = area.Right - U(Math.Min(offset, Math.Max(145, (int)(area.Width / scale) - 262))), y = area.Top + U(inset);
        int room = (!manual ? anchor?.Room : null) ?? (int)((right - area.Left) / scale) - 165;
        if (room != lastRoom && ready) { lastRoom = room; Send(cap, "mode", new { kind = "space", width = room }); }
        int width = U(Math.Min(capWidth, Math.Max(room, 50)));
        Position(cap, new Rectangle(right - width, y, width, U(28)));
        bool small = peek || multiPinned;
        int pw = Math.Min(U(small ? peekWidth : panelWidth), Math.Max(260, area.Width - U(24)));
        int ph = Math.Min(U(small ? peekHeight : 608), Math.Max(130, area.Height - U(inset + 46)));
        int edge = standalone ? area.Right - U(12) : right;
        int desired = small && slot != "multi" && hoverMode == "slot" && slotCenter > 0 ? right - U(slotCenter) - pw / 2 : edge - pw;
        int px = Math.Clamp(desired, area.Left + U(8), Math.Max(area.Left + U(8), area.Right - U(8) - pw));
        var target = new Rectangle(px, y + U(34), pw, ph);
        if (peek && motionProgress < 1 && Now < motionDeadline)
        {
            int Mix(int from, int to) => (int)Math.Round(from + (to - from) * motionProgress);
            target = new Rectangle(Mix(motionFrom.X, target.X), Mix(motionFrom.Y, target.Y),
                                 Mix(motionFrom.Width, pw), Mix(motionFrom.Height, ph));
        }
        Position(panel, target);
    }
    static long lastModeCheck;
    static bool embedded;
    static bool EmbeddedActive()
    {
        if (Now - lastModeCheck < 500) return embedded;
        lastModeCheck = Now;
        bool active = false;
        try
        {
            var stamp = new FileInfo(Path.Combine(data, "embedded.active"));
            active = stamp.Exists && (DateTime.UtcNow - stamp.LastWriteTimeUtc).TotalSeconds < 5;
        }
        catch { }
        if (active != embedded) { embedded = active; Log(active ? "In-page monitor active" : "Fallback monitor active"); }
        return active;
    }
    static void Track()
    {
        var now = Now; var fg = GetForegroundWindow();
        bool probe = now - lastProbe > 1800 || lastProbe == 0;
        if (probe)
        {
            lastProbe = now; processes.Clear();
            foreach (string name in new[] { "ChatGPT", "Codex" })
            {
                foreach (var p in Process.GetProcessesByName(name))
                {
                    try
                    {
                        string file = p.MainModule?.FileName ?? "";
                        if (!file.Contains("OpenAI.Codex_", StringComparison.OrdinalIgnoreCase) || file.Contains(@"\resources\", StringComparison.OrdinalIgnoreCase)) continue;
                        processes.Add((uint)p.Id);
                    }
                    catch { }
                    finally { p.Dispose(); }
                }
            }
            if (processes.Count > 0) { hadHost = true; lastHost = now; }
            if (processes.Count == 0 && follow && now - (hadHost ? lastHost : started) > (hadHost ? 7000 : 35000)) { Application.ExitThread(); return; }
        }
        GetWindowThreadProcessId(fg, out var pid); bool self = pid == (uint)Environment.ProcessId;
        if (probe || lastForeground != fg || !HostValid()) ChooseWindow(fg);
        lastForeground = fg;
        if (verify) return;
        var present = HostValid();
        if (present || standalone) SetBounds();
        if (present && !paused && visible && opened && !EmbeddedActive())
        {
            if (!cap.Visible)
            {
                cap.Show();
                if (now - lastLog > 10000) { Log("Attached " + cap.Bounds + " DPI=" + cap.DeviceDpi); lastLog = now; }
            }
            StackAboveHost();
            SyncCaption();
        }
        else if (cap.Visible) cap.Hide();
        var mouse = Cursor.Position;
        bool over = cap.Visible && cap.Bounds.Contains(mouse) && GetAncestor(WindowFromPoint(mouse), 2) == cap.Handle;
        if (over != wasOver) { wasOver = over; Send(cap, "mode", new { kind = "pointer", over }); }
        bool isChat = fg == host || processes.Contains(pid) && GetAncestor(fg, 3) == host;
        if (!over && !self && !isChat)
        {
            if (panel.Visible && !menu.Visible && now - lastActive > 550) HidePanel();
            entered = 0; return;
        }
        if (!present && !standalone) { if (panel.Visible) HidePanel(); return; }
        if (pinned)
        {
            if (now - lastActive > 600 && isChat && !over && !panel.Bounds.Contains(mouse) && (Control.MouseButtons != MouseButtons.None || !panel.ContainsFocus)) HidePanel();
            return;
        }
        if (over && entered == 0) entered = now;
        if (!over) entered = 0;
        if (over && (hoverMode != "off" || slot == "multi") && !peek && now - entered >= 155 && lastReady != 0)
        {
            panel.Passive = true; peek = true;
            peekWidth = slot == "multi" || hoverMode != "slot" ? 522 : slot == "context" ? 344 : 244;
            peekHeight = slot == "multi" ? 122 : slot == "context" ? 300 : 94; SetBounds(); ShowPeek(false); panel.Show(); left = 0;
        }
        if (peek)
        {
            if (over || interactive && panel.Bounds.Contains(mouse))
            {
                left = 0; if (retracting) ShowPeek(false);
            }
            else if (retracting)
            {
                if (now >= motionDeadline) HidePanel();
            }
            else if (left == 0) left = now;
            else if (now - left >= (interactive ? 90 : 40))
            {
                retracting = true; motionDeadline = now + 310;
                Send(panel, "mode", new { kind = "retract", sequence = ++hoverSequence });
            }
        }
    }
}
