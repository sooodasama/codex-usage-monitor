import { writeFileSync } from 'node:fs';
import { buildUI } from '../plugins/codex-usage-monitor/src/build.mjs';
const root = new URL('../plugins/codex-usage-monitor/', import.meta.url);
const { html, embedded } = buildUI();
writeFileSync(new URL('panel.html', root), html);
writeFileSync(new URL('embedded.bundle.gz', root), embedded);
console.log('UI built', html.length, embedded.length);
