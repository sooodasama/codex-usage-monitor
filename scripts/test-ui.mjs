import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright';
import fs from 'node:fs';
const PWEXE = process.env.PWEXE || chromium.executablePath();
if (!fs.existsSync(PWEXE))
  throw Error('Install Chromium with npx playwright install chromium or set PWEXE');
for (const name of ['routes', 'embedded', 'appearance']) {
  const run = spawnSync(process.execPath, ['--no-warnings', 'tests/' + name + '.test.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, PWEXE },
    windowsHide: true,
  });
  if (run.status !== 0) process.exit(run.status || 1);
}
