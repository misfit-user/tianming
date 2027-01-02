// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-player-settings.js — 导入导出 + 设置 + API 模型探测 (R127 从 tm-player-actions.js L1-500 拆出)
// 姊妹: tm-player-core.js (L501-3303·游戏控制+文苑+人物志)
//       tm-hongyan-office.js (L3304-end·鸿雁传书+官制)
// ??: closeSettings / model probe / secondary API helpers
//       _renderModelProbePanel/_probeRunContext/_probeRunOutput/_probeRunEvidence/_saveSecondaryAPI/
//       _toggleSecondaryEnabled/_testSecondaryAPI/_probeClearCache
// ============================================================

function closeSettings(){if(window.TM&&TM.APISettings)TM.APISettings.close();if(window.TM&&TM.CallBudgetSettings)TM.CallBudgetSettings.close();_$("settings-bg").classList.remove("show");}

// ============================================================
// 模型能力校验面板·防欺骗·M3 支持双 tier
// ============================================================
function _renderEvidenceDetails(evidence) {
  if (!evidence || !Array.isArray(evidence.checks) || !evidence.checks.length) return '';
  var totalMs = Number(evidence.elapsedMs || 0);
  var h = '<details style="margin-top:0.45rem;padding:0.4rem;background:rgba(0,0,0,0.14);border:1px solid var(--bdr);border-radius:3px;">';
  h += '<summary style="cursor:pointer;color:var(--gold);font-size:0.72rem;">实测明细';
  if (totalMs) h += ' · ' + Math.round(totalMs / 1000) + '秒';
  if (evidence.profile) h += ' · ' + escHtml(String(evidence.profile));
  h += '</summary>';
  evidence.checks.forEach(function(c){
    var color = c.state === 'unavailable' ? 'var(--txt-d)' : (c.ok ? 'var(--celadon-400)' : 'var(--vermillion-400)');
    h += '<div style="margin-top:0.35rem;padding-top:0.35rem;border-top:1px dashed var(--bdr);font-size:0.71rem;line-height:1.55;">';
    h += '<span style="color:' + color + ';">' + (c.state === 'unavailable' ? '未测定' : (c.ok ? '通过' : '失败')) + '</span>';
    h += ' · <b>' + escHtml(c.label || c.id || '-') + '</b>';
    h += ' · 权重' + (c.weight || 0);
    if (c.latencyMs) h += ' · ' + c.latencyMs + 'ms';
    if (c.responseChars) h += ' · ' + c.responseChars + '字';
    if (c.finishReason) h += ' · ' + escHtml(String(c.finishReason));
    h += '<div style="color:var(--txt-d);">' + escHtml(c.detail || '') + '</div>';
    h += '</div>';
  });
  h += '</details>';
  return h;
}

function _renderModelProbePanel(tier) {
  tier = tier || 'primary';
  var _sfx = tier === 'secondary' ? '_secondary' : '';
  var cfg = P.conf || {};
  var isSec = tier === 'secondary';
  var _hasKey = isSec ? !!(P.ai && P.ai.secondary && P.ai.secondary.key) : !!(P.ai && P.ai.key);
  if (isSec && !_hasKey) {
    return '<div style="font-size:0.74rem;padding:0.5rem 0.6rem;background:rgba(74,111,165,0.04);border-left:3px solid var(--purple,var(--indigo-400,#4a6fa5));border-radius:2px;color:var(--txt-d);line-height:1.7;">' +
      '<b style="color:var(--purple,var(--indigo-400,#4a6fa5));">\u3010\u6B21 API\u3011</b> \u672A\u914D\u7F6E\u00B7\u914D\u7F6E\u540E\u6B64\u5904\u5C06\u663E\u793A\u63A2\u6D4B\u7ED3\u679C\u3002' +
    '</div>';
  }
  var model = '(未配置)';
  if (isSec && P.ai.secondary && P.ai.secondary.model) model = P.ai.secondary.model;
  else if (!isSec) model = P.ai.model || '(未配置)';
  var wlCtxK = (typeof _matchModelCtx === 'function') ? _matchModelCtx(model) : 0;
  var wlOutK = (typeof _matchModelOutput === 'function') ? _matchModelOutput(model) : 0;
  // 检测结果必须属于当前 tier 的 model+endpoint；切换模型后旧的 4K/32K 不得继续显示。
  var _cfgAi = isSec && P.ai && P.ai.secondary ? P.ai.secondary : (P.ai || {});
  var _ctxKey = String(_cfgAi.model || '').trim() + '@' + String(_cfgAi.url || '');
  var _ctxVersion = (typeof _CTX_DETECTION_VERSION === 'number') ? _CTX_DETECTION_VERSION : 2;
  var _ctxOwned = cfg['_ctxDetectionVersion' + _sfx] === _ctxVersion && cfg['_ctxCacheKey' + _sfx] === _ctxKey;
  var detCtx = _ctxOwned ? (cfg['_detectedContextK' + _sfx] || 0) : 0;
  var detOut = _ctxOwned ? (cfg['_detectedMaxOutput' + _sfx] || 0) : 0;
  var measOut = _ctxOwned ? (cfg['_measuredMaxOutput' + _sfx] || 0) : 0;
  var layer = _ctxOwned ? (cfg['_ctxDetectLayer' + _sfx] || '未探测') : '未探测';
  var probe = cfg._probeHistory || {};
  var self = isSec ? probe.selfReport_secondary : probe.selfReport;
  var out = isSec ? probe.outputLimit_secondary : probe.outputLimit;
  var evidence = isSec ? probe.evidence_secondary : probe.evidence;
  if (evidence && window.TM && window.TM.MemoryAdaptive && evidence.memoryIdentity !== window.TM.MemoryAdaptive.identity(tier)) evidence = null;

  var _tierLbl = isSec ? '【次 API】' : '【主 API】';
  var h = '<div style="font-size:0.76rem;line-height:1.8;padding:0.4rem;background:' + (isSec?'rgba(74,111,165,0.04)':'rgba(184,154,83,0.04)') + ';border-left:3px solid ' + (isSec?'var(--purple,var(--indigo-400,#4a6fa5))':'var(--gold-d)') + ';border-radius:2px;">';
  h += '<div><b>' + _tierLbl + ' \u5F53\u524D\u6A21\u578B\uFF1A</b><code style="color:var(--gold);">' + escHtml(model) + '</code></div>';
  h += '<div style="margin-top:0.4rem;display:grid;grid-template-columns:auto auto auto auto;gap:0.3rem 0.8rem;padding:0.4rem;background:var(--color-elevated);border-radius:3px;">';
  h += '<div style="color:var(--txt-d);">\u6765\u6E90</div><div style="color:var(--txt-d);">\u4E0A\u4E0B\u6587</div><div style="color:var(--txt-d);">\u8F93\u51FA\u4E0A\u9650</div><div style="color:var(--txt-d);">\u5907\u6CE8</div>';
  h += '<div>\u767D\u540D\u5355</div><div>' + (wlCtxK ? wlCtxK+'K' : '-') + '</div><div>' + (wlOutK ? wlOutK+'K' : '-') + '</div><div style="color:var(--txt-d);font-size:0.7rem;">\u6570\u636E\u5E93\u58F0\u79F0</div>';
  if (self) {
    h += '<div>AI\u81EA\u62A5</div>';
    h += '<div>' + (self.contextClaimedK ? self.contextClaimedK+'K' : '-') + '</div>';
    h += '<div>' + (self.outputClaimedK ? self.outputClaimedK+'K' : '-') + '</div>';
    h += '<div style="color:var(--txt-d);font-size:0.7rem;">仅参考·' + escHtml((self.modelClaimedName||'').slice(0,20)) + '</div>';
  }
  if (detCtx || detOut) {
    h += '<div>API\u63A2\u6D4B</div>';
    h += '<div>' + (detCtx ? detCtx+'K' : '-') + '</div>';
    h += '<div>' + (detOut ? Math.round(detOut/1024)+'K' : '-') + '</div>';
    h += '<div style="color:var(--txt-d);font-size:0.7rem;">' + escHtml(layer) + '</div>';
  }
  if (out && out.realLimitTokens > 0) {
    h += '<div style="color:var(--gold);">\u5B9E\u6D4B</div>';
    h += '<div>-</div>';
    h += '<div style="color:var(--gold);">' + Math.round(out.realLimitTokens/1024*10)/10 + 'K</div>';
    h += '<div style="color:var(--txt-d);font-size:0.7rem;">\u771F\u5B9E\u4EA7\u51FA</div>';
  }
  if (evidence) {
    var evColor = evidence.reliability === 'high' ? 'var(--celadon-400)' : (evidence.reliability === 'medium' ? 'var(--gold)' : 'var(--vermillion-400)');
    h += '<div style="color:' + evColor + ';">证据校验</div>';
    h += '<div>-</div>';
    h += '<div style="color:' + evColor + ';">' + (evidence.weightedScore || evidence.score || 0) + '/100</div>';
    h += '<div style="color:var(--txt-d);font-size:0.7rem;">' + (evidence.passed || 0) + '/' + (evidence.total || 0) + '项通过' + (evidence.responseModel ? '·' + escHtml(String(evidence.responseModel).slice(0,18)) : '') + (evidence.elapsedMs ? '·' + Math.round(evidence.elapsedMs/1000) + '秒' : '') + '</div>';
  }
  h += '</div>';
  // 2026-07-04 连接快检联动（测试连接自动写入·此处回显最近一次）
  var _qc = isSec ? probe.quickCheck_secondary : probe.quickCheck;
  if (_qc) {
    var _qEcho = _qc.echo === 'match' ? '回声一致' : _qc.echo === 'family' ? '同族异名' : _qc.echo === 'mismatch' ? '回声不符' : '回声未知';
    h += '<div style="margin-top:0.35rem;font-size:0.72rem;color:var(--txt-d);">连接快检：' + Math.round(_qc.latencyMs || 0) + 'ms · ' +
      '<span style="color:' + (_qc.echo === 'mismatch' ? 'var(--vermillion-400,#c04030)' : 'inherit') + ';">' + _qEcho + (_qc.responseModel ? '（' + escHtml(_qc.responseModel) + '）' : '') + '</span>' +
      ' · 流式' + (_qc.stream && _qc.stream.ok ? '✓' : '✕') + ' · 严格JSON' + (_qc.json && _qc.json.ok ? '✓' : '✕') + ' · usage' + (_qc.usageSeen ? '✓' : '✕') + '</div>';
  }
  if (window.TM && window.TM.MemoryAdaptive) {
    var mp = window.TM.MemoryAdaptive.plan({ tier: tier });
    var ml = { compact: '精简辅助', balanced: '均衡记忆', deep: '深度记忆' };
    h += '<div>记忆策略：' + escHtml(ml[mp.mode]) + ' · ' + mp.memoryTokens + ' tokens · 自主检索最多 ' + mp.maxRounds + ' 轮 / ' + mp.maxToolCalls + ' 次工具 · ' + (mp.verified ? '近期实测证据' : '未验证或证据已过期') + ' · ' + escHtml({ native: '原生工具检索', json: 'JSON 计划检索', local: '本地辅助检索' }[mp.plannerMode] || '本地辅助检索') + '</div>';
  }
  if (!isSec && window.TM && window.TM.MemoryLongTerm && window.GM) {
    var archiveStats = window.TM.MemoryLongTerm.stats(window.GM);
    h += '<div style="color:var(--txt-d);">长期档案：' + archiveStats.records + '/' + archiveStats.maxRecords + ' 条 · 已有类型 ' + Object.keys(archiveStats.kinds).length + '/12 · 容量裁剪累计 ' + archiveStats.dropped + ' 条</div>';
  }
  if (evidence) h += _renderEvidenceDetails(evidence);

  h += '<div style="margin-top:0.5rem;display:flex;flex-wrap:wrap;gap:0.35rem;">';
  if (isSec) {
    h += "<button class=\"bt bs bsm\" onclick=\"_probeRunSelfReport('secondary')\">自报校验</button>";
    h += "<button class=\"bt bs bsm\" onclick=\"_probeRunContext('secondary')\">上下文探测</button>";
    h += "<button class=\"bt bs bsm\" onclick=\"_probeRunOutput('secondary')\">实测输出</button>";
    h += "<button class=\"bt bp bsm\" onclick=\"_probeRunEvidence('secondary')\">证据校验</button>";
    h += "<button class=\"bt bs bsm\" onclick=\"_showAvailableModels('secondary')\">模型列表</button>";
  } else {
    h += "<button class=\"bt bs bsm\" onclick=\"_probeRunSelfReport('primary')\">自报校验</button>";
    h += "<button class=\"bt bs bsm\" onclick=\"_probeRunContext('primary')\">上下文探测</button>";
    h += "<button class=\"bt bs bsm\" onclick=\"_probeRunOutput('primary')\">实测输出</button>";
    h += "<button class=\"bt bp bsm\" onclick=\"_probeRunEvidence('primary')\">证据校验</button>";
    h += "<button class=\"bt bs bsm\" onclick=\"_showAvailableModels('primary')\">模型列表</button>";
  }
  h += '</div>';

  // 冲突警告
  var warns = [];
  if (self && self.warnings && self.warnings.length) warns = warns.concat(self.warnings);
  if (evidence && evidence.warnings && evidence.warnings.length) warns = warns.concat(evidence.warnings);
  if (out && out.realLimitTokens > 0 && wlOutK > 0) {
    var measK = Math.round(out.realLimitTokens/1024);
    if (measK < wlOutK * 0.6) warns.push('\u5B9E\u6D4B\u8F93\u51FA ' + measK + 'K \u8FDC\u4F4E\u4E8E\u767D\u540D\u5355 ' + wlOutK + 'K\u00B7\u7591\u4EE3\u7406\u7F29\u6C34');
  }
  if (warns.length) {
    h += '<div style="margin-top:0.5rem;padding:0.4rem;background:rgba(192,64,48,0.1);border-left:3px solid var(--vermillion-400);border-radius:3px;font-size:0.72rem;color:var(--vermillion-400);">';
    h += '\u26A0 \u7591\u4F2A\u6216\u7F29\u6C34\u8B66\u544A\uFF1A';
    warns.forEach(function(w){ h += '<div style="padding-left:0.6rem;">\u00B7 ' + escHtml(w) + '</div>'; });
    h += '</div>';
  }

  // 当前生效值·按 tier 读
  var manualCtx = cfg['contextSizeK' + _sfx] || 0;
  var manualOut = cfg['maxOutputTokens' + _sfx] || 0;
  var effCtxK = (typeof getModelContextSizeK === 'function') ? getModelContextSizeK(isSec ? 'secondary' : 'primary') : (manualCtx || detCtx || wlCtxK || 256);
  var effCtxSource = manualCtx ? '手动覆写' : (detCtx ? layer : (wlCtxK ? '白名单参考' : '未测定·预算回退'));
  var effOutTok = manualOut || measOut || detOut || (wlOutK * 1024) || 0;
  h += '<div style="margin-top:0.5rem;padding:0.4rem;background:rgba(107,176,124,0.08);border-left:3px solid var(--celadon-400);border-radius:3px;font-size:0.72rem;">';
  h += '\u2713 \u5F53\u524D\u751F\u6548\uFF1A\u4E0A\u4E0B\u6587 <b>' + effCtxK + 'K</b> <span style=\"color:var(--txt-d);\">(' + escHtml(effCtxSource) + ')</span>\u00B7\u8F93\u51FA\u4E0A\u9650 <b>' + (effOutTok ? effOutTok+' tokens' : '\u6A21\u578B\u81EA\u7531') + '</b>';
  if (manualCtx || manualOut) h += ' <span style="color:var(--gold);">(\u624B\u52A8\u8986\u5199)</span>';
  h += '</div>';
  h += '<div style="margin-top:0.35rem;color:var(--txt-d);font-size:0.71rem;">能力判断优先级：手动覆写 ＞ 实测输出/API探测 ＞ 白名单 ＞ 自报。自报不直接决定生效值。</div>';
  h += '</div>';
  return h;
}

function _refreshBothProbePanels() {
  var el = _$('s-model-probe-body');
  if (!el) return;
  el.innerHTML = _renderModelProbePanel('primary') + '<div style="margin-top:0.4rem;"></div>' + _renderModelProbePanel('secondary');
}

function _tierHasKey(tier) {
  if (tier === 'secondary') return !!(P.ai && P.ai.secondary && P.ai.secondary.key);
  return !!(P.ai && P.ai.key);
}

async function _probeRunContext(tier) {
  tier = tier || 'primary';
  if (!_tierHasKey(tier)) { toast('\u8BF7\u5148\u914D\u7F6E' + (tier==='secondary'?'\u6B21\u8981':'\u4E3B') + ' API'); return; }
  toast('\u6B63\u5728\u63A2\u6D4B\u4E0A\u4E0B\u6587\u00B7' + (tier==='secondary'?'\u6B21 API':'\u4E3B API') + '\u2026');
  try {
    if (typeof detectModelContextSize !== 'function') { toast('\u63A2\u6D4B\u51FD\u6570\u672A\u52A0\u8F7D'); return; }
    await detectModelContextSize({ force: true, tier: tier, onProgress: function(msg){ if (typeof showLoading === 'function') showLoading(msg, 50); } });
    if (typeof hideLoading === 'function') hideLoading();
    if (typeof saveP === 'function') saveP({ light: true });
    toast('\u2705 \u4E0A\u4E0B\u6587\u63A2\u6D4B\u5B8C\u6210');
    _refreshBothProbePanels();
  } catch(e) { if (typeof hideLoading === 'function') hideLoading(); var _eh1 = (typeof _tmAiErrHuman === 'function') ? _tmAiErrHuman(e) : null; toast('\u63A2\u6D4B\u5931\u8D25\uFF1A' + (_eh1 || e.message || e)); }
}

async function _probeRunOutput(tier) {
  tier = tier || 'primary';
  if (!_tierHasKey(tier)) { toast('\u8BF7\u5148\u914D\u7F6E ' + (tier==='secondary'?'\u6B21\u8981':'\u4E3B') + ' API'); return; }
  if (!confirm('\u5B9E\u6D4B\u8F93\u51FA\u4E0A\u9650\u4F1A\u8017 1-3 \u6B21\u957F\u7BC7\u8C03\u7528\u00B7\u7EE7\u7EED\uFF1F')) return;
  toast('\u6B63\u5728\u5B9E\u6D4B\u8F93\u51FA\u4E0A\u9650\u2026');
  try {
    if (typeof detectModelOutputLimit !== 'function') { toast('\u63A2\u6D4B\u51FD\u6570\u672A\u52A0\u8F7D'); return; }
    if (typeof showLoading === 'function') showLoading('\u5B9E\u6D4B\u8F93\u51FA\u4E2D\u2026', 20);
    await detectModelOutputLimit({ tier: tier, onProgress: function(msg){ if (typeof showLoading === 'function') showLoading(msg, 50); } });
    if (typeof hideLoading === 'function') hideLoading();
    if (typeof saveP === 'function') saveP({ light: true });
    toast('\u2705 \u8F93\u51FA\u4E0A\u9650\u5B9E\u6D4B\u5B8C\u6210');
    _refreshBothProbePanels();
  } catch(e) { if (typeof hideLoading === 'function') hideLoading(); var _eh2 = (typeof _tmAiErrHuman === 'function') ? _tmAiErrHuman(e) : null; toast('\u5B9E\u6D4B\u5931\u8D25\uFF1A' + (_eh2 || e.message || e)); }
}

async function _probeRunEvidence(tier) {
  tier = tier || 'primary';
  if (!_tierHasKey(tier)) { toast('请先配置 ' + (tier==='secondary'?'次要':'主') + ' API'); return; }
  if (!confirm('证据校验会发起 9 次（原 6 项 + 3 项记忆能力）小型调用：基础JSON、天命结构小样、坏JSON修复、长上下文、时政记/实录、持续输出。继续？')) return;
  toast('正在进行模型证据校验…');
  try {
    if (typeof probeModelEvidenceAudit !== 'function') { toast('证据校验函数未加载'); return; }
    if (typeof showLoading === 'function') showLoading('模型证据校验中…', 25);
    var r = await probeModelEvidenceAudit({ tier: tier, onProgress: function(msg){ if (typeof showLoading === 'function') showLoading(msg, 55); } });
    if (typeof hideLoading === 'function') hideLoading();
    if (typeof saveP === 'function') saveP({ light: true });
    toast((r && r.score >= 90) ? ('✅ 证据校验通过·' + r.score + '/100') : ('⚠ 证据校验完成·' + ((r && r.score) || 0) + '/100'));
    _refreshBothProbePanels();
  } catch(e) {
    if (typeof hideLoading === 'function') hideLoading();
    toast('证据校验失败：' + (e.message || e));
  }
}

async function _probeRunSelfReport(tier) {
  tier = tier || 'primary';
  if (!_tierHasKey(tier)) { toast('\u8BF7\u5148\u914D\u7F6E ' + (tier==='secondary'?'\u6B21\u8981':'\u4E3B') + ' API'); return; }
  toast('\u6B63\u5728\u8BE2\u95EE\u6A21\u578B\u81EA\u62A5\u2026');
  try {
    if (typeof probeModelSelfReport !== 'function') { toast('\u63A2\u6D4B\u51FD\u6570\u672A\u52A0\u8F7D'); return; }
    if (typeof showLoading === 'function') showLoading('\u6A21\u578B\u81EA\u62A5\u4E2D\u2026', 30);
    var r = await probeModelSelfReport({ tier: tier, onProgress: function(msg){ if (typeof showLoading === 'function') showLoading(msg, 50); } });
    if (typeof hideLoading === 'function') hideLoading();
    if (typeof saveP === 'function') saveP({ light: true });
    var warnCt = (r && r.warnings && r.warnings.length) || 0;
    toast(warnCt ? ('\u26A0 \u5B8C\u6210\u00B7 ' + warnCt + ' \u6761\u7591\u4F2A\u8B66\u544A') : '\u2705 \u81EA\u62A5\u6821\u9A8C\u5B8C\u6210');
    _refreshBothProbePanels();
  } catch(e) { if (typeof hideLoading === 'function') hideLoading(); toast('\u81EA\u62A5\u5931\u8D25\uFF1A' + (e.message||e)); }
}

// 新·列出 API 可用模型·弹窗展示
async function _showAvailableModels(tier) {
  tier = tier || 'primary';
  if (!_tierHasKey(tier)) { toast('\u8BF7\u5148\u914D\u7F6E ' + (tier==='secondary'?'\u6B21':'\u4E3B') + ' API'); return; }
  if (typeof listAvailableModels !== 'function') { toast('\u5217\u6A21\u578B\u51FD\u6570\u672A\u52A0\u8F7D'); return; }
  if (typeof showLoading === 'function') showLoading('\u6B63\u5728\u62C9\u53D6\u6A21\u578B\u5217\u8868\u2026', 30);
  try {
    var models = await listAvailableModels({ tier: tier });
    if (typeof hideLoading === 'function') hideLoading();
    if (!models || !models.length) { toast('\u672A\u80FD\u83B7\u53D6\u6A21\u578B\u5217\u8868'); return; }
    // 弹窗展示
    var html = '<div class="modal-bg show" id="_modelListModal" onclick="if(event.target===this)this.remove()" style="z-index:9999;">';
    html += '<div class="modal-box" style="max-width:780px;max-height:80vh;overflow-y:auto;background:var(--color-surface);border:1px solid var(--gold-500);border-radius:var(--radius-lg);padding:1.5rem;">';
    html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.8rem;">';
    html += '<div style="font-size:1rem;font-weight:700;color:var(--gold);">' + (tier==='secondary'?'\u6B21':'\u4E3B') + ' API \u53EF\u7528\u6A21\u578B\uFF08\u5171 ' + models.length + ' \u4E2A\uFF09</div>';
    html += '<button class="bt bs bsm" onclick="document.getElementById(\'_modelListModal\').remove()">\u2715</button></div>';
    html += '<div style="font-size:0.7rem;color:var(--ink-300);margin-bottom:0.5rem;">\u2605 \u6807\u7B7E=\u5728\u767D\u540D\u5355\u00B7\u5DF2\u77E5\u80FD\u529B\uFF1B\u70B9\u51FB\u6A21\u578B ID \u5373\u53EF\u586B\u5165</div>';
    html += '<table style="width:100%;font-size:0.76rem;border-collapse:collapse;">';
    html += '<tr style="color:var(--txt-d);border-bottom:1px solid var(--bdr);"><td>\u6A21\u578B ID</td><td style="text-align:right;">\u4E0A\u4E0B\u6587</td><td style="text-align:right;">\u8F93\u51FA</td><td style="text-align:right;">\u64CD\u4F5C</td></tr>';
    models.forEach(function(m){
      var star = m.matched ? '<span style="color:var(--gold);">\u2605</span> ' : '';
      html += '<tr style="border-bottom:1px solid rgba(107,93,79,0.1);">';
      html += '<td style="padding:4px 0;"><code style="color:' + (m.matched?'var(--gold)':'var(--txt-s)') + ';">' + star + escHtml(m.id) + '</code>';
      if (m.ownedBy) html += '<span style="color:var(--ink-300);font-size:0.7rem;"> · ' + escHtml(m.ownedBy) + '</span>';
      html += '</td>';
      html += '<td style="text-align:right;padding:4px 0;">' + (m.contextK ? m.contextK+'K' : '-') + '</td>';
      html += '<td style="text-align:right;padding:4px 0;">' + (m.outputK ? m.outputK+'K' : '-') + '</td>';
      html += '<td style="text-align:right;padding:4px 0;">';
      var inputId = tier==='secondary' ? 's-sec-model' : 's-model';
      html += '<button class="bt bs bsm" onclick="var i=document.getElementById(\'' + inputId + '\');if(i){i.value=' + JSON.stringify(m.id).replace(/"/g,'&quot;') + ';toast(\'\u5DF2\u586B\u5165\u00B7\u8BF7\u70B9\u4FDD\u5B58\');}">\u9009\u6B64</button>';
      html += '</td></tr>';
    });
    html += '</table></div></div>';
    document.body.insertAdjacentHTML('beforeend', html);
  } catch(e) {
    if (typeof hideLoading === 'function') hideLoading();
    toast('\u83B7\u53D6\u6A21\u578B\u5217\u8868\u5931\u8D25\uFF1A' + (e.message||e));
  }
}

// M3·保存次要 API 配置
function _saveSecondaryAPI() {
  if(typeof _sDeviceSettingsReady==='function'&&!_sDeviceSettingsReady())return false;
  var sk = (_$('s-sec-key')||{}).value || '';
  var su = (_$('s-sec-url')||{}).value || '';
  var sm = (_$('s-sec-model')||{}).value || '';
  if (sk || su || sm) {
    if (!P.ai) P.ai = {};
    P.ai.secondary = { key: sk.trim(), url: su.trim(), model: sm.trim() };
  } else {
    if (P.ai) delete P.ai.secondary;
  }
  try { (globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).setItem('tm_api', JSON.stringify(P.ai)); if((globalThis.TM?.RefereeRehearsalStorage?.scopedStorage?.()||globalThis.localStorage).getItem('tm_api')!==JSON.stringify(P.ai))throw new Error('readback'); } catch(_) {toast('API 配置未保存，请检查本机存储');return false;}
  if (typeof saveP === 'function') saveP({ light: true });
  if (sk && su) toast('\u2705 \u6B21\u8981 API \u5DF2\u4FDD\u5B58\u00B7\u95EE\u5BF9/\u671D\u8BAE\u5C06\u8D70\u6B64\u914D\u7F6E');
  else toast('\u2705 \u5DF2\u6E05\u7A7A\u6B21\u8981 API\u00B7\u6240\u6709\u8C03\u7528\u56DE\u9000\u4E3B API');
  // 重新打开设置以刷新状态徽标和探测面板
  try { closeSettings(); openSettings(); } catch(_){}
}

// 次 API 启用开关·切换时即时生效
function _toggleSecondaryEnabled(on) {
  if (!P.conf) P.conf = {};
  P.conf.secondaryEnabled = !!on;
  if (typeof saveP === 'function') saveP({ light: true });
  toast(on ? '\u2705 \u5DF2\u542F\u7528\u6B21 API\u00B7\u95EE\u5BF9/\u671D\u8BAE\u5C06\u8D70\u6B64\u8DEF' : '\u2705 \u5DF2\u5173\u95ED\u6B21 API\u00B7\u6240\u6709\u8C03\u7528\u56DE\u9000\u4E3B API');
  // 刷新设置面板以更新徽标
  try { closeSettings(); openSettings(); } catch(_){}
}
// P15: 通用 P.conf 字段开关·切换 boolean 值并保存
function _togglePConf(confKey, on) {
  if (["factionLivingWorldDefault","agentLiveWorldEnabled","factionAgentEnabled","factionGoalStackEnabled","revoltEntityEnabled","useTinyiV3","deterministicCasualties","partyClassLlmEnabled","npcAiPrecision"].indexOf(confKey) >= 0) return false; // 旧调用不能关闭已转正的玩法。
  if (!P.conf) P.conf = {};
  P.conf[confKey] = !!on;
  if (typeof saveP === 'function') saveP({ light: true });
  // 个体活世界组件切换后·即时同步「活世界演绎·总纲」勾选态(幂等·仅读状态设 checkbox·不递归)
  if (confKey === 'borderInvasionEnabled' || confKey === 'worldReactorBattleEnabled') {
    try { if (typeof _tmSyncLivingWorldMaster === 'function') _tmSyncLivingWorldMaster(); } catch (_e) {}
  }
  var labels = {
    mattersLedgerEnabled: { on: '已启用事的容器·过回合时只读整理案单，不改世界', off: '已关闭事的容器' },
    refereeModeEnabled: { on: '已开启新裁判推演模式（多轮工具核办＋独立成史）', off: '已关闭新裁判推演模式，恢复默认推演' },
    personUnifiedEnabled: { on: '已启用人物统一底子·各场合扮演人物读同一份性情与口吻', off: '已关闭人物统一底子·各场合照旧' },
    recallGateEnabled: { on: '已启用召回节流·常规回合跳过 SC_RECALL 节省 API', off: '已关闭召回节流·每回合都全跑 5 源召回' },
    consolidationEnabled: { on: '已启用后台记忆固化', off: '已关闭后台记忆固化·sc_consolidate 不再调用' },
    memorySynthesisEnabled: { on: '已启用后台记忆固化/综合', off: '已关闭后台记忆固化·记忆连贯性减低' },
    semanticRecallAutoload: { on: '已启用语义检索自动加载', off: '已关闭语义检索自动加载·SC_RECALL 第 5 源失效' },
    agentUpgradesEnabled: { on: '已启用全部 agent 升级（实验）·6 项 AI agent 化全开', off: '已关闭全部 agent 升级·各 agent 回落写死路径（单独开关仍生效）' },
    eventUnificationEnabled: { on: '已启用事件系统统一（S1 骨架·当前无可见效果·仅验证不破坏现状）', off: '已关闭事件系统统一·事件总线 drain 不跑' },
    officeActivationEnabled: { on: '已启用官制活化·职权、履职、权限、改制、章程、旧衙迁移与按需细查', off: '已关闭官制活化总闸·各项独立设置仍生效' },
    agentAdaptiveDeepen: { on: '已启用自适应深化·收尾只深化本回合有动静的维度（省调用·去填充·地板维度始终深化）', off: '已关闭自适应深化·每维度都深化（深度纯粹优先·更耗调用）' },
    talentCohortEnabled: { on: '已启用人才范式渗透（实验）·新式学校→多瓶颈漏斗→渐渗+双向阻力·兴造弹窗见「人才与风气」', off: '已关闭人才范式渗透·学校不再注入人才引擎（零回归）' },
    worldReactorBattleEnabled: { on: '已启用兵败牵动天下·战败方确定性折损实力', off: '已关闭·战败只走 AI 裁量·不自动折损实力' },
    partyInferenceEnabled: { on: '已启用党争演绎·党派自主行动(立身份·联名/清议/杯葛/结盟/倒阁/煽动阶层交 AI 演绎)', off: '已关闭·党派退回纯数值信号(内部动态照旧演化·不再逐回合自主行动)' },
    borderInvasionEnabled: { on: '已启用边患真入侵·持续高压时敌对势力真出兵', off: '已关闭·边患仅停留在数值与文案' },
    populationBottomUpEnabled: { on: '已启用人口自下而上·按叶级政区分别核算', off: '已关闭·走全局粗粒度人口增长' },
    cognitionFeedbackEnabled: { on: '已启用认知反馈·知遇/贬谪落到忠诚数值', off: '已关闭·忠诚不因升降迁谪自动漂移' },
    useNewKejuScandal: { on: '已启用科场弊案·科举可能爆舞弊/科场案', off: '已关闭科场弊案链' },
    revoltRejectionEscalation: { on: '已启用义军拒抚真备战·拒抚后须经真镇压才能消亡', off: '已关闭·回到旧行为（拒抚无后续·义军可能静默消散）' },
    rigidHistEventsOff: { on: '已关闭注定史实事件·演义模式下史实人物的注定命运（如史实死亡）不再自动触发', off: '已恢复注定史实事件·演义模式下史实注定命运照常触发（轻度/严格史实模式一向照旧）' },
    circuitGovernorEffects: { on: '已启用省道长官履职：各道主官之效只作用本道，离驻地越远越弱', off: '已关闭省道长官履职：不计长官之效' },
    mapClickFollowTier: { on: '舆图左键随层级：天下开谱牒、省道开通志、府州开方志', off: '舆图左键一律开方志' }
  };
  var l = labels[confKey] || { on: '已启用 ' + confKey, off: '已关闭 ' + confKey };
  if (typeof toast === 'function') toast('✅ ' + (on ? l.on : l.off));
}

// 活世界演绎·总纲(2026-07-22)：一键设/清四组件·个体开关仍独立可调(下方细粒度保留)。
//   revolt/border/worldReactor 走 P.conf(随游戏设置)；势力活世界走既有存档级唯一写口(pill 同口·尊重御驾亲征式语义)。
function _tmToggleLivingWorldMaster(on) {
  on = !!on;
  if (!P.conf) P.conf = {};   // arch-ok: 设置面板 setter 惯例初始化(同 _setAiSubcallConcurrency)
  P.conf.borderInvasionEnabled = on;      // arch-ok: 同上
  P.conf.worldReactorBattleEnabled = on;  // arch-ok: 同上
  try {
    if (typeof _tmSetFactionLivingWorld === 'function') _tmSetFactionLivingWorld(on);
    else if (typeof window !== 'undefined' && typeof window._tmSetFactionLivingWorld === 'function') window._tmSetFactionLivingWorld(on);
  } catch (_e) {}
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast(on
    ? '✅ 活世界演绎·总纲已开启（边患真入侵 / 兵败牵动天下）'
    : '✅ 活世界演绎·总纲已关闭（仅关闭边患真入侵 / 兵败牵动天下）');
  try { closeSettings(); openSettings(); } catch (_) {}
}
if (typeof window !== 'undefined') { try { window._tmToggleLivingWorldMaster = _tmToggleLivingWorldMaster; } catch (_e) {} }

// 个体开关(或势力活世界 setter)变动后·同步「活世界演绎·总纲」勾选态(四项全开才勾)·幂等 DOM 赋值·只读状态不写值故不触发任何 setter(无递归风暴)。
function _tmSyncLivingWorldMaster() {
  try {
    if (typeof document === 'undefined' || !document.getElementById) return;
    var el = document.getElementById('s-livingworld-master');
    if (!el) return;
    var c = (typeof P !== 'undefined' && P && P.conf) ? P.conf : {};
    var re = true;
    var bi = !(c.borderInvasionEnabled === false);
    var wr = !(c.worldReactorBattleEnabled === false);
    var flw = true;
    el.checked = !!(re && bi && wr && flw);
  } catch (_e) {}
}
if (typeof window !== 'undefined') { try { window._tmSyncLivingWorldMaster = _tmSyncLivingWorldMaster; } catch (_e) {} }

// 记忆深度(agent 长记忆窗口·回合·按模型能力)·近 N 回合喂细·更早压缩为脉络(仍可调取)·#4+#5
function _setAgentMemoryDepth(v) {
  if (!P.conf) P.conf = {};
  var n = Math.max(2, Math.min(parseInt(v, 10) || 6, 40));
  P.conf.agentMemoryDepth = n;
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast('✅ 记忆深度设为 ' + n + ' 回合(近 ' + n + ' 回合喂细·更早自动压缩为脉络·agent 仍可主动查全)');
}

// 工作上下文窗口(agent 多轮推演保留最近 N 轮工具明细全文·更早折叠为一行摘要·省 token·刀2)·仅 Agent 模式生效
function _setAgentTranscriptRounds(v) {
  if (!P.conf) P.conf = {};
  var n = Math.max(1, Math.min(parseInt(v, 10) || 2, 6));
  P.conf.agentTranscriptRecentRounds = n;
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast('✅ 工作上下文窗口设为最近 ' + n + ' 轮(更早折叠为摘要·省 token)');
}

// 速度批二·AI 子调用并发档位(过回合批内并发数)·0=跟随平台默认(桌面3·安卓1)·安卓玩家自选 2-4 可大幅提速
function _setAiSubcallConcurrency(v) {
  if (!P.conf) P.conf = {}; // arch-ok 设置面板 setter 惯例初始化·同 _setAgentMemoryDepth
  var n = parseInt(v, 10) || 0;
  if (n < 0) n = 0;
  if (n > 4) n = 4;
  P.conf.aiSubcallConcurrency = n; // arch-ok 玩家设置项写入·钳位 0-4·同档既有 setter 范式
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast(n === 0
    ? '✅ 回合并发已设为跟随平台默认(桌面3·安卓1·最稳)'
    : '✅ 回合并发档位设为 ' + n + (n > 1 ? '(提速·安卓低内存机型若闪退请调回)' : '(串行·最省内存)'));
}

// 【S6·实验模式】总闸 + 模式选择(LLM / Agent·互斥)·切换即时生效·重渲设置面板
//   关=零回归;LLM 模式=对现回合管线的增量增强(原"实验玩法");Agent 模式=模式 b 平行引擎(替换管线)。
function _toggleExperimentalEnabled(on) {
  if (!P.conf) P.conf = {};
  P.conf.experimentalEnabled = !!on;
  if (!P.conf.experimentalMode) P.conf.experimentalMode = 'llm'; // 默认 LLM 模式
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast(on ? '✅ 已开启实验模式·请在下方选择 LLM / Agent 模式' : '✅ 已关闭实验模式·一切实验内容回落');
  try { closeSettings(); openSettings(); } catch (_) {}
}
function _setExperimentalMode(mode) {
  if (!P.conf) P.conf = {};
  P.conf.experimentalMode = (mode === 'agent') ? 'agent' : 'llm';
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') {
    toast(P.conf.experimentalMode === 'agent'
      ? '🤖 已切到 Agent 模式·回合推演由 AI agent 主动改世界(实验·替换 LLM 管线)'
      : '🧠 已切到 LLM 模式·对现管线的增量增强(②③①/朝堂/记忆管家…)');
  }
  try { closeSettings(); openSettings(); } catch (_) {}
}

// 裁判推演模式（推演两分·M3，缺省关）与上限设置
function _toggleRefereeModeEnabled(on) {
  if (!P.conf) P.conf = {}; // arch-ok 设置面板 setter 初始化 P.conf
  P.conf.refereeModeEnabled = !!on; // arch-ok 玩家显式切换裁判推演模式
  if (P.ai && typeof P.ai === 'object' && Object.prototype.hasOwnProperty.call(P.ai, 'refereeModeEnabled')) {
    P.ai.refereeModeEnabled = !!on; // arch-ok 同步清理旧配置 P.ai.refereeModeEnabled 避免关闭失效
  }
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') {
    toast(P.conf.refereeModeEnabled
      ? '⚖️ 已开启裁判推演模式（多轮工具核办＋独立成史；关闭后即恢复默认推演）'
      : '✅ 已关闭裁判推演模式，恢复默认推演方式');
  }
}

function _setRefereeMeasureCap(v) {
  if (!P.conf) P.conf = {}; // arch-ok 设置面板 setter 初始化 P.conf
  var n = Math.max(1, Math.min(parseInt(v, 10) || 100, 500));
  P.conf.refereeMeasureCap = n; // arch-ok 玩家配置自定义记量上限
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast('✅ 裁判自定义记量上限设为 ' + n + ' 条');
}

// 一次裁判推演的上限：调用（次）、用字（万）、时长（分钟）；零为不限（默认）
function _setRefereeLimit(key, v) {
  if (['refereeCallCap', 'refereeTokenCap', 'refereeMinuteCap'].indexOf(key) < 0) return;
  if (!P.conf) P.conf = {}; // arch-ok 设置面板 setter 初始化 P.conf
  var n = Math.max(0, Math.min(parseInt(v, 10) || 0, 99999));
  P.conf[key] = n; // arch-ok 玩家配置裁判推演上限
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast(n ? '✅ 裁判推演上限设为 ' + n + (key === 'refereeCallCap' ? ' 次' : key === 'refereeTokenCap' ? ' 万字' : ' 分钟') : '✅ 裁判推演这一项不设上限');
}

function _setRefereeInsightCap(v) {
  if (!P.conf) P.conf = {}; // arch-ok 设置面板 setter 初始化 P.conf
  var n = Math.max(1, Math.min(parseInt(v, 10) || 200, 1000));
  P.conf.refereeInsightCap = n; // arch-ok 玩家配置裁判心得上限
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast('✅ 裁判本局心得上限设为 ' + n + ' 条');
  try {
    var box = typeof document !== 'undefined' && document.getElementById && document.getElementById('s-referee-insights-box');
    if (box) {
      box.innerHTML = _renderRefereeInsightsHtml();
      _bindRefereeInsightsEvents(box);
    }
  } catch (_eRefresh) { /* 无设置面板 DOM 时跳过刷新 */ }
}

function _escRefereeAttr(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function _renderRefereeInsightsHtml() {
  var gm = (typeof GM !== 'undefined' && GM) ? GM : null;
  var promptMod = (typeof TM !== 'undefined' && TM && TM.Referee && TM.Referee.Prompt) ? TM.Referee.Prompt : null;
  var list = promptMod && typeof promptMod.listInsights === 'function'
    ? promptMod.listInsights(gm)
    : (gm && Array.isArray(gm._refereeInsights) ? gm._refereeInsights.filter(function (x) { return x && x.name; }) : []);
  var cap = promptMod && typeof promptMod.insightCapOf === 'function'
    ? promptMod.insightCapOf(gm, typeof P !== 'undefined' ? P : null)
    : Math.max(1, Math.min(parseInt((typeof P !== 'undefined' && P && P.conf && P.conf.refereeInsightCap), 10) || 200, 1000));
  var esc = _escRefereeAttr;
  var head = '<div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;margin-bottom:0.3rem;">' +
    '<span style="font-size:var(--text-xs);color:var(--gold-d);">本局裁判心得（' + list.length + ' / ' + cap + ' 条）</span>' +
    (list.length ? '<button type="button" class="bt bs bsm" id="s-referee-insights-clear" data-referee-insight-action="clear">清空全部</button>' : '') +
    '</div>';
  if (!list.length) {
    return head + '<div style="font-size:var(--text-xs);color:var(--txt-d);line-height:1.5;">本局尚无裁判心得；开启新裁判推演模式后，裁判沉淀的裁决门道会列在此处，可随时单条删除或清空。</div>';
  }
  var rows = list.map(function (ins) {
    var key = String(ins.id || ins.name || '');
    var turnTag = ins.updatedTurn != null ? ('第' + ins.updatedTurn + '回合') : (ins.turn != null ? ('第' + ins.turn + '回合') : '');
    var bodyPreview = String(ins.body || '').slice(0, 90) + (String(ins.body || '').length > 90 ? '…' : '');
    return '<div data-referee-insight-id="' + esc(key) + '" style="display:flex;align-items:flex-start;justify-content:space-between;gap:0.5rem;padding:0.35rem 0;border-top:1px dotted var(--bdr);">' +
      '<div style="flex:1;min-width:0;">' +
        '<div style="font-size:var(--text-sm);color:var(--gold);font-weight:600;">' + esc(ins.name || key) +
          (turnTag ? ' <span style="font-size:var(--text-xs);color:var(--txt-d);font-weight:400;">· ' + esc(turnTag) + '</span>' : '') +
        '</div>' +
        (ins.when ? '<div style="font-size:var(--text-xs);color:var(--txt-d);">适用：' + esc(ins.when) + '</div>' : '') +
        (bodyPreview ? '<div style="font-size:var(--text-xs);color:var(--txt-d);opacity:0.9;margin-top:0.1rem;">' + esc(bodyPreview) + '</div>' : '') +
      '</div>' +
      '<button type="button" class="bt bs bsm" data-referee-insight-action="delete" data-delete-referee-insight="' + esc(key) + '" style="flex-shrink:0;">删除</button>' +
    '</div>';
  }).join('');
  return head + '<div style="max-height:12rem;overflow:auto;">' + rows + '</div>';
}

function _bindRefereeInsightsEvents(targetBox) {
  var box = targetBox || (typeof document !== 'undefined' && document.getElementById ? document.getElementById('s-referee-insights-box') : null);
  if (!box || box._refereeInsightsBound || typeof box.addEventListener !== 'function') return;
  box._refereeInsightsBound = true;
  box.addEventListener('click', function (ev) {
    var el = ev && ev.target;
    while (el && el !== box && !(typeof el.getAttribute === 'function' && el.getAttribute('data-referee-insight-action'))) {
      el = el.parentNode;
    }
    if (!el || el === box || typeof el.getAttribute !== 'function') return;
    var action = el.getAttribute('data-referee-insight-action');
    if (action === 'clear') {
      _clearRefereeInsights();
    } else if (action === 'delete') {
      _deleteRefereeInsight(el.getAttribute('data-delete-referee-insight') || '');
    }
  });
}

function _deleteRefereeInsight(idOrName) {
  var gm = (typeof GM !== 'undefined' && GM) ? GM : null;
  var promptMod = (typeof TM !== 'undefined' && TM && TM.Referee && TM.Referee.Prompt) ? TM.Referee.Prompt : null;
  var res = promptMod && typeof promptMod.removeInsight === 'function'
    ? promptMod.removeInsight(gm, idOrName)
    : { ok: false, reason: '裁判心得模块未加载' };
  if (res && res.ok && typeof _tmPersistRefereeInsightsUpdate === 'function') {
    _tmPersistRefereeInsightsUpdate(gm, 'referee-insights-delete');
  }
  if (typeof toast === 'function') {
    toast(res && res.ok ? ('✅ 已删除该条裁判心得（余 ' + res.remaining + ' 条）') : ('⚠️ ' + ((res && res.reason) || '删除失败')));
  }
  try {
    var box = typeof document !== 'undefined' && document.getElementById && document.getElementById('s-referee-insights-box');
    if (box) {
      box.innerHTML = _renderRefereeInsightsHtml();
      _bindRefereeInsightsEvents(box);
    }
  } catch (_eBox) { /* 无设置面板 DOM 时跳过刷新 */ }
  return res;
}

function _clearRefereeInsights() {
  var gm = (typeof GM !== 'undefined' && GM) ? GM : null;
  var promptMod = (typeof TM !== 'undefined' && TM && TM.Referee && TM.Referee.Prompt) ? TM.Referee.Prompt : null;
  var removed = promptMod && typeof promptMod.clearInsights === 'function' ? promptMod.clearInsights(gm) : 0;
  if (removed > 0 && typeof _tmPersistRefereeInsightsUpdate === 'function') {
    _tmPersistRefereeInsightsUpdate(gm, 'referee-insights-clear');
  }
  if (typeof toast === 'function') toast('✅ 已清空本局裁判心得（共 ' + removed + ' 条）');
  try {
    var box = typeof document !== 'undefined' && document.getElementById && document.getElementById('s-referee-insights-box');
    if (box) {
      box.innerHTML = _renderRefereeInsightsHtml();
      _bindRefereeInsightsEvents(box);
    }
  } catch (_eClr) { /* 无设置面板 DOM 时跳过刷新 */ }
  return removed;
}
// 人物自己动（推演两分·演2，缺省关；裁判模式下、钟走着才跑）和各样产出的保底
function _setActorsEnabled(on) {
  if (!P.conf) P.conf = {}; // arch-ok 设置面板 setter 初始化 P.conf
  P.conf.actorsEnabled = !!on; // arch-ok 玩家显式切换「人物自己动」
  if (typeof saveP === 'function') saveP({ light: true });
  if (typeof toast === 'function') toast(P.conf.actorsEnabled ? '✅ 人物自己动：东西到了谁手里，那几天谁自己拿主意（要开着裁判推演模式）' : '✅ 已关闭人物自己动，人物照旧由推演统一安排');
}
function _setActorFloor(kind, v) {
  var known = TM.Actors ? TM.Actors.FLOORS : {};
  if (!Object.prototype.hasOwnProperty.call(known, kind)) return;
  if (!P.conf) P.conf = {}; // arch-ok 设置面板 setter 初始化 P.conf
  var next = TM.Actors.floors();
  next[kind] = Math.max(0, Math.min(parseInt(v, 10) || 0, 10));
  P.conf.actorFloors = next; // arch-ok 玩家配置人物产出的保底
  if (typeof saveP === 'function') saveP({ light: true });
}
function _renderActorSettingsHtml() {
  if (typeof TM === 'undefined' || !TM.Actors) return '';
  var floors = TM.Actors.floors();
  return '<label style="display:flex;align-items:flex-start;gap:0.5rem;padding:0.4rem 0;cursor:pointer;">' +
      '<input type="checkbox" id="s-actors-enabled" ' + (P.conf && P.conf.actorsEnabled === true ? 'checked ' : '') + 'onchange="_setActorsEnabled(this.checked)" style="margin-top:0.15rem;flex-shrink:0;">' +
      '<div style="flex:1;"><div style="font-size:var(--text-sm);color:var(--gold);font-weight:600;">人物自己动（默认关·实验）</div>' +
      '<div style="font-size:var(--text-xs);color:var(--txt-d);line-height:1.55;margin-top:0.15rem;">要开着裁判推演模式。信到了谁手里、差事派给了谁，那几天谁自己拿主意；每走三十日大约多调二十四次模型。</div></div></label>' +
    '<div style="display:flex;flex-wrap:wrap;gap:0.75rem;align-items:center;padding:0 0 0.4rem;border-bottom:1px dotted var(--bdr);font-size:var(--text-xs);color:var(--txt-d);">每三十日至少几样，设成零就只看事：' +
      Object.keys(floors).map(function (k) { return '<label style="display:inline-flex;align-items:center;gap:0.35rem;">' + k + ' <input type="number" data-actor-floor="' + k + '" min="0" max="10" value="' + floors[k] + '" onchange="_setActorFloor(\'' + k + '\',this.value)" style="width:3.6rem;"></label>'; }).join('') + '</div>';
}
if (typeof window !== 'undefined') {
  try {
    window._setActorsEnabled = _setActorsEnabled;
    window._setActorFloor = _setActorFloor;
    window._renderActorSettingsHtml = _renderActorSettingsHtml;
    window._renderRefereeInsightsHtml = _renderRefereeInsightsHtml;
    window._bindRefereeInsightsEvents = _bindRefereeInsightsEvents;
    window._deleteRefereeInsight = _deleteRefereeInsight;
    window._clearRefereeInsights = _clearRefereeInsights;
  } catch (_eExp) { /* 只读全局环境忽略导出 */ }
}


// 测试次 API 连接·发一条极短请求验证 key/url/model 可达
function _renderMemoryDiagnosticsButton() {
  return "<button class=\"bt bs bsm\" onclick=\"if(window.TM&&TM.ai&&TM.ai.openMemoryDiagnostics){TM.ai.openMemoryDiagnostics();}else if(typeof openMemoryDiagnostics==='function'){openMemoryDiagnostics();}else{toast('记忆诊断未加载');}\">记忆诊断</button>";
}

function _probeClearCache() {
  if (!confirm('\u6E05\u9664\u6240\u6709\u63A2\u6D4B\u7F13\u5B58\uFF1F\u4E0B\u6B21\u5C06\u91CD\u65B0\u63A2\u6D4B\u3002')) return;
  delete P.conf._detectedContextK;
  delete P.conf._detectedMaxOutput;
  delete P.conf._measuredMaxOutput;
  delete P.conf._ctxCacheKey;
  delete P.conf._ctxDetectLayer;
  delete P.conf._probeHistory;
  // 「清除所有」须连 _secondary 族一起清——漏掉曾令次API永读死缓存不重探(2026-07-04 审查定罪)
  delete P.conf._detectedContextK_secondary; // arch-ok 设置面板conf本职写·随后saveP
  delete P.conf._detectedMaxOutput_secondary; // arch-ok
  delete P.conf._measuredMaxOutput_secondary; // arch-ok
  delete P.conf._ctxCacheKey_secondary; // arch-ok
  delete P.conf._ctxDetectLayer_secondary; // arch-ok
  if (typeof saveP === 'function') saveP({ light: true });
  toast('\u5DF2\u6E05\u9664\u63A2\u6D4B\u7F13\u5B58');
  _refreshBothProbePanels();
}

// Compatibility no-op: desktop and native clients always use strict TLS.
function tmApplyInsecureTlsConfig() {
  try { if (P && P.conf) delete P.conf.insecureTlsRelay; } catch (e) {}
  return { enabled: false, hosts: [] };
}

