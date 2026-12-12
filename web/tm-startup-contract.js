// tm-startup-contract.js — explicit boot failure instead of a silent blank renderer.
(function (root) {
  'use strict';

  var REQUIRED = [
    ['TM', function (world) { return !!world.TM; }],
    ['TM.platform', function (world) { return !!(world.TM && world.TM.platform); }],
    ['startGame', function (world) { return typeof world.startGame === 'function'; }],
    ['enterGame', function (world) { return typeof world.enterGame === 'function'; }],
    ['fullLoadGame', function (world) { return typeof world.fullLoadGame === 'function'; }],
    ['endTurn', function (world) { return typeof world.endTurn === 'function'; }],
    ['renderGameState', function (world) { return typeof world.renderGameState === 'function'; }],
    ['callAISmart', function (world) { return typeof world.callAISmart === 'function'; }],
    ['TMNumberParser', function (world) { return !!(world.TMNumberParser && typeof world.TMNumberParser.parseNumber === 'function'); }],
    ['TMWorldEra', function (world) { return !!(world.TMWorldEra && typeof world.TMWorldEra.resolve === 'function'); }],
    ['TM_SaveDB', function (world) { return !!world.TM_SaveDB; }],
    ['HujiEngine', function (world) { return !!world.HujiEngine; }],
    ['EnvCapacityEngine', function (world) { return !!world.EnvCapacityEngine; }],
    ['TimeUtils', function (world) { return !!world.TimeUtils; }]
  ];

  function syncFooterVersion(doc) {
    doc = doc || (root && root.document);
    if (!doc || typeof doc.querySelector !== 'function') return '';
    var meta = doc.querySelector('meta[name="tm-version"]');
    var version = meta && typeof meta.getAttribute === 'function'
      ? String(meta.getAttribute('content') || '').trim() : '';
    if (!/^\d+(?:\.\d+){1,3}$/.test(version)) return '';
    var footer = typeof doc.getElementById === 'function' ? doc.getElementById('tm-foot-ver') : null;
    if (footer && footer.textContent !== version) footer.textContent = version;
    return version;
  }

  function validate(world) {
    world = world || root;
    var missing = REQUIRED.filter(function (entry) {
      try { return !entry[1](world); }
      catch (error) { return true; }
    }).map(function (entry) { return entry[0]; });
    var failedScripts = Array.isArray(world.__tmFailedScripts)
      ? world.__tmFailedScripts.filter(function (s) { return typeof s === 'string' && s.trim(); })
      : [];
    return { ok: missing.length === 0 && failedScripts.length === 0, missing: missing, failedScripts: failedScripts };
  }

  function renderFailure(result, doc) {
    doc = doc || (root && root.document);
    if (!doc || !doc.body || typeof doc.createElement !== 'function') return false;
    var old = typeof doc.getElementById === 'function' ? doc.getElementById('tm-startup-contract-error') : null;
    if (old) old.remove();
    var panel = doc.createElement('section');
    panel.id = 'tm-startup-contract-error';
    panel.setAttribute('role', 'alert');
    panel.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:28px;background:#120d0a;color:#f0dfb0;font-family:serif;white-space:pre-wrap;text-align:center;';
    var parts = ['天命启动失败'];
    if (result.missing && result.missing.length) parts.push('关键脚本未完整加载：' + result.missing.join('、'));
    if (result.failedScripts && result.failedScripts.length) {
      var shown = result.failedScripts.slice(0, 8).join('、') + (result.failedScripts.length > 8 ? ' 等 ' + result.failedScripts.length + ' 项' : '');
      parts.push('以下脚本资源下载失败：' + shown);
    }
    parts.push('网页端可能是网络波动导致部分脚本未下载完成，点击「刷新重试」即可续载缺失资源；桌面端若反复出现，请重新安装完整版本。');
    panel.textContent = parts.join('\n\n');
    if (typeof doc.createElement === 'function' && typeof root.location === 'object' && root.location && typeof root.location.reload === 'function') {
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.textContent = '刷新重试';
      btn.style.cssText = 'padding:.5em 1.25em;border:1px solid currentColor;border-radius:3px;background:transparent;color:inherit;font:inherit;letter-spacing:.12em;cursor:pointer;';
      btn.onclick = function () { root.location.reload(); };
      panel.appendChild(btn);
    }
    doc.body.appendChild(panel);
    if (doc.documentElement && doc.documentElement.dataset) doc.documentElement.dataset.tmStartupFailed = 'true';
    return true;
  }

  var api = {
    validate: validate,
    renderFailure: renderFailure,
    syncFooterVersion: syncFooterVersion,
    required: REQUIRED.map(function (entry) { return entry[0]; })
  };
  root.TMStartupContract = api;
  syncFooterVersion();
  var result = validate(root);
  root.__tmStartupContract = result;
  if (!result.ok) {
    if (root.console && typeof root.console.error === 'function') {
      root.console.error('[tm-startup-contract] missing critical globals:', result.missing.join(', '));
    }
    renderFailure(result);
  }
})(typeof window !== 'undefined' ? window : globalThis);
