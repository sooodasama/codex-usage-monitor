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
    static void Shift(int dx, int dy)
    {
        if (!manual && anchor is { } a) { margin = a.Margin; top = a.Top; }
        manual = true;
        margin = Math.Clamp(margin + dx, 125, 900); top = Math.Clamp(top + dy, 0, 120);
        File.WriteAllLines(Path.Combine(data, "anchor.txt"), new[] { margin.ToString(), top.ToString() });
    }
    static void ResetMotion()
    {
        hoverSequence++; motionProgress = 1; retracting = false; motionDeadline = 0;
        if (panel.Opacity != 1) panel.Opacity = 1;
    }
    static void ShowPeek(bool moving)
    {
        ResetMotion();
        if (moving) { motionFrom = panel.Bounds; motionProgress = 0; motionDeadline = Now + 350; }
        Send(panel, "mode", new { kind = "peek", slot, center = slotCenter, moving, sequence = hoverSequence });
    }
    static void HidePanel()
    {
        pinned = peek = standalone = multiPinned = false; Send(panel, "mode", new { kind = "hide" });
        panel.Hide(); ResetMotion(); entered = left = 0;
    }
    static void Open(bool separate, string? view = null, bool multi = false)
    {
        if (!ready) return; ResetMotion(); standalone = separate; multiPinned = multi; peek = false; pinned = true; panel.Passive = false; lastActive = Now;
        SetBounds(); Send(panel, "mode", new { kind = multi ? "multi" : "panel", view }); panel.Show(); panel.Activate(); panel.Web.Focus();
    }
}
