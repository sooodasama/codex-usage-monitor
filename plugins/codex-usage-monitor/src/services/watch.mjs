import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { home, profile } from './settings.mjs';

// Only local thread routes identify a rollout. null = a known non-chat page,
// '' = an older client without a saved route. Never take a UUID from a query.
export function localThread(route) {
  if (typeof route !== 'string') return null;
  return (
    route
      .match(
        /^\/(?:local|thread)\/([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})(?:[/?#]|$)/i
      )?.[1]
      .toLowerCase() ?? null
  );
}

// Codex persists navigation independently of session log writes. Query this
// one setting only, releasing the read lock immediately, including after errors.
export function watchRoute(notify, root = home) {
  const file = path.join(root, '.codex-global-state.sqlite');
  let current = '',
    lastRead = 0,
    closed = false,
    timer,
    watcher,
    hasRoute = false;
  function read() {
    let db;
    try {
      db = new DatabaseSync(file, { readOnly: true });
      db.exec('PRAGMA query_only=ON; PRAGMA busy_timeout=15');
      const rows = db
        .prepare(
          "SELECT value FROM settings WHERE key='desktop-last-route-v1' AND scope GLOB 'electron-owner-atoms:*' LIMIT 2"
        )
        .all();
      // Multiple owner scopes cannot safely be ordered by last use.
      if (rows.length !== 1) return rows.length || hasRoute ? null : '';
      hasRoute = true;
      const saved = JSON.parse(rows[0].value);
      return localThread(typeof saved === 'string' ? saved : saved?.route);
    } catch {
      return current;
    } finally {
      db?.close();
    }
  }
  function check() {
    if (closed) return;
    lastRead = Date.now();
    const next = read();
    if (current !== next) {
      current = next;
      notify(next);
    }
  }
  function schedule() {
    if (timer || closed) return;
    timer = setTimeout(() => {
      timer = null;
      check();
    }, 4);
  }
  current = read();
  try {
    watcher = fs.watch(root, { persistent: false }, (_, file) => {
      if (!file || /^\.codex-global-state\.sqlite(?:-wal|-journal)?$/i.test(file)) schedule();
    });
    watcher.on('error', () => watcher.close());
  } catch {}
  // Catch missed events and retries after a locked or atomically replaced DB.
  const poll = setInterval(() => {
    if (Date.now() - lastRead >= 240) check();
  }, 250);
  poll.unref();
  return {
    get id() {
      return current;
    },
    close() {
      closed = true;
      clearInterval(poll);
      clearTimeout(timer);
      watcher?.close();
    },
  };
}

// Preferences can be written by the separate MCP tab as well as the popover.
export function watchPreferences(notify) {
  let timer, watcher;
  try {
    fs.mkdirSync(profile, { recursive: true });
    watcher = fs.watch(profile, { persistent: false }, (_, name) => {
      if (
        name &&
        name !== 'preferences.json' &&
        name !== 'fx_rates_cache.json' &&
        !/^updates-[a-f0-9]{16}\.json$/.test(name)
      )
        return;
      clearTimeout(timer);
      timer = setTimeout(notify, 20);
    });
    watcher.on('error', () => watcher.close());
  } catch {}
  return () => {
    clearTimeout(timer);
    watcher?.close();
  };
}

// Coalesce a JSONL write burst. Only the fact that a file changed leaves this module.
export function watchUsage(notify, root = home) {
  let timer = null,
    watcher,
    closed = false;
  const pulse = () => {
    if (!timer && !closed)
      timer = setTimeout(() => {
        timer = null;
        if (!closed) notify();
      }, 75);
  };
  try {
    watcher = fs.watch(
      path.join(root, 'sessions'),
      { recursive: true, persistent: false },
      (_, file) => {
        if (!file || file.endsWith('.jsonl')) pulse();
      }
    );
    watcher.on('error', () => watcher.close()); // original polling stays active
  } catch {}
  return () => {
    closed = true;
    clearTimeout(timer);
    watcher?.close();
  };
}
