import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// Project only known column names. Unknown schemas never trigger migrations.
export class ThreadIndex {
  constructor(root) {
    const file = path.join(root, 'state_5.sqlite');
    if (!fs.existsSync(file))
      throw Error('未找到 state_5.sqlite。请先在本机创建会话，并检查 CODEX_HOME。');
    this.db = new DatabaseSync(file, { readOnly: true });
    this.db.exec('PRAGMA query_only=ON;PRAGMA busy_timeout=1000;');
  }
  columns(table) {
    return new Set(
      this.db
        .prepare('SELECT name FROM pragma_table_info(?)')
        .all(table)
        .map((x) => x.name)
    );
  }
  read() {
    const schema = this.db.prepare('PRAGMA schema_version').get().schema_version;
    if (this.schema !== schema) {
      const cols = this.columns('threads');
      // Account identity is a boundary. Never combine unknown accounts on older databases.
      for (const key of ['id', 'rollout_path', 'creator_account_id', 'archived']) {
        if (!cols.has(key))
          throw Error('本机 Codex 索引缺少 threads.' + key + '，无法安全区分会话。请检查桌面版本。');
      }
      const optional = [
        'cwd',
        'originator',
        'agent_role',
        'recency_at_ms',
        'updated_at_ms',
        'model',
      ].map((k) => (cols.has(k) ? k : 'NULL AS ' + k));
      const title = cols.has('title') ? 'substr(title,1,68)' : 'NULL';
      this.rows = this.db.prepare(
        'SELECT id,rollout_path,creator_account_id,archived,' +
          title +
          ' AS title,' +
          optional.join(',') +
          ' FROM threads WHERE rollout_path IS NOT NULL ORDER BY recency_at_ms DESC,updated_at_ms DESC'
      );
      const edge = this.columns('thread_spawn_edges');
      this.edges =
        edge.has('parent_thread_id') && edge.has('child_thread_id')
          ? this.db.prepare('SELECT parent_thread_id AS p, child_thread_id AS c FROM thread_spawn_edges')
          : null;
      this.schema = schema;
    }
    return { rows: this.rows.all(), parents: new Map((this.edges?.all() || []).map((e) => [e.c, e.p])) };
  }
  close() {
    this.db.close();
  }
}
