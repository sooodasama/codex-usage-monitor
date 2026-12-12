// Codex adapter for the installed monitor's sidecar API.
(() => {
  const native = window.__insideCodex ? null : window.chrome?.webview;
  const host = !!native,
    mode = window.__surface || 'panel';
  window.__capsule = mode === 'capsule';
  window.__nativeOverlay = host || !!window.__surface;
  const calls = new Map();
  let seq = 0;
  function recv(x) {
    if (!x) return;
    if (x.method === 'mode') {
      window.setMonitorMode?.(x.params);
      return;
    }
    if (host && x.method === 'routeChanged') {
      window.monitorRouteChanged?.(x.params.thread);
      return;
    }
    if (x.method === 'usageChanged') {
      window.monitorPulse?.();
      return;
    }
    if (x.method === 'refresh') {
      window.refreshMonitor?.();
      return;
    }
    if (!calls.has(x.id)) return;
    const [resolve, reject, timer] = calls.get(x.id);
    calls.delete(x.id);
    clearTimeout(timer);
    if (x.error) reject(new Error(x.error.message));
    else resolve(x.result);
  }
  if (host) native.addEventListener('message', (e) => recv(e.data));
  else
    window.addEventListener('message', (e) => {
      if (e.source === parent) recv(e.data);
    });
  const send = (payload) => (host ? native.postMessage(payload) : parent.postMessage(payload, '*'));
  function rpc(method, params) {
    return new Promise((res, rej) => {
      const id = ++seq;
      const timer = setTimeout(
        () => {
          calls.delete(id);
          rej(new Error('本机服务响应超时'));
        },
        (params?.path || params?.arguments?.path) === '/api/plugin-update' ? 120000 : 20000
      );
      calls.set(id, [res, rej, timer]);
      send({ jsonrpc: '2.0', id, method, params });
    });
  }
  window.monitorEvent = (method, params = {}) => {
    if (host) send({ method, params });
  };
  const connected =
    host || window.__insideCodex || window.__localTest
      ? Promise.resolve()
      : rpc('ui/initialize', {
          appInfo: { name: 'Codex Usage & Speed Monitor', version: '__PLUGIN_VERSION__' },
          appCapabilities: {},
          protocolVersion: '2026-01-26',
        }).then(() => send({ jsonrpc: '2.0', method: 'ui/notifications/initialized', params: {} }));
  let data, card;
  const warning = (msg) => {
    if (window.__insideCodex) return;
    let b = document.querySelector('#cx-warning');
    if (!msg) {
      b?.remove();
      return;
    }
    if (!b) {
      b = document.createElement('div');
      b.id = 'cx-warning';
      document.body.appendChild(b);
    }
    b.textContent = msg;
  };
  window.monitorData = () => data;
  function report(d) {
    data = d;
    warning('');
    if (!d.codex) return;
    if (host && Object.hasOwn(d.codex, 'routeId') && window.__boundThread === undefined) {
      window.__boundThread = d.codex.routeId || '';
      window.monitorParts?.telemetryStore.setState({ hostRouteConversationId: window.__boundThread });
    }
    if (d.codex.packedSteps) {
      const a = d.activeConversation;
      a.recentSteps = a.agents[0].recentSteps;
      if (a.aggregated)
        a.aggregated.recentSteps = a.agents
          .flatMap((v) => v.recentSteps)
          .sort((a, b) => b.createdAtMs - a.createdAtMs)
          .slice(0, window.__capsule ? 25 : 1200);
    }
    const text =
      d.codex.mode +
      ' · ' +
      (d.codex.missing
        ? '该会话没有可用记录'
        : d.codex.available + ' 个会话' + (d.codex.pending ? '，正在索引' : '') + ' · 上下文分类为估算');
    if (card) {
      card.querySelector('summary').textContent = 'Codex 数据设置 · ' + d.codex.available + ' 个会话';
      showRate(d);
      if (!card.dataset.edited) {
        card.querySelector('#legacy').checked = !!d.settings.includeLegacy;
        card.querySelector('textarea').value = JSON.stringify(d.settings.prices || {}, null, 2);
      }
    }
    if (!window.__capsule) {
      if (card)
        card.querySelector('summary').title = text + (d.codex.priceMissing ? ' · 未配置单价' : '');
      if (
        !host &&
        !window.__insideCodex &&
        d.codex.bound &&
        d.codex.mode === '当前会话' &&
        d.activeConversation?.cascadeId &&
        !window.__boundThread
      ) {
        window.__boundThread = d.activeConversation.cascadeId;
        window.monitorParts?.telemetryStore.setState({ hostRouteConversationId: window.__boundThread });
      }
    }
  }
  function showRate(d) {
    const q = d?.codex?.quote;
    card.querySelector('em').textContent =
      d?.activeConversation?.aggregated?.activeModelLabel ||
      d?.activeConversation?.activeModelLabel ||
      'Codex';
    card.querySelector('.cx-quote').textContent = !q
      ? '暂无参考价，可手动填写。'
      : (q.source === 'custom' ? '自定义单价' : '参考 API 单价') +
        '  ' +
        q.rates.join(' / ') +
        (q.long ? '。单次输入超过 272,000 时为 ' + q.long.join(' / ') : '') +
        '。';
  }
  window.codexSettingsCard = () => {
    card = document.createElement('details');
    card.className = 'cx-settings';
    card.innerHTML =
      '<summary>Codex 数据设置</summary><p>本机只读取有会话记录的聊天。默认按账号分开统计，已有分支不重复加入合计。标题栏默认跟随当前聊天，可以在浮窗顶部锁定。右侧标签按会话打开。</p>' +
      '<p>速度用本次输出量和请求耗时估算，工具执行时间单独扣除。缺失调用计时时，回退到已完成文本的速度。首字延迟和流式速度按首个输出事件估算，轮次完成后用官方首字延迟校正第一步。上下文总量用最新请求统计，分类按本地消息长度估算。</p>' +
      '<label><input type="checkbox" id="legacy"> 加入未标识账号的旧版归档（可能包含其他账号）</label>' +
      '<p>当前模型为 <em></em>。每百万 token 的美元单价依次为普通输入、缓存读取、输出。<span class="cx-quote"></span></p>' +
      '<p>预估费用仅供参考，实际订阅扣费以账单为准。下方填写的自定义单价优先使用，删除后恢复内置定价。汇率每日更新，离线时沿用缓存。备用汇率来自 <a href="https://www.exchangerate-api.com/" target="_blank" rel="noopener noreferrer">Rates By Exchange Rate API</a>。</p>' +
      '<textarea spellcheck="false" aria-label="按模型设置美元参考单价"></textarea><div class="cx-buttons"><button id="cx-fill">添加当前模型</button><button id="cx-save">保存</button><button id="cx-export">备份配置</button><button id="cx-import">导入</button><input type="file" accept=".json" hidden></div><p role="status"></p>';
    const ta = card.querySelector('textarea'),
      out = card.querySelector('[role=status]');
    if (data?.codex) {
      showRate(data);
      ta.value = JSON.stringify(data.settings.prices || {}, null, 2);
      card.querySelector('#legacy').checked = !!data.settings.includeLegacy;
    }
    function edit() {
      card.dataset.edited = '1';
    }
    ta.oninput = edit;
    card.querySelector('#legacy').onchange = edit;
    const check = (s) => {
      if (
        !s ||
        typeof s !== 'object' ||
        Array.isArray(s) ||
        !Object.values(s).every(
          (r) =>
            Array.isArray(r) &&
            r.length === 3 &&
            r.every((x) => Number.isFinite(x) && x >= 0 && x < 100000)
        )
      )
        throw Error('请为每个模型填写三个非负单价。');
      return s;
    };
    async function persist(p) {
      try {
        const r = await window.sidecar.fetch('/api/settings', {
          method: 'POST',
          body: JSON.stringify(p),
        });
        if (!r.ok) throw Error('保存失败');
        delete card.dataset.edited;
        await window.monitorParts.fetchTelemetry(true);
        out.textContent = '配置已保存';
      } catch (e) {
        out.textContent = e.message;
      }
    }
    card.querySelector('#cx-fill').onclick = () => {
      try {
        const p = JSON.parse(ta.value);
        p[card.querySelector('em').textContent] ??= data?.codex?.quote?.rates ?? [null, null, null];
        ta.value = JSON.stringify(p, null, 2);
        edit();
        ta.focus();
      } catch {
        out.textContent = '请检查 JSON';
      }
    };
    card.querySelector('#cx-save').onclick = () => {
      try {
        persist({
          includeLegacy: card.querySelector('#legacy').checked,
          prices: check(JSON.parse(ta.value)),
        });
      } catch (e) {
        out.textContent = e.message;
      }
    };
    card.querySelector('#cx-export').onclick = () =>
      download('codex-monitor.json', JSON.stringify(data.settings, null, 2), 'application/json');
    const input = card.querySelector('input[type=file]');
    card.querySelector('#cx-import').onclick = () => input.click();
    input.onchange = async () => {
      try {
        const f = input.files[0];
        if (!f || f.size > 256000) throw Error('配置文件过大');
        const p = JSON.parse(await f.text());
        check(p.prices || {});
        if (!p.overviewModules || !p.topbarCapsuleSlots) throw Error('配置格式不正确');
        delete p.pluginUpdateMode;
        delete p.autoUpdatePlugin;
        if (confirm('用备份的配置替换当前显示偏好？')) await persist(p);
      } catch (e) {
        out.textContent = e.message;
      }
      input.value = '';
    };
    return card;
  };
  function download(name, bytes, type) {
    const a = document.createElement('a');
    a.download = name;
    a.href = URL.createObjectURL(new Blob([bytes], { type }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }
  window.sidecar = {
    fetch: async (path, opt = {}) => {
      try {
        await connected;
        const body = opt.body ? JSON.parse(opt.body) : undefined;
        if (path === '/api/export-file') {
          const bytes =
            body.encoding === 'base64'
              ? Uint8Array.from(atob(body.content), (v) => v.charCodeAt(0))
              : body.content;
          download(body.filename, bytes, body.mimeType);
          return Response.json({ ok: true, filePath: body.filename, fileName: body.filename });
        }
        if (path === '/api/reveal-file') {
          window.monitorEvent('downloads');
          return Response.json({ ok: host });
        }
        const args = { path, body };
        let result;
        if (window.__insideCodex) result = await window.__readUsage(args);
        else if (window.__localTest) result = await window.__localTest(args);
        else if (host)
          result = await rpc('panel', {
            ...args,
            mode,
            pin: window.monitorParts?.telemetryStore.getState().selectedConversationId || '',
          });
        else {
          const tool = path.startsWith('/api/telemetry')
            ? 'monitor_read'
            : [
                  '/api/cache/rebuild',
                  '/api/cloud-sync',
                  '/api/prices-sync',
                  '/api/plugin-update',
                ].includes(path)
              ? 'monitor_maintenance'
              : 'monitor_preferences';
          const r = await rpc('tools/call', { name: tool, arguments: args });
          result = r?._meta?.monitor ?? r?.structuredContent?.monitor;
          if (!result) throw Error(r?.content?.[0]?.text || '会话数据不可用');
        }
        if (path.startsWith('/api/telemetry')) report(result);
        return Response.json(result);
      } catch (e) {
        if (path.startsWith('/api/telemetry')) warning(e.message);
        return Response.json({ error: e.message }, { status: 503 });
      }
    },
  };
})();
