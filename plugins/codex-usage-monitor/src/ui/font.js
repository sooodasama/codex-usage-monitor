// Local FontFace bytes work in WebView2 and the isolated renderer without a
// network font request. A private family alias keeps host typography untouched.
(() => {
  if (!document.fonts || typeof FontFace !== 'function') return;
  const font = new FontFace(
    'Codex Monitor Sans',
    Uint8Array.from(atob('__FONT_BASE64__'), (c) => c.charCodeAt(0)),
    { weight: '300 800', style: 'normal', display: 'swap' }
  );
  document.fonts.add(font);
  window.monitorFontReady = font.load().then(
    () => true,
    () => false
  );
})();
