// A local, read-only view. Never send deletion or migration calls to the host.
window.codexSessionsTab = (onLayout) => {
  const el = document.createElement('div'),
    nav = document.createElement('div');
  nav.style.display = 'none';
  el.className = 'settings-tab-stack cx-sessions';
  el.innerHTML =
    '<div class="cx-session-tools"><input type="search"><button type="button" class="btn-secondary"></button><button type="button" class="btn-secondary"></button></div><div role="status"></div><div class="cx-rows"></div><button type="button" class="btn-secondary"></button>';
  const [refresh, save, more] = el.querySelectorAll('button'),
    search = el.querySelector('input'),
    count = el.querySelector('[role=status]'),
    list = el.querySelector('.cx-rows');
  let limit = 40,
    filtered = [],
    last;
  function render() {
    const d = window.monitorData();
    const en = !String(d?.settings?.language || 'zh-CN').startsWith('zh');
    search.placeholder = en ? 'Search titles or models' : '搜索会话标题或模型';
    search.setAttribute('aria-label', search.placeholder);
    refresh.textContent = en ? 'Rescan' : '重新检测';
    save.textContent = en ? 'Export JSON' : '导出 JSON';
    more.textContent = en ? 'Show more' : '显示更多';
    const key = search.value.trim().toLowerCase();
    filtered = (d?.conversations || [])
      .filter((c) => !key || [c.title, c.activeModelLabel].join(' ').toLowerCase().includes(key))
      .sort((a, b) => b.lastModifiedMs - a.lastModifiedMs);
    count.textContent = en
      ? filtered.length + ' sessions · Local statistics only'
      : filtered.length + ' 个会话 · 只读统计，导出含标题和模型';
    save.disabled = !filtered.length;
    more.hidden = filtered.length <= limit;
    list.replaceChildren();
    for (const row of filtered.slice(0, limit)) {
      const box = document.createElement('div'),
        title = document.createElement('div'),
        sub = document.createElement('span');
      title.textContent = row.title || '—';
      sub.textContent = [
        row.activeModelLabel,
        row.isRunning ? (en ? 'Running' : '运行中') : null,
        (row.totalStepCount || 0) + (en ? ' calls' : ' 次调用'),
        row.lastModifiedMs ? new Date(row.lastModifiedMs).toLocaleString() : '',
      ]
        .filter(Boolean)
        .join(' · ');
      box.append(title, sub);
      list.append(box);
    }
    last = d;
    onLayout?.();
  }
  search.oninput = () => {
    limit = 40;
    render();
  };
  refresh.onclick = async () => {
    refresh.disabled = true;
    try {
      await window.monitorParts.fetchTelemetry({ force: true });
      render();
    } finally {
      refresh.disabled = false;
    }
  };
  more.onclick = () => {
    limit += 40;
    render();
  };
  save.onclick = () => {
    const rows = filtered.map(
      ({ title, activeModelLabel, totalStepCount, lastModifiedMs, isRunning }) => ({
        title,
        model: activeModelLabel,
        calls: totalStepCount,
        lastModifiedMs,
        isRunning,
      })
    );
    void window.sidecar.fetch('/api/export-file', {
      body: JSON.stringify({
        filename: 'codex-session-stats.json',
        mimeType: 'application/json',
        content: JSON.stringify(rows, null, 2),
      }),
    });
  };
  return {
    el,
    refs: {
      thirdNavBar: nav,
      ensureLoaded: () => {
        if (last !== window.monitorData()) render();
      },
      markStale: () => {
        last = null;
      },
      refreshLabels: render,
    },
    destroy() {
      el.remove();
      nav.remove();
    },
  };
};
