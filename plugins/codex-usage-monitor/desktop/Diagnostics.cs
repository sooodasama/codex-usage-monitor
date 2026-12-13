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
    static async Task<string> OpenPanelForCheck()
    {
        Send(panel, "mode", new { kind = "panel", view = "overview" });
        // Initial telemetry can arrive before the lazy panel has mounted in a hidden WebView.
        var deadline = Now + 5000;
        string tabs;
        do
        {
            await Task.Delay(100);
            tabs = await panel.Web.CoreWebView2.ExecuteScriptAsync("window.localOverlay.portalShadow.querySelectorAll('.long-pill-nav .pill-tab').length");
        } while (tabs != "4" && Now < deadline);
        return tabs;
    }

    static async Task Check()
    {
        var results = new List<string>();
        for (int i = 0; i < 65; i++)
        {
            await Task.Delay(200);
            if (lastReady != 0 && opened && await panel.Web.CoreWebView2.ExecuteScriptAsync("!!window.monitorData?.()?.activeConversation") == "true") break;
        }
        var tabs = await OpenPanelForCheck();
        var measured = await cap.Web.CoreWebView2.ExecuteScriptAsync("getComputedStyle(window.localOverlay.capsuleShadow.querySelector('.wm-capsule-btn')).fontSize");
        results.Add("upstream capsule=" + measured);
        var localFont = await cap.Web.CoreWebView2.ExecuteScriptAsync("[...document.fonts].some(f=>f.family.includes('Codex Monitor Sans')&&f.status==='loaded')");
        results.Add("Google Sans Flex=" + localFont);
        var motion = await cap.Web.CoreWebView2.ExecuteScriptAsync("""
   (()=>{
     if(matchMedia('(prefers-reduced-motion: reduce)').matches)return 'reduced';
     const root=window.localOverlay.capsuleShadow;
     const probe=document.createElement('div');
     probe.className='wm-cap-slot';
     probe.style.cssText='position:absolute;visibility:hidden';
     probe.innerHTML='<span class="wm-od-track"></span><svg><circle class="wm-ring-fill" stroke-dashoffset="0"/></svg>';
     root.append(probe);
     try{
       const reel=probe.firstChild,ring=probe.querySelector('circle');
       void probe.offsetWidth;
       reel.style.setProperty('--od-val','6');
       ring.setAttribute('stroke-dashoffset','8');
       const time=node=>node.getAnimations()[0]?.effect.getComputedTiming().duration;
       return [time(reel),time(ring)].join('/');
     }finally{probe.remove()}
   })()
   """);
        results.Add("reel/ring ms=" + motion);
        string c = await cap.Web.CoreWebView2.ExecuteScriptAsync("window.localOverlay.capsuleShadow.querySelectorAll('[data-metric]:not([hidden])').length");
        string count = await panel.Web.CoreWebView2.ExecuteScriptAsync("window.monitorData?.()?.codex?.available || 0");
        results.Add("visible slots=" + c + " tabs=" + tabs + " sources=" + count);
        bool ok = opened && int.TryParse(c, out int slots) && slots >= 1 && slots <= 5 && tabs == "4" && count != "0" && measured.Contains("12px") && localFont == "true";
        ok &= motion == "\"150/240\"" || motion == "\"reduced\"";
        foreach (var key in new[] { "context", "tps", "multi" })
        {
            Send(panel, "mode", new { kind = "peek", slot = key });
            await Task.Delay(430);
            string built = await panel.Web.CoreWebView2.ExecuteScriptAsync("Boolean(window.localOverlay.portalShadow.querySelector('.wm-hover-tip:not([hidden]),.wm-multi-panel:not([hidden])')?.textContent?.trim())");
            results.Add(key + " hover=" + built); ok &= built == "true";
            if (key == "context")
            {
                var checkpoint = await panel.Web.CoreWebView2.ExecuteScriptAsync("""
      (()=>{
       const root=window.localOverlay.portalShadow;
       const labels=root.querySelectorAll('.wm-hover-tip [data-ch-key="checkpoint"]:not([hidden]) strong');
       const label=[...labels].find(el=>el.getClientRects().length);
       if(!label||!window.monitorData()?.activeConversation?.agents?.some(a=>a.context?.checkpointTokens>0))return 'n/a';
       return label.textContent.startsWith('≈')?'estimated':'unmarked';
      })()
      """);
                results.Add("checkpoint=" + checkpoint);
            }
        }
        ok &= (await OpenPanelForCheck()) == "4";
        string[] views = { "overview", "consumption", "steps", "settings" };
        for (int i = 0; i < views.Length; i++)
        {
            await panel.Web.CoreWebView2.ExecuteScriptAsync("window.localOverlay.portalShadow.querySelectorAll('.long-pill-nav .pill-tab')[" + i + "]?.click()");
            await Task.Delay(220);
            var active = await panel.Web.CoreWebView2.ExecuteScriptAsync("window.monitorParts.uiStore.getState().activeView");
            results.Add(active);
            ok &= active == JsonSerializer.Serialize(views[i]);
            if (i == 1) results.Add("cost display=" + await panel.Web.CoreWebView2.ExecuteScriptAsync("""
    (()=>{
     const hero=window.localOverlay.portalShadow.querySelector('.wm-popover-panel .cons-hero-cost');
     const fx=window.monitorData()?.fxStatus;
     return [hero?.textContent.includes('$')?'priced':'no price',hero?.nextElementSibling?.hidden?'USD':'secondary',fx?.source,fx?.date].join('/');
    })()
    """));
        }
        var bounds = Bounds(); SetBounds();
        results.Add("target=" + HostValid() + " client=" + bounds + " computed anchor=" + cap.Bounds);
        Log("Verify " + (ok ? "PASS " : "FAIL ") + String.Join(" | ", results));
        Environment.ExitCode = ok ? 0 : 1; Application.ExitThread();
    }
}
