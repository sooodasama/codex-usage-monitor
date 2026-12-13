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
    static readonly string root = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, ".."));
    static readonly string data = Environment.GetEnvironmentVariable("CUM_DESKTOP_DATA") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "CodexUsageMonitor");
    static readonly string log = Path.Combine(data, "desktop.log");
    static readonly System.Windows.Forms.Timer tick = new() { Interval = 85 };
    static readonly Dictionary<int, (Glass, int)> waiting = new();
    static readonly HashSet<uint> processes = new();
    static Glass cap = null!, panel = null!;
    static Process service = null!;
    static NotifyIcon tray = null!;
    static ContextMenuStrip menu = null!;
    static IntPtr host;
    static bool verify; static bool pinned, peek, visible = true, ready, opened, follow, hadHost, exiting, standalone, paused;
    static long lastProbe, lastActive, entered, left, lastLog, lastReady, started;
    static string slot = "", hoverMode = "slot"; static bool interactive = true; static int peekHeight = 420; static bool multiPinned; static int peekWidth = 344, lastRoom, slotCenter; static IntPtr lastForeground; static long lastHost;
    static int number, capWidth = 310, panelWidth = 540, margin = 144, top = 4;
    static bool manual, locating, wasOver;
    static int hoverSequence;
    static bool retracting;
    static long motionDeadline;
    static Rectangle motionFrom;
    static double motionProgress = 1;
    static IntPtr anchorHost;
    static Size anchorSize;
    static double anchorScale;
    static long nextLayout, nextColor;
    static TitleBar.Anchor? anchor;
    static string captionColor = "";
    static CoreWebView2Environment env = null!;
    static long Now => Environment.TickCount64;
    static string html = "";
    static void Log(string msg)
    {
        try
        {
            if (File.Exists(log) && new FileInfo(log).Length > 180000) File.WriteAllText(log, "");
            File.AppendAllText(log, DateTime.Now.ToString("s") + " " + msg + Environment.NewLine);
        }
        catch { }
    }
    // Activate one interactive application through the desktop shell. The standard
    // input server can then close or reload without owning the lifetime of the UI.
    static bool LaunchDesktop()
    {
        if (Mutex.TryOpenExisting(@"Local\CodexUsageMonitor.v1", out var active)) { active.Dispose(); return true; }
        try
        {
            dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application", true)!)!;
            object location = 0, empty = 0; int hwnd = 0;
            dynamic desk = shell.Windows().FindWindowSW(ref location, ref empty, 8, out hwnd, 1);
            desk.Document.Application.ShellExecute(Environment.ProcessPath!, "--follow", root, "open", 1);
            return true;
        }
        catch (Exception ex) { Log("Desktop activation fallback " + ex.GetType().Name + " " + ex.HResult); return false; }
    }
    [STAThread]
    static void Main(string[] args)
    {
        Application.SetHighDpiMode(HighDpiMode.PerMonitorV2); Application.EnableVisualStyles();
        Directory.CreateDirectory(data);
        if (Array.IndexOf(args, "--embedded") >= 0)
        {
            try
            {
                var path = Path.Combine(root, "node-path.txt");
                var node = File.Exists(path) ? File.ReadAllText(path).Trim() : "node.exe";
                var start = new ProcessStartInfo(File.Exists(node) ? node : "node.exe") { WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true };
                start.ArgumentList.Add("--no-warnings"); start.ArgumentList.Add(Path.Combine(root, "launch.mjs"));
                Process.Start(start);
            }
            catch (Exception e) { Log("Launcher " + e.GetType().Name); Process.Start(new ProcessStartInfo("explorer.exe") { Arguments = @"shell:AppsFolder\OpenAI.Codex_2p2nqsd0c76g0!App", UseShellExecute = true }); }
            return;
        }
        if (Array.IndexOf(args, "--launch") >= 0) { if (LaunchDesktop()) return; args = new[] { "--follow" }; }
        verify = Array.IndexOf(args, "--verify") >= 0;
        // A diagnostic run with a disposable WebView profile must not signal the user's running monitor.
        bool isolated = verify && !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("CUM_DESKTOP_DATA"))
            && !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("CUM_DATA_DIR"))
            && !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("CODEX_HOME"));
        using var mutex = new Mutex(true, isolated ? null : @"Local\CodexUsageMonitor.v1", out bool acquired);
        using var signal = new EventWaitHandle(false, EventResetMode.AutoReset, isolated ? null : @"Local\CodexUsageMonitor.Open.v1");
        using var stop = new EventWaitHandle(false, EventResetMode.AutoReset, isolated ? null : @"Local\CodexUsageMonitor.Stop.v1");
        if (!acquired) { if (verify) { Environment.ExitCode = 2; return; } if (Array.IndexOf(args, "--stop") >= 0) stop.Set(); else if (Array.IndexOf(args, "--follow") < 0) signal.Set(); return; }
        if (Array.IndexOf(args, "--stop") >= 0) return;
        if (verify) Environment.ExitCode = 1;
        follow = Array.IndexOf(args, "--follow") >= 0; started = Now;
        try
        {
            Log("Starting pid=" + Environment.ProcessId + " version=" + Application.ProductVersion);
            cap = new Glass(true); panel = new Glass(false); _ = cap.Handle; _ = panel.Handle;
            try { var parts = File.ReadAllLines(Path.Combine(data, "anchor.txt")); margin = Math.Clamp(int.Parse(parts[0]), 125, 900); top = Math.Clamp(int.Parse(parts[1]), 0, 120); manual = true; } catch { }
            SynchronizationContext.SetSynchronizationContext(new WindowsFormsSynchronizationContext());
            menu = new ContextMenuStrip();
            menu.Items.Add("打开用量监控", null, (_, _) => Open(true));
            menu.Items.Add("刷新数据", null, (_, _) => Refresh());
            var toggle = menu.Items.Add("暂时隐藏顶栏", null, (_, _) => { paused = !paused; HidePanel(); });
            menu.Opening += (_, _) => toggle.Text = paused ? "恢复顶栏" : "暂时隐藏顶栏";
            menu.Items.Add("位置左移", null, (_, _) => Shift(25, 0)); menu.Items.Add("位置右移", null, (_, _) => Shift(-25, 0));
            menu.Items.Add("位置上移", null, (_, _) => Shift(0, -4)); menu.Items.Add("位置下移", null, (_, _) => Shift(0, 4));
            menu.Items.Add("还原自动定位", null, (_, _) =>
            {
                manual = false; nextLayout = 0;
                try { File.Delete(Path.Combine(data, "anchor.txt")); } catch (IOException) { }
            });
            menu.Items.Add("退出监控", null, (_, _) => Application.ExitThread());
            tray = new NotifyIcon { Text = "Codex Usage & Speed Monitor", Icon = SystemIcons.Information, Visible = !verify, ContextMenuStrip = menu };
            tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) Open(true); };
            Application.ThreadException += (_, e) => Log("Thread error " + e.Exception.GetType().Name);
            tick.Tick += (_, _) =>
            {
                if (stop.WaitOne(0)) { Application.ExitThread(); return; }
                if (!ready || verify) return; if (signal.WaitOne(0)) Open(true); Track();
            };
            tick.Start(); _ = Init(); Application.Run();
        }
        catch (Exception ex) { Log("Startup " + ex.GetType().Name + " " + ex.Message); }
        finally
        {
            exiting = true; tick.Stop(); tray?.Dispose(); cap?.Dispose(); panel?.Dispose();
            try { service.StandardInput.Close(); if (!service.WaitForExit(1300)) service.Kill(true); } catch { }
            Log("Stopped");
        }
    }
}
