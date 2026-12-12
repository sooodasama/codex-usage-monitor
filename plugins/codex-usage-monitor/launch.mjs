// Windows app launcher. Only our own child receives a private pipe; no listener.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectMonitor } from './inpage.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const data = path.join(process.env.LOCALAPPDATA, 'CodexUsageMonitor');
fs.mkdirSync(data, { recursive: true });
function note(s) {
  try {
    fs.appendFileSync(path.join(data, 'desktop.log'), new Date().toISOString() + ' ' + s + '\n');
  } catch {}
}
const windows = process.env.SystemRoot;
function normal() {
  note('Starting registered ChatGPT application');
  spawn(path.join(windows, 'explorer.exe'), ['shell:AppsFolder\\OpenAI.Codex_2p2nqsd0c76g0!App'], {
    stdio: 'ignore',
    windowsHide: true,
  }).unref();
}
function launch() {
  const shell = path.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const check =
    "$p=Get-AppxPackage -Name OpenAI.Codex; if($p -and $p.PackageFamilyName -eq 'OpenAI.Codex_2p2nqsd0c76g0'){if(Get-Process -Name ChatGPT -ErrorAction SilentlyContinue | Where-Object {$_.Path -eq ($p.InstallLocation+'\\app\\ChatGPT.exe')}){'running'}else{$p.InstallLocation}}";
  const result = execFileSync(shell, ['-NoLogo', '-NonInteractive', '-NoProfile', '-Command', check], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 12000,
  }).trim();
  if (!result || result === 'running') return normal();
  const exe = path.join(result, 'app', 'ChatGPT.exe');
  if (!path.isAbsolute(exe) || !fs.existsSync(exe)) return normal();
  const app = spawn(exe, ['--remote-debugging-pipe'], {
    cwd: path.dirname(exe),
    stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
  });
  let started = false;
  app.once('error', () => {
    if (!started) normal();
  });
  app.once('spawn', () => {
    started = true;
    note('Started ChatGPT with private UI pipe');
    const helper = spawn(path.join(dir, 'app', 'CodexMonitor.exe'), ['--launch'], {
      stdio: 'ignore',
      windowsHide: true,
    });
    helper.on('error', () => note('Standalone fallback unavailable'));
    helper.unref();
    connectMonitor(app, data, note);
  });
}
try {
  launch();
} catch {
  normal();
}
