import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

// Use a synthetic chat shell so the embedded monitor can be demonstrated without a user profile.
export async function capturePreview(browser, src, images, locale, data) {
  const zh = locale === 'zh';
  const page = await browser.newPage({ viewport: { width: 1336, height: 732 }, deviceScaleFactor: 1.5 });
  try {
    await page.setContent(`<style>
      body {margin:0;display:grid;place-items:center;background:
        radial-gradient(ellipse at 15% 5%,#1d5370,transparent 58%),
        radial-gradient(ellipse at 95% 95%,#293966,transparent 65%),#0b1723}
      iframe {width:1248px;height:652px;border:1px solid #ffffff28;border-radius:17px;
        box-shadow:0 15px 40px #0009;background:#101114}
    </style><iframe></iframe>`);
    const host = page.frames()[1];
    await host.setContent(`<!doctype html><style>
      *{box-sizing:border-box}
      body{margin:0;background:#131416;color:#efeff1;font:15px 'Segoe UI','Microsoft YaHei',sans-serif}
      header,header div,footer,.controls{display:flex;align-items:center}
      header{height:46px;padding:0 18px;justify-content:space-between;font-size:14px}
      header div{gap:15px}svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.5;
        stroke-linecap:round;stroke-linejoin:round}
      header svg,small,footer,.controls{color:#a0a3a8}
      main{position:absolute;inset:46px 7px 7px;border:1px solid #ffffff11;background:#090a0c;
        border-radius:12px;padding:0 76px}
      section{width:420px;height:100%;display:flex;flex-direction:column;justify-content:center;
        align-items:center;gap:22px;padding-bottom:28px}
      h2{font-size:24px;line-height:1.3;font-weight:500;margin:0;letter-spacing:-.4px}
      article{width:100%;border-radius:20px;background:#191a1e;border:1px solid #ffffff12;
        box-shadow:0 9px 28px #0003;padding:18px 17px 12px;color:#999ca4;font-size:14px}
      .controls{margin-top:30px;font-size:13px;gap:14px}
      .controls b{display:grid;margin-left:auto;border-radius:50%;width:27px;height:27px;
        place-items:center;background:#4e5056;color:white}
      footer{position:absolute;bottom:18px;left:28px;gap:9px;font-size:13px}
    </style>
    <header data-app-shell-titlebar>
      <div><svg viewBox="0 0 20 20"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M8 3v14"/></svg>
        <svg viewBox="0 0 20 20"><path d="m8 4-6 6 6 6M2 10h15"/></svg>
        <span>Codex</span><small>/</small>Atlas</div>
      <div data-app-shell-header-slot="end"><svg viewBox="0 0 20 20"><rect x="2" y="3" width="16" height="14" rx="2"/><path d="M12 3v14"/></svg>
        <svg viewBox="0 0 20 20"><path d="M4 10h12"/></svg>
        <svg viewBox="0 0 20 20"><rect x="4" y="4" width="12" height="12" rx="1"/></svg>
        <svg viewBox="0 0 20 20"><path d="m4 4 12 12M16 4 4 16"/></svg></div>
    </header>
    <main><section>
      <h2>${zh ? '想在 Atlas 中构建什么？' : 'What should we build in Atlas?'}</h2>
      <article>${zh ? '请 Codex 处理任务' : 'Ask Codex to work on a task'}
        <div class="controls"><svg viewBox="0 0 20 20"><path d="M3 10h14M10 3v14"/></svg>
        ${zh ? '默认权限' : 'Default permissions'} <svg viewBox="0 0 20 20"><path d="m6 8 4 4 4-4"/></svg>
        <b><svg viewBox="0 0 20 20"><path d="M10 17V3m-6 6 6-6 6 6"/></svg></b></div>
      </article>
    </section><footer><svg viewBox="0 0 20 20"><rect x="2" y="3" width="16" height="11" rx="2"/><path d="M6 17h8M10 14v3"/></svg>
      ${zh ? '本地' : 'Local'}　 ·　 Atlas　 /　 main</footer></main>`);
    await host.evaluate((snapshot) => {
      window.codexMonitorLocal = (request) =>
        window.__usageResult(JSON.parse(request).id, structuredClone(snapshot));
    }, data);
    await host.addScriptTag({
      content: gunzipSync(fs.readFileSync(path.join(src, 'embedded.bundle.gz'))).toString(),
    });
    await host.locator('.wm-capsule-host [data-metric="context"]').click({ timeout: 5000 });
    await host.locator('.wm-popover-panel .ctx-panel:visible').first().waitFor({ timeout: 4500 });
    await page.mouse.move(200, 500);
    await page.waitForTimeout(650);
    await page.screenshot({ path: path.join(images, 'preview-' + locale + '.png') });
  } finally {
    await page.close();
  }
}
