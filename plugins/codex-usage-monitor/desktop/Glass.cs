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

sealed class Glass : Form
{
    public WebView2 Web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(28, 28, 28) };
    public bool Passive = true;
    public bool IsCap;
    public Glass(bool cap)
    {
        IsCap = cap; Text = cap ? "Codex · 用量速览" : "Codex · 用量监控";
        AutoScaleMode = AutoScaleMode.None; StartPosition = FormStartPosition.Manual;
        FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; TopMost = !cap;
        BackColor = Color.FromArgb(28, 28, 28); Bounds = new Rectangle(-4000, -3000, cap ? 330 : 520, cap ? 32 : 620); Controls.Add(Web);
    }
    protected override bool ShowWithoutActivation => Passive;
    protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80; if (IsCap) p.ExStyle |= 0x08000000; return p; } }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x21 && Passive) { m.Result = (IntPtr)3; return; }
        base.WndProc(ref m);
    }
}
