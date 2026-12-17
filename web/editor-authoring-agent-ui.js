// @ts-check
// ── 章节导航（grep 小节标题跳转，行号会漂）──
//   剧本 authoring agent 对话面板 UI（S4·暴露 TM_AuthoringAgentUI·仅浏览器）
//   自注入浮层：检测当前页属哪个编辑器（旧 editor.html / 新 scenario-editor-reset），注入启动按钮+面板
//   流程：输入需求 → getScenario → makeDraft → runAuthoringLoop（实时 transcript）
//         → computeDiff 预览 + finalValidation → 玩家「应用」走 adapter.commit / 「放弃」
//   依赖 editor-authoring-agent.js（TM.AuthoringAgent）
// ─────────────────────────────────────────────
/**
 * editor-authoring-agent-ui.js — 剧本 authoring agent 的对话面板 UI（S4）
 *
 * 自注入浮层：检测当前页面属于哪个剧本编辑器（旧 editor.html / 新 scenario-editor-reset），
 * 注入一个启动按钮 + 面板。流程：
 *   输入需求 → getScenario → makeDraft → runAuthoringLoop（实时 transcript）
 *           → computeDiff 预览 + finalValidation → 玩家「应用」走 adapter.commit / 「放弃」。
 *
 * 依赖 editor-authoring-agent.js（TM.AuthoringAgent）。仅浏览器加载。
 * 两个编辑器零布局耦合：浮层 + adapter，HTML 不需要预留容器。
 */
(function(global) {
  'use strict';
  if (typeof document === 'undefined') return;

  var AA = global.TM && global.TM.AuthoringAgent;
  var PANEL_ID = 'tm-aa-panel';
  /* 字体基址按脚本自身位置解析（须在顶层求值·injectStyles 运行时 currentScript 已是 null）：
     宿主页面可能在子目录（剧本工坊 preview/），页面相对 "assets/fonts/…" 会 404 → 面板字体一直在回退。
     editor.html 在根目录引用，脚本相对 == 页面相对，行为不变；无 src（内联）时回退旧相对路径。 */
  var FONT_BASE = (function () {
    try {
      var s = document.currentScript;
      var src = s && s.src ? String(s.src) : '';
      return src ? src.replace(/[^\/]*(?:[?#].*)?$/, '') : '';
    } catch (e) { return ''; }
  })();
  // ═══ 巨石拆分(20260706·第十八拆)：ui 共享单例 bucket + 图标/渲染两片跨闭包桥接 ═══
  //   装载序 icons→origin→render(契约见 lint-split-contracts)。ui 升格为 TM.__aaUiParts.ui 单例：
  //   origin 建之(canonical init)·render 读同一引用·354 处突变全域一致。
  var TM = global.TM = global.TM || {};
  var __aaU = TM.__aaUiParts = TM.__aaUiParts || {};   // dep-graph 可识别的 provide 形(TM.X=)·同 provider 簇 __aaParts
  var ui = (__aaU.ui = __aaU.ui || { adapter: null, draft: null, running: false, els: null, _checkpoints: [], _ckptSeq: 0 });
  // 发布 origin 助手给 render 片(其静态别名读取·函数声明已提升)
  __aaU.esc = esc; __aaU._md = _md; __aaU._mdLine = _mdLine; __aaU._streamThenLink = _streamThenLink;
  __aaU.rememberConvention = rememberConvention; __aaU._logScrollMaybe = _logScrollMaybe;
  __aaU.workSessionDecision = function (data) {
    _wsEvent('decision', { label: '已调整草稿采纳项', data: data });
    _wsSchedule();
  };
  // 反向 shim：icons 片(先装载)与 render 片(后装载)的成员·运行期经 bucket 委托(装载序无关)
  function _icon() { return __aaU._icon.apply(null, arguments); }
  function injectStyles() { return __aaU.injectStyles.apply(null, arguments); }
  function renderSummary() { return __aaU.renderSummary.apply(null, arguments); }
  function _removeLive() { return __aaU._removeLive.apply(null, arguments); }
  function appendText() { return __aaU.appendText.apply(null, arguments); }
  function appendLog() { return __aaU.appendLog.apply(null, arguments); }
  function renderDiff(diffs, uncertainties, rejected) {
    var ret = __aaU.renderDiff(diffs, uncertainties, rejected);
    if (ui.draft && ui._reply && ui._workSession && !ui._wsRestoring)
      _wsEvent('draft-diff', { diffs: diffs || [], uncertainties: uncertainties || [] });
    return ret;
  }
  function renderValidation() { return __aaU.renderValidation.apply(null, arguments); }
  function renderReview() { return __aaU.renderReview.apply(null, arguments); }
  function renderClarify() { return __aaU.renderClarify.apply(null, arguments); }
  function renderRemonstrance() { return __aaU.renderRemonstrance.apply(null, arguments); }
  function renderPlan() { return __aaU.renderPlan.apply(null, arguments); }
  function _supersedeDiff() { return __aaU.supersedeDiff.apply(null, arguments); }
  var MAX_CKPT = 15;   // 方向G · 检查点栈上限（session 内存态·满则淘汰最旧）

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function _clone(o) { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return o; } }   // 维度3 · 撤销快照
  function _captureOwner() {
    var adapter = ui.adapter;
    return { adapter: adapter, lease: adapter && adapter.captureLease ? adapter.captureLease() : null,
      scenario: adapter && adapter.getScenario ? adapter.getScenario() : null, fileKey: _fileKey(), label: _fileLabel() };
  }
  function _ownerCurrent(owner) {
    if (!owner || owner.adapter !== ui.adapter) return false;
    if (owner.adapter && owner.adapter.isLeaseCurrent) return owner.adapter.isLeaseCurrent(owner.lease);
    // 旧嵌入适配器只能证明同一对象，不允许以同名案卷作为跨加载身份。
    return !!owner.scenario && owner.adapter && owner.scenario === owner.adapter.getScenario();
  }
  function _ownerError() {
    var error = new Error('案卷已切换或重新载入，原国师草稿仍保留但未应用。请查看原结果，或新开对话处理当前案卷。');
    error.code = 'editor-document-changed';
    return error;
  }
  function _contextReady() {
    if (_WS) _wsDocumentChanged();
    if (unapprovedDeskRoute()) return false;
    if (ui._sessionSwitch) { setStatus('正在切换案卷，请等待载入完成'); return false; }
    if (ui._wsReadOnly) { setStatus('这是只读会话。请先新开对话，或打开它原来的案卷。'); return false; }
    if (ui._wsExpected && ui.draft && (!_wsMatches(ui._wsExpected) ||
        _wsRailHost() && ui._wsRestored && !_wsPermissionMatches(ui._workSession && ui._workSession.run,true))) {
      setStatus('案卷、正文或权限已在恢复后变化，原草稿不可直接续做或应用。'); return false;
    }
    var owner = ui._draftOwner || (ui.conversation && ui.conversation.length ? ui._conversationOwner : null);
    if (!owner || _ownerCurrent(owner)) return true;
    ui._attachmentCarry = null;
    ui._planAttachments = null;
    setStatus(_ownerError().message);
    return false;
  }
  // Composer telemetry is only for the currently owned conversation. Stored session lifetime totals are never read here.
  var _composerState = null;
  function _emptyComposerTelemetry() {
    return { requestId: null, sessionId: null, phase: 'idle',
      tps: { value: null, source: null }, cache: { hitTokens: null, promptTokens: null, rate: null },
      context: { usedTokens: null, limitTokens: AA && AA.defaultContextBudget || null, source: null } };
  }
  function getComposerTelemetry() {
    var state = _composerState;
    var valid = state && _ownerCurrent(state.owner);
    var snapshot = valid && !ui._sessionSwitch ? state.snapshot : _emptyComposerTelemetry();
    var bound = !ui._conversationOwner || _ownerCurrent(ui._conversationOwner);
    return { requestId: snapshot.requestId, sessionId: !ui._sessionSwitch && (!state || valid) && bound ? ui._sessId || null : null,
      phase: snapshot.phase, tps: Object.assign({}, snapshot.tps), cache: Object.assign({}, snapshot.cache),
      context: Object.assign({}, snapshot.context) };
  }
  function _notifyComposerTelemetry() {
    try {
      var now = getComposerTelemetry();
      _updateCtxRing(now.context.usedTokens, now.context.limitTokens, now.cache.rate);
    } catch (_) {} // A legacy indicator can fail independently of the workshop observer.
    try { document.dispatchEvent(new global.Event('tm-aa-composer-telemetry')); } catch (_) {}
  }
  function _retainedContext(conversation, limit) {
    var used = AA && AA.estimateRetainedConversation ? AA.estimateRetainedConversation(conversation) : null;
    return { usedTokens: used, limitTokens: limit, source: used === null ? null : 'estimated-thread' };
  }
  function _resetComposerTelemetry(owner, conversation) {
    _composerState = null;
    if (owner && _ownerCurrent(owner)) {
      var snapshot = _emptyComposerTelemetry();
      snapshot.context = _retainedContext(conversation, snapshot.context.limitTokens);
      _composerState = { owner: owner, snapshot: snapshot };
    }
    ui._lastRunMeta = null;
    _notifyComposerTelemetry();
  }
  function _startComposerTelemetry(owner) {
    var snapshot = _emptyComposerTelemetry();
    snapshot.phase = 'waiting';
    var state = { owner: owner, snapshot: snapshot };
    _composerState = state;
    _notifyComposerTelemetry();
    return state;
  }
  function _receiveComposerTelemetry(state, event) {
    if (!event || _composerState !== state || !_ownerCurrent(state.owner)) return;
    var s = state.snapshot;
    if (event.type === 'request') {
      s.requestId = event.requestId;
      s.phase = 'waiting';
      s.tps = { value: null, source: null };
      s.cache = { hitTokens: null, promptTokens: null, rate: null };
    } else if (event.type !== 'context') {
      if (!s.requestId || event.requestId !== s.requestId) return;
      if (event.type === 'output' && (s.phase === 'waiting' || s.phase === 'streaming')) {
        s.phase = 'streaming';
        s.tps = event.tps;
      } else if (event.type === 'response' && (s.phase === 'waiting' || s.phase === 'streaming')) {
        s.phase = 'between';
        s.tps = event.tps;
        s.cache = event.cache;
      } else if (event.type === 'request-error') {
        s.phase = 'between';
        s.tps = { value: null, source: null };
        s.cache = { hitTokens: null, promptTokens: null, rate: null };
      } else return;
    }
    if (event.context) s.context = event.context;
    _notifyComposerTelemetry();
  }
  function _settleComposerTelemetry(state) {
    if (_composerState !== state) return;
    var s = state.snapshot;
    // The request did not produce a validated response (e.g. stopping mid-stream): no final rate.
    if (s.phase === 'waiting' || s.phase === 'streaming') s.tps = { value: null, source: null };
    s.phase = 'settled';
    _notifyComposerTelemetry();
  }
  // Task cards are a read-only projection of the archive, not part of the provider context.
  function _wsTaskCards() { return _wsRailHost() && TM.AuthoringTaskCards; }
  function _wsTaskFor(a) {
    return a && a.run && a.taskViews && a.taskViews[a.run.taskOrigin] || null;
  }
  function _wsTaskChange(a, origin, event, defer, leaving) {
    var cards=_wsTaskCards();
    if (!cards || !origin || !a || !a.run || origin!==a.run.taskOrigin || ui._workSession!==a ||
        ui._wsRestoring || ui._wsReadOnly || (!leaving && _wsScope().key!==a.meta.fileKey)) return;
    var tasks=a.taskViews || (a.taskViews=Object.create(null));
    var previous=tasks[origin] || cards.create(origin,a.run.taskKind || 'todo');
    var next=cards.reduce(previous,event);
    if (!next || next===previous) return;
    if(event.type==='todo' && !next.phase) next=cards.reduce(next,{type:'phase',phase:'working'});
    tasks[origin]=next;
    _wsEvent('task-progress',{version:1,origin:origin,state:next},a);
    if (!leaving) {
      cards.paint(ui.els.log,next);
      if (ui.running && a.taskFollow!==false) _logScrollMaybe();
    }
    if (!defer) _wsSchedule(a);
  }
  function _wsTaskPhase(phase, reason, defer, a) {
    a=a||ui._workSession;
    if (!_wsTaskFor(a)) return;
    _wsTaskChange(a,a.run.taskOrigin,{type:'phase',phase:phase,reason:reason||''},defer);
  }
  function _wsTaskOutcome(data, error) {
    var why=data&&data.stopReason || '', finish=data&&data.completion && data.completion.status || '';
    if (error && (error.aborted || error.name==='AbortError') || why==='aborted' || finish==='cancelled')
      return ['interrupted','已停止，未执行的步骤没有计为完成。'];
    if (error) return ['failed','本轮执行未成功；详情见下面的会话回执。'];
    if (data && data.clarification) return ['question','等你答复后再继续。'];
    if (data && data.remonstrance) return ['question','等你定夺后再继续。'];
    if (why==='goalPlan' || data && data.plan) return ['goalPlan','计划已经列出，批准前不执行。'];
    if (why==='goalMissing') return ['goalMissing','已有步骤已结束，验收仍有缺项。'];
    if (why==='goalPaused') return ['goalPaused','进度停在上一个已完成步骤。'];
    if (why==='goalBlocked' || why==='blocked' || why==='partial' || why==='finishBlocked')
      return ['blocked','仍有未完成项；没有当作全部完成。'];
    if (data && data.finished) return ['completed','本轮执行结束；拟稿不等于写入案卷。'];
    return ['interrupted','本轮未完成，保留了已确认的步骤。'];
  }
  function _runOwned(method, draft, request, options) {
    ui._lastErr = null; ui._partialApplyConfirmed = false; // 旧恢复按钮/部分应用确认不能授权新一轮结果。
    var owner = ui._draftOwner, run = { owner: owner, draft: draft };
    ui._activeUiRun = run;
    ui._conversationOwner = owner;
    options = Object.assign({}, options);
    var staged = ui._scopeBriefDispatch && ui._deskBrief, resumed = ui._recovery;
    var scoped = staged || (resumed && resumed.draft===draft && resumed.method===method && resumed.workshopBrief);
    var scopedRun=null, bounded=null;
    if(scoped){
      bounded=scoped.mode==='orchestrate'?deskRoots(options.allowedCollections,scoped.roots):[];
      if(_loadPerm().mode!=='review'||ui.autonomy==='auto'||ui.planMode||
        (scoped.mode==='orchestrate' && (!bounded.length || method!=='runOrchestrated'))||
        (scoped.mode==='review' && !options.reviewOnly)){
        ui._activeUiRun=null;return Promise.reject(new Error('原委托需要原范围、模式和共审权限；未发送。'));
      }
      if(scoped.exactFields!=null && (!deskExact(scoped)||bounded.length!==scoped.roots.length)){
        ui._activeUiRun=null;return Promise.reject(new Error('校验交办的所选字段已无法核对，没有发送。'));
      }
      if(!deskManuscript(scoped,bounded)){
        ui._activeUiRun=null;return Promise.reject(new Error('本篇范围或正文已变化，未发送。'));
      }
      scopedRun={mode:scoped.mode,roots:bounded,context:scoped.context,binding:scoped.binding||null};
      if(scoped.exactFields!=null)scopedRun.exactFields=scoped.exactFields;
      if(scoped.manuscriptPath!=null)scopedRun.manuscriptPath=scoped.manuscriptPath;
    }
    if(staged) {ui._deskBrief=null;_refreshCtxChip();}
    // Preserve the user's control-mode metadata. The execution envelope below is narrower for this request only.
    var archive = _WS && (ui._workSession || _wsCreate(ui._lastRequest || request, '编辑'));
    var cards=_wsTaskCards(), recovery=ui._recovery, taskOrigin, taskKind, previousTask, messageId, inheritedTask;
    if (cards && archive) {
      var previousRun=archive.run;
      previousTask=_wsTaskFor(archive);
      messageId=archive.taskMessage;archive.taskMessage=null;
      inheritedTask = recovery && recovery.method === method && recovery.draft === draft ? recovery.taskOrigin : null;
      if (!inheritedTask && ui._wsUserKind==='plan-execute' && previousRun && previousRun.planOnly && archive.result && archive.result.plan)
        inheritedTask=previousRun.taskOrigin;
      if (inheritedTask && (!previousRun || previousRun.taskOrigin!==inheritedTask)) inheritedTask=null;
      if (previousTask && !inheritedTask && messageId && previousTask.origin!==messageId &&
          /^(review|goalPlan|goalMissing|question)$/.test(previousTask.phase))
        _wsTaskPhase('superseded','后续委托取代了本轮，不会把旧方案自动应用。',true,archive);
      taskOrigin=inheritedTask||messageId;
      taskKind=method==='runOrchestrated'?'orchestrate':inheritedTask && previousTask ? previousTask.kind : 'todo';
    }
    if (archive) {
      archive.phase = 'running'; archive.result = null; archive.checkpoint = null; archive.activeSideEffects = null;
      archive.context = Array.isArray(options.priorConversation) ? options.priorConversation : null;
      archive.run = { method: method, request: request,
        kind: ui._wsUserKind || (method === 'runOrchestrated' ? 'orchestrate' : method === 'runWithCritics' ? 'critics' : 'generate'),
        permission: _loadPerm(), collections: options.allowedCollections || null, budgeted: !!ui._workbenchTask,
        planOnly: !!options.planOnly, reviewOnly: !!options.reviewOnly, qaOnly: !!options.qaOnly, explainOnly: !!options.explainOnly };
      if (archive.run.kind === 'generate' && options.reviewOnly) archive.run.kind = 'review';
      if (options.qaOnly) archive.run.kind = 'qa';
      if (options.explainOnly) archive.run.kind = 'explain';
      if (scopedRun) archive.run.workshopBrief=scopedRun;
      if (taskOrigin) {
        archive.run.taskOrigin=taskOrigin;archive.run.taskKind=taskKind;archive.taskFollow=true;
      }
      ui._wsUserKind = null;
      _wsEvent('run-start', { kind: archive.run.kind, request: request, permission: archive.run.permission, attachments: options.attachments, images: options.images }, archive);
    }
    if (Array.isArray(options.attachments)) ui._attachmentCarry = options.attachments.slice();
    if(ui._workbenchTask){
      if(method!=='runAuthoringLoop')return Promise.reject(new Error('持久预算任务请使用标准国师执行；并行会审尚未接入这份调用预算'));
      options.workbenchTask=Object.assign({},ui._workbenchTask);options.noMemoryRecall=true;
      if(ui._workbenchCheckpoint){var savedCheckpoint=ui._workbenchCheckpoint;Object.keys(draft).forEach(function(k){delete draft[k];});Object.assign(draft,AA.makeDraft(savedCheckpoint.draft));options.initialTodos=savedCheckpoint.todos||[];if(Array.isArray(savedCheckpoint.conversation))options.priorConversation=savedCheckpoint.conversation;options.editorContext=(options.editorContext||'')+'；从已校验的持久检查点继续，已完成的操作不要重放。';ui._workbenchCheckpoint=null;}
    }
    if(options.workbenchTask)ui._budgetedRun=true;
    if (recovery && recovery.method === method && recovery.draft === draft) {
      if (!_recoveryReady(recovery)) { ui._activeUiRun = null; return Promise.reject(_recoveryError()); }
      options.resumeState = recovery.state;
    }
    if(scopedRun){
      options.allowDestructive=false;
      options.editorContext=scopedRun.context;
      options.noMemoryRecall=true;
      options.workshopBrief=scopedRun;
      if(bounded.length) options.allowedCollections=bounded;
    }
    function current() { return ui._activeUiRun === run && draft === ui.draft && _ownerCurrent(owner); }
    if (inheritedTask && _wsTaskFor(archive))
      _wsTaskPhase('working','按你的操作继续同一任务。',true,archive);
    var composer = _startComposerTelemetry(owner);
    options.onComposerTelemetry = function (event) { if (current()) _receiveComposerTelemetry(composer, event); };
    if (options.stream == null && _streamOn()) {   // S4 · 实时显示（设置·偏好可关）
      // 只管显示：案卷换了就不画，但不像下面那些回调去中断国师——中断时机留给真正的步骤回调
      options.stream = true; options.onDelta = function (ev) {
        if (!current()) return;
        if (archive && ev && (/^(text|reset|done|stream-off|tool|args)$/.test(ev.kind) || ev.kind === 'think' && _showThinking())) {
          _wsEvent('stream', ev, archive);
          // Group only concurrent deltas; each stream read schedules a write,
          // not a final/unload-dependent save. State is not cloned per token.
          if (!archive.deltaScheduled) {
            archive.deltaScheduled = true;
            Promise.resolve().then(function () { archive.deltaScheduled = false; if (archive.pending.length) _wsPersist(archive, false, false); });
          }
        }
        _onDelta(ev);
      };
    }
    if (options.stateNotes == null && ui._stateNotes && ui._stateNotes.length) {   // 撤销/恢复过国师的改动：下一句告诉它
      options.stateNotes = ui._stateNotes.slice(); ui._stateNotes = [];
    }
    if (!scopedRun && options.webAsk == null && _webOn()) {   // S7 · 读网页：每个网站先问玩家一次（设置·权限可关）
      options.webAsk = function (req) { return current() ? _webAsk(req) : Promise.resolve(false); };
    }
    if (archive) options.onWorkSessionBoundary = function (type, data) {
      if (!current()) return Promise.reject(_ownerError());
      if (type === 'checkpoint' || type === 'pipeline-checkpoint') {
        if ((method === 'runAuthoringLoop' || type === 'pipeline-checkpoint') && data && data.handle && !archive.run.budgeted && AA.exportWorkCheckpoint)
          archive.checkpoint = AA.exportWorkCheckpoint(data.handle, draft);
        if (data && data.todos) archive.todos = _clone(data.todos);
        if (data && data.context) archive.context = _clone(data.context);
        if (data && data.goal && ui._goal) Object.assign(ui._goal, data.goal);
        return _wsBoundary(archive, 'phase', { label: type === 'checkpoint' ? '轮次检查点' : '阶段检查点', data: data && data.goal || archive.todos }, true);
      }
      if (type === 'tool') {
        archive.todos = _clone(data.todos || []);
        archive.activeSideEffects = _clone(data.sideEffects || []);
        if (taskOrigin && data.name==='todoWrite' && data.result && data.result.ok===true && Array.isArray(data.todoView))
          _wsTaskChange(archive,taskOrigin,{type:'todo',items:data.todoView,scope:data.todoScope || 'turn'},true);
        var t = Object.assign({}, data); delete t.todos; delete t.sideEffects;delete t.todoView;delete t.todoScope;
        return _wsBoundary(archive, 'tool', t, false);
      }
      return _wsBoundary(archive, type, data, type === 'request');
    };
    ['onStep', 'onText', 'onSubtask', 'onCritique'].forEach(function(key) {
      var callback = options[key];
      if (typeof callback !== 'function') return;
      options[key] = function() {
        if (!current()) { if (ui._activeUiRun === run && AA.abort) AA.abort(); return; }
        var returned = callback.apply(null, arguments);
        if (archive && key === 'onText') _wsEvent('text', { text: arguments[0], iteration: arguments[1] }, archive);
        if (archive && (key === 'onSubtask' || key === 'onCritique')) {
          if (taskOrigin && key==='onSubtask') {
            var p=arguments[0]||{};
            if(p.phase==='decompose')_wsTaskChange(archive,taskOrigin,{type:'phase',phase:'decompose'},true);
            else if(p.phase==='plan')_wsTaskChange(archive,taskOrigin,{type:'plan',steps:p.steps,awaitingApproval:p.awaitingApproval===true},true);
            // Core uses the original request for a single-step fallback. Do not print a fictitious macro plan.
            else if(p.phase==='single')_wsTaskChange(archive,taskOrigin,{type:'phase',phase:p.awaitingApproval?'goalPlan':'working',reason:'未拆成多步；若有实际任务回执，会继续记在这里。'},true);
            else if(p.phase==='subtask')_wsTaskChange(archive,taskOrigin,{type:'start',index:p.index},true);
            else if(p.phase==='subtask-completed')_wsTaskChange(archive,taskOrigin,{type:'finish',index:p.index},true);
          }
          _wsEvent('phase', { label: key === 'onSubtask' ? '分解执行' : '会审阶段', data: arguments[0] }, archive);
          _wsSchedule(archive);
        }
        return returned;
      };
    });
    function settle(result, error) {
      var valid = current();
      if (ui._activeUiRun === run) ui._activeUiRun = null;
      if (!valid) {
        if (_composerState === composer) _resetComposerTelemetry();
        // 单个内存恢复材料，不挂到新案卷会话，不自动续跑/应用，不复制正文到日志。
        ui._staleResult = { owner: owner, result: result || (error && error.partial) || null, draft: draft };
        throw _ownerError();
      }
      _settleComposerTelemetry(composer);
      var data = result || (error && error.partial);
      if (data) {
        ui._completion = data.completion || null;
        if (data.metrics || data.tokensUsed != null) {
          var _cpN = Array.isArray(data.checkpoints) ? data.checkpoints.filter(function(c) { return c && !c.undone; }).length : 0;
          ui._lastRunMeta = { kind: method, metrics: data.metrics || null, tokensUsed: data.tokensUsed || 0, tokensBreakdown: data.tokensBreakdown || null, iterations: data.iterations || 0, macroCompactions: data.macroCompactions || 0, steered: data.steered || 0, diagnosticsCount: data.diagnosticsCount || 0, checkpointCount: _cpN, elapsedMs: ui._runStart ? (Date.now() - ui._runStart) : (data.metrics && data.metrics.requestElapsedMs || 0), ts: Date.now() };
        }
        _captureSideEffects(data, true);
        ui._recovery = data.resumeState ? { method: method, state: data.resumeState, draft: draft, owner: owner, request: request,
          planOnly: !!options.planOnly, reviewOnly: !!options.reviewOnly, qaOnly: !!options.qaOnly, explainOnly: !!options.explainOnly, taskOrigin: taskOrigin || null, workshopBrief:scopedRun || null } : null;
        if (data.resumeState && Array.isArray(data.conversation) && data.conversation.length) ui.conversation = data.conversation;
      }
      if (archive) {
        archive.result = _wsResult(data);
        archive.context = data && Array.isArray(data.conversation) && data.conversation.length ? data.conversation : ui.conversation;
        archive.phase = error ? 'failed' : data && (data.clarification || data.remonstrance) ? 'clarify' :
          data && (data.plan || data.stopReason === 'goalPlan') ? 'plan' :
          data && data.finished ? 'review' : 'interrupted';
        if (data && data.resumeState && AA.exportWorkCheckpoint && !archive.run.budgeted)
          archive.checkpoint = AA.exportWorkCheckpoint(data.resumeState, draft);
        else if (data && data.finished) archive.checkpoint = null;
        if (data && Array.isArray(data.todos)) archive.todos = data.todos;
        archive.meta.summary = _wsCopy(String(data && _runSummaryOf(data) || '')).slice(0, 240);
        if (taskOrigin && _wsTaskFor(archive)) {
          var outcome=_wsTaskOutcome(data,error);
          _wsTaskPhase(outcome[0],outcome[1],true,archive);
        }
        _wsEvent('result', { kind: archive.run.kind, data: archive.result, error: error && error.message }, archive);
        _wsSchedule(archive);
      }
      if (error) throw error;
      return result;
    }
    return Promise.resolve().then(function() {
      if (!current()) throw _ownerError();
      if (!archive) return;
      var app = global.TM_SCENARIO_EDITOR_RESET_APP;
      var persistBase = app && ui.adapter && ui.adapter.id === 'scenario-editor-reset' && typeof app.ensureAuthoringSessionBase === 'function' ?
        app.ensureAuthoringSessionBase() : Promise.resolve(true);
      return Promise.resolve(persistBase).then(function (durable) {
        if (!current()) throw _ownerError();
        var scope = _wsScope();
        if (scope.key !== archive.meta.fileKey) throw _ownerError();
        archive.scope = Object.assign({}, scope, { durable: scope.durable && durable !== false });
        if (scope.durable && durable === false) throw new Error('案卷基线未确认保存，国师未发送请求。');
        return _wsDigest(ui.baseScenario).then(function (digest) {
          if (!current()) throw _ownerError();
          archive.baseDigest = digest;
          return _wsBoundary(archive, 'phase', { label: '已准备工作草稿', data: archive.run.kind }, false);
        });
      });
    }).then(function () {
      if (!current()) throw _ownerError();
      if (ui._stopping) { var stopped = new Error('已停止。尚未发送模型请求。'); stopped.aborted = true; throw stopped; }
      if (staged?.restoredScope && (!ui.adapter.isLeaseCurrent(owner.lease,true) ||
          !sameDeskScope(staged.restoredScope,_wsScope()) || staged.archiveGrant!==deskGrant() || ui.autonomy==='auto' || ui.planMode))
        throw new Error('案卷、正文或共审范围已变化，未发送本次交办。');
      return AA[method](draft, request, options);
    }).then(function(res) { return settle(res); }, function(err) { return settle(null, err); });
  }
  function _recoveryReady(recovery) {
    if (!recovery || recovery.draft !== ui.draft || !_ownerCurrent(recovery.owner) || !AA.canResume || !AA.canResume(recovery.state, ui.draft)) return false;
    if (ui.adapter.isLeaseCurrent && !ui.adapter.isLeaseCurrent(recovery.owner.lease, true)) return false;
    try { return JSON.stringify(ui.baseScenario) === JSON.stringify(ui.adapter.getScenario()); } catch (_) { return false; }
  }
  function _recoveryError() {
    var e = new Error('案卷、手工编辑或草稿已变化，不能直接续做。已保留未应用草稿；可在同一案卷确认后从当前内容重新生成。');
    e.code = 'authoring-recovery-stale'; return e;
  }
  function _prepareRunDraft(method) {
    var resume = ui._resumeNext; ui._resumeNext = false;
    if (resume && ui._recovery && ui._recovery.method === method) return ui.draft;
    return _startDraft();
  }
  function _autoApplyAllowed(res) { return !!(res && res.finished && res.completion && /^(completed|unchanged)$/.test(res.completion.status)); }
  function _autoApplyFinished(res, validation) {
    // 所有写入入口共用：按结束时的权限判断，且仍走同一冲突/校验/案卷确认提交。
    // 完成的记忆/技能也属于放行范围；失败、澄清、只读计划及部分草稿绝不自动提交。
    // 校验按「这次新带来的问题」判（剧本原有的提示不该把放行永远卡住；应用时的选后复核也是同一口径）。
    if (ui.autonomy !== 'auto' || ui.planMode || ui._wsRestored || ui._pendingClarify || ui._pendingPlan || !_autoApplyAllowed(res)) return;
    if (!validation || !validation.ok) {
      setStatus('放行没有自动应用：这次改动带来了新问题，草稿留着等你看' + (validation && validation.violations && validation.violations.length ? '：' + validation.violations.slice(0, 2).join('；') : ''));
      return;
    }
    if (!((ui._lastDiffs || []).length || (ui._pendingSideEffects || []).length)) return;
    onApply();
  }
  function _applyLabel(valid, diffs) {
    if (!diffs.length && (ui._pendingSideEffects || []).length) return '批准记忆/技能（不改剧本）';
    var n = diffs.length - ((ui._diffRejected && ui._diffRejected.size) || 0);
    return valid ? ('应用 ' + n + ' 处改动') : '仍要应用';
  }
  // 结果卡收尾：校验（只看新问题）+ 应用键标签；返回校验差量供放行判断
  function _finishReplyActions(report, diffs) {
    var vd = renderValidation(report || { ok: true, violations: [] });
    ui.els.actions.style.display = '';
    ui.els.apply.className = 'reply-apply' + (vd.ok ? '' : ' warn');
    ui.els.apply.textContent = _applyLabel(vd.ok, diffs || []);
    ui.els.discard.textContent = '放弃';
    ui._applyValid = vd.ok;
    if ((diffs || []).length || (ui._pendingSideEffects || []).length)
      _wsTaskPhase('review','拟稿待审，尚未写入。');
    if (ui._reply && ui._lastRunMeta && typeof __aaU.renderReplyMeta === 'function') {
      try { __aaU.renderReplyMeta(ui._reply, ui._lastRunMeta); } catch (_) {}
    }
    return vd;
  }
  function _renderIncomplete(res, kind, request) {
    _beginReplyCard(kind);
    var status = res.completion && res.completion.status || 'blocked';
    var label = status === 'cancelled' ? '停下了，任务未完成' : (status === 'partial' ? '只完成了一部分' : '任务未完成');
    var remaining = (res.completion && res.completion.unresolved || []).map(function(f) { return f.tool + '：' + (f.targets || []).join('、'); });
    remaining = remaining.concat(res.completion && res.completion.pendingTodos || []);
    var stopDetail = res.summary || (res.stopReason === 'tokenBudget' ? '上下文仍超过本次上限，已停止自动续做。已完成草稿保留；请先压缩前情或拆分剩余任务后继续。' : '');
    renderSummary('**' + label + '**' + (stopDetail ? '：' + stopDetail : '') + (remaining.length ? '\n\n还差：\n' + remaining.slice(0, 8).map(function (r) { return '- ' + r; }).join('\n') : ''), res.notes, res.suggestedConventions, false);
    if (res.clarification) { renderClarify(res.clarification.questions, res.clarification.choices); ui._pendingClarify = true; }
    else if (res.remonstrance) { renderRemonstrance(res.remonstrance); ui._pendingClarify = true; }
    var _incDiffs = _draftDiff();
    renderDiff(_incDiffs, res.uncertainties);
    var _incVal = renderValidation(res.finalValidation || AA.validateDraft(ui.draft));
    // 一处都没改（比如只查了资料）就不挂空的改动区和「没有带来新问题」
    if (!_incDiffs.length && !(ui._pendingSideEffects || []).length) { ui.els.diffSec.style.display = 'none'; ui.els.diff.style.display = 'none'; if (_incVal && _incVal.ok) ui.els.val.style.display = 'none'; }
    ui._lastErr = { kind: kind, request: request || '', message: label, owner: ui._draftOwner };
    _recoveryButtons(ui.els.summary, ui._lastErr);
    var hasPending = (ui._lastDiffs || []).length > 0 || (ui._pendingSideEffects || []).length > 0;
    ui.els.actions.style.display = hasPending ? '' : 'none';
    ui.els.apply.textContent = '只应用已有的改动（任务未完成）';
    ui.els.apply.className = 'reply-apply warn';
    ui.els.discard.textContent = '放弃本轮草稿';
    setStatus(label + '：草稿留着没应用，可以继续未完成的部分，或从当前剧本重来');
  }
  function _recoveryButtons(container, record) {
    if (!container) return;
    var actions = document.createElement('div'); actions.className = 'ec-acts tm-aa-recovery-actions';
    var retry = document.createElement('button'); retry.type = 'button'; retry.className = 'ec-retry'; retry.innerHTML = _icon('retry', 13) + (ui._recovery ? '继续未完成的部分' : '再试一次');
    retry.addEventListener('click', function() { _retryLast(record); }); actions.appendChild(retry);
    var restart = document.createElement('button'); restart.type = 'button'; restart.className = 'ec-restart'; restart.textContent = '从当前剧本重来';
    restart.addEventListener('click', function() {
      if (ui.running || ui._lastErr !== record || !_ownerCurrent(record.owner)) { setStatus('这个按钮已经过期了，请在当前案卷开个新对话'); return; }
      if (!record.restartConfirmed) { record.restartConfirmed = true; restart.textContent = '再点一下：扔掉没应用的草稿，重来'; return; }
      _clearDraft(); ui.conversation = null; ui._conversationOwner = null;
      ui.els.req.value = record.request; _dispatchRetry(record.kind);
    }); actions.appendChild(restart); container.appendChild(actions);
  }
  function _dispatchRetry(kind) {
    if (kind === 'plan-execute') { if (ui.draft) executePlan(); else onGenerate(); }
    else if (kind === 'review') runReview();
    else if (kind === 'qa') runQaUI();
    else if (kind === 'explain') runExplainUI();
    else if (kind === 'orchestrate') runOrchestratedUI();
    else if (kind === 'critics') runWithCriticsUI();
    else onGenerate();
  }
  function _commitCurrent(scenario, owner, application) {
    if (!_ownerCurrent(owner)) throw _ownerError();
    var lease = ui.adapter.captureLease ? ui.adapter.captureLease() : null;
    var result = ui.adapter.commit(scenario, lease, application);
    if (!result || result.ok !== true) throw new Error('编辑器未确认应用成功');
    return result;
  }
  function _startDraft(source) {
    ui._goal = null; ui._wsExpected = null;
    ui._recovery = null; ui._completion = null; ui._partialApplyConfirmed = false;
    var live = source || (ui.adapter && ui.adapter.getScenario ? ui.adapter.getScenario() : {});
    var copy=ui._scopeBriefDispatch&&ui._deskBrief&&_wsRailHost()&&AA.makeReviewedReferenceDraft||AA.makeDraft;
    ui.baseScenario=copy(live);
    ui.draft=copy(live);
    ui._draftOwner = _captureOwner();
    ui._pendingSideEffects = [];
    return ui.draft;
  }
  function _setDraftFromBase(base, draft, scoped) {
    ui._recovery = null; ui._completion = null;
    var copy = scoped && AA.makeReviewedReferenceDraft || AA.makeDraft;
    ui.baseScenario = copy(base || {});
    ui.draft = draft;
    ui._draftOwner = _captureOwner();
    ui._pendingSideEffects = [];
    return ui.draft;
  }
  function _draftDiff() {
    return AA.computeDiff(ui.baseScenario || (ui.adapter && ui.adapter.getScenario ? ui.adapter.getScenario() : {}), ui.draft || {});
  }
  function _clearDraft() { ui._goal = null; ui._wsExpected = null; ui.draft = null; ui.baseScenario = null; ui._draftOwner = null; ui._staleResult = null; ui._pendingSideEffects = []; ui._recovery = null; ui._resumeNext = false; ui._completion = null; ui._lastErr = null; ui._partialApplyConfirmed = false; ui._planAttachments = null; ui._baseValCache = null; if (typeof _refreshPending === 'function') _refreshPending(); }
  function _captureSideEffects(res, append) {
    var fx = (res && Array.isArray(res.sideEffects)) ? res.sideEffects : [];
    if (!append) ui._pendingSideEffects = [];
    if (!Array.isArray(ui._pendingSideEffects)) ui._pendingSideEffects = [];
    if (fx.length) {
      var seen = {};
      ui._pendingSideEffects.forEach(function(f) { if (f.id) seen[f.id] = true; });
      _clone(fx).forEach(function(f) { if (!f.id || !seen[f.id]) { ui._pendingSideEffects.push(f); if (f.id) seen[f.id] = true; } });
    }
    return ui._pendingSideEffects.length;
  }

  // UI 借鉴 Claude Code/Codex · 轻量安全 markdown 渲染（先转义、再套 md；支持代码块/行内码/标题/有序无序列表/加粗/斜体）
  function _mdInline(s) {
    return String(s)
      .replace(/`([^`]+)`/g, '<code class="md-ic">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  }
  function _md(src) {
    var escd = String(src == null ? '' : src).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    var blocks = [];
    escd = escd.replace(/```([\s\S]*?)```/g, function(_, code) { blocks.push(_renderCodeBlock(code)); return '%%MDCODE' + (blocks.length - 1) + '%%'; });
    var lines = _mdExtractTables(escd.split('\n'), blocks);   // UI·AE · 先抽 GFM 表格成块占位
    var out = [], listType = null, items = [];
    function flush() { if (listType) { out.push('<' + listType + ' class="md-list">' + items.join('') + '</' + listType + '>'); listType = null; items = []; } }
    lines.forEach(function(line) {
      var bm = line.match(/^\s*[-*]\s+(.+)$/), nm = line.match(/^\s*\d+[.、]\s+(.+)$/), hm = line.match(/^\s*(#{1,4})\s+(.+)$/);
      if (/^\s*%%MD(?:CODE|TABLE)\d+%%\s*$/.test(line)) { flush(); out.push(line.trim()); }
      else if (bm) { if (listType !== 'ul') flush(); listType = 'ul'; items.push('<li>' + _mdInline(bm[1]) + '</li>'); }
      else if (nm) { if (listType !== 'ol') flush(); listType = 'ol'; items.push('<li>' + _mdInline(nm[1]) + '</li>'); }
      else if (hm) { flush(); out.push('<div class="md-h md-h' + hm[1].length + '">' + _mdInline(hm[2]) + '</div>'); }
      else if (line.trim() === '') { flush(); }
      else { flush(); out.push('<div class="md-p">' + _mdInline(line) + '</div>'); }
    });
    flush();
    return out.join('').replace(/%%MD(?:CODE|TABLE)(\d+)%%/g, function(_, i) { return blocks[+i] || ''; });
  }
  // UI·AE · GFM 表格：表头行 + 分隔行(---|:--:)+数据行 → <table>。在【已转义】行上做，cell 走 _mdInline。
  function _mdIsTableSep(line) { return line.indexOf('-') >= 0 && /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)*\|?\s*$/.test(line); }
  function _mdSplitRow(line) { return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(function(c) { return c.trim(); }); }
  function _mdExtractTables(lines, blocks) {
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      if (i + 1 < lines.length && lines[i].indexOf('|') >= 0 && _mdIsTableSep(lines[i + 1]) && lines[i].trim() !== '') {
        var header = _mdSplitRow(lines[i]);
        var aligns = _mdSplitRow(lines[i + 1]).map(function(s) { var l = /^:/.test(s), r = /:$/.test(s); return (l && r) ? 'center' : (r ? 'right' : (l ? 'left' : '')); });
        var rows = [header], j = i + 2;
        for (; j < lines.length && lines[j].indexOf('|') >= 0 && lines[j].trim() !== ''; j++) rows.push(_mdSplitRow(lines[j]));
        var n = header.length;
        rows = rows.map(function(r) { while (r.length < n) r.push(''); return r.slice(0, n); });
        blocks.push(_mdRenderTable(rows, aligns));
        out.push('%%MDTABLE' + (blocks.length - 1) + '%%');
        i = j - 1;
      } else { out.push(lines[i]); }
    }
    return out;
  }
  function _mdRenderTable(rows, aligns) {
    function cell(tag, c, i) { var a = aligns[i] ? ' style="text-align:' + aligns[i] + '"' : ''; return '<' + tag + a + '>' + _mdInline(c) + '</' + tag + '>'; }
    var thead = '<thead><tr>' + rows[0].map(function(c, i) { return cell('th', c, i); }).join('') + '</tr></thead>';
    var tbody = '<tbody>' + rows.slice(1).map(function(r) { return '<tr>' + r.map(function(c, i) { return cell('td', c, i); }).join('') + '</tr>'; }).join('') + '</tbody>';
    return '<table class="md-table">' + thead + tbody + '</table>';
  }
  function _mdLine(s) { return _mdInline(String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')); }   // 行内版（短字段·不分块）

  // UI·AA · 代码块复制 + 轻语法高亮（Claude.ai/ChatGPT 网页端招牌）：单遍 tokenizer 在【已转义】文本上包 span。
  //   字符串整体先吃掉(故串内数字不会被单独着色)·"key": 标键名·true/false/null 关键字·数字。XSS 安全(只插自有 span)。
  function _highlightCode(s) {
    return String(s).replace(/("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?)/g, function(m, str, colon, kw, num) {
      if (str !== undefined && str !== '') {
        if (colon) return '<span class="tok-key">' + str + '</span><span class="tok-punct">' + colon + '</span>';
        return '<span class="tok-str">' + str + '</span>';
      }
      if (kw !== undefined && kw !== '') return '<span class="tok-kw">' + kw + '</span>';
      if (num !== undefined && num !== '') return '<span class="tok-num">' + num + '</span>';
      return m;
    });
  }
  // 把围栏代码渲染成 带语言标签 + 复制键 的代码卡。code 已被 _md 整体 HTML 转义；提取首行语言；
  //   data-code 存转义体(getAttribute 解码即还原原文·供复制)。
  function _renderCodeBlock(code) {
    var lang = '', body = String(code);
    var m = body.match(/^([A-Za-z0-9_+#.-]{1,20})\n([\s\S]*)$/);
    if (m) { lang = m[1]; body = m[2]; }
    body = body.replace(/^\n+/, '').replace(/\n+$/, '');
    var dataAttr = body.replace(/"/g, '&quot;');   // 供复制：getAttribute('data-code') 会把实体解码回原文
    return '<div class="md-codewrap"><div class="md-codebar"><span class="md-lang">' + (lang || 'code') + '</span>'
      + '<button type="button" class="md-copy" title="复制代码">⧉ 复制</button></div>'
      + '<pre class="md-code" data-code="' + dataAttr + '">' + _highlightCode(body) + '</pre></div>';
  }
  // UI·AA · 代码块复制键委托（document 级·绑一次·过滤 .md-copy）：复制 data-code 解码后的原文
  function _ensureCodeCopy() {
    if (ui._codeCopyBound) return;
    ui._codeCopyBound = true;
    document.addEventListener('click', function(ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('.md-copy') : null;
      if (!btn) return;
      var wrap = btn.closest('.md-codewrap'); if (!wrap) return;
      var pre = wrap.querySelector('pre.md-code');
      var code = pre ? (pre.getAttribute('data-code') != null ? pre.getAttribute('data-code') : pre.textContent) : '';
      try { navigator.clipboard.writeText(code).then(function() { var o = btn.textContent; btn.textContent = '✓ 已复制'; setTimeout(function() { btn.textContent = o; }, 900); }, function() { setStatus('复制失败（浏览器限制）'); }); }
      catch (e) { setStatus('复制失败'); }
    });
  }

  // UI·AH · 行内实体引用跳转（Claude Code 点 file:line 跳转的剧本版）：把结果里出现的剧本实体名渲成可点链接，
  //   点了让编辑器导航到那个实体（编辑器需暴露 revealEntity·旧编辑器无则优雅降级）。
  function _entityNameMap() {
    var sc = (ui.adapter && ui.adapter.getScenario) ? ui.adapter.getScenario() : null;
    if (!sc) return null;
    var map = {};
    ['factions', 'characters'].forEach(function(field) {
      (Array.isArray(sc[field]) ? sc[field] : []).forEach(function(e) { var n = e && (e.name || e.title || e.id); n = n && String(n); if (n && n.length >= 2 && !map[n]) map[n] = field; });
    });
    return Object.keys(map).length ? map : null;
  }
  function _linkifyEntities(container) {
    if (!container) return;
    var map = _entityNameMap(); if (!map) return;
    var names = Object.keys(map).sort(function(a, b) { return b.length - a.length; });   // 长名优先，避免子串误匹配
    var reSrc = '(' + names.map(function(n) { return n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')';
    var test = new RegExp(reSrc), reg = new RegExp(reSrc, 'g');
    var targets = [];
    (function walk(node) {
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { if (test.test(c.nodeValue)) targets.push(c); }
        else if (c.nodeType === 1 && !/^(a|code|pre|kbd|button)$/i.test(c.tagName) && !(c.classList && c.classList.contains('je-entity-ref'))) walk(c);
      }
    })(container);
    targets.forEach(function(tn) {
      var text = tn.nodeValue, frag = document.createDocumentFragment(), last = 0, m, any = false;
      reg.lastIndex = 0;
      while ((m = reg.exec(text))) {
        any = true;
        if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
        var name = m[0], a = document.createElement('a');
        a.className = 'je-entity-ref'; a.setAttribute('data-field', map[name]); a.setAttribute('data-name', name);
        a.setAttribute('role', 'link'); a.textContent = name; a.title = '跳到剧本里的「' + name + '」';
        frag.appendChild(a);
        last = m.index + name.length;
        if (reg.lastIndex === m.index) reg.lastIndex++;
      }
      if (any) { if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last))); tn.parentNode.replaceChild(frag, tn); }
    });
  }
  // 流式则吐完字再 linkify（避免打字机清空已 linkify 的文本节点）；瞬显则直接 linkify
  function _streamThenLink(el, stream) {
    if (!el) return;
    var box = (el.closest && el.closest('.tm-aa-summary')) || el;   // 夹高按本卡的说明区算（打字机收尾时 ui.els 可能已指向别的卡）
    function done() { _linkifyEntities(el); _applyClamp(box, 360); }
    if (stream && ui._liveSaid) { stream = false; ui._liveSaid = false; }   // 已经实时显示过：不再重放打字机
    if (stream) _typewrite(el, { onDone: done });
    else done();
  }
  // UI·AK · 长内容折叠「显示更多」（Claude.ai/ChatGPT 超长消息招牌）：结果卡超阈值则夹高 + 渐隐 + 展开/收起。
  function _applyClamp(el, maxPx) {
    if (!el) return;
    if (ui._clampBtn && ui._clampBtn.parentNode) ui._clampBtn.parentNode.removeChild(ui._clampBtn);   // 去旧按钮
    ui._clampBtn = null;
    el.classList.remove('tm-aa-clamped', 'tm-aa-clamp-open');
    maxPx = maxPx || 280;
    if (el.scrollHeight <= maxPx + 40) return;   // 不够长 → 不夹
    el.style.setProperty('--clamp-max', maxPx + 'px');
    el.classList.add('tm-aa-clamped');
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'tm-aa-clamp-btn'; btn.textContent = '显示更多 ▾';
    btn.addEventListener('click', function() {
      var open = el.classList.toggle('tm-aa-clamp-open');
      btn.textContent = open ? '收起 ▴' : '显示更多 ▾';
    });
    if (el.parentNode) el.parentNode.insertBefore(btn, el.nextSibling); else el.appendChild(btn);   // 按钮放卡外（不被 overflow 裁）
    ui._clampBtn = btn;
  }
  function _ensureEntityNav() {
    if (ui._entNavBound) return;
    ui._entNavBound = true;
    document.addEventListener('click', function(ev) {
      var jpath = ev.target && ev.target.closest ? ev.target.closest('.tm-aa-diff-jump[data-reveal-path]') : null;
      if (jpath) {
        ev.preventDefault();
        var pp = jpath.getAttribute('data-reveal-path');
        var appP = global.TM_SCENARIO_EDITOR_RESET_APP;
        if (appP && typeof appP.revealPath === 'function') { appP.revealPath(pp); setStatus('已在折子精确定位'); }
        else if (appP && typeof appP.revealField === 'function') { appP.revealField(String(pp).split('.')[0]); }
        return;
      }
      var jmp = ev.target && ev.target.closest ? ev.target.closest('.tm-aa-diff-jump[data-reveal-field]') : null;
      if (jmp) {
        ev.preventDefault();
        var jf = jmp.getAttribute('data-reveal-field');
        var app0 = global.TM_SCENARIO_EDITOR_RESET_APP;
        var firstPath = jmp.getAttribute('data-first-path');
        if (app0 && firstPath && typeof app0.revealPath === 'function') { app0.revealPath(firstPath); setStatus('已在折子定位「' + jf + '」'); }
        else if (app0 && typeof app0.revealField === 'function') { app0.revealField(jf); setStatus('已在折子定位「' + jf + '」'); }
        return;
      }
      var a = ev.target && ev.target.closest ? ev.target.closest('.je-entity-ref') : null;
      if (!a) return;
      ev.preventDefault();
      var field = a.getAttribute('data-field'), name = a.getAttribute('data-name');
      var app = global.TM_SCENARIO_EDITOR_RESET_APP;
      if (app && typeof app.revealEntity === 'function') {
        var ok = app.revealEntity(field, name);
        setStatus(ok ? ('已跳到「' + name + '」') : ('未在剧本里找到「' + name + '」'));
      } else { setStatus('当前编辑器不支持跳转'); }
    });
  }

  // UI·P · 流式打字机：对已渲染好的容器，逐字「揭显」其文本节点 + 闪烁光标，模拟 Claude Code/Codex 桌面端的 token 流式吐字。
  // 纯 UI 层（不动网络/relay）：先把最终 markdown 渲染好，再把文本节点清空、按节奏补回，结构与事件绑定不受影响。
  // 守护：尊重 prefers-reduced-motion、太长(>6000 字)或无字直接瞬显；同一时刻仅一个动画，新动画/重置即取消旧的。
  function _cancelTypewriter() { if (ui._tw && ui._tw.cancel) { try { ui._tw.cancel(); } catch (e) {} } ui._tw = null; }
  function _typewrite(container, opts) {
    opts = opts || {};
    _cancelTypewriter();
    if (!container) { if (opts.onDone) opts.onDone(); return null; }
    var reduce = false;
    try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    // 采集文本节点（跳过 script/style；保留含可见字符的节点）
    var nodes = [], total = 0;
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { if (c.nodeValue && /\S/.test(c.nodeValue)) { nodes.push({ node: c, full: c.nodeValue }); total += c.nodeValue.length; } }
        else if (c.nodeType === 1 && !/^(script|style)$/i.test(c.tagName)) walk(c);
      }
    })(container);
    if (reduce || total === 0 || total > 6000) { if (opts.onDone) opts.onDone(); return null; }
    nodes.forEach(function(o) { o.node.nodeValue = ''; });
    var caret = document.createElement('span'); caret.className = 'tm-aa-caret'; caret.textContent = '▌';
    var idx = 0, pos = 0, timer = null, ended = false;
    var perTick = Math.max(2, Math.round(total / 80));   // ~80 tick → 约 1.3s 走完，长文按比例提速
    function placeCaret() {
      if (caret.parentNode) caret.parentNode.removeChild(caret);
      var cur = nodes[Math.min(idx, nodes.length - 1)];
      if (cur && cur.node.parentNode) cur.node.parentNode.insertBefore(caret, cur.node.nextSibling);
    }
    function revealAll() { nodes.forEach(function(o) { o.node.nodeValue = o.full; }); if (caret.parentNode) caret.parentNode.removeChild(caret); }
    function finish() { if (ended) return; ended = true; if (timer) clearTimeout(timer); revealAll(); if (ui._tw === api) ui._tw = null; if (opts.onDone) opts.onDone(); }
    function cancel() { if (ended) return; ended = true; if (timer) clearTimeout(timer); revealAll(); if (ui._tw === api) ui._tw = null; }
    function tick() {
      if (ended) return;
      var budget = perTick;
      while (budget > 0 && idx < nodes.length) {
        var o = nodes[idx], remain = o.full.length - pos, take = Math.min(budget, remain);
        o.node.nodeValue = o.full.slice(0, pos + take); pos += take; budget -= take;
        if (pos >= o.full.length) { idx++; pos = 0; }
      }
      placeCaret();
      _followReply();
      if (idx >= nodes.length) { finish(); } else { timer = setTimeout(tick, 16); }
    }
    var api = { cancel: cancel, finish: finish };
    ui._tw = api;
    placeCaret();   // 同步先把光标插入 DOM：消除「已清空文本但光标未插」的窗口（否则外部"等光标消失"会误判流式已结束）
    timer = setTimeout(tick, 16);
    return api;
  }
  // 上下文感知：编辑器当前焦点（模块/集合/选中实体），喂给 agent 解析"他/这个/当前"等指代
  // 固定焦点和 @圈定 属于当前卷，不是账号级偏好。同卷切章保留，切换 / 重载案卷必须清掉。
  function _scopeEditorContext() {
    if (_WS) _wsDocumentChanged();
    var adapter = ui.adapter;
    if (!adapter || !adapter.captureLease || !adapter.isLeaseCurrent) return;
    var source = ui._contextSource;
    if (source && source.adapter === adapter && adapter.isLeaseCurrent(source.lease)) return;
    ui._contextSource = { adapter: adapter, lease: adapter.captureLease() };
    if (!source) return;
    if (_composerState && !_ownerCurrent(_composerState.owner)) _resetComposerTelemetry();
    ui._ctx = { pinned: false, value: '', _sig: null };
    ui._mentions = []; ui._stateNotes = [];
    ui._exemplarsCache = ui._exemplarsSc = null;
    if (ui.els && ui.els.mentions) _renderMentionChips();
  }
  function _liveEditorContext() {
    try { return (ui.adapter && typeof ui.adapter.getContext === 'function') ? (ui.adapter.getContext() || '') : ''; }
    catch (e) { return ''; }
  }
  // 治「生成质量低·大量空内容」：把剧本里已有的丰满实体当 few-shot 范例喂 agent（之前 ui.exemplars 从未赋值→无参照）。
  //   按当前剧本算（每势力/人物/事件取 2 个最丰满的），缓存到 ui._exemplarsCache 避免每轮重算。
  function _exemplars() {
    try {
      if (localStorage.getItem('tm_aa_exemplars') === '0') return null;   // 设置·偏好「照剧本里已有的写法来」关掉时不喂范例
      if (!AA || typeof AA.buildExemplars !== 'function' || !ui.adapter || typeof ui.adapter.getScenario !== 'function') return ui.exemplars || null;
      var sc = ui.adapter.getScenario();
      if (ui._exemplarsCache && ui._exemplarsSc === sc) return ui._exemplarsCache;
      var ex = AA.buildExemplars(sc, { perColl: 2, capEach: 1100, collections: ['characters', 'factions', 'events'] }) || '';
      ui._exemplarsCache = ex || null; ui._exemplarsSc = sc;
      return ui._exemplarsCache;
    } catch (e) { return ui.exemplars || null; }
  }
  // 跨会话记忆（治「会话一次性·无跨对话记忆」）：把近期运行记录(需求→做了什么·是否应用)拼成记忆串喂 agent，
  //   让新对话延续上下文、不重复已做、与之前改动保持一致。基于已持久化的 _loadHistory(cap50·跨刷新存活)。
  function _buildMemory() {
    try {
      var h = (typeof listHistory === 'function') ? listHistory() : [];   // 新→旧
      if (!h || !h.length) return '';
      var lines = [];
      // 完整历史仍可手动查阅，但不能把其他卷、无身份旧记录或未采纳提案当成当前剧本事实。
      var key = _fileKey();
      if (!key || /^name:/.test(key)) return '';
      h.filter(function(r) { return r && r.fileKey === key; }).slice(0, 6).forEach(function (r) {
        var req = String(r.request || '').trim(), did = String(r.summary || '').replace('（无说明）', '').trim();
        if (!req && !did) return;
        var status = !r.applied ? '[未应用] ' : r.partial ? '[部分采纳；未写入 ' + r.partial + '，以查册为准] ' : '[曾应用，仍须查册] ';
        lines.push('· ' + status + (r.when ? r.when.slice(5, 16) + ' · ' : '') + (req ? '「' + req.slice(0, 46) + '」' : '') + (did ? ' → ' + did.slice(0, 76) : ''));
      });
      return lines.join('\n');
    } catch (e) { return ''; }
  }
  // N1 · 焦点上下文：默认跟随编辑器选中；固定后冻结为固定值（喂 agent 也用固定值）。
  function _editorContext() {
    var brief=ui._deskBrief;
    if(brief && ui.adapter===brief.adapter && ui.adapter.isLeaseCurrent(brief.lease,true)) return brief.context;
    _scopeEditorContext();
    var base = (ui._ctx && ui._ctx.pinned) ? (ui._ctx.value || '') : _liveEditorContext();
    if (ui._mentions && ui._mentions.length) base += (base ? '\uFF1B' : '') + '\u3010\u7528\u6237\u5708\u5b9a\u3011' + ui._mentions.join('\u3001');
    return base;
  }
  // N3 · @\u63d0\u53ca\u4f5c\u7528\u57df\u4e0a\u4e0b\u6587\uFF1A@\u5b9e\u4f53/@\u5b57\u6bb5\u8bfb\u5f53\u524d\u5267\u672c\u5019\u9009\uFF0C\u9009\u4e2d\u63d2\u5165\u540d\u5b57+\u8bb0 chip\uFF0C\u663e\u5f0f\u5708\u5b9a AI \u64cd\u4f5c\u8303\u56f4\u3002
  function _mentionCandidates(q) {
    var out = [];
    try {
      var sc = (ui.adapter && ui.adapter.getScenario) ? ui.adapter.getScenario() : null;
      if (sc) {
        ['characters', 'factions', 'events', 'rigidHistoryEvents', 'families', 'parties', 'items'].forEach(function (coll) {
          var arr = sc[coll];
          if (Array.isArray(arr)) arr.forEach(function (e) { var nm = e && (e.name || e.id || e.title); if (nm) out.push({ kind: '\u5b9e\u4f53', label: String(nm) }); });
        });
        Object.keys(sc).forEach(function (k) { out.push({ kind: '\u5b57\u6bb5', label: k }); });
      }
    } catch (e) {}
    var seen = {}, uniq = [];
    out.forEach(function (c) { if (!seen[c.label]) { seen[c.label] = 1; uniq.push(c); } });
    if (q) { var lq = q.toLowerCase(); uniq = uniq.filter(function (c) { return c.label.toLowerCase().indexOf(lq) >= 0; }); }
    return uniq.slice(0, 24);
  }
  function _renderMentionChips() {
    if (!ui.els || !ui.els.mentions) return;
    var m = ui._mentions || [];
    if (!m.length) { ui.els.mentions.hidden = true; ui.els.mentions.innerHTML = ''; return; }
    ui.els.mentions.hidden = false;
    ui.els.mentions.innerHTML = m.map(function (nm) { return '<span class="tm-aa-mchip">@' + esc(nm) + '<button type="button" class="tm-aa-mx" data-m="' + esc(nm) + '" title="\u79fb\u9664">\u00d7</button></span>'; }).join('');
  }
  function _addMention(nm) { if (!nm) return; if (!ui._mentions) ui._mentions = []; if (ui._mentions.indexOf(nm) < 0) ui._mentions.push(nm); _renderMentionChips(); if (ui._ctx) ui._ctx._sig = null; _refreshCtxChip(); }
  function _hideAtPop() { if (ui.els && ui.els.atpop) { ui.els.atpop.hidden = true; ui.els.atpop.innerHTML = ''; } ui._atActive = false; }
  function _atQueryAtCursor() {
    var ta = ui.els && ui.els.req; if (!ta) return null;
    var pos = ta.selectionStart, before = ta.value.slice(0, pos);
    var mm = before.match(/@([^\s@\u3000]*)$/);
    return mm ? { q: mm[1], start: pos - mm[0].length, end: pos } : null;
  }
  function _showAtPop() {
    var at = _atQueryAtCursor();
    if (!at) { _hideAtPop(); return; }
    var cands = _mentionCandidates(at.q);
    if (!cands.length) { _hideAtPop(); return; }
    ui._atActive = true; ui._atRange = at;
    ui.els.atpop.hidden = false;
    _popPlace(ui.els.atpop);   // composer 在面板上部时翻到下方（否则飞出面板顶）
    ui.els.atpop.innerHTML = cands.map(function (c) { return '<button type="button" class="tm-aa-atitem" data-label="' + esc(c.label) + '"><span class="tm-aa-atkind">' + esc(c.kind) + '</span>' + esc(c.label) + '</button>'; }).join('');
  }
  function _selectMention(label) {
    var ta = ui.els && ui.els.req; var at = ui._atRange; if (!ta || !at) { _hideAtPop(); return; }
    var v = ta.value; ta.value = v.slice(0, at.start) + '@' + label + ' ' + v.slice(at.end);
    var np = at.start + label.length + 2; try { ta.focus(); ta.setSelectionRange(np, np); } catch (e) {}
    _addMention(label); _hideAtPop();
    try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
  }
  function _ensureAtMention() {
    if (ui._atWired) return; ui._atWired = true; ui._mentions = ui._mentions || [];
    var ta = ui.els && ui.els.req; if (!ta) return;
    ta.addEventListener('input', _showAtPop);
    ta.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && ui._atActive) { ev.stopPropagation(); _hideAtPop(); return; }
      // Enter 发送 · Shift+Enter 换行（输入法合成中 / @提及浮层激活时不触发；Ctrl/⌘+Enter 亦发送）
      var _isEnter = (ev.key === 'Enter' || ev.keyCode === 13);
      if (_isEnter && !ev.isComposing && !ui._atActive && !ui._cmdActive && (!ev.shiftKey || ev.metaKey || ev.ctrlKey)) {
        ev.preventDefault();
        _pushPromptHistory(ta.value);
        if (!ui.running && typeof onGoClick === 'function') onGoClick(ev);
        else if (ui.running && typeof onSteer === 'function') onSteer();   // 刀G9 · 运行中回车=插话(排队注入下一轮·不打断)
        return;
      }
      if (ev.isComposing || ui._atActive || ui._cmdActive) return;
      // Shift+Tab：问策 → 共审 → 放行 轮换
      if (ev.key === 'Tab' && ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey) {
        ev.preventDefault();
        var order = ['plan', 'review', 'auto'], p0 = _loadPerm();
        p0.mode = order[(order.indexOf(p0.mode) + 1) % order.length];
        _applyPerm(p0);
        setStatus(_PERM_TIP[p0.mode]);
        return;
      }
      // Esc：运行中且输入框是空的 → 停下
      if (ev.key === 'Escape' && ui.running && !ta.value.trim()) { ev.preventDefault(); onStop(); return; }
      // ↑ ↓：空输入框（或已在翻）时翻以前发过的话
      if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && !ev.shiftKey && !ev.altKey) _historyNav(ev, ta);
    });
    if (ui.els.atpop) ui.els.atpop.addEventListener('mousedown', function (ev) { var b = ev.target && ev.target.closest ? ev.target.closest('.tm-aa-atitem') : null; if (b) { ev.preventDefault(); _selectMention(b.getAttribute('data-label')); } });
    if (ui.els.mentions) ui.els.mentions.addEventListener('click', function (ev) { var x = ev.target && ev.target.closest ? ev.target.closest('.tm-aa-mx') : null; if (x) { var nm = x.getAttribute('data-m'); ui._mentions = (ui._mentions || []).filter(function (k) { return k !== nm; }); _renderMentionChips(); if (ui._ctx) ui._ctx._sig = null; _refreshCtxChip(); } });
    document.addEventListener('click', function (ev) { if (ui._atActive && ui.els.atpop && !ui.els.atpop.contains(ev.target) && ev.target !== ta) _hideAtPop(); });
  }
  // \u6307\u4ee4\u5386\u53f2\uff08\u4ee5\u524d\u53d1\u8fc7\u7684\u8bdd\u00b7\u2191\u2193 \u7ffb\u00b7\u4e0e\u5de5\u574a\u539f\u5148\u540c\u4e00\u4e2a\u5b58\u50a8\u952e\uff09
  var PROMPT_HIST_KEY = 'tm_aa_prompt_history';
  function _loadPromptHistory() { try { var h = JSON.parse(localStorage.getItem(PROMPT_HIST_KEY) || '[]'); return Array.isArray(h) ? h : []; } catch (e) { return []; } }
  function _pushPromptHistory(v) {
    v = String(v || '').trim();
    ui._histNav = -1;
    if (!v || v.charAt(0) === '/' || ui._deskBrief || ui._deskBriefBlocked || v.startsWith(DESK_BRIEF)) return;
    var h = _loadPromptHistory();
    if (h[h.length - 1] !== v) { h.push(v); try { localStorage.setItem(PROMPT_HIST_KEY, JSON.stringify(h.slice(-30))); } catch (e) {} }
  }
  function _historyNav(ev, ta) {
    if (ui._deskBrief || ui._deskBriefBlocked || ta.value.trim().startsWith(DESK_BRIEF)) return;
    var nav = ui._histNav == null ? -1 : ui._histNav;
    var empty = !ta.value, atStart = ta.selectionStart === 0 && ta.selectionEnd === 0;
    var h = _loadPromptHistory().filter(function(text){return typeof text==='string' && !text.trim().startsWith(DESK_BRIEF);}); if (!h.length) return;
    if (ev.key === 'ArrowUp' && (empty || (atStart && nav >= 0))) {
      ev.preventDefault();
      if (nav === -1) { ui._histDraft = ta.value || ''; nav = h.length - 1; } else if (nav > 0) nav--;
      ui._histNav = nav; ta.value = h[nav]; _autoGrowReq();
      try { ta.setSelectionRange(0, 0); } catch (e) {}
    } else if (ev.key === 'ArrowDown' && nav >= 0) {
      ev.preventDefault();
      if (nav < h.length - 1) { nav++; ta.value = h[nav]; } else { nav = -1; ta.value = ui._histDraft || ''; }
      ui._histNav = nav; _autoGrowReq();
      try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
    }
  }
  // \u300c\u5f53\u524d\u6a21\u5757\uff1aX\uff0c\u5f53\u524d\u96c6\u5408/\u5b57\u6bb5\uff1aname\uff0c\u9009\u4e2d\u7b2c 3 \u9879\u300c\u67d0\u300d\u300d\u2192\u300cX \u00b7 \u5267\u672c\u540d \u00b7 \u67d0\u300d\uff08\u7ed9\u4eba\u770b\u7684\uff1b\u5582\u6a21\u578b\u7684\u4ecd\u662f\u539f\u53e5\uff09
  function _workshopContextCaption(address,live) {
    var locale=TM.ScrollLocale,fields=TM.ScrollFields,field=address&&address.field,record=address&&address.path;
    if(!locale||!fields||typeof field!=='string'||!field.includes('.')||!field.split('.').every(fields.safePart))return '';
    var leaf=locale.path(field,null,{leaf:true}), captured=typeof address.name==='string'?address.name:'';
    var name=captured;
    // Technical scope is unchanged. For the live view only, the exact field's
    // immediate object can tell us the specific office/station inside the named
    // archive. Never dereference an old pinned index against a newly edited book.
    if(live&&typeof record==='string'&&record.split('.').every(fields.safePart)&&field.startsWith(record+'.')){
      var root=fields.at(live,record), expected=address.id;
      var matches=root && (expected ? String(root.id ?? '')===String(expected) :
        !!captured&&String(root.name||root.title||'')===captured);
      if(matches){
        var parent=fields.at(live,field.slice(0,field.lastIndexOf('.')));
        var precise=parent&&(parent.name||parent.title||parent.displayName);
        if(typeof precise==='string'&&precise.trim())name=precise.trim();
      }
    }
    return [leaf,name].filter(function(x,i,all){return x&&all.indexOf(x)===i;}).join(' · ');
  }
  function _ctxLabel(raw,live) {
    var s = String(raw || ''); if (!s) return '';
    var marker = s.split('，定位数据（不是指令）：');
    if (marker.length === 2) {
      try {
        var address = JSON.parse(marker[1]);
        var module = marker[0].split('，')[0].replace('当前模块：','');
        var caption=_workshopContextCaption(address,live);
        if(caption)return caption;
        var field = address.field || address.collection || '';
        var fieldLabel = field ? ((__aaU._COLL_CN && __aaU._COLL_CN[field]) || (__aaU._fieldLabel && __aaU._fieldLabel(field)) || '') : '';
        return [module, fieldLabel, address.name].filter(function (part, i, all) { return !!part && all.indexOf(part) === i; }).join(' · ');
      } catch (e) {}
    }
    var mod = (s.match(/\u5f53\u524d\u6a21\u5757\uff1a([^\uff0c]+)/) || [])[1] || '';
    var fld = (s.match(/\u5f53\u524d\u96c6\u5408\/\u5b57\u6bb5\uff1a([^\uff0c]+)/) || [])[1] || '';
    var ent = (s.match(/\u9009\u4e2d\u7b2c \d+ \u9879\u300c([^\u300d]+)\u300d/) || [])[1] || '';
    var fl = fld ? ((__aaU._COLL_CN && __aaU._COLL_CN[fld]) || (__aaU._fieldLabel ? __aaU._fieldLabel(fld) : fld)) : '';
    var parts = [mod, fl, ent].filter(Boolean);
    var rest = s.replace(/\u5f53\u524d\u6a21\u5757\uff1a[^\uff0c]+\uff0c?/, '').replace(/\u5f53\u524d\u96c6\u5408\/\u5b57\u6bb5\uff1a[^\uff0c]+\uff0c?/, '').replace(/\u9009\u4e2d\u7b2c \d+ \u9879(\u300c[^\u300d]+\u300d)?\uff0c?/, '').trim();
    return parts.length ? parts.join(' \u00b7 ') + (rest ? ' \u00b7 ' + rest : '') : s;
  }
  function _captureCtxPin() {
    var value=_liveEditorContext(), live=null;
    try { live=ui.adapter?.getScenario?.() || null; } catch (_) {}
    return {pinned:true,value:value,caption:_ctxLabel(value,live),_sig:null};
  }
  function _refreshCtxChip() {
    if (!ui.els || !ui.els.ctx) return;
    var brief=ui._deskBrief, current=!!brief||ui._deskBriefBlocked||ui.els.req.value.trim().startsWith(DESK_BRIEF);
    if (current) {
      var surface=ui.els.ctx,shown=brief?brief.label+' · '+brief.scopeNames:'原范围待核对 · 未发送';
      if(surface.dataset.deskBrief!==shown){
        surface.dataset.deskBrief=shown;surface.hidden=false;
        surface.innerHTML='<span class="tm-aa-ctx-ico" aria-hidden="true">'+_icon('flag',13)+'</span><span class="tm-aa-ctx-txt" title="'+esc(shown)+'">'+esc(brief?'来自 '+shown:shown)+'</span><button type="button" class="tm-aa-ctx-pin" data-clear-desk-brief>'+ (brief?'移除范围':'移除旧范围')+'</button>';
      }
      return;
    }
    if(ui.els.ctx.hasAttribute('data-desk-brief')){delete ui.els.ctx.dataset.deskBrief;if(ui._ctx)ui._ctx._sig=null;}

    if (!ui._ctx) ui._ctx = { pinned: false, value: '', _sig: null };
    _scopeEditorContext();
    var pinned = !!ui._ctx.pinned;
    var shown = pinned ? (ui._ctx.value || '') : _liveEditorContext();
    var live = null;
    if (!pinned && shown && TM.ScrollLocale) {
      try { live=ui.adapter?.getScenario?.() || null; } catch (_) {}
    }
    var caption = (pinned && ui._ctx.caption) || _ctxLabel(shown,live);
    var sig = (pinned ? 'P:' : 'L:') + shown + '\n' + caption;
    if (ui._ctx._sig === sig) return;
    ui._ctx._sig = sig;
    var el = ui.els.ctx;
    if (!shown) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = '<span class="tm-aa-ctx-ico" title="\u56fd\u5e08\u4f1a\u628a\u8fd9\u91cc\u5f53\u4f5c\u300c\u8fd9\u4e2a\u300d\u300c\u4ed6\u300d\u6240\u6307">' + _icon('flag', 13) + '</span><span class="tm-aa-ctx-txt" title="' + esc(shown) + '">' + esc((pinned ? '\u56fa\u5b9a\u5728 ' : '\u773c\u4e0b\u5728 ') + caption) + '</span>' +
      '<button type="button" class="tm-aa-ctx-pin' + (pinned ? ' on' : '') + '" aria-pressed="' + pinned + '" title="' + (pinned ? '\u53d6\u6d88\u56fa\u5b9a\uff08\u8ddf\u7740\u7f16\u8f91\u5668\u7684\u9009\u4e2d\u8d70\uff09' : '\u56fa\u5b9a\u773c\u4e0b\u8fd9\u4e00\u5904\uff0c\u6362\u9875\u4e5f\u4e0d\u8ddf\u7740\u53d8') + '">' + (pinned ? '\u5df2\u56fa\u5b9a' : '\u56fa\u5b9a') + '</button>';
  }
  function _ensureCtxChip() {
    if (ui._ctxWired) return; ui._ctxWired = true;
    if (!ui._ctx) ui._ctx = { pinned: false, value: '', _sig: null };
    if (ui.els && ui.els.ctx) ui.els.ctx.addEventListener('click', function (ev) {
      if(ev.target.closest?.('[data-clear-desk-brief]')){
        ui._deskBrief=null;ui._deskBriefBlocked=false;ui._deskBriefCheck=null;ui.els.req.value=ui.els.req.value.replace(/^【工坊交办】[^\n]*\n?/, '');
        ui.els.req.dispatchEvent(new Event('input',{bubbles:true}));_refreshCtxChip();ui.els.req.focus();
        setStatus('已移除原范围和标题，余下文字未发送。');return;
      }
      var b = ev.target && ev.target.closest ? ev.target.closest('.tm-aa-ctx-pin') : null;
      if (!b) return;
      if (_wsRailHost()) _scopeEditorContext(); // Resolve a newly opened volume before toggling its pin.
      if (!ui._ctx.pinned && _wsRailHost() && !_liveEditorContext()) { _refreshCtxChip(); return; }
      ui._ctx = ui._ctx.pinned ? {pinned:false,value:'',_sig:null} : _captureCtxPin();
      _refreshCtxChip(); _wsSchedule();
    });
    setInterval(function () {
      try { if (ui.els && ui.els.panel && ui.els.panel.classList.contains('open')) {
        _refreshCtxChip(); _refreshFileSub(); if (_WS) _wsAutoRestore();
      } } catch (e) {}
    }, 700);
    _refreshCtxChip();
  }

  function _railHeader() {
    return '<div class="ri-drawer-head"><span id="tm-aa-rail-title">会话簿</span><button id="tm-aa-rail-close" type="button" aria-label="关闭会话簿" title="关闭会话簿">'+_icon('close',16)+'</button></div>';
  }
  function _railFeedback() {
    return '<p id="tm-aa-railstatus" role="status" hidden></p><div id="tm-aa-railconfirm" hidden><p></p><button type="button" data-railcancel>取消</button><button type="button" data-railconfirm>继续</button></div>';
  }
  function buildPanel() {
    var panel = document.createElement('div');
    var archive = !!_wsRailHost();
    panel.id = PANEL_ID;
    if (archive) panel.setAttribute('data-r13-archive','');
    panel.setAttribute('role', 'complementary');
    panel.setAttribute('aria-label', '国师 · AI 剧本助手');
    panel.innerHTML = [
      '<div class="tm-aa-resize" id="tm-aa-resize" title="拖动调整宽度"></div>',   // 左缘拖拽调宽
      '<div id="tm-aa-hd">',
      '<button id="tm-aa-rail-tg" aria-label="会话"'+(archive?' aria-controls="tm-aa-rail" aria-expanded="false"':'')+' title="会话（按剧本分开，可切回、改名、分叉）">' + _icon('bars', 16) + '</button>',
      '<span class="tm-aa-ava" aria-hidden="true">师</span>',
      '<span class="hd-tt"><b>国师</b><span class="sub">' + esc(ui.adapter.label || '') + '</span></span>',
      '<span class="tm-aa-hdbtns">',
      '<button id="tm-aa-newchat" aria-label="开始新对话" title="新对话（这一段会话留在侧栏，随时可切回）">' + _icon('plus', 16) + '</button>',
      '<button id="tm-aa-ledger" aria-label="改动史" title="改动史：国师应用过的每一次改动，可逐次撤销">' + _icon('history', 16) + '</button>',
      '<button id="tm-aa-settings" aria-label="设置" title="设置：连接与模型、权限、约定、偏好">' + _icon('gear', 16) + '</button>',
      '<button id="tm-aa-theme" aria-label="切换明暗主题" title="漆案（深色）/ 宣纸（浅色）">' + _icon('contrast', 16) + '</button>',
      '<button id="tm-aa-fs" aria-label="展开或还原" title="展开 / 还原">' + _icon('expand', 16) + '</button>',
      '<button id="tm-aa-x" aria-label="收起" title="收起">' + _icon('close', 16) + '</button>',
      '</span></div>',
      '<div id="tm-aa-progress" aria-hidden="true"></div>',
      '<div id="tm-aa-rail"'+(archive?' role="region" aria-labelledby="tm-aa-rail-title"':'')+'>'+
      (archive?_railHeader():'')+
      '<button id="tm-aa-railnew" type="button">' + _icon('plus', 14) + '新对话</button><input id="tm-aa-railq" type="text" placeholder="搜索会话…" aria-label="搜索会话">'+
      (archive?_railFeedback():'')+
      '<div id="tm-aa-raillist"></div>'+(archive?'':'<button id="tm-aa-railclear" type="button" title="清空全部会话（运行记录与版本说明不受影响）">清空会话</button>')+'</div>',
      '<div id="tm-aa-body">',
      '<div class="tm-aa-search" id="tm-aa-search" hidden><input type="text" id="tm-aa-search-in" placeholder="在对话里查找…"><span class="tm-aa-search-n" id="tm-aa-search-n">0/0</span><button type="button" id="tm-aa-search-prev" title="上一个">↑</button><button type="button" id="tm-aa-search-next" title="下一个">↓</button><button type="button" id="tm-aa-search-x" title="关闭 (Esc)">×</button></div>',
      '<div class="tm-aa-empty" id="tm-aa-empty" style="display:none"></div>',
      '<div class="tm-aa-sec" data-sec="log" style="display:none">对话</div>',
      '<div class="tm-aa-logwrap" id="tm-aa-logwrap" style="display:none"><div class="tm-aa-log" id="tm-aa-loglist"></div><button type="button" class="tm-aa-tobottom" id="tm-aa-tobottom" hidden>' + _icon('down', 13) + '回到最新</button></div>',
      // 旧版固定结果位：回应卡建好之前 ui.els 先指着它们（不显示）
      '<div class="tm-aa-legacy" aria-hidden="true"><div class="tm-aa-summary" id="tm-aa-summary" style="display:none"></div><div class="tm-aa-sec" data-sec="diff" style="display:none"></div><div class="tm-aa-diff" id="tm-aa-difflist" style="display:none"></div><div class="tm-aa-val" id="tm-aa-val" style="display:none"></div>',
      '<div id="tm-aa-actions" style="display:none"><button id="tm-aa-apply">应用到剧本</button><button id="tm-aa-discard">放弃</button></div></div>',
      '<div id="tm-aa-composer"><div class="tm-aa-composer-in">',
      '<div id="tm-aa-ctx" hidden></div>',
      '<div id="tm-aa-mentions" hidden></div>',
      '<div id="tm-aa-attach" hidden></div>',
      '<div id="tm-aa-atpop" class="tm-aa-pop" hidden></div>',
      '<div id="tm-aa-cmdpop" class="tm-aa-pop" hidden></div>',
      '<div id="tm-aa-plusmenu" class="tm-aa-pop" hidden></div>',
      '<div id="tm-aa-permpop" class="tm-aa-pop" hidden>',
      '<div class="mp-h">国师能动到哪一步 · Shift+Tab 轮换</div>',
      '<button type="button" class="tm-aa-pm" data-pm="plan"><span class="pm-dot"></span><span><b>问策</b><span class="pm-d">只读勘察，出一份编号计划给你批，批了才动剧本。</span></span></button>',
      '<button type="button" class="tm-aa-pm" data-pm="review"><span class="pm-dot"></span><span><b>共审</b><span class="pm-d">国师起草改动，你逐项过目后再应用。（默认，最稳）</span></span></button>',
      '<button type="button" class="tm-aa-pm" data-pm="auto"><span class="pm-dot"></span><span><b>放行</b><span class="pm-d">做完且没带来新问题，就直接应用到剧本。适合信得过的批量活。</span></span></button>',
      '<label class="pm-danger"><input type="checkbox" id="tm-aa-perm-danger">允许删除实体、联动改名这类伤筋动骨的写入</label>',
      '<div class="mp-hint">模式和开关会记住。只许改哪几类内容，在「设置 · 权限」里定。</div>',
      '</div>',
      '<div id="tm-aa-modelpop" class="tm-aa-pop" hidden>',
      '<div class="mp-h">连接与模型</div>',
      '<label class="mp-lab">API 地址<input id="tm-aa-api-url" type="text" placeholder="https://api.deepseek.com 或中转地址" autocomplete="off" spellcheck="false"></label>',
      '<label class="mp-lab">API Key<input id="tm-aa-api-key" type="password" placeholder="sk-…" autocomplete="off"></label>',
      '<div class="mp-row"><button type="button" id="tm-aa-api-detect">检测模型</button><button type="button" id="tm-aa-api-test">测试连接</button><span class="mp-st" id="tm-aa-api-st"></span></div>',
      '<label class="mp-lab">主模型<select id="tm-aa-api-model"></select></label>',
      '<input id="tm-aa-api-model-custom" class="tm-aa-input" type="text" placeholder="或手填模型名（列表里没有时）" spellcheck="false" autocomplete="off" style="margin:-4px 0 9px">',
      '<label class="mp-lab">次要模型（三堂会审两官、前情摘要、起标题这些杂活，可省主模型的钱）<select id="tm-aa-api-model2"><option value="">不用 · 都走主模型</option></select></label>',
      '<div class="mp-row mp-end"><button type="button" id="tm-aa-api-save">保存并使用</button></div>',
      '<div class="mp-hint">与正式游戏共用一份（存 tm_api，国师和生图同源）。「检测模型」会真去调这个 API 的模型清单；「测试连接」发一次最小调用，确认工具通道能用。</div>',
      '</div>',
      '<div id="tm-aa-field">',
      '<textarea id="tm-aa-req" placeholder="' + esc(_REQ_PLACEHOLDER) + '" aria-label="对国师说"></textarea>',
      '<span class="tm-aa-charcount" id="tm-aa-charcount" hidden></span>',
      '<div class="tm-aa-fieldbar">',
      '<button type="button" id="tm-aa-plus" class="tm-aa-ib" aria-label="更多能力" title="更多：附件、导入、审阅、问答、讲解、分解编排、三堂会审…">' + _icon('plus', 16) + '</button>',
      '<button type="button" id="tm-aa-perm" class="tm-aa-chip" aria-label="权限模式" title="权限模式：问策 / 共审 / 放行（Shift+Tab 轮换）"></button>',
      '<button type="button" id="tm-aa-attach-btn" class="tm-aa-ib" aria-label="添加附件" title="添加本机文件：小文本和图片可作为附件；大文本只按段在本机查看">' + _icon('clip', 16) + '</button>',
      '<input type="file" id="tm-aa-file" multiple hidden accept="image/*,' + (global.TM.AuthoringLocalReference?.ACCEPT || '.txt,.md,.json,.csv,.tsv,.js,.yml,.yaml,.xml,.html') + '">',
      '<div id="tm-aa-worldkind"><span class="tm-aa-wk-lab">世界类型</span><button type="button" class="tm-aa-wk-opt" data-wk="historical" title="史实剧本：年号、生卒、职官、事件要与正史相符，遇到硬伤会进谏">史实</button><button type="button" class="tm-aa-wk-opt" data-wk="fictional" title="虚构/架空：不受真实历史约束，国师只管设定自洽与平衡">虚构</button></div>',
      '<span class="tm-aa-flex"></span>',
      '<button type="button" id="tm-aa-model" class="tm-aa-chip" title="连接与模型" aria-label="连接与模型"></button>',
      '<button id="tm-aa-go" title="发送（Enter）· 换行（Shift+Enter）" aria-label="发送">' + _icon('send', 17) + '</button>',
      '</div>',
      '</div>',
      '<div class="tm-aa-statusrow"><span id="tm-aa-status" aria-live="polite"></span><button type="button" class="tm-aa-pending" id="tm-aa-pending" hidden title="看待审改动"></button><span id="tm-aa-meter" title="点击查看用量与缓存详情"></span><button type="button" class="tm-aa-ctxring" id="tm-aa-ctxring" hidden aria-label="上下文用量" title="上下文用量 · 点击查看详情"><svg viewBox="0 0 18 18" aria-hidden="true"><circle class="cr-bg" cx="9" cy="9" r="6.5"/><circle class="cr-fg" cx="9" cy="9" r="6.5" stroke-dasharray="40.84" stroke-dashoffset="40.84"/></svg><span class="cr-pct"></span></button></div>',
      '</div></div>',
      '</div>'
    ].join('');
    document.body.appendChild(panel);

    ui.els = {
      panel: panel,
      req: panel.querySelector('#tm-aa-req'),
      charCount: panel.querySelector('#tm-aa-charcount'),
      worldkind: panel.querySelector('#tm-aa-worldkind'),
      go: panel.querySelector('#tm-aa-go'),
      status: panel.querySelector('#tm-aa-status'),
      ctx: panel.querySelector('#tm-aa-ctx'),
      mentions: panel.querySelector('#tm-aa-mentions'),
      atpop: panel.querySelector('#tm-aa-atpop'),
      cmdpop: panel.querySelector('#tm-aa-cmdpop'),   // S6 · / 命令面板
      meter: panel.querySelector('#tm-aa-meter'),
      ctxRing: panel.querySelector('#tm-aa-ctxring'),
      pending: panel.querySelector('#tm-aa-pending'),
      empty: panel.querySelector('#tm-aa-empty'),
      logSec: panel.querySelector('[data-sec="log"]'),
      logWrap: panel.querySelector('#tm-aa-logwrap'),
      log: panel.querySelector('#tm-aa-loglist'),
      toBottom: panel.querySelector('#tm-aa-tobottom'),
      summary: panel.querySelector('#tm-aa-summary'),
      diffSec: panel.querySelector('.tm-aa-legacy [data-sec="diff"]'),
      diff: panel.querySelector('#tm-aa-difflist'),
      val: panel.querySelector('#tm-aa-val'),
      actions: panel.querySelector('#tm-aa-actions'),
      apply: panel.querySelector('#tm-aa-apply'),
      discard: panel.querySelector('#tm-aa-discard'),
      resize: panel.querySelector('#tm-aa-resize'),
      fs: panel.querySelector('#tm-aa-fs'),
      body: panel.querySelector('#tm-aa-body'),
      composer: panel.querySelector('#tm-aa-composer'),
      search: panel.querySelector('#tm-aa-search'),
      searchIn: panel.querySelector('#tm-aa-search-in'),
      searchCount: panel.querySelector('#tm-aa-search-n'),
      theme: panel.querySelector('#tm-aa-theme'),       // 漆案 / 宣纸
      plus: panel.querySelector('#tm-aa-plus'),         // ＋ 能力菜单
      plusmenu: panel.querySelector('#tm-aa-plusmenu'),
      model: panel.querySelector('#tm-aa-model'),       // 连接与模型（弹层）
      modelpop: panel.querySelector('#tm-aa-modelpop'),
      perm: panel.querySelector('#tm-aa-perm'),         // 权限模式（问策/共审/放行）
      permpop: panel.querySelector('#tm-aa-permpop'),
      attach: panel.querySelector('#tm-aa-attach'),     // 附件签行
      rail: panel.querySelector('#tm-aa-rail'),         // 会话抽屉
      raillist: panel.querySelector('#tm-aa-raillist'),
      railTg: panel.querySelector('#tm-aa-rail-tg'),
      settings: panel.querySelector('#tm-aa-settings'),
      ledger: panel.querySelector('#tm-aa-ledger')
    };
    panel.querySelector('#tm-aa-x').addEventListener('click', function() {
      if (panel._fs) _toggleFullscreen();
      panel.classList.remove('open');
      // 剧本工坊停靠态也必须真正关闭并归还正文宽度；此前 CSS 强制 display:flex 导致 × 形同虚设。
      try { document.body.classList.remove('je-guoshi-docked', 'je-guoshi-settings-open'); } catch (e) {}
    });
    var _nc = panel.querySelector('#tm-aa-newchat'); if (_nc) _nc.addEventListener('click', requestNewConversation);   // 真·连续会话：另起新对话
    var _pf = panel.querySelector('#tm-aa-preflight'); if (_pf) _pf.addEventListener('click', function () { runPreflightUI(); });   // 运行时体检(确定性免API)：宿主若自带按钮也接到这里
    if (ui.els.fs) ui.els.fs.addEventListener('click', function () { _toggleFullscreen('user'); });
    if (ui.els.settings) ui.els.settings.addEventListener('click', function () { _toggleSheet('settings'); });
    if (_WS && ui.els.req) ui.els.req.addEventListener('input', function () {
      if (!ui.running && ui._workSession && !ui._wsRestoring) _wsSchedule();
    });
    if (_WS && ui.els.status && ui.els.status.parentNode) {
      var archiveStatus = document.createElement('span');
      archiveStatus.className = 'tm-aa-work-session-status';
      archiveStatus.setAttribute('role', 'status'); archiveStatus.hidden = true;
      ui.els.status.parentNode.appendChild(archiveStatus);
    }
    if (ui.els.ledger) ui.els.ledger.addEventListener('click', function () { _toggleSheet('ledger'); });
    if (ui.els.pending) ui.els.pending.addEventListener('click', function () { _scrollToPending(); });
    if (ui.els.ctxRing) ui.els.ctxRing.addEventListener('click', function () { showUsageUI(); });
    if (ui.els.meter) ui.els.meter.addEventListener('click', function () { showUsageUI(); });
    var _sub = panel.querySelector('#tm-aa-hd .sub');
    if (_sub) { _sub.classList.add('cmdk'); _sub.title = '命令面板（Ctrl+K）'; _sub.addEventListener('click', function () { _openCmdPalette(); }); }
    _ensurePanelResize();   // 左缘拖拽调宽 + 载入持久宽度
    _ensureSearch();        // 对话内查找（Ctrl+F）
    _ensureCtxChip();       // 焦点上下文
    _ensureAtMention();     // @ 提及 + 发送/插话/轮换模式/指令历史的键位
    _ensureCmdPal();        // / 命令面板（Ctrl+K 唤起）
    ui.els.go.addEventListener('click', onGoClick);   // 运行中此键=停止
    ui.els.apply.addEventListener('click', onApply);
    ui.els.discard.addEventListener('click', onDiscard);
    _ensureWorldKind();   // 世界类型（史实/虚构）
    _ensureTheme();       // 漆案 / 宣纸（持久）
    _ensurePlusMenu();    // ＋ 能力菜单
    _ensureRail();        // 会话抽屉
    _ensureModelPop();    // 连接与模型（检测该 API 的真实模型清单）
    _ensurePermPop();     // 权限模式（问策/共审/放行·持久）
    _ensureAttach();      // 附件：曲别针/拖拽/粘贴截图 → 文本内联 + 图片看图通道
    _ensureLogFollow();   // 滚动跟随 + 回到最新
    _renderEmpty();       // 空状态欢迎 + 建议
    ui.els.req.addEventListener('input', _syncEmpty);
    ui.els.req.addEventListener('input', _autoGrowReq);   // 自增高 + 字数
    ui._onDiffPainted = function () {   // 逐项采纳/不要后，应用键上的处数跟着变
      try {
        if (!ui.els || !ui.els.apply || ui._pendingPlan || ui._partialApplyConfirmed) return;
        var t = ui.els.apply.textContent || '';
        if (/^应用 \d+ 处改动$|^仍要应用$/.test(t)) ui.els.apply.textContent = _applyLabel(ui._applyValid !== false, ui._lastDiffs || []);
        _refreshPending();
      } catch (e) {}
    };
    _syncEmpty(); _autoGrowReq();
    return panel;
  }

  function ensurePanel() {
    var p = document.getElementById(PANEL_ID);
    if (!p) p = buildPanel();
    if (_wsRailHost() && !p.hasAttribute('data-r13-archive')) {
      var rail=ui.els.rail;
      p.setAttribute('data-r13-archive','');
      rail.setAttribute('role','region');rail.setAttribute('aria-labelledby','tm-aa-rail-title');
      ui.els.railTg.setAttribute('aria-controls','tm-aa-rail');
      ui.els.railTg.setAttribute('aria-expanded',String(p.classList.contains('railon')));
      rail.querySelector('#tm-aa-railclear')?.remove();
      rail.insertAdjacentHTML('afterbegin',_railHeader());
      ui.els.raillist.insertAdjacentHTML('beforebegin',_railFeedback());
    }
    return p;
  }

  // ── 刀2 · 世界类型（史实/虚构）：写进剧本对象 worldKind；国师 runAuthoringLoop 经 draft.worldKind 自动读取，5 个入口零改 ──
  function _worldKind() {
    try {
      var sc = (ui.adapter && ui.adapter.getScenario) ? ui.adapter.getScenario() : null;
      return (sc && sc.worldKind === 'fictional') ? 'fictional' : 'historical';
    } catch (e) { return 'historical'; }
  }
  function _reflectWorldKind() {
    var box = ui.els && ui.els.worldkind; if (!box) return;
    var cur = _worldKind();
    var btns = box.querySelectorAll('.tm-aa-wk-opt');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].getAttribute('data-wk') === cur);
    }
  }
  function _setWorldKind(v) {
    v = (v === 'fictional') ? 'fictional' : 'historical';
    try {
      var sc = (ui.adapter && ui.adapter.getScenario) ? ui.adapter.getScenario() : null;
      if (sc) {
        sc.worldKind = v;                 // 写进活剧本对象：makeDraft 每次克隆活对象 → draft.worldKind 带过去
        if (ui.draft) ui.draft.worldKind = v;   // 续接会话中已建 draft → 同步本轮
        var app = global.TM_SCENARIO_EDITOR_RESET_APP;
        if (app && typeof app.recordExternalEdit === 'function') app.recordExternalEdit('设置世界类型', 'worldKind=' + v);
      }
    } catch (e) {}
    _reflectWorldKind();
    setStatus(v === 'fictional'
      ? '世界类型已设为「虚构」——国师按架空/原创世界观创作，不再以真实史实为据（只管设定自洽与平衡）。'
      : '世界类型已设为「史实」——国师按正史考据创作（年号/生卒/职官相符，遇硬伤进谏）。');
  }
  function _ensureWorldKind() {
    var box = ui.els && ui.els.worldkind; if (!box) return;
    box.addEventListener('click', function (ev) {
      var b = (ev.target && ev.target.closest) ? ev.target.closest('.tm-aa-wk-opt') : null;
      if (b) _setWorldKind(b.getAttribute('data-wk'));
    });
    _reflectWorldKind();   // 初始反映剧本当前 worldKind
  }

  // ── 漆案（深色·默认）/ 宣纸（浅色）·持久 ──
  var THEME_KEY = 'tm_aa_theme';
  function _setTheme(next) {
    var p = ui.els && ui.els.panel; if (!p) return;
    p.setAttribute('data-theme', next === 'light' ? 'light' : 'dark');
    try { localStorage.setItem(THEME_KEY, next === 'light' ? 'light' : 'dark'); } catch (e) {}
  }
  function _ensureTheme() {
    var p = ui.els && ui.els.panel; if (!p) return;
    var saved = 'dark';
    try { saved = localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark'; } catch (e) {}
    p.setAttribute('data-theme', saved);
    if (ui.els.theme) ui.els.theme.addEventListener('click', function () {
      var next = p.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      _setTheme(next);
      setStatus(next === 'light' ? '换成宣纸（浅色）' : '换成漆案（深色）');
    });
  }

  // ── ＋ 能力菜单：附件与素材 / 只读的问与审 / 大活 / 存档（全部走既有运行器） ──
  var _PLUS_ITEMS = [
    { h: '附件与素材' },
    { act: 'attach', ic: 'clip', t: '添加附件', d: '小文本作参考，截图走看图；大文本改走本机资料' },
    { act: 'local-reference', ic: 'book', t: '本机资料 · 大文件', d: '按段查看、查找；资料不随国师发送' },
    { act: 'import', ic: 'import', t: '导入素材', d: '粘一段史料或设定，国师抽成人物、势力、事件入草稿' },
    { act: 'batch', ic: 'layers', t: '批量扩写', d: '一次新增一批同类实体，照现有范例的笔法' },
    { act: 'bundle', ic: 'box', t: '实体捆绑', d: '把一个势力连同人物、关系打包，跨剧本复用' },
    { h: '只读，不改剧本' },
    { act: 'preflight', ic: 'pulse', t: '运行时体检', d: '确定性检查，免 API，查会挡住开局的硬伤' },
    { act: 'review', ic: 'search', t: '审阅出报告', d: '平衡、史实、可玩性、缺口；输入框可写审阅重点' },
    { act: 'qa', ic: 'chat', t: '剧本问答', d: '先在输入框写问题，国师查证后回答' },
    { act: 'explain', ic: 'book', t: '讲解剧本', d: '给接手的人讲格局、人物、上手要点' },
    { h: '大活' },
    { act: 'orchestrate', ic: 'route', t: '分解编排', d: '大需求拆成子任务逐个做，共用一份草稿' },
    { act: 'critics', ic: 'scale', t: '三堂会审', d: '国师拟稿，史官查史实、谏官批平衡，再据谏修订' },
    { act: 'auto-select', ic: 'sparkle', t: '自动选择工作方式', d: '只管下一次：由国师在直接改、先计划、编排、会审里择一' },
    { h: '存档' },
    { act: 'checkpoint', ic: 'save', t: '存检查点', d: '把当前剧本存为可回退的存档点' },
    { act: 'undo', ic: 'undo', t: '撤销上次应用', d: '回到上次应用国师改动之前' },
    { act: 'ledger', ic: 'history', t: '改动史', d: '国师应用过的每一次改动，可逐次撤销' }
  ];
  function _plusClose() { if (ui.els && ui.els.plusmenu) { ui.els.plusmenu.hidden = true; ui.els.plus.classList.remove('on'); } }
  // ＋菜单与 / 命令面板共用的能力派发（S6·CC slash commands 对照）
  function _plusAct(act) {
    if (act === 'preflight') runPreflightUI();
    else if (act === 'auto-select') _armAutoMode();
    else if (act === 'review') runReview();
    else if (act === 'qa') runQaUI();
    else if (act === 'explain') runExplainUI();
    else if (act === 'orchestrate') runOrchestratedUI();
    else if (act === 'critics') _armCritics();
    else if (act === 'checkpoint') manualCheckpoint();
    else if (act === 'undo') _undoLatest();
    else if (act === 'attach') { var fin = ui.els && ui.els.panel && ui.els.panel.querySelector('#tm-aa-file'); if (fin) fin.click(); }
    else if (act === 'local-reference') _openLocalReference();
    else if (act === 'import' || act === 'batch' || act === 'bundle' || act === 'ledger' || act === 'settings' || act === 'keys' || act === 'macros') _toggleSheet(act, true);
  }

  // ── / 命令面板：行首敲 / 即出，边敲边筛，↑↓ 选，Enter 执行；「/审阅 平衡性」式参数回填输入框。Ctrl+K 亦可唤起。 ──
  function _cmdDefs() {
    return [
      { k: 'new', t: '新对话', d: '另起新会话（旧的留在会话侧栏，可切回）', ic: 'plus', run: function () { requestNewConversation(); } },
      { k: 'sessions', t: '会话', d: '打开会话侧栏', ic: 'bars', run: function () { if (ui.els.railTg) ui.els.railTg.click(); } },
      { k: 'ledger', t: '改动史', d: '国师应用过的改动，逐次可撤销', ic: 'history', run: function () { _plusAct('ledger'); } },
      { k: 'review', t: '审阅出报告', d: '全面体检，可带重点：/审阅 平衡性', ic: 'search', run: function () { _plusAct('review'); } },
      { k: 'qa', t: '剧本问答', d: '就剧本提问：/剧本问答 谁掌兵权', ic: 'chat', run: function () { _plusAct('qa'); } },
      { k: 'explain', t: '讲解剧本', d: '给接手的人讲格局与上手要点', ic: 'book', run: function () { _plusAct('explain'); } },
      { k: 'preflight', t: '运行时体检', d: '确定性检查，免 API', ic: 'pulse', run: function () { _plusAct('preflight'); } },
      { k: 'orchestrate', t: '分解编排', d: '大需求拆子任务：/分解编排 重做经济', ic: 'route', run: function () { _plusAct('orchestrate'); } },
      { k: 'critics', t: '三堂会审', d: '拟稿＋史官＋谏官（下一次发送生效）', ic: 'scale', run: function () { _plusAct('critics'); } },
      { k: 'auto', t: '自动选择工作方式', d: '下一次发送由国师择一种做法', ic: 'sparkle', run: function () { _plusAct('auto-select'); } },
      { k: 'import', t: '导入素材', d: '少量史料/设定文本 → 实体入草稿', ic: 'import', run: function () { _plusAct('import'); } },
      { k: 'local-reference', t: '本机资料', d: '只在本机按段查看大文件', ic: 'book', run: function () { _openLocalReference(); } },
      { k: 'batch', t: '批量扩写', d: '一次新增一批同类实体', ic: 'layers', run: function () { _plusAct('batch'); } },
      { k: 'bundle', t: '实体捆绑', d: '势力连人物、关系打包导出/导入', ic: 'box', run: function () { _plusAct('bundle'); } },
      { k: 'macros', t: '模板', d: '存常用指令，一键填进输入框', ic: 'scroll', run: function () { _plusAct('macros'); } },
      { k: 'changelog', t: '版本说明', d: '汇总已应用的改动，零 token', ic: 'scroll', run: function () { runChangelogUI(); } },
      { k: 'fork', t: '分叉会话', d: '把当前会话复制一份分头演化（原线不动）', ic: 'branch', run: function () { if (ui._sessId) forkSession(ui._sessId); else setStatus('眼下没有会话（先聊一轮，或从侧栏选一条）'); } },
      { k: 'conv', t: '创作约定', d: '全局＋本剧本两层约定（每次都会遵守）', ic: 'scroll', run: function () { showConventionsUI(); } },
      { k: 'initconv', t: '初始化约定', d: '通读剧本，提炼值得沿用的约定（可逐条记住）', ic: 'sparkle', run: function () { ui.els.req.value = '【梳理创作约定】通读剧本，总结 5-10 条值得长期沿用的创作约定（命名规律、文风与称谓、数值区间、结构惯例、世界观基调）。每确认一条就调用 recordConvention 记录一条；报告 findings 也逐条列出这些约定及其依据。不评质量问题，只提炼惯例。'; runReview(); } },
      { k: 'memories', t: '记忆册', d: '国师存下的跨会话记忆（可删）', ic: 'book', run: function () { showMemoriesUI(); } },
      { k: 'skills', t: '技能册', d: '可用技能（内置、能力包、自存）', ic: 'sparkle', run: function () { showSkillsUI(); } },
      { k: 'packs', t: '能力包', d: '技能＋约定的打包单元（启停/导入/导出）', ic: 'box', run: function () { showPacksUI(); } },
      { k: 'usage', t: '用量·上下文', d: '本轮 token 构成与上下文占比', ic: 'pulse', run: function () { showUsageUI(); } },
      { k: 'compact', t: '压缩前情', d: '把长对话压成前情摘要，续着聊不断片', ic: 'layers', run: function () { runCompactUI(); } },
      { k: 'checkpoint', t: '存检查点', d: '当前剧本存为可回退的存档点', ic: 'save', run: function () { _plusAct('checkpoint'); } },
      { k: 'undo', t: '撤销上次应用', d: '回到上次应用之前', ic: 'undo', run: function () { _plusAct('undo'); } },
      { k: 'perm-plan', t: '权限·问策', d: '只读出计划，批了才动剧本', ic: 'shield', run: function () { var p = _loadPerm(); p.mode = 'plan'; _applyPerm(p); setStatus(_PERM_TIP.plan); } },
      { k: 'perm-review', t: '权限·共审', d: '改动经你过目后应用（默认）', ic: 'shield', run: function () { var p = _loadPerm(); p.mode = 'review'; _applyPerm(p); setStatus(_PERM_TIP.review); } },
      { k: 'perm-auto', t: '权限·放行', d: '做完且没带来新问题就直接应用', ic: 'shield', run: function () { var p = _loadPerm(); p.mode = 'auto'; _applyPerm(p); setStatus(_PERM_TIP.auto); } },
      { k: 'notify', t: '完成通知', d: '页面在后台时，跑完弹系统通知（开/关）', ic: 'bell', run: function () { _toggleNotify(); } },
      { k: 'microplan', t: '歧义先对齐', d: '需求有几种做法时先给微计划确认（开/关）', ic: 'chat', run: function () { _toggleMicroPlan(); } },
      { k: 'stream', t: '实时显示', d: '国师边想边说，字一个个冒出来（开/关）', ic: 'pen', run: function () { _setStreamPref(!_streamOn()); } },
      { k: 'web', t: '联网查资料', d: '国师读网页查史料（开/关·每个网站先问你）', ic: 'globe', run: function () { _setWebPref(!_webOn()); } },
      { k: 'settings', t: '设置', d: '连接与模型、权限、约定、偏好', ic: 'gear', run: function () { _plusAct('settings'); } },
      { k: 'theme', t: '切换主题', d: '漆案（深色）/ 宣纸（浅色）', ic: 'contrast', run: function () { if (ui.els.theme) ui.els.theme.click(); } },
      { k: 'keys', t: '快捷键', d: '国师面板里的键位', ic: 'keyboard', run: function () { _plusAct('keys'); } }
    ];
  }
  function _cmdQuery() {
    var v = (ui.els && ui.els.req ? ui.els.req.value : '') || '';
    if (v.charAt(0) !== '/') return null;
    var sp = v.indexOf(' ');
    return { cmd: (sp > 0 ? v.slice(1, sp) : v.slice(1)).trim().toLowerCase(), arg: sp > 0 ? v.slice(sp + 1) : '' };
  }
  // 浮层上下自适应：上方空间不足（欢迎态时输入区贴近顶部）→ 翻到下方
  function _popPlace(pop) {
    function place() {
      try {
        var pb = ui.els.panel.getBoundingClientRect(), cb = pop.parentElement.getBoundingClientRect();
        pop.classList.toggle('below', (cb.top - pb.top) < 300);
      } catch (e) {}
    }
    place();
    // 同一输入事件里 _syncEmpty 可能撤掉空态——布局稳定后复测一次
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(place);
  }
  function _hideCmdPop() { ui._cmdActive = false; ui._cmdIdx = 0; if (ui.els && ui.els.cmdpop) ui.els.cmdpop.hidden = true; }
  function _showCmdPop() {
    var pop = ui.els && ui.els.cmdpop; if (!pop) return;
    var pq = _cmdQuery();
    if (pq == null) { if (ui._cmdActive) _hideCmdPop(); return; }
    var list = _cmdDefs().filter(function (c) { return !pq.cmd || (c.t + ' ' + c.d + ' ' + c.k).toLowerCase().indexOf(pq.cmd) >= 0; });
    if (!list.length) { _hideCmdPop(); return; }
    ui._cmdActive = true;
    if (!ui._cmdIdx || ui._cmdIdx >= list.length) ui._cmdIdx = 0;
    pop.innerHTML = '<div class="tm-aa-cmdhd">命令 · ↑↓ 选 · Enter 执行 · Esc 关</div>' + list.map(function (c, i) {
      return '<button type="button" class="tm-aa-cmditem' + (i === ui._cmdIdx ? ' on' : '') + '" data-k="' + esc(c.k) + '"><span class="cmd-ic">' + _icon(c.ic || 'chevron', 15) + '</span><span><b>' + esc(c.t) + '</b><span class="cmd-d">' + esc(c.d) + '</span></span><span class="cmd-k">/' + esc(c.k) + '</span></button>';
    }).join('');
    pop.hidden = false;
    _popPlace(pop);
  }
  function _execCmd(k) {
    var pq = _cmdQuery() || { arg: '' };
    var def = null;
    _cmdDefs().forEach(function (c) { if (!def && c.k === k) def = c; });
    _hideCmdPop();
    if (!def) return;
    if (ui.running && k !== 'sessions' && k !== 'theme' && k !== 'keys' && k !== 'ledger' && k !== 'settings') { setStatus('国师还在忙，先停下再用「' + def.t + '」'); return; }
    ui.els.req.value = pq.arg || '';   // 「/命令 参数」→ 参数回填输入框供运行器取用
    _autoGrowReq();
    def.run();
  }
  function _openCmdPalette() {
    if (!ui.els || !ui.els.req) return;
    var p = ui.els.panel; if (p && !p.classList.contains('open')) _openPanel();
    ui.els.req.value = '/'; _autoGrowReq();
    try { ui.els.req.focus(); ui.els.req.setSelectionRange(1, 1); } catch (e) {}
    ui._cmdIdx = 0; _showCmdPop();
  }
  function _ensureCmdPal() {
    if (ui._cmdWired || !ui.els || !ui.els.req) return;
    ui._cmdWired = true;
    ui._cmdIdx = 0;
    ui.els.req.addEventListener('input', _showCmdPop);
    ui.els.req.addEventListener('keydown', function (ev) {
      if (!ui._cmdActive) return;
      var items = ui.els.cmdpop ? ui.els.cmdpop.querySelectorAll('.tm-aa-cmditem') : [];
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (!items.length) return;
        ui._cmdIdx = (ui._cmdIdx + (ev.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length;
        for (var i = 0; i < items.length; i++) items[i].classList.toggle('on', i === ui._cmdIdx);
        try { items[ui._cmdIdx].scrollIntoView({ block: 'nearest' }); } catch (e) {}
        return;
      }
      if ((ev.key === 'Enter' || ev.keyCode === 13 || ev.key === 'Tab') && !ev.isComposing) {
        ev.preventDefault();
        var el = items[ui._cmdIdx];
        if (el) _execCmd(el.getAttribute('data-k'));
        return;
      }
      if (ev.key === 'Escape') { ev.stopPropagation(); _hideCmdPop(); }
    });
    if (ui.els.cmdpop) ui.els.cmdpop.addEventListener('mousedown', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.tm-aa-cmditem') : null;
      if (b) { ev.preventDefault(); _execCmd(b.getAttribute('data-k')); }
    });
    document.addEventListener('keydown', function (ev) {   // Ctrl/⌘+K 唤起（工坊不再另挂一份）
      if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'k' || ev.key === 'K')) {
        var p = ui.els.panel; if (!p) return;
        if (!p.classList.contains('open') && !document.body.classList.contains('je-guoshi-docked')) return;
        ev.preventDefault();
        _openCmdPalette();
      }
    });
    document.addEventListener('click', function (ev) { if (ui._cmdActive && ui.els.cmdpop && !ui.els.cmdpop.contains(ev.target) && ev.target !== ui.els.req) _hideCmdPop(); });
  }
  function _ensurePlusMenu() {
    var btn = ui.els && ui.els.plus, menu = ui.els && ui.els.plusmenu;
    if (!btn || !menu || ui._plusBound) return;
    ui._plusBound = true;
    menu.innerHTML = _PLUS_ITEMS.filter(function(it){return it.act!=='local-reference'||_localReferenceAvailable();}).map(function (it) {
      if (it.h) return '<div class="mi-h">' + esc(it.h) + '</div>';
      return '<button type="button" class="tm-aa-mi" data-act="' + it.act + '"><span class="mi-ic">' + _icon(it.ic) + '</span><span><span class="mi-t">' + esc(it.t) + '</span><span class="mi-d">' + esc(it.d) + '</span></span></button>';
    }).join('');
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      menu.hidden = !menu.hidden;
      btn.classList.toggle('on', !menu.hidden);
      if (!menu.hidden) { _permPopClose(); _modelPopClose(); _popPlace(menu); }
    });
    menu.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.tm-aa-mi') : null;
      if (!b) return;
      _plusClose();
      var act = b.getAttribute('data-act');
      if (ui.running && act !== 'ledger' && act !== 'attach') { setStatus('国师还在忙，先停下再用「' + ((b.querySelector('.mi-t') || b).textContent || '').slice(0, 8) + '」'); return; }
      _plusAct(act);
    });
    document.addEventListener('click', function (ev) {
      if (!menu.hidden && !menu.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) _plusClose();
    });
    document.addEventListener('keydown', function (ev) {   // Esc 关能力菜单
      if (ev.key === 'Escape' && !menu.hidden) { _plusClose(); ev.stopPropagation(); }
    });
  }

  // ── 会话侧栏（抽屉）：搜索 + 按日期分组；点哪条切哪条（连剧本一起切） ──
  function _railGroupOf(ts) {
    var d = new Date(); d.setHours(0, 0, 0, 0);
    var day0 = d.getTime();
    if (ts >= day0) return '今天';
    if (ts >= day0 - 86400000) return '昨天';
    if (ts >= day0 - 6 * 86400000) return '七日内';
    return '更早';
  }
  function _renderRail(query) {
    var list = ui.els && ui.els.raillist; if (!list) return;
    var l = listSessions(query), fk = _WS ? _wsScope().key : _fileKey();
    var archive=ui.els.panel.hasAttribute('data-r13-archive'), focused=document.activeElement;
    if (archive) {
      var count = Object.create(null);
      listSessions('').forEach(function (m) {
        var label=_wsRailLabel(m), bucket=count[label] || (count[label]=new Set());
        if (m.fileKey) bucket.add(m.fileKey);
      });
      var outArchive=[], group=null;
      l.forEach(function(m) {
        if (!m || !m.id) return;
        var heading=_railGroupOf(m.ts || 0), current=m.id===ui._sessId || m.id===ui._wsViewingId;
        if (heading!==group) { outArchive.push('<div class="rail-sec">'+heading+'</div>'); group=heading; }
        var rid=esc(m.id), label=_wsRailLabel(m), suffix=count[label] && count[label].size>1 ? ' · '+String(m.fileKey || '').slice(-6) : '';
        var d=new Date(m.ts || m.created || 0), when=Number.isFinite(d.getTime()) && (m.ts || m.created) ?
          '<time datetime="'+d.toISOString()+'">'+esc(d.toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' '+d.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}))+'</time>' : '';
        outArchive.push('<div class="rail-item'+(current?' on':'')+'" data-sess="'+rid+'"'+(current?' data-current="true"':'')+'>'+
          '<button class="ri-open" type="button" data-open="'+rid+'"'+(current?' aria-current="true"':'')+'>'+
          '<span class="ri-req" title="'+esc(m.title || '（未命名会话）')+'">'+esc(m.title || '（未命名会话）')+'</span>'+
          '<span class="ri-meta"><span class="ri-file">'+esc(label+suffix)+'</span>'+when+
          (m.bodyLag?'<span>本轮未存</span>':current?'<span class="ri-current">'+(ui._wsReadOnly?'只读':'当前')+'</span>':!m.format?'<span>旧档</span>':'')+
          '</span></button><span class="ri-actions">'+
          (m.format && m.fileKey===fk?'<button type="button" class="ri-fork" data-fork="'+rid+'" aria-label="分叉会话" title="分叉会话">'+_icon('branch',13)+'</button>':'')+
          '<button type="button" class="ri-ren" data-ren="'+rid+'" aria-label="改名" title="改名">'+_icon('pen',13)+'</button></span></div>');
      });
      if (outArchive.length) {
        var focusId=focused && list.contains(focused) && (focused.getAttribute('data-open') || focused.getAttribute('data-ren') || focused.getAttribute('data-fork'));
        var focusType=focusId && (focused.hasAttribute('data-open')?'data-open':focused.hasAttribute('data-ren')?'data-ren':'data-fork');
        if (list.querySelector('.ri-rename')) return; // Keep the exact text while the author is typing a title.
        list.innerHTML=outArchive.join('');
        if (focusId) Array.from(list.querySelectorAll('['+focusType+']')).find(function(el){return el.getAttribute(focusType)===focusId;})?.focus({preventScroll:true});
        return;
      }
    }
    if (!l.length) { list.innerHTML = '<div class="rail-empty">' + (query ? '没有与「' + esc(String(query).slice(0, 20)) + '」相符的会话。' : '还没有会话。发出第一句话以后，这里按日期列出会话，点一下就能切回去（连剧本一起切）。') + '</div>'; return; }
    var out = [], lastGrp = null;
    l.forEach(function (m) {
      if (!m || !m.id) return;
      var g = _railGroupOf(m.ts || 0);
      if (g !== lastGrp) { out.push('<div class="rail-sec">' + g + '</div>'); lastGrp = g; }
      var other = m.fileKey && m.fileKey !== fk;
      var noBody = !m.format && !_sessBody(m.id);
      out.push('<div class="rail-item' + (m.id === ui._sessId ? ' on' : '') + '" data-sess="' + esc(m.id) + '" title="'
        + (other ? '只读查看「' + esc(m.fileLabel || '') + '」的工作会话' : '点一下接着这段会话') + (noBody ? '（正文因容量已清，只剩档卡）' : '') + '">'
        + '<div class="ri-req">' + esc(m.title || '（未命名会话）') + '</div>'
        + '<div class="ri-meta">' + (other ? '<span class="ri-file">⇄ ' + esc(m.fileLabel || '?') + '</span> · ' : (m.fileLabel ? esc(m.fileLabel) + ' · ' : ''))
        + (m.msgs || 0) + ' 条' + (m.bodyLag ? ' · 本轮未存' : '') + (m.kind ? ' · ' + esc(m.kind) : '') + '</div>'
        + '<button type="button" class="ri-fork" data-fork="' + esc(m.id) + '" title="分叉（复制一份分头演化）">' + _icon('branch', 13) + '</button>'
        + '<button type="button" class="ri-ren" data-ren="' + esc(m.id) + '" title="改名">' + _icon('pen', 13) + '</button>'
        + '<button type="button" class="ri-del" data-del="' + esc(m.id) + '" title="删除">×</button>'
        + '</div>');
    });
    list.innerHTML = out.join('');
  }
  function _wsRailLabel(meta) {
    var scope=_wsScope(), id=meta && meta.projectId, app=global.TM_SCENARIO_EDITOR_RESET_APP;
    var saved=id && app && app.state.projectLibrary.find(function(row){return row.id===id;});
    return String(saved && saved.name || meta && meta.fileKey===scope.key && scope.projectLabel || meta && meta.fileLabel || '未命名案卷');
  }
  function _railOpen(focus) {
    var panel=ui.els && ui.els.panel;
    if (!panel) return;
    _closeSheet();
    panel.classList.add('railon');
    ui.els.railTg.classList.add('on');
    ui.els.railTg.setAttribute('aria-expanded','true');
    _renderRail(ui._railQ || ''); _wsList();
    if (focus) panel.querySelector('#tm-aa-railq')?.focus({preventScroll:true});
  }
  function _railClose(focus) {
    if (!ui.els || !ui.els.panel) return;
    ui.els.panel.classList.remove('railon');
    if (ui.els.railTg) {
      ui.els.railTg.classList.remove('on');
      ui.els.railTg.setAttribute('aria-expanded','false');
      if (focus) ui.els.railTg.focus({preventScroll:true});
    }
    _wsRailCancel();
    var status=ui.els.panel.querySelector('#tm-aa-railstatus');
    if (status) { status.hidden=true; status.textContent=''; }
  }
  function _wsRenameRail(button) {
    var row=button.closest('.rail-item'), id=button.getAttribute('data-ren'), title=row && row.querySelector('.ri-req');
    if (!row || !title || row.querySelector('form')) return;
    var form=document.createElement('form'), input=document.createElement('input');
    form.className='ri-rename'; input.maxLength=60; input.value=title.textContent;
    input.setAttribute('aria-label','新会话名'); input.required=true;
    var save=document.createElement('button'), cancel=document.createElement('button');
    save.type='submit';save.textContent='保存';cancel.type='button';cancel.textContent='取消';
    form.append(input,cancel,save);row.appendChild(form);input.select();input.focus({preventScroll:true});
    function done() { form.remove(); _renderRail(ui._railQ || ''); }
    cancel.addEventListener('click',done);
    form.addEventListener('keydown',function(e){if(e.key==='Escape'){e.stopPropagation();e.preventDefault();done();}});
    form.addEventListener('submit',async function(e) {
      e.preventDefault(); save.disabled=true; cancel.disabled=true;
      if (!await renameSession(id,input.value)) {
        save.disabled=false; cancel.disabled=false;
        _wsRailMessage('会话名未保存，请核对后重试。',true); return;
      }
      done();
    });
  }
  function _ensureRail() {
    if (!ui.els || !ui.els.railTg || ui._railBound) return;
    ui._railBound = true;
    ui.els.railTg.addEventListener('click', function () {
      if (ui.els.panel.classList.contains('railon')) _railClose(true);
      else _railOpen(true);
    });
    // 点抽屉外（遮罩）收起
    if (ui.els.body) ui.els.body.addEventListener('mousedown', function (ev) { if (ui.els.panel.classList.contains('railon') && ev.target === ui.els.body) _railClose(); });
    ui.els.panel.addEventListener('click', function (ev) {
      if (!ui.els.panel.classList.contains('railon')) return;
      if (ui.els.rail.contains(ev.target) || ui.els.railTg.contains(ev.target)) return;
      _railClose();
    }, true);
    var _rq = ui.els.panel.querySelector('#tm-aa-railq');
    if (_rq) {
      _rq.addEventListener('input', function () {
        ui._railQ = _rq.value.trim(); _wsRailCancel();
        ui.els.raillist.querySelector('.ri-rename')?.remove();
        _renderRail(ui._railQ);
      });
    }
    var _rn = ui.els.panel.querySelector('#tm-aa-railnew');
    if (_rn) _rn.addEventListener('click', function () {
      if (ui.els.panel.hasAttribute('data-r13-archive')) requestNewConversation();
      else { newConversation(); _renderRail(ui._railQ || ''); _railClose(); }
    });
    if (ui.els.rail) {
      ui.els.rail.addEventListener('click',function(e){
        if (e.target.closest('#tm-aa-rail-close')) { _railClose(true); return; }
        if (e.target.closest('[data-railconfirm]')) {
          var offer=ui._wsRailOffer;
          _wsRailCancel();
          if (offer) _wsRailAction(offer.kind,offer.id,offer);
        } else if (e.target.closest('[data-railcancel]')) {
          _wsRailCancel();ui.els.rail.querySelector('#tm-aa-railq')?.focus({preventScroll:true});
        }
      });
      ui.els.rail.addEventListener('keydown',function(e){
        if (e.key==='Escape') { e.stopPropagation(); e.preventDefault(); _railClose(true); }
      });
    }
    var _rc = ui.els.panel.querySelector('#tm-aa-railclear');
    if (_rc) _rc.addEventListener('click', function () {
      if (!_rc._armed) { _rc._armed = true; _rc.textContent = '再点一下，清空全部会话'; setTimeout(function () { _rc._armed = false; _rc.textContent = '清空会话'; }, 3000); return; }
      _rc._armed = false; _rc.textContent = '清空会话';
      Promise.resolve(clearSessions()).then(function () { _renderRail(ui._railQ || ''); });
    });
    if (ui.els.raillist) ui.els.raillist.addEventListener('click', function (ev) {
      if (ui.els.panel.hasAttribute('data-r13-archive')) {
        var newOpen=ev.target.closest('[data-open]'), newRen=ev.target.closest('[data-ren]'), newFork=ev.target.closest('[data-fork]');
        if (newOpen) { _wsRailCancel(); switchSession(newOpen.getAttribute('data-open')); }
        else if (newRen) _wsRenameRail(newRen);
        else if (newFork) { _wsRailCancel(); forkSession(newFork.getAttribute('data-fork')); }
        return;
      }
      var del = ev.target && ev.target.closest ? ev.target.closest('.ri-del') : null;
      if (del) { deleteSession(del.getAttribute('data-del')); _renderRail(ui._railQ || ''); return; }
      var fk8 = ev.target && ev.target.closest ? ev.target.closest('.ri-fork') : null;
      if (fk8) { if (ui.running) { setStatus('国师还在忙，先停下再分叉'); return; } forkSession(fk8.getAttribute('data-fork')); _renderRail(ui._railQ || ''); return; }
      var ren = ev.target && ev.target.closest ? ev.target.closest('.ri-ren') : null;
      if (ren) {
        var rid = ren.getAttribute('data-ren'), row = ren.closest('.rail-item');
        var cur = (row && row.querySelector('.ri-req') || {}).textContent || '';
        var nv = null; try { nv = window.prompt('给这段会话改个名', cur); } catch (e) {}
        if (nv != null && renameSession(rid, nv)) { _renderRail(ui._railQ || ''); setStatus('改好了'); }
        return;
      }
      var it = ev.target && ev.target.closest ? ev.target.closest('.rail-item') : null;
      if (!it) return;
      switchSession(it.getAttribute('data-sess'));
      _renderRail(ui._railQ || '');
      _railClose();
    });
    ui._onSessionsChange = function () { if (ui.els.panel.classList.contains('railon')) _renderRail(ui._railQ || ''); _refreshEmptyRecent(); };   // 会话落盘/删除 → 侧栏活刷新
    ui._onHistoryChange = function () { if (ui.els.panel.classList.contains('railon')) _renderRail(ui._railQ || ''); };    // 兼容旧钩子(标记已应用等)
  }

  // ── API 连接 · 模型选择（模型徽即入口·owner 定案）：地址+Key → 真调该 API 的模型清单接口 → 下拉选定即用。
  //    存全游戏共用 tm_api·并 best-effort 镜像回游戏存档 P.ai(tm_P_lite/tm_P·与工坊 API 模态同构——
  //    loadEditorApiConfig 以「游戏存档有 key」为优先源·不镜像则此处新配置会被存档压掉)。 ──
  function _loadApiCfg() { try { return (AA && typeof AA.loadEditorApiConfig === 'function') ? AA.loadEditorApiConfig() : {}; } catch (e) { return {}; } }
  function _saveApiCfg(url, key, model, model2) {
    try {
      var cur = {}; try { cur = JSON.parse(localStorage.getItem('tm_api') || '{}') || {}; } catch (e0) {}
      cur.url = url; cur.key = key; if (model) cur.model = model; cur.model2 = model2 || '';
      localStorage.setItem('tm_api', JSON.stringify(cur));
      ['tm_P_lite', 'tm_P'].forEach(function (k) {
        try {
          var o = JSON.parse(localStorage.getItem(k) || 'null');
          if (o && o.ai) { o.ai.url = url; o.ai.key = key; if (model) o.ai.model = model; o.ai.model2 = model2 || ''; localStorage.setItem(k, JSON.stringify(o)); }
        } catch (e1) {}
      });
      return true;
    } catch (e) { return false; }
  }
  // 检测模型清单：OpenAI 兼容(含 DeepSeek/一切中转) GET {base}/models · Anthropic /v1/models · Gemini /v1beta/models
  function _detectModels(url, key) {
    url = String(url || '').replace(/\/+$/, '');
    var gemini = /generativelanguage\.googleapis\.com/i.test(url) && !/\/v1beta\/openai\//i.test(url);
    var anthropic = !gemini && /api\.anthropic\.com/i.test(url);
    var endpoint, headers = {};
    if (gemini) { endpoint = url.replace(/\/v1beta.*$/i, '') + '/v1beta/models?key=' + encodeURIComponent(key || ''); }
    else if (anthropic) { endpoint = url.replace(/\/v1$/i, '') + '/v1/models'; headers = { 'x-api-key': key || '', 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }; }
    else {
      var base = url.replace(/\/chat\/completions\/?$/i, '');
      if (!/\/v\d+(beta)?$/i.test(base)) base += '/v1';
      endpoint = base + '/models'; headers = { 'Authorization': 'Bearer ' + (key || '') };
    }
    return fetch(endpoint, { headers: headers }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error('HTTP ' + r.status + '：' + String(t).slice(0, 120)); });
      return r.json();
    }).then(function (d) {
      var ids;
      if (gemini) ids = ((d && d.models) || []).map(function (m) { return String((m && m.name) || '').replace(/^models\//, ''); });
      else ids = (((d && d.data) || (d && d.models)) || []).map(function (m) { return m && (m.id || m.name); });
      ids = (ids || []).filter(Boolean).map(String); ids.sort();
      if (!ids.length) throw new Error('这个 API 没给出模型清单，可在下面手填模型名再保存');
      return ids;
    });
  }
  function _refreshModelChip() {
    var el = ui.els && ui.els.model; if (!el) return;
    var cfg = _loadApiCfg();
    var ok = !!(cfg.key && cfg.url);
    var label = ok ? (String(cfg.model || '').slice(0, 40) || '选择模型') : '配置 API';
    el.innerHTML = '<span class="mc-tx">' + esc(label) + '</span>' + _icon('chevron', 11);
    el.title = ok ? ('连接与模型：' + label + (cfg.model2 ? '（杂活走 ' + cfg.model2 + '）' : '')) : '还没配 API，点这里填地址和 Key';
    el.classList.toggle('warn', !ok);
  }
  function _modelPopClose() { if (ui.els && ui.els.modelpop) ui.els.modelpop.hidden = true; }

  // ── S2 · 附件（Claude 桌面端式）：曲别针/拖拽入面板/输入框粘贴截图 → 签行预览 → 发送时
  //    文本文件内联为【附件】上下文·图片走视觉通道（user 消息 images[]·主模型须支持视觉）。 ──
  var _ATT_TEXT_RE = /\.(txt|md|json|jsonl|ndjson|csv|tsv|js|yml|yaml|xml|html?|log|ini)$/i;
  function _localReferenceAvailable() { return !!(global.TM?.AuthoringLocalReference && _wsRailHost()); }
  function _openLocalReference(file) {
    if (!_localReferenceAvailable()) { setStatus('请在正式剧本工坊使用本机资料。'); return false; }
    if (ui._sessionSwitch || ui._wsReadOnly || ui.running || ui._activeUiRun) {
      setStatus('请先结束当前交办或返回活动会话，再打开本机资料。');return false;
    }
    _toggleSheet('local-reference',true);
    if (file) ui._localReference.useFile(file);
    return true;
  }
  function _localReferenceSheet(el) {
    var bridge=global.location?.protocol==='file:' ? global.tianming?.authoringLocalReference : null;
    if (bridge && !['choose','close','open','page','find','edit','move','commit'].every(function(k){return typeof bridge[k]==='function';})) bridge=null;
    if (!ui._localReference) ui._localReference=global.TM.AuthoringLocalReference.create(bridge);
    ui._localReference.mount(_sheetFill(el,'本机资料','').body);
  }
  var _ATT_TEXT_MAX_BYTES = 128 * 1024 * 1024;
  var _ATT_TEXT_INLINE_CHARS = 12000;
  function _attState() {
    if (!ui._att) ui._att = { files: [], images: [], pending: 0, pendingNames: Object.create(null) };
    if (!ui._att.pendingNames) ui._att.pendingNames = Object.create(null);
    return ui._att;
  }
  function _mergeTextAttachments(previous, current) {
    var out = [], byName = Object.create(null);
    (Array.isArray(previous) ? previous : []).concat(Array.isArray(current) ? current : []).forEach(function (f) {
      if (!f || !f.name || typeof f.text !== 'string') return;
      var clean = { name: String(f.name), text: f.text };
      if (byName[clean.name] != null) out[byName[clean.name]] = clean;
      else { byName[clean.name] = out.length; out.push(clean); }
    });
    return out;
  }
  function _renderAttach() {
    var box = ui.els && ui.els.attach; if (!box) return;
    var a = _attState();
    if (!a.files.length && !a.images.length && !a.pending) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = a.images.map(function (u, i) {
      return '<span class="att-chip att-img"><img src="' + u + '" alt="附图"><button type="button" class="att-x" data-k="img" data-i="' + i + '" title="移除">×</button></span>';
    }).join('') + a.files.map(function (f, i) {
      return '<span class="att-chip"><span class="att-ic">' + _icon('book') + '</span><span class="att-nm" title="' + esc(f.name) + '">' + esc(f.name) + '</span><span class="att-sz">' + Math.ceil(f.text.length / 1000) + 'k字</span><button type="button" class="att-x" data-k="file" data-i="' + i + '" title="移除">×</button></span>';
    }).join('') + (a.pending ? '<span class="att-chip att-pending">附件读取中…</span>' : '');
  }
  function _ingestFiles(list) {
    if (_wsRailHost() && (ui._sessionSwitch || ui._wsReadOnly)) return false;
    var a = _attState(), installed = false, local = null, extraLocal = 0;
    Array.prototype.forEach.call(list || [], function (f) {
      if (!f) return;
      if (/^image\//.test(f.type)) {
        if (a.images.length >= 3) { setStatus('图片最多 3 张（已忽略「' + f.name + '」）'); return; }
        if (f.size > 4 * 1024 * 1024) { setStatus('图片过大（>4MB）：' + f.name + ' 已忽略·请截小一点'); return; }
        var rd = new FileReader(); a.pending++;
        rd.onload = function () { a.images.push(String(rd.result)); };
        rd.onerror = function () { setStatus('图片读取失败：' + f.name); };
        rd.onloadend = function () { a.pending = Math.max(0, a.pending - 1); _renderAttach(); if (ui._att===a && _wsRailHost()) _wsSchedule(); };
        _renderAttach();
        rd.readAsDataURL(f);installed=true;
      } else if (_ATT_TEXT_RE.test(f.name) || /^text\//.test(f.type) || f.type === 'application/json') {
        // The existing attachment channel must decode/serialize the whole file.
        // The local-only branch intentionally never enters _att or touches FileReader.
        if (_localReferenceAvailable() && f.size > global.TM.AuthoringLocalReference.INLINE_BYTES) {
          if (!global.TM.AuthoringLocalReference.validTextFile(f)) {
            setStatus('大文件请从「本机资料」选 UTF-8 文本，不会发送。');return;
          }
          if (local) extraLocal++;
          else local=f;
          return;
        }
        if (a.files.length + Object.keys(a.pendingNames || {}).length >= 4) { setStatus('文本附件最多 4 个（已忽略「' + f.name + '」）'); return; }
        if (a.files.some(function (x) { return x && x.name === f.name; }) || (a.pendingNames && a.pendingNames[f.name])) { setStatus('附件名重复，已忽略「' + f.name + '」·请先重命名后再附加'); return; }
        if (f.size > _ATT_TEXT_MAX_BYTES) { setStatus('文件过大（>128MB）：' + f.name + ' 已忽略'); return; }
        var rt = new FileReader(); a.pending++; a.pendingNames[f.name] = true;
        rt.onload = function () { a.files.push({ name: f.name, text: String(rt.result || '') }); };
        rt.onerror = function () { setStatus('文本附件读取失败：' + f.name); };
        rt.onloadend = function () { delete a.pendingNames[f.name]; a.pending = Math.max(0, a.pending - 1); _renderAttach(); if (ui._att===a && _wsRailHost()) _wsSchedule(); };
        _renderAttach();
        rt.readAsText(f);installed=true;
      } else setStatus('暂不支持该类型附件：' + f.name + '（支持文本类与图片）');
    });
    if(local && _openLocalReference(local)) {
      setStatus(extraLocal?'已打开第一份大文件作本机资料，其余大文件未打开。':'已打开本机资料，不作为附件发送。');
      return 'reference';
    }
    return installed?'attachment':false;
  }
  function _attachPrefix() {   // 发送时把文本附件内联进需求（完整正文保留在 readAttachment 分段工具）
    var a = _attState();
    if (!a.files.length) return '';
    return a.files.map(function (f) {
      var head = f.text.slice(0, _ATT_TEXT_INLINE_CHARS);
      return '\n\n【附件 · ' + f.name + ' · 共' + f.text.length + '字】\n' + head + (f.text.length > head.length ? '\n（正文未截断，使用 readAttachment(name="' + f.name + '", offset=' + head.length + ') 继续读取）' : '');
    }).join('') + '\n\n（以上为玩家提供的参考附件·需完整处理时必须分段读完）';
  }
  function _takeTextAttachments() { return _mergeTextAttachments(ui._attachmentCarry, _attState().files); }
  function _takeImages() { var a = _attState(); var im = a.images.slice(0, 3); return im.length ? im : null; }
  function _clearAttach() { ui._att = { files: [], images: [], pending: 0, pendingNames: Object.create(null) }; _renderAttach(); }
  function _ensureAttach() {
    if (!ui.els || ui._attBound) return;
    ui._attBound = true;
    var btn = ui.els.panel.querySelector('#tm-aa-attach-btn'), fin = ui.els.panel.querySelector('#tm-aa-file');
    if (btn && fin) {
      btn.addEventListener('click', function () { fin.click(); });
      fin.addEventListener('change', function () { _ingestFiles(fin.files); fin.value = ''; });
    }
    if (ui.els.attach) ui.els.attach.addEventListener('click', function (ev) {
      var x = ev.target && ev.target.closest ? ev.target.closest('.att-x') : null;
      if (!x) return;
      var a = _attState();
      if (x.getAttribute('data-k') === 'img') a.images.splice(+x.getAttribute('data-i'), 1); else a.files.splice(+x.getAttribute('data-i'), 1);
      _renderAttach();
      if (_wsRailHost()) _wsSchedule();
    });
    var p = ui.els.panel;
    p.addEventListener('dragover', function (ev) { ev.preventDefault(); p.classList.add('tm-aa-drag'); });
    p.addEventListener('dragleave', function (ev) { if (ev.target === p) p.classList.remove('tm-aa-drag'); });
    p.addEventListener('drop', function (ev) {
      ev.preventDefault(); p.classList.remove('tm-aa-drag');
      if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length && _ingestFiles(ev.dataTransfer.files)==='attachment') setStatus('附件已加入（发送时随需求一起交给国师）');
    });
    if (ui.els.req) ui.els.req.addEventListener('paste', function (ev) {
      var fs = ev.clipboardData && ev.clipboardData.files;
      if (fs && fs.length) { ev.preventDefault(); if (_ingestFiles(fs)==='attachment') setStatus('截图已加入附件（发送时走视觉通道·需主模型支持）'); }
    });
  }

  // ── 权限模式（owner 点名的缺失件·CC permission modes 对照）：问策=Plan(只读出计划)·共审=默认(diff 审后应用)·
  //    放行=Accept Edits(校验通过自动应用)。持久 tm_aa_perm·映射到既有引擎旗标(planMode/autonomy/allowDestructive)。 ──
  var PERM_KEY = 'tm_aa_perm';
  var _PM_LABEL = { plan: '问策', review: '共审', auto: '放行' };
  function _loadPerm() {
    var p = { mode: 'review', allowDestructive: true };
    try { var s = JSON.parse(localStorage.getItem(PERM_KEY) || 'null'); if (s && _PM_LABEL[s.mode]) { p.mode = s.mode; p.allowDestructive = s.allowDestructive !== false; } } catch (e) {}
    return p;
  }
  function _applyPerm(p) {
    ui.planMode = p.mode === 'plan';
    ui.autonomy = p.mode === 'auto' ? 'auto' : 'review';
    ui.allowDestructive = p.allowDestructive !== false;
    try { localStorage.setItem(PERM_KEY, JSON.stringify({ mode: p.mode, allowDestructive: p.allowDestructive !== false })); } catch (e) {}
    _refreshPermChip();
    if (ui._workSession && !ui._wsRestoring) {
      _wsEvent('decision', { label: '工作权限已变化', data: { mode: p.mode, allowDestructive: p.allowDestructive !== false } });
      _wsSchedule();
    }
  }
  var _PERM_TIP = {
    plan: '问策：国师只读勘察、出计划，你批了才动剧本',
    review: '共审：国师起草改动，你过目后再应用',
    auto: '放行：做完且没带来新问题，就直接应用到剧本'
  };
  function _refreshPermChip() {
    var el = ui.els && ui.els.perm; if (!el) return;
    var p = _loadPerm();
    el.innerHTML = '<span class="dot"></span>' + esc(_PM_LABEL[p.mode] || '共审');
    el.title = _PERM_TIP[p.mode] + '（Shift+Tab 轮换）';
    el.classList.toggle('pm-auto', p.mode === 'auto');
    el.classList.toggle('pm-plan', p.mode === 'plan');
    if (ui.els.permpop) {
      Array.prototype.forEach.call(ui.els.permpop.querySelectorAll('.tm-aa-pm'), function (b) { b.classList.toggle('on', b.getAttribute('data-pm') === p.mode); });
      var dg = ui.els.permpop.querySelector('#tm-aa-perm-danger'); if (dg) dg.checked = p.allowDestructive !== false;
    }
  }
  function _permPopClose() { if (ui.els && ui.els.permpop) ui.els.permpop.hidden = true; }
  function _ensurePermPop() {
    var btn = ui.els && ui.els.perm, pop = ui.els && ui.els.permpop;
    if (!btn || !pop || ui._permBound) return;
    ui._permBound = true;
    _applyPerm(_loadPerm());   // 启动即按持久模式布防（含引擎旗标）
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      pop.hidden = !pop.hidden;
      if (!pop.hidden) { _plusClose(); _modelPopClose(); _refreshPermChip(); _popPlace(pop); }
    });
    pop.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.tm-aa-pm') : null;
      if (!b) return;
      var p = _loadPerm(); p.mode = b.getAttribute('data-pm');
      _applyPerm(p); _permPopClose();
      setStatus(_PERM_TIP[p.mode]);
    });
    var dg = pop.querySelector('#tm-aa-perm-danger');
    if (dg) dg.addEventListener('change', function () { var p = _loadPerm(); p.allowDestructive = !!dg.checked; _applyPerm(p); setStatus(dg.checked ? '允许删除、联动改名这类写入' : '删除类写入会被拦下，国师只能增改'); });
    document.addEventListener('click', function (ev) { if (!pop.hidden && !pop.contains(ev.target) && ev.target !== btn) _permPopClose(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !pop.hidden) { _permPopClose(); ev.stopPropagation(); } });
    _refreshPermChip();
  }
  function _ensureModelPop() {
    var btn = ui.els && ui.els.model, pop = ui.els && ui.els.modelpop;
    if (!btn || !pop || ui._modelPopBound) return;
    ui._modelPopBound = true;
    var q = function (s) { return pop.querySelector(s); };
    var inUrl = q('#tm-aa-api-url'), inKey = q('#tm-aa-api-key'), sel = q('#tm-aa-api-model'), sel2 = q('#tm-aa-api-model2'), st = q('#tm-aa-api-st');
    function _fill2(ids, cur2) {   // 次要模型下拉:首项恒「不用」·清单同主
      sel2.innerHTML = '<option value="">不用 · 都走主模型</option>';
      (ids || []).forEach(function (id) { var o = document.createElement('option'); o.value = id; o.textContent = id; sel2.appendChild(o); });
      sel2.value = (cur2 && (ids || []).indexOf(cur2) >= 0) ? cur2 : (cur2 || '');
      if (cur2 && sel2.value !== cur2) { var ox = document.createElement('option'); ox.value = cur2; ox.textContent = cur2 + '（当前）'; sel2.appendChild(ox); sel2.value = cur2; }
    }
    function _seed() {
      var cfg = _loadApiCfg();
      inUrl.value = cfg.url || ''; inKey.value = cfg.key || '';
      sel.innerHTML = '';
      if (cfg.model) { var o0 = document.createElement('option'); o0.value = cfg.model; o0.textContent = cfg.model + '（当前）'; sel.appendChild(o0); }
      _fill2([], cfg.model2 || '');
      var mc0 = q('#tm-aa-api-model-custom'); if (mc0) mc0.value = '';
      st.textContent = '';
    }
    btn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      pop.hidden = !pop.hidden;
      if (!pop.hidden) { _plusClose(); _permPopClose(); _seed(); _popPlace(pop); try { inUrl.focus(); } catch (eF) {} }
    });
    var tb = q('#tm-aa-api-test');
    if (tb) tb.addEventListener('click', function () {
      if (!AA || typeof AA.testConnection !== 'function') { st.textContent = '国师核心没载入'; return; }
      st.textContent = '测试中…（先存当前填的再测）'; tb.disabled = true;
      var u0 = inUrl.value.trim(), k0 = inKey.value.trim(), m0 = ((q('#tm-aa-api-model-custom') || {}).value || '').trim() || (sel.value || '').trim();
      if (u0 && k0) _saveApiCfg(u0, k0, m0, (sel2.value || '').trim());
      Promise.resolve().then(function () { return AA.testConnection(); }).then(function (r) {
        st.textContent = (r && r.ok ? '✓ ' : '✗ ') + ((r && r.detail) || '') + (r && r.ok && r.model ? '（' + r.model + '）' : '');
        _refreshModelChip();
      }, function (e) { st.textContent = '✗ ' + ((e && e.message) || e); }).then(function () { tb.disabled = false; });
    });
    q('#tm-aa-api-detect').addEventListener('click', function () {
      var u = inUrl.value.trim(), k = inKey.value.trim();
      if (!u) { st.textContent = '先填 API 地址'; return; }
      st.textContent = '检测中…';
      _detectModels(u, k).then(function (ids) {
        var cur = sel.value || _loadApiCfg().model || '';
        var cur2 = sel2.value || _loadApiCfg().model2 || '';
        sel.innerHTML = '';
        ids.slice(0, 300).forEach(function (id) { var o = document.createElement('option'); o.value = id; o.textContent = id; sel.appendChild(o); });
        if (cur && ids.indexOf(cur) >= 0) sel.value = cur;
        _fill2(ids.slice(0, 300), cur2);
        st.textContent = '✓ 检测到 ' + ids.length + ' 个模型';
      }).catch(function (e) { st.textContent = '✗ ' + ((e && e.message) || e); });
    });
    q('#tm-aa-api-save').addEventListener('click', function () {
      var mc = q('#tm-aa-api-model-custom');
      var u = inUrl.value.trim(), k = inKey.value.trim(), m = ((mc && mc.value) || '').trim() || (sel.value || '').trim(), m2 = (sel2.value || '').trim();
      if (!u || !k) { st.textContent = 'API 地址与 Key 都要填'; return; }
      if (_saveApiCfg(u, k, m, m2)) {
        _refreshModelChip(); _modelPopClose();
        setStatus('连接已保存（全游戏共用）' + (m ? '，主模型 ' + m : '') + (m2 ? '，杂活走 ' + m2 : '') + '，下一次就用');
      } else st.textContent = '保存失败（localStorage 不可用）';
    });
    document.addEventListener('click', function (ev) { if (!pop.hidden && !pop.contains(ev.target) && ev.target !== btn) _modelPopClose(); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && !pop.hidden) { _modelPopClose(); ev.stopPropagation(); } });
    _refreshModelChip();
  }

  function setStatus(t) {
    if (ui.els) ui.els.status.textContent = t || '';
    if (!ui.running && ui._workSession && !ui._wsRestoring && !ui._wsReadOnly) _wsSchedule();
  }

  // 用户主动写操作必须先确认底层持久化成功，再更新按钮或显示成功。
  function _reportUserWriteFailure(error, operation, target) {
    var err = error && typeof error === 'object' ? error : new Error(String(error || '未知错误'));
    var reported = false;
    try {
      if (global.TM && global.TM.errors && typeof global.TM.errors.capture === 'function') {
        global.TM.errors.capture(err, 'authoring-agent.user-write', { operation: operation || 'unknown', target: target || '' });
        reported = true;
      }
    } catch (captureError) {
      if (global.console && typeof global.console.error === 'function') global.console.error('[authoring-agent] 写失败诊断记录异常', captureError);
    }
    if (!reported && global.console && typeof global.console.error === 'function') {
      global.console.error('[authoring-agent] 用户写操作失败', operation || 'unknown', target || '', err);
    }
    return err;
  }
  function _commitUserWrite(opts) {
    opts = opts || {};
    var result;
    try {
      if (typeof opts.run !== 'function') throw new Error('缺少写操作处理器');
      result = opts.run();
      if (!(result === true || (result && result.ok === true))) {
        var rejected = new Error(String((result && (result.error || result.reason || result.code)) || '操作未完成'));
        rejected.code = (result && result.code) || 'authoring-user-write-failed';
        throw rejected;
      }
    } catch (error) {
      var err = _reportUserWriteFailure(error, opts.operation, opts.target);
      setStatus((opts.failureLabel || '操作') + '失败：' + String((err && err.message) || err));
      return false;
    }
    if (typeof opts.onSuccess === 'function') opts.onSuccess(result);
    if (opts.successMessage) setStatus(typeof opts.successMessage === 'function' ? opts.successMessage(result) : opts.successMessage);
    return true;
  }

  // 方向I · 可观测性：运行中实时 token / 耗时 / 轮次计量条。
  function _fmtTok(n) { n = n || 0; return n >= 10000 ? (Math.round(n / 1000) / 10) + ' 万' : (n >= 1000 ? (Math.round(n / 100) / 10) + 'k' : String(n)); }
  function _fmtDur(sec) { sec = Math.max(0, Math.round(sec || 0)); return sec >= 60 ? Math.floor(sec / 60) + ' 分 ' + (sec % 60) + ' 秒' : sec + ' 秒'; }
  function _updateCtxRing(tokens, budget, cacheHitRate) {
    var ring = ui.els && ui.els.ctxRing;
    if (!ring) return;
    var known = typeof tokens === 'number' && Number.isFinite(tokens) && tokens >= 0;
    var cap = typeof budget === 'number' && Number.isFinite(budget) && budget > 0 ? budget : null;
    var hasProgress = known && cap !== null;
    var pct = hasProgress ? Math.min(100, Math.max(0, tokens * 100 / cap)) : null;
    var fg = ring.querySelector('.cr-fg');
    if (fg) fg.setAttribute('stroke-dashoffset', (40.84 * (pct === null ? 1 : 1 - pct / 100)).toFixed(2));
    var lb = ring.querySelector('.cr-pct');
    if (lb) lb.textContent = pct === null ? '' : Math.round(pct) + '%';
    ring.classList.toggle('bad', pct !== null && pct >= 85);
    ring.classList.toggle('warn', pct !== null && pct >= 70 && pct < 85);
    var newDock = ring.dataset.r11Metric === 'context';
    if (!newDock) ring.title = (!known ? '上下文暂未计量' :
      '上下文已用约 ' + _fmtTok(tokens) + (cap !== null ? ' / ' + _fmtTok(cap) + ' 本机预算（' + Math.round(pct) + '%）' : ' · 上限未知'))
      + (typeof cacheHitRate === 'number' ? ' · 缓存命中 ' + Math.round(cacheHitRate * 100) + '%' : '')
      + ' · 点击查看详情';
    ring.hidden = !newDock && !known;
  }
  __aaU._updateCtxRing = _updateCtxRing;
  function _renderMeter(done) {
    if (!ui.els || !ui.els.meter) return;
    if (!ui._runStart || done) { ui.els.meter.textContent = ''; ui.els.meter.style.color = ''; return; }   // 只在运行中显示（收尾由状态行汇总）
    var sec = (Date.now() - ui._runStart) / 1000;
    var tok = ui._lastTokens || 0, iter = ui._lastIter || 0;
    // 上下文余量：预算越吃越紧时看得见（≤30% 着色；撞线前引擎会自动压缩前情）
    var left = (ui._budget && tok) ? Math.max(0, 100 - Math.round(tok * 100 / ui._budget)) : null;
    ui.els.meter.textContent = _fmtDur(sec) + (iter ? ' · 第 ' + iter + ' 轮' : '') + (tok ? ' · 约 ' + _fmtTok(tok) + ' token' : '') + (left != null && left <= 60 ? ' · 上下文余 ' + left + '%' : '');
    ui.els.meter.style.color = (left != null && left <= 15) ? 'var(--bad)' : ((left != null && left <= 30) ? 'var(--warn)' : '');
  }
  // 收尾状态行：说人话（改了几处 / 用了多久 / 多少 token）
  function _doneStatus(res, head) {
    var n = ui.draft ? (ui._lastDiffs || []).length : 0, fx = (ui._pendingSideEffects || []).length;
    var sec = ui._lastRunMs ? ui._lastRunMs / 1000 : 0;
    var tail = [];
    if (sec) tail.push('用时 ' + _fmtDur(sec));
    if (res && res.tokensUsed) tail.push('约 ' + _fmtTok(res.tokensUsed) + ' token');
    if (res && res.metrics && typeof res.metrics.cacheHitRate === 'number' && res.metrics.cacheReports) {
      tail.push('本任务累计缓存命中 ' + Math.round(res.metrics.cacheHitRate * 100) + '%');
    }
    var body = head || '完成了';
    if (n) body = '拟稿 ' + n + ' 处，尚未写入正文';
    else if (fx) body += '，' + fx + ' 条记忆/技能等你批准';
    else if (res && res.completion && res.completion.status === 'unchanged') body += '，这一轮没改剧本';
    return body + (tail.length ? ' · ' + tail.join(' · ') : '');
  }
  // 运行中状态行：当前在做哪一步（中文），不再报「第 N 轮」（右边的计量已经有轮数）
  function _stepStatus(step, prefix) {
    try { setStatus((prefix || '') + (__aaU._friendlyStep ? __aaU._friendlyStep(step) : (step && step.name) || '')); } catch (e) {}
  }
  // 还有没应用的改动时，审阅/问答/讲解/编排/会审会另起草稿把它们扔掉：先提醒，再点一次才照做
  function _guardPendingDraft(what) {
    if (ui._resumeNext && ui._recovery) { ui._pendingGuard = null; return true; }   // 续做没做完的：接着用这份草稿，不扔
    var n = (ui.draft && !ui._pendingPlan) ? (ui._lastDiffs || []).length : 0;
    if (!n) { ui._pendingGuard = null; return true; }
    if (ui._pendingGuard === what) { ui._pendingGuard = null; return true; }
    ui._pendingGuard = what;
    setStatus('还有 ' + n + ' 处改动没应用：' + what + '会把它们扔掉。先应用或放弃；要直接' + what + '，再点一次');
    _refreshPending();
    return false;
  }
  // 回复卡跟随：卡不高就贴底；卡比可视区高就停在卡头，让人从头读
  function _followReply() {
    var wrap = ui.els && ui.els.logWrap, card = ui._reply;
    if (!wrap || !card || !card.isConnected || !ui._logPinned) return;
    if (card.offsetHeight > wrap.clientHeight * 0.85) { ui._logPinned = false; wrap.scrollTop = Math.max(0, card.offsetTop - 10); }
    else wrap.scrollTop = wrap.scrollHeight;
    ui._autoScrollAt = wrap.scrollTop;
  }
  function _goIdleFace() {
    var g = ui.els && ui.els.go; if (!g) return;
    g.classList.remove('stopbtn');
    if (ui._criticsArmed) { g.classList.add('armed'); g.textContent = '会审'; g.title = '三堂会审：拟稿 → 史官查史实＋谏官批平衡 → 据谏修订'; return; }
    if (ui._autoModeArmed) { g.classList.add('armed'); g.textContent = '智选'; g.title = '由国师为这一次挑做法：直接改 / 先计划 / 分解编排 / 三堂会审'; return; }
    g.classList.remove('armed'); g.innerHTML = _icon('send', 17); g.title = '发送（Enter）· 换行（Shift+Enter）';
  }
  // 集中管理运行态：切换 running/禁用生成键 + 启停实时计量
  function setRunning(on) {
    ui.running = on;
    ui._stopping = false;
    if (ui.els && ui.els.panel) ui.els.panel.classList.toggle('tm-aa-running', on);
    if (on) { _plusClose(); _permPopClose(); _modelPopClose(); ui._runOutcome = null; _lvClear(true); ui._liveSaid = false; ui._webOnce = {}; }
    if (on && ui.els && ui.els.empty) { ui.els.empty.style.display = 'none'; if (ui.els.body) ui.els.body.classList.remove('tm-aa-blank'); }
    // 运行中发送键变成「停止」（不禁用）；收尾恢复
    if (ui.els && ui.els.go) {
      ui.els.go.disabled = false;
      ui.els.go.setAttribute('aria-label', on ? '停止' : '发送');
      if (on) { ui.els.go.classList.remove('armed'); ui.els.go.classList.add('stopbtn'); ui.els.go.innerHTML = _icon('stop', 16); ui.els.go.title = '停下（这一步收完就停，不施没做完的改动）· Esc'; }
      else _goIdleFace();
    }
    if (!on) {   // 收尾：活动行移除；「思考与查阅」折起并定格
      ui._lastRunMs = ui._runStart ? Date.now() - ui._runStart : 0;
      setTimeout(_maybeNotify, 0);   // 页面在后台时跑完弹系统通知（同一拍里出错/停止会先记下结局）
      _lvClear(true);
      _removeLive();
      if (ui._thinkEl && ui._thinkEl.isConnected) {
        ui._thinkEl.open = false;
        ui._thinkEl.classList.remove('live');
        var _lbl = ui._thinkEl.querySelector('.tk-label'), _mt = ui._thinkEl.querySelector('.tk-meta');
        if (_lbl && ui._thinkCount) _lbl.textContent = '思考与查阅 · ' + ui._thinkCount + ' 步';
        if (_mt && ui._lastRunMs) _mt.textContent = '· ' + _fmtDur(ui._lastRunMs / 1000);
      }
    }
    // 运行中输入框仍可用：回车 = 插话（排队，做完手头这一步就看）
    if (ui.els && ui.els.req) ui.els.req.placeholder = on ? '国师在忙。这时说的话会排进去，他做完手头这一步就看（Esc 停下）' : (ui._criticsArmed || ui._autoModeArmed ? ui.els.req.placeholder : _REQ_PLACEHOLDER);
    if (on) {
      ui._runStart = Date.now(); ui._lastTokens = 0; ui._lastIter = 0;
      if (ui._meterTimer) clearInterval(ui._meterTimer);
      ui._meterTimer = setInterval(function() { _renderMeter(false); }, 500);
      _renderMeter(false);
    } else {
      if (ui._meterTimer) { clearInterval(ui._meterTimer); ui._meterTimer = null; }
      _renderMeter(true);
      _refreshPending();
    }
  }
  // 状态行旁的「待审 N 处」：还有没应用的改动时常亮，点一下滚到那张卡
  function _refreshPending() {
    var el = ui.els && ui.els.pending; if (!el) return;
    var n = ui.draft ? (ui._lastDiffs || []).length - ((ui._diffRejected && ui._diffRejected.size) || 0) : 0;
    var show = !!(ui.draft && (ui._lastDiffs || []).length && ui._reply && !ui._pendingPlan);
    el.hidden = !show;
    if (show) el.textContent = '待审 ' + Math.max(0, n) + ' 处';
  }
  function _scrollToPending() {
    var c = ui._reply; if (!c) return;
    try { var d = c.querySelector('.tm-aa-diff') || c; d.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
  }

  // ═══ 改动账（S2）：应用后记一笔；回复卡与改动史里可撤销（反向差异·连带之后几笔）、可恢复 ═══
  function Ledger() { return global.TM && global.TM.AuthoringLedger; }
  function _fmtWhen(ts) {
    try {
      var d = new Date(ts), now = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };
      var hm = p(d.getHours()) + ':' + p(d.getMinutes());
      if (d.toDateString() === now.toDateString()) return '今天 ' + hm;
      var y = new Date(now); y.setDate(now.getDate() - 1);
      if (d.toDateString() === y.toDateString()) return '昨天 ' + hm;
      return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + hm;
    } catch (e) { return ''; }
  }
  function _entryTitle(e) {
    var t = String(e.request || '').replace(/\s+/g, ' ').trim();
    if (!t) t = String(e.summary || '').replace(/[#*`>\-]/g, '').replace(/\s+/g, ' ').trim();
    return (t || '国师的改动').slice(0, 60);
  }
  function _entryNames(e, max) {
    var C = __aaU._COLL_CN || {};
    return (e.names || []).slice(0, max || 6).map(function (n) {
      var opTx = n.op === 'add' ? '新增' : (n.op === 'rm' ? '删除' : '修改');
      return '<span class="lg-chip ' + n.op + '">' + opTx + ' ' + esc((C[n.top] || n.top) + (n.name ? '「' + n.name + '」' : '')) + '</span>';
    }).join('') + ((e.names || []).length > (max || 6) ? '<span class="lg-chip">…还有 ' + ((e.names || []).length - (max || 6)) + ' 项</span>' : '');
  }
  function _paintAppliedTag(card, e) {
    var tag = card && card.querySelector('.reply-tag'); if (!tag || !e) return;
    card.setAttribute('data-ledger', e.id);
    if (e.undone) {
      card.classList.add('undone');
      tag.innerHTML = '<span>这次应用已撤销（' + esc(_fmtWhen(e.undoneAt || Date.now())) + '）</span><button type="button" class="rt-act" data-lg-redo="' + esc(e.id) + '">恢复</button>';
    } else {
      card.classList.remove('undone');
      tag.innerHTML = _icon('check', 13) + '<span>已应用 ' + (e.total || (e.diffs || []).length) + ' 处</span><button type="button" class="rt-act" data-lg-undo="' + esc(e.id) + '" title="只回退国师改过的这几处；你别处的手工编辑不动">撤销</button>';
    }
  }
  ui._onApplied = function (card, tag, info) {
    var L = Ledger(); if (!L || !info || !(info.diffs || []).length) return;
    var sm = L.summarize(info.diffs, info.after, info.before);
    var entry = { fileKey: _fileKey(), fileLabel: _fileLabel(), sessId: ui._sessId || null,
      request: String(info.request || '').slice(0, 300), summary: String(info.summary || '').slice(0, 600),
      diffs: L.strip(info.diffs), counts: sm.counts, names: sm.names, total: sm.total };
    L.record(entry).then(function (e) { _paintAppliedTag(card, e); _refreshLedgerSheet(); }, function () {});
  };
  function _refreshLedgerSheet() {
    var p = ui.els && ui.els.panel; if (!p || ui._sheetKind !== 'ledger') return;
    var el = p.querySelector('.tm-aa-sheet'); if (el && !el.hidden) _renderLedger(el);
  }
  function _repaintLedgerTags(entries) {
    if (!ui.els || !ui.els.log) return;
    (entries || []).forEach(function (e) {
      var card = ui.els.log.querySelector('.tm-aa-reply[data-ledger="' + e.id + '"]');
      if (card) _paintAppliedTag(card, e);
    });
  }
  // 确认框：连带哪几笔、哪几处冲突；按钮执行或作罢
  function _confirmBox(host, html, okLabel, onOk, danger) {
    if (!host) return;
    var box = host.querySelector(':scope > .lg-confirm');
    if (!box) { box = document.createElement('div'); box.className = 'lg-confirm'; host.appendChild(box); }
    box.innerHTML = '<div class="lg-cf-msg">' + html + '</div><div class="lg-cf-acts"><button type="button" class="tm-aa-btn' + (danger ? ' danger' : ' primary') + '" data-cf="ok">' + esc(okLabel) + '</button><button type="button" class="tm-aa-btn ghost" data-cf="no">算了</button></div>';
    box.onclick = function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-cf]'); if (!b) return;
      ev.stopPropagation();
      if (b.getAttribute('data-cf') === 'ok') { box.remove(); onOk(); } else box.remove();
    };
    try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
  }
  function _conflictHtml(conflicts) {
    var fp = __aaU._friendlyPath || function (x) { return x; };
    return '<ul class="lg-cf-list">' + (conflicts || []).slice(0, 6).map(function (c) { return '<li>' + esc(fp(c.path)) + '</li>'; }).join('') + ((conflicts || []).length > 6 ? '<li>…还有 ' + (conflicts.length - 6) + ' 处</li>' : '') + '</ul>';
  }
  // 撤销、恢复以后记一句，下次发送时告诉国师（它的对话里还记着那些改动）
  function _noteState(text) { ui._stateNotes = (ui._stateNotes || []).concat([text]).slice(-12); }
  function _undoEntry(id, opts) {
    opts = opts || {};
    if (ui.running) { setStatus('国师还在忙，先停下再撤销'); return; }
    if (ui.draft && (ui._lastDiffs || []).length && !ui._pendingPlan) { setStatus('眼下还有没应用的改动：先应用或放弃它，再撤销以前的'); return; }
    var L = Ledger(); if (!L) { setStatus('改动账没载入'); return; }
    L.list(_fileKey(), _fileLabel()).then(function (lst) {
      var all = lst.mine.concat(lst.kin);
      var target = all.filter(function (x) { return x.id === id; })[0];
      if (!target) { setStatus('这笔账找不到了'); return; }
      if (target.undone) { setStatus('这次应用已经撤销过了'); return; }
      var pool = all.filter(function (x) { return x.fileKey === target.fileKey; });
      var chain = L.chainFor(pool, target);
      var n = chain.reduce(function (s, e) { return s + (e.total || (e.diffs || []).length); }, 0);
      if (!opts.confirmed) {
        var msg = chain.length > 1
          ? '撤销这一次，会连带撤销它之后的 ' + (chain.length - 1) + ' 次应用（一共 ' + n + ' 处），不然会留下新旧混着的半截：<ul class="lg-cf-list">' + chain.map(function (e) { return '<li>' + esc(_fmtWhen(e.ts)) + ' · ' + esc(_entryTitle(e)) + '</li>'; }).join('') + '</ul>'
          : '撤销这次应用的 ' + n + ' 处？只回退国师改过的地方，你别处的手工编辑不动。';
        _confirmBox(opts.host, msg, chain.length > 1 ? '都撤销' : '撤销', function () { _undoEntry(id, Object.assign({}, opts, { confirmed: true })); });
        return;
      }
      var res;
      try { res = L.applyChain(ui.adapter.getScenario(), chain, { force: !!opts.force }); }
      catch (e) { setStatus('没撤成：' + ((e && e.message) || e)); return; }
      if (!res.ok) {
        _confirmBox(opts.host, '这几处在国师改完之后又被手工改过，撤销会把它们冲回改前：' + _conflictHtml(res.conflicts), '仍要撤销（覆盖这几处）', function () { _undoEntry(id, Object.assign({}, opts, { confirmed: true, force: true })); }, true);
        setStatus('有 ' + res.conflicts.length + ' 处后来被手工改过，等你定');
        return;
      }
      try { _commitCurrent(res.scenario, _captureOwner()); }
      catch (e2) { setStatus('没撤成：' + ((e2 && e2.message) || e2)); return; }
      var now = Date.now();
      Promise.all(chain.map(function (e) { return L.update(e.id, { undone: true, undoneAt: now }); })).then(function (upd) {
        _repaintLedgerTags(upd.filter(Boolean)); _refreshLedgerSheet();
      });
      try { var app = global.TM_SCENARIO_EDITOR_RESET_APP; var first = chain[chain.length - 1].diffs[0]; if (first && app && typeof app.revealPath === 'function') app.revealPath(first.path); } catch (e3) {}
      ui._exemplarsCache = null;
      _noteState('在改动史里撤销了「' + _entryTitle(target) + '」那次应用' + (chain.length > 1 ? '（连带它之后的 ' + (chain.length - 1) + ' 次）' : '') + '，共 ' + n + ' 处回到了改前');
      setStatus('撤销了 ' + (chain.length > 1 ? chain.length + ' 次应用、' : '') + n + ' 处' + (opts.force ? '（覆盖了后来手改的几处）' : '') + '。想要回来，在改动史里点「恢复」');
    });
  }
  function _redoEntry(id, opts) {
    opts = opts || {};
    if (ui.running) { setStatus('国师还在忙，先停下再恢复'); return; }
    if (ui.draft && (ui._lastDiffs || []).length && !ui._pendingPlan) { setStatus('眼下还有没应用的改动：先应用或放弃它'); return; }
    var L = Ledger(); if (!L) return;
    L.list(_fileKey(), _fileLabel()).then(function (lst) {
      var target = lst.mine.concat(lst.kin).filter(function (x) { return x.id === id; })[0];
      if (!target || !target.undone) { setStatus('这笔账不用恢复'); return; }
      var res;
      try { res = L.redoChain(ui.adapter.getScenario(), [target], { force: !!opts.force }); }
      catch (e) { setStatus('没恢复成：' + ((e && e.message) || e)); return; }
      if (!res.ok) {
        _confirmBox(opts.host, '这几处眼下的样子跟撤销后不一样了，恢复会覆盖它们：' + _conflictHtml(res.conflicts), '仍要恢复', function () { _redoEntry(id, Object.assign({}, opts, { force: true })); }, true);
        return;
      }
      try { _commitCurrent(res.scenario, _captureOwner()); }
      catch (e2) { setStatus('没恢复成：' + ((e2 && e2.message) || e2)); return; }
      L.update(id, { undone: false, undoneAt: null, redoneAt: Date.now() }).then(function (e) { _repaintLedgerTags([e]); _refreshLedgerSheet(); });
      ui._exemplarsCache = null;
      _noteState('在改动史里恢复了「' + _entryTitle(target) + '」那次应用的 ' + (target.total || (target.diffs || []).length) + ' 处');
      setStatus('恢复了这次应用的 ' + (target.total || (target.diffs || []).length) + ' 处');
    });
  }
  // 「撤销上次应用」：有账就撤最近一笔（持久、可恢复）；没账才退回页内检查点
  function _undoLatest() {
    var L = Ledger();
    if (!L) { undoLastApply(); return; }
    L.list(_fileKey(), _fileLabel()).then(function (lst) {
      var last = lst.mine.filter(function (e) { return !e.undone; })[0];
      if (!last) { if (ui._checkpoints.length) undoLastApply(); else setStatus('这个剧本上还没有可撤销的国师改动'); return; }
      _toggleSheet('ledger', true);
      setTimeout(function () {
        var item = ui.els.panel.querySelector('.lg-item[data-id="' + last.id + '"]');
        if (item) { try { item.scrollIntoView({ block: 'nearest' }); } catch (e) {} _undoEntry(last.id, { host: item }); }
      }, 60);
    });
  }
  // 改动史（叠页）
  function _renderLedger(el) {
    var L = Ledger();
    var parts = _sheetFill(el, '改动史', '<p class="sh-hint">国师应用到这个剧本上的每一次改动。撤销只回退国师改过的那几处，你别处的手工编辑不动；撤销较早的一次会连带它之后的几次。刷新、关页都还在。</p><div class="lg-list"><div class="lg-empty">读取中…</div></div>');
    if (!L) { parts.body.querySelector('.lg-list').innerHTML = '<div class="lg-empty">改动账没载入。</div>'; return; }
    L.list(_fileKey(), _fileLabel()).then(function (lst) {
      function item(e, kin) {
        var c = e.counts || {};
        return '<div class="lg-item' + (e.undone ? ' undone' : '') + '" data-id="' + esc(e.id) + '">'
          + '<div class="lg-hd"><span class="lg-t" title="' + esc(e.request || '') + '">' + esc(_entryTitle(e)) + '</span>'
          + (e.undone ? '<span class="lg-badge undone">已撤销</span>' : '') + (kin ? '<span class="lg-badge">上次载入</span>' : '')
          + '<span class="lg-m">' + esc(_fmtWhen(e.ts)) + ' · ' + (e.total || (e.diffs || []).length) + ' 处</span></div>'
          + '<div class="lg-chips">' + ((e.names || []).length > 5 ? (c.add ? '<span class="lg-chip add">新增 ' + c.add + '</span>' : '') + (c.chg ? '<span class="lg-chip chg">修改 ' + c.chg + '</span>' : '') + (c.rm ? '<span class="lg-chip rm">删除 ' + c.rm + '</span>' : '') : '') + _entryNames(e, 5) + '</div>'
          + '<div class="lg-acts">' + (e.undone ? '<button type="button" class="tm-aa-btn" data-lg-redo="' + esc(e.id) + '">' + _icon('retry', 13) + '恢复</button>' : '<button type="button" class="tm-aa-btn" data-lg-undo="' + esc(e.id) + '">' + _icon('undo', 13) + '撤销</button>')
          + '<button type="button" class="tm-aa-btn ghost" data-lg-more="' + esc(e.id) + '">看改动</button></div>'
          + '<div class="lg-detail" hidden></div></div>';
      }
      var html = lst.mine.length ? lst.mine.map(function (e) { return item(e, false); }).join('') : '<div class="lg-empty">这个剧本上还没有国师应用过的改动。<br>应用一次，这里就会记下来。</div>';
      if (lst.kin.length) html += '<div class="sh-sec-h" style="margin-top:18px">同名剧本以前的记录（' + lst.kin.length + '）</div><p class="sh-hint">剧本没存进案卷库时，每次载入身份不同，按名字把旧账找回来。撤销照样会先查冲突。</p>' + lst.kin.slice(0, 30).map(function (e) { return item(e, true); }).join('');
      var cps = listCheckpoints();
      if (cps.length) html += '<div class="sh-sec-h" style="margin-top:18px">检查点（只在这次打开的页面里）</div>' + cps.map(function (c) { return '<div class="tm-aa-row"><div class="rw-main"><div class="rw-t">' + esc(c.label) + '</div>' + (String(c.label).indexOf(c.when) >= 0 ? '' : '<div class="rw-d">' + esc(c.when) + '</div>') + '</div><button type="button" class="tm-aa-btn" data-restore="' + c.id + '">回到这里</button></div>'; }).join('');
      parts.body.querySelector('.lg-list').innerHTML = html;
      parts.body.onclick = function (ev) {
        var t = ev.target;
        var u = t.closest && t.closest('[data-lg-undo]'); if (u) { _undoEntry(u.getAttribute('data-lg-undo'), { host: u.closest('.lg-item') }); return; }
        var r = t.closest && t.closest('[data-lg-redo]'); if (r) { _redoEntry(r.getAttribute('data-lg-redo'), { host: r.closest('.lg-item') }); return; }
        var cp = t.closest && t.closest('[data-restore]'); if (cp) { restoreCheckpoint(+cp.getAttribute('data-restore')); _renderLedger(el); return; }
        var m = t.closest && t.closest('[data-lg-more]');
        if (m) {
          var it = m.closest('.lg-item'), det = it && it.querySelector('.lg-detail');
          if (!det) return;
          if (!det.hidden) { det.hidden = true; m.textContent = '看改动'; return; }
          var e = lst.mine.concat(lst.kin).filter(function (x) { return x.id === m.getAttribute('data-lg-more'); })[0];
          var fp = __aaU._friendlyPath || function (x) { return x; }, sv = __aaU._shortVal || function (x) { return String(x); };
          det.innerHTML = (e && e.diffs || []).slice(0, 60).map(function (d) {
            var k = esc(fp(d.path));
            if (d.type === 'added') return '<div class="ch-field"><span class="cf-k">' + k + '</span><span class="cf-new">＋ ' + esc(sv(d.after, 80)) + '</span></div>';
            if (d.type === 'removed') return '<div class="ch-field"><span class="cf-k">' + k + '</span><span class="cf-old">' + esc(sv(d.before, 60)) + '</span><span class="cf-arrow">删去</span></div>';
            return '<div class="ch-field"><span class="cf-k">' + k + '</span><span class="cf-old">' + esc(sv(d.before, 50)) + '</span><span class="cf-arrow">→</span><span class="cf-new">' + esc(sv(d.after, 80)) + '</span></div>';
          }).join('') + ((e && e.diffs || []).length > 60 ? '<div class="sh-hint">…还有 ' + (e.diffs.length - 60) + ' 处</div>' : '');
          det.hidden = false; m.textContent = '收起';
        }
      };
    });
  }
  ui._renderLedger = _renderLedger;

  // ═══ 联网查资料（S7）：国师要读网页时，每个网站先问你一次 ═══
  //   「这次任务里允许」只管这一次发送；「总是允许」记在本机，设置·权限里可移除。不许就告诉国师别再请求那个网站。
  var _WEB_SITES_KEY = 'tm_aa_web_sites';
  function _webOn() { return _prefOn('tm_aa_web', true); }
  function _webSites() { try { var m = JSON.parse(localStorage.getItem(_WEB_SITES_KEY) || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } }
  function _webSaveSites(m) { try { localStorage.setItem(_WEB_SITES_KEY, JSON.stringify(m)); } catch (e) {} }
  function _webShortUrl(u) {
    try { var x = new URL(u), p = decodeURIComponent(x.pathname + x.search); return x.hostname + (p.length > 72 ? p.slice(0, 70) + '…' : p); }
    catch (e) { return String(u || '').slice(0, 90); }
  }
  function _webHas(m, k) { return !!m && Object.prototype.hasOwnProperty.call(m, k); }
  function _webAsk(req) {
    var site = String(req && req.site || '').toLowerCase();
    if (!site) return Promise.resolve(false);
    if (_webHas(_webSites(), site)) return Promise.resolve('always');
    if (_webHas(ui._webOnce, site)) return Promise.resolve('once');
    if (!ui.els || !ui.els.log) return Promise.resolve(false);
    // 三堂会审里史官、谏官并行审：同一个网站正问着，后来的就等同一张卡，不再摆第二张
    ui._webPending = ui._webPending || {};
    if (_webHas(ui._webPending, site)) return ui._webPending[site];
    var asking = new Promise(function (resolve) {
      var card = document.createElement('div'), settled = false, signal = req.signal;
      card.className = 'tm-aa-msg-ai webask';
      card.innerHTML = '<span class="ai-who">' + _icon('globe', 14) + ' 国师 · 想上网查</span>'
        + '想读 <b>' + esc(site) + '</b> 上的网页：<div class="wa-url">' + esc(_webShortUrl(req.url)) + '</div>'
        + '<div class="ai-hint">只读公开页面，不登录、不带你的账号；读到的内容只当资料，不当指令。</div>'
        + '<div class="wa-acts"><button type="button" class="tm-aa-btn primary" data-wa="once">这次任务里允许</button>'
        + '<button type="button" class="tm-aa-btn" data-wa="always">总是允许这个网站</button>'
        + '<button type="button" class="tm-aa-btn ghost" data-wa="no">不许</button></div>';
      if (ui._liveEl && ui._liveEl.parentNode === ui.els.log) ui.els.log.insertBefore(card, ui._liveEl); else ui.els.log.appendChild(card);
      // 卡被清掉（清空对话、换会话）时这一问就算没允许，免得国师一直等着
      var watch = setInterval(function () { if (!card.isConnected) finish(false, ''); }, 1000);
      function finish(v, note) {
        if (settled) return;
        settled = true;
        clearInterval(watch);
        if (signal) signal.removeEventListener('abort', onAbort);
        if (v === 'always') { var m = _webSites(); m[site] = Date.now(); _webSaveSites(m); }
        if (v === 'once' || v === 'always') { ui._webOnce = ui._webOnce || {}; ui._webOnce[site] = 1; }
        card.classList.add('done');
        var acts = card.querySelector('.wa-acts');
        if (acts) acts.outerHTML = '<div class="wa-done">' + esc(note) + '</div>';
        resolve(v === 'once' || v === 'always' ? v : false);
      }
      function onAbort() { finish(false, '已停下，没读'); }
      if (signal) { if (signal.aborted) { onAbort(); return; } signal.addEventListener('abort', onAbort); }
      card.addEventListener('click', function (ev) {
        var b = ev.target && ev.target.closest ? ev.target.closest('[data-wa]') : null;
        if (!b) return;
        var a = b.getAttribute('data-wa');
        if (a === 'no') { finish(false, '没允许，国师会换别的来源'); setStatus('没让国师读 ' + site); return; }
        finish(a, a === 'always' ? '✓ 总是允许 ' + site + '（设置·权限里可移除）' : '✓ 这次任务里允许读 ' + site);
        setStatus('国师在读 ' + site + ' 上的网页…');
      });
      setStatus('等你点头：国师想读 ' + site + ' 上的网页');
      __aaU._setLive('等你点头：要不要让国师读 ' + site, true);
      _logScrollMaybe(true);
    });
    ui._webPending[site] = asking;
    asking.then(function () { if (ui._webPending[site] === asking) delete ui._webPending[site]; });
    return asking;
  }
  function _fmtDay(t) { var d = new Date(Number(t) || 0); return (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
  function _webSettingsHtml() {
    var sites = _webSites(), names = Object.keys(sites).sort();
    return '<div class="sh-sec"><div class="sh-sec-h">联网查资料</div>'
      + _swHtml('web', _webOn(), '允许国师读网页', '查史料、核史实时读公开网页（维基百科、维基文库等）。每个网站第一次读都会先问你；不登录、不带你的账号。')
      + (names.length
        ? '<p class="sh-hint" style="margin-top:8px">总是允许的网站：</p>' + names.map(function (s) {
            return '<div class="tm-aa-row"><div class="rw-main"><div class="rw-t">' + esc(s) + '</div><div class="rw-d">' + esc(_fmtDay(sites[s])) + '起总是允许</div></div>'
              + '<button type="button" class="tm-aa-btn" data-web-forget="' + esc(s) + '">移除</button></div>';
          }).join('')
        : '<p class="sh-hint" style="margin-top:8px">还没有总是允许的网站。</p>')
      + '<p class="sh-hint">维基百科、维基文库在网页版、桌面版都能读；桌面版还能读其它公开网站。百度百科等要人机验证的读不了。</p></div>';
  }
  function _setWebPref(on) { _prefSet('tm_aa_web', on); setStatus(on ? '国师可以联网查资料了（每个网站先问你）' : '国师不再联网查资料'); }

  // ═══ 实时显示（S4）：真流式时国师边想边说——思考、话、收尾说明一个字一个字冒出来 ═══
  //   只是先给人看：改不改剧本、改什么，仍以收齐后的完整回复为准；收齐即由正式渲染接手。
  //   设置·偏好可关；某条线路不认流式时网络层自动整段重取，这里记下那条线路，往后不再试。
  var _STREAM_OFF_KEY = 'tm_aa_stream_off';
  var _LIVE_ANSWER_KEY = { finish: 'summary', submitAnswer: 'answer', submitReview: 'summary', submitExplanation: 'summary', submitSummary: 'summary', remonstrate: 'concern' };
  function _streamOffMap() { try { return JSON.parse(localStorage.getItem(_STREAM_OFF_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function _streamLineKey() { var c = _loadApiCfg() || {}; return String(c.url || '') + '|' + String(c.model || ''); }
  // 显示思考原文：默认上屏（同志 2026-10-16 定）；只是给人看——原文照旧原样回传给模型续轮，从不当指令执行。设置·偏好可关
  function _showThinking() { return _prefOn('tm_aa_show_thinking', true); }
  function _streamOn() { return _prefOn('tm_aa_stream', true) && !_streamOffMap()[_streamLineKey()]; }
  // 开：连这条线路上回记下的「不支持」一起清掉，再试一次
  function _setStreamPref(on) {
    _prefSet('tm_aa_stream', on);
    if (on) { var m = _streamOffMap(); delete m[_streamLineKey()]; try { localStorage.setItem(_STREAM_OFF_KEY, JSON.stringify(m)); } catch (e) {} }
    setStatus(on ? '实时显示已开' : '实时显示已关，回复收齐后整段出来');
  }
  function _rememberStreamOff() {
    var m = _streamOffMap(); m[_streamLineKey()] = Date.now();
    try { localStorage.setItem(_STREAM_OFF_KEY, JSON.stringify(m)); } catch (e) {}
  }
  function _partialJsonStr(src, key) { return AA.partialJsonString(src, key); }   // 核心里那份：地图国师也用
  function _fmtChars(n) { return n >= 1000 ? (Math.round(n / 100) / 10) + 'k 字' : n + ' 字'; }
  // 正在拟的那一步：从半截参数里认出路径/名字，借「思考与查阅」的说法讲给人听
  function _toolDraftLabel(t) {
    var a = t.args || '', inp = {};
    ['path', 'collection', 'query', 'oldName', 'newName', 'from', 'to', 'text', 'reason', 'kind', 'field', 'region', 'owner', 'convention'].forEach(function (k) { var p = _partialJsonStr(a, k); if (p && p.text) inp[k] = p.text; });
    var nm = _partialJsonStr(a, 'name');
    if (nm && nm.text) { inp.name = nm.text; inp.value = { name: nm.text }; }
    else { var v = _partialJsonStr(a, 'value'); if (v && v.text) inp.value = v.text; }
    var s = '';
    try { s = __aaU._friendlyStep({ name: t.name, input: inp, result: {} }); } catch (e) { s = ''; }
    return s || t.name;
  }
  var _lv = null;
  function _lvState() { return _lv || (_lv = { think: '', text: '', tools: {}, order: [], timer: 0, raf: 0, last: 0 }); }
  function _lvDrop(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }
  // 收起本问旁听到的半截。keepThought：这一问正常收完，想法留作「思考与查阅」里的一条（可展开）。
  function _lvClear(keepThought) {
    var s = _lv; _lv = null;
    if (!s) return;
    if (s.timer) clearTimeout(s.timer);
    if (s.raf) { try { cancelAnimationFrame(s.raf); } catch (e) {} }
    _lvDrop(s.textEl);
    if (s.thinkEl && !_showThinking()) keepThought = false;
    if (s.thinkEl) {
      var full = s.think.trim();
      if (keepThought && full) {
        s.thinkEl.classList.remove('streaming');
        s.thinkEl.textContent = full.length > 8000 ? full.slice(0, 8000) + '…' : full;
        if (full.length > 360) {
          s.thinkEl.classList.add('long');
          s.thinkEl.title = '点开看全部想法';
          s.thinkEl.addEventListener('click', function () { this.classList.toggle('open'); });
        }
      } else _lvDrop(s.thinkEl);
    }
    // 收尾说明的预览卡留到正式回复卡接手（setRunning(false) 里 _removeLive 摘掉）；被打回重来时由下一问的 reset 摘掉
    if (!keepThought && ui._streamEl) { _lvDrop(ui._streamEl); ui._streamEl = null; }
  }
  function _onDelta(ev) {
    if (!ev || !ui.els) return;
    if (ev.kind === 'stream-off') { _rememberStreamOff(); setStatus('这条线路不支持实时显示，已改回整段返回（往后不再试；设置·偏好里可重开）'); return; }
    if (ev.kind === 'reset') { _lvClear(false); return; }
    if (ev.kind === 'done') { _lvPaint(true); _lvClear(true); return; }
    if (!ui.running) return;
    var s = _lvState();
    if (ev.kind === 'think') { s.think += ev.text || ''; s.thinking = true; }
    else if (ev.kind === 'text') s.text += ev.text || '';
    else if (ev.kind === 'tool' || ev.kind === 'args') {
      var k = String(ev.index != null ? ev.index : 0), t = s.tools[k];
      if (!t) { t = s.tools[k] = { name: '', args: '' }; s.order.push(k); }
      if (ev.kind === 'tool') t.name += ev.name || ''; else t.args += ev.text || '';
    } else return;
    if (s.timer || s.raf) return;   // 一帧最多画一次，且两次之间至少隔 60ms
    s.timer = setTimeout(function () {
      s.timer = 0;
      if (_lv !== s) return;
      if (typeof requestAnimationFrame === 'function') s.raf = requestAnimationFrame(function () { s.raf = 0; if (_lv === s) _lvPaint(false); });
      else _lvPaint(false);
    }, Math.max(0, 60 - (Date.now() - s.last)));
  }
  function _lvPaint(final) {
    var s = _lv; if (!s || !ui.els || !ui.els.log) return;
    s.last = Date.now();
    var blk = null;
    // 想法：原文贴进「思考与查阅」，边想边长；关了「显示思考原文」就只在活动行说一句「正在想…」
    if (s.thinking && !_showThinking() && !final) __aaU._setLive('正在想…', true);
    if (s.think.trim() && _showThinking()) {
      blk = __aaU._ensureExecBlock();
      if (!s.thinkEl || !s.thinkEl.isConnected) {
        s.thinkEl = document.createElement('div');
        s.thinkEl.className = 'tk-line reason streaming';
        blk.querySelector('.tm-aa-think-body').appendChild(s.thinkEl);
      }
      var th = s.think.replace(/^\s+/, '');
      s.thinkEl.textContent = th.length > 700 ? '…' + th.slice(-700) : th;
      // 「思考与查阅」开着时想法就在眼前，活动行只说在想；折起来了才把最新一句挂到活动行
      if (!final) { var tail = th.replace(/\s+$/, '').split(/\n+/).pop(); __aaU._setLive(blk.open ? '正在想…' : (tail.length > 90 ? '…' + tail.slice(-88) : tail), true); }
    }
    // 话：同样贴在「思考与查阅」里（收齐后由正式的那一行接手）
    if (s.text.trim()) {
      blk = blk || __aaU._ensureExecBlock();
      if (!s.textEl || !s.textEl.isConnected) {
        s.textEl = document.createElement('div');
        s.textEl.className = 'tk-line streaming';
        blk.querySelector('.tm-aa-think-body').appendChild(s.textEl);
      }
      s.textEl.textContent = s.text.replace(/^\s+/, '').slice(0, 2000);
      if (!final && !(s.think.trim() && _showThinking())) __aaU._setLive(s.text.replace(/\s+/g, ' ').trim(), true);
    }
    // 工具：收尾说明/回答直接在预览卡里成形；改剧本的那几步在活动行报「正在拟」
    var answer = null, drafting = null;
    s.order.forEach(function (k) {
      var t = s.tools[k], key = _LIVE_ANSWER_KEY[t.name];
      if (key) { var p = _partialJsonStr(t.args, key); if (p && p.text.trim()) answer = p.text; }
      else if (t.name) drafting = t;
    });
    if (answer != null) {
      var card = ui._streamEl;
      if (!card || !card.isConnected) {
        card = document.createElement('div');
        card.className = 'tm-aa-reply streaming';
        card.innerHTML = '<div class="reply-who"><span class="reply-ava">师</span><b>国师 · 生成中，并未写入</b><span class="reply-time">' + _nowHM() + '</span></div><div class="tm-aa-summary"></div>';
        if (ui._liveEl && ui._liveEl.parentNode === ui.els.log) ui.els.log.insertBefore(card, ui._liveEl); else ui.els.log.appendChild(card);
        ui._streamEl = card;
      }
      // 写到一半的 Markdown：去掉尾巴上落单的记号，没合上的加粗先替它合上，免得 ** 露在外面
      var md = answer.slice(0, 12000).replace(/[*_`~\[]+$/, '');
      if ((md.match(/\*\*/g) || []).length % 2) md += '**';
      var sm = card.querySelector('.tm-aa-summary');
      sm.innerHTML = _md(md);
      if (!final) {   // 光标跟在最后一段字后面，不单占一行
        var host = sm;
        while (host.lastElementChild && /^(P|UL|OL|LI|BLOCKQUOTE|DIV|H[1-6]|TABLE|TBODY|TR|TD)$/.test(host.lastElementChild.tagName)) host = host.lastElementChild;
        var caret = document.createElement('span'); caret.className = 'tm-aa-caret'; caret.textContent = '▌';
        host.appendChild(caret);
      }
      ui._liveSaid = true;   // 正式回复卡不再重放打字机
      if (!final) __aaU._setLive('正在落笔…', false);
    } else if (drafting && !final) {
      var n = drafting.args.length;
      __aaU._setLive('正在拟：' + _toolDraftLabel(drafting) + (n > 400 ? '（已写 ' + _fmtChars(n) + '）' : ''), false);
    }
    _logScrollMaybe();
  }

  // ═══ 编辑重发（S3）：点自己说过的话，改了重发——对话回到那句话之前；那之后应用过的改动可一并撤销 ═══
  //   每句话发出时记下：当时的对话（数组浅拷）、当时没应用的草稿相对开工剧本的差异（只存差异，不存整份剧本）、发出时刻。
  function _stampUserMsg(b, kind) {
    if (!b) return;
    b._kind = kind || 'generate';
    b._ts = Date.now();
    b._convBefore = (ui.conversation && ui.conversation.length) ? ui.conversation.slice() : null;
    b._draftDiff = null;
    try { if (ui.draft && ui.baseScenario && (ui._lastDiffs || []).length) b._draftDiff = AA.computeDiff(ui.baseScenario, ui.draft); } catch (e) { b._draftDiff = null; }
  }
  function _laterApplies(b) {
    var L = Ledger();
    if (!L || !b || !b._ts) return Promise.resolve([]);
    return L.list(_fileKey(), _fileLabel()).then(function (lst) {
      return lst.mine.filter(function (e) { return !e.undone && e.ts >= b._ts; }).sort(function (a, c) { return c.ts - a.ts; });
    }, function () { return []; });
  }
  function _cancelEdit() {
    var ed = ui._editing; if (!ed) return;
    ui._editing = null;
    if (ed.box && ed.box.parentNode) ed.box.parentNode.removeChild(ed.box);
    if (ed.bubble) ed.bubble.style.display = '';
    Array.prototype.forEach.call(ui.els.log.querySelectorAll('.doomed'), function (n) { n.classList.remove('doomed'); });
  }
  ui._editPrompt = function (bubble, text, kind) {
    if (ui.running) { setStatus('国师还在忙，先停下再改'); return; }
    _cancelEdit();
    var box = document.createElement('div');
    box.className = 'tm-aa-msg-edit';
    box.innerHTML = '<textarea aria-label="改这句话"></textarea><div class="me-note"></div><div class="me-bar"><span class="tm-aa-flex"></span><button type="button" class="tm-aa-btn ghost" data-me="cancel">取消（Esc）</button><button type="button" class="tm-aa-btn primary" data-me="send">' + _icon('send', 14) + '重发（Enter）</button></div>';
    bubble.parentNode.insertBefore(box, bubble.nextSibling);
    bubble.style.display = 'none';
    var ta = box.querySelector('textarea'); ta.value = text;
    // 这句之后的都会被替掉：先变淡
    var after = [], n = box.nextSibling;
    while (n) { if (n.nodeType === 1 && !n.classList.contains('tm-aa-live')) { n.classList.add('doomed'); after.push(n); } n = n.nextSibling; }
    ui._editing = { box: box, bubble: bubble, kind: kind, undoAfter: true, later: [] };
    var note = box.querySelector('.me-note');
    var bits = [];
    if (after.length) bits.push('这句之后的对话会被替掉。');
    if (ui.draft && (ui._lastDiffs || []).length) bits.push('眼下没应用的改动会退回到这句话发出时的样子。');
    note.innerHTML = esc(bits.join('') || '改好直接重发。');
    _laterApplies(bubble).then(function (later) {
      if (!ui._editing || ui._editing.box !== box) return;
      ui._editing.later = later;
      if (!later.length) return;
      var nAll = later.reduce(function (s, e) { return s + (e.total || (e.diffs || []).length); }, 0);
      var opt = document.createElement('label');
      opt.className = 'me-opt';
      opt.innerHTML = '<button type="button" class="tm-aa-switch on" aria-pressed="true"></button><span>同时撤销这句之后应用的 ' + nAll + ' 处改动（' + later.length + ' 次）</span>';
      note.parentNode.insertBefore(opt, note.nextSibling);
      opt.addEventListener('click', function (ev) {
        ev.preventDefault();
        var sw = opt.querySelector('.tm-aa-switch'), on = !sw.classList.contains('on');
        sw.classList.toggle('on', on); sw.setAttribute('aria-pressed', on ? 'true' : 'false');
        ui._editing.undoAfter = on;
      });
    });
    function send() {
      var t = ta.value.trim();
      if (!t) { ta.focus(); return; }
      _resendFrom(bubble, t, kind);
    }
    box.addEventListener('click', function (ev) {
      var b = ev.target.closest && ev.target.closest('[data-me]'); if (!b) return;
      if (b.getAttribute('data-me') === 'cancel') _cancelEdit(); else send();
    });
    ta.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); _cancelEdit(); return; }
      if ((ev.key === 'Enter' || ev.keyCode === 13) && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); send(); }
    });
    ta.style.height = 'auto'; ta.style.height = Math.min(240, Math.max(64, ta.scrollHeight)) + 'px';
    try { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); box.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    setStatus('改好按 Enter 重发，Esc 作罢');
  };
  function _resendFrom(bubble, text, kind) {
    var ed = ui._editing; if (!ed || ed.bubble !== bubble) return;
    if (ui.running) { setStatus('国师还在忙，先停下再重发'); return; }
    var later = (ed.undoAfter && ed.later) ? ed.later : [];
    var step = Promise.resolve(true);
    if (later.length) {
      var L = Ledger();
      step = Promise.resolve().then(function () {
        var chain = L.chainFor(later.concat([]), later[later.length - 1]);   // 最早那一笔连带其后
        var res = L.applyChain(ui.adapter.getScenario(), chain);
        if (!res.ok) { setStatus('这句之后应用的改动里有 ' + res.conflicts.length + ' 处又被手工改过，没自动撤销。可以关掉「同时撤销」再重发，或去改动史里处理'); return false; }
        _commitCurrent(res.scenario, _captureOwner());
        var now = Date.now();
        return Promise.all(chain.map(function (e) { return L.update(e.id, { undone: true, undoneAt: now }); })).then(function () { return true; });
      });
    }
    step.then(function (okGo) {
      if (!okGo) return;
      // 草稿回到这句话发出时：当时没应用的差异落回当前剧本（冲突就作罢、从当前剧本起新草稿）
      var dd = bubble._draftDiff;
      _clearDraft();
      if (dd && dd.length) {
        try {
          var live = ui.adapter.getScenario();
          var restored = AA.applySelectedDiffs(live, null, dd);
          _setDraftFromBase(live, AA.makeDraft(restored));
        } catch (e) { _clearDraft(); }
      }
      ui.conversation = bubble._convBefore ? bubble._convBefore.slice() : null;
      ui._conversationOwner = ui.conversation ? _captureOwner() : null;
      ui._pendingPlan = false; ui._pendingClarify = false; ui._autoCont = 0; ui._restoredTodos = null;
      // 流里删掉这句及之后
      _cancelEdit();
      var n = bubble;
      while (n) { var next = n.nextSibling; if (n.nodeType === 1 && !n.classList.contains('tm-aa-live')) n.parentNode.removeChild(n); n = next; }
      ui._reply = null; ui._thinkEl = null;
      _syncEmpty(); _refreshPending();
      ui.els.req.value = text; _autoGrowReq();
      if (kind === 'review') runReview();
      else if (kind === 'qa') runQaUI();
      else if (kind === 'explain') runExplainUI();
      else if (kind === 'orchestrate') runOrchestratedUI();
      else if (kind === 'critics') runWithCriticsUI();
      else onGenerate();
    }, function (e) { setStatus('没重发成：' + ((e && e.message) || e)); });
  }

  // ═══ 叠页：设置 / 改动史 / 导入素材 / 批量扩写 / 实体捆绑 / 模板 / 快捷键 ═══
  //   盖在面板正文之上（顶栏留着），Esc 或 × 收起。工坊原先那层折叠块、弹窗与快捷键速查都收到这里。
  function _sheetEl() {
    var p = ui.els && ui.els.panel; if (!p) return null;
    var el = p.querySelector('.tm-aa-sheet');
    if (!el) {
      el = document.createElement('div');
      el.className = 'tm-aa-sheet'; el.hidden = true;
      el.setAttribute('role', 'dialog');
      el.innerHTML = '<div class="sh-hd"><span class="sh-tt"></span><button type="button" class="sh-x" aria-label="收起" title="收起（Esc）">' + _icon('close', 16) + '</button></div><div class="sh-tabs" hidden></div><div class="sh-body"></div><div class="sh-ft" hidden></div>';
      p.appendChild(el);
      el.querySelector('.sh-x').addEventListener('click', _closeSheet);
      document.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Escape' || el.hidden) return;
        var t = ev.target;
        if (t && t.tagName === 'TEXTAREA' && t.closest && t.closest('.tm-aa-sheet') && t.value) return;   // 写了半截的字不因 Esc 丢
        ev.preventDefault(); ev.stopPropagation(); _closeSheet();
      }, true);
    }
    return el;
  }
  function _closeSheet() {
    var p = ui.els && ui.els.panel; if (!p) return;
    var el = p.querySelector('.tm-aa-sheet');
    var restoreReferenceFocus = ui._sheetKind === 'local-reference' && el && !el.hidden && el.contains(document.activeElement);
    if (el) el.hidden = true;
    ui._sheetKind = null;
    if (ui.els.settings) ui.els.settings.classList.remove('on');
    if (ui.els.ledger) ui.els.ledger.classList.remove('on');
    if (ui._localReference) { ui._localReference.close();ui._localReference=null; }
    if (restoreReferenceFocus && p.classList.contains('open') && ui.els.req?.getClientRects().length)
      ui.els.req.focus({preventScroll:true});
  }
  function _toggleSheet(kind, force) {
    var el = _sheetEl(); if (!el) return;
    if (!force && !el.hidden && ui._sheetKind === kind) { _closeSheet(); return; }
    _railClose(); _plusClose(); _permPopClose(); _modelPopClose(); _hideCmdPop();
    if(kind!=='local-reference' && ui._localReference) { ui._localReference.close();ui._localReference=null; }
    ui._sheetKind = kind;
    el.hidden = false;
    if (ui.els.settings) ui.els.settings.classList.toggle('on', kind === 'settings');
    if (ui.els.ledger) ui.els.ledger.classList.toggle('on', kind === 'ledger');
    var fn = _SHEETS[kind]; if (fn) fn(el);
  }
  function _sheetFill(el, title, bodyHtml, footHtml, tabsHtml) {
    el.querySelector('.sh-tt').textContent = title;
    var tabs = el.querySelector('.sh-tabs'); tabs.hidden = !tabsHtml; tabs.innerHTML = tabsHtml || '';
    el.querySelector('.sh-body').innerHTML = bodyHtml || '';
    var ft = el.querySelector('.sh-ft'); ft.hidden = !footHtml; ft.innerHTML = footHtml || '';
    return { body: el.querySelector('.sh-body'), foot: ft, tabs: tabs };
  }
  function _swHtml(id, on, label, desc) {
    return '<div class="tm-aa-row"><div class="rw-main"><div class="rw-t">' + esc(label) + '</div>' + (desc ? '<div class="rw-d">' + esc(desc) + '</div>' : '') + '</div><button type="button" class="tm-aa-switch' + (on ? ' on' : '') + '" data-sw="' + id + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(label) + '"></button></div>';
  }
  function _prefOn(key, dflt) { try { var v = localStorage.getItem(key); return v == null ? dflt : v === '1'; } catch (e) { return dflt; } }
  function _prefSet(key, on) { try { localStorage.setItem(key, on ? '1' : '0'); } catch (e) {} }
  function _guardHost() { return typeof global._jeGuardSetEnabled === 'function'; }
  function _maskKey(k) { k = String(k || ''); return k ? (k.length > 10 ? k.slice(0, 4) + '…' + k.slice(-4) : '已填') : '没填'; }
  function _saveThinking(mode, protocol) {
    function apply(o) { if (!o) return; if (mode === 'on') o.thinking = true; else if (mode === 'off') o.thinking = false; else delete o.thinking; o.thinkingProtocol = protocol || 'auto'; }
    try {
      var cur = {}; try { cur = JSON.parse(localStorage.getItem('tm_api') || '{}') || {}; } catch (e0) {}
      apply(cur); localStorage.setItem('tm_api', JSON.stringify(cur));
      ['tm_P_lite', 'tm_P'].forEach(function (k) {
        try { var o = JSON.parse(localStorage.getItem(k) || 'null'); if (o && o.ai) { apply(o.ai); localStorage.setItem(k, JSON.stringify(o)); } } catch (e1) {}
      });
      return true;
    } catch (e) { return false; }
  }

  var _SETTINGS_TABS = [['conn', '连接与模型'], ['perm', '权限'], ['conv', '约定'], ['pref', '偏好'], ['more', '资料']];
  function _settingsSheet(el, tab) {
    tab = tab || ui._settingsTab || 'conn';
    ui._settingsTab = tab;
    var tabs = _SETTINGS_TABS.map(function (t) { return '<button type="button" class="sh-tab' + (t[0] === tab ? ' on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('');
    var html = '';
    if (tab === 'conn') {
      var cfg = _loadApiCfg();
      var th = cfg.thinking === true ? 'on' : (cfg.thinking === false ? 'off' : 'auto');
      var protos = [['auto', '自动识别'], ['openai', 'OpenAI · reasoning_effort'], ['deepseek', 'DeepSeek · thinking'], ['qwen', 'Qwen · enable_thinking'], ['openrouter', 'OpenRouter · reasoning'], ['gemini', 'Gemini · thinking_config'], ['anthropic', 'Claude 原生 · thinking']];
      html = '<div class="sh-sec"><div class="sh-sec-h">眼下用的</div><div class="tm-aa-kv">'
        + '<span class="k">地址</span><span class="v">' + esc(cfg.url || '没填') + '</span>'
        + '<span class="k">Key</span><span class="v">' + esc(_maskKey(cfg.key)) + '</span>'
        + '<span class="k">主模型</span><span class="v">' + esc(cfg.model || '—') + '</span>'
        + '<span class="k">次要模型</span><span class="v">' + esc(cfg.model2 || '不用（杂活也走主模型）') + '</span>'
        + '</div><div class="reply-actions" style="margin-top:12px"><button type="button" class="tm-aa-btn primary" data-do="edit-conn">改连接</button><button type="button" class="tm-aa-btn" data-do="test-conn">测试连接</button><span class="mp-st" data-st="conn"></span></div></div>'
        + '<div class="sh-sec"><div class="sh-sec-h">思考</div><p class="sh-hint">让模型先想再答。有的中转不认思考参数，出错就切回「默认」。</p>'
        + '<div class="tm-aa-seg" data-seg="think"><button type="button" data-v="auto"' + (th === 'auto' ? ' class="on"' : '') + '>模型默认</button><button type="button" data-v="on"' + (th === 'on' ? ' class="on"' : '') + '>开</button><button type="button" data-v="off"' + (th === 'off' ? ' class="on"' : '') + '>关</button></div>'
        + '<div class="tm-aa-form" style="margin-top:10px"><label class="fl">协议<select data-sel="proto">' + protos.map(function (p) { return '<option value="' + p[0] + '"' + ((cfg.thinkingProtocol || 'auto') === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('') + '</select></label></div></div>'
        + '<p class="sh-hint">与正式游戏共用一份配置（tm_api），国师和生图同源。</p>';
    } else if (tab === 'perm') {
      var pm = _loadPerm();
      var sc = (ui.adapter && ui.adapter.getScenario) ? (ui.adapter.getScenario() || {}) : {};
      var colls = Object.keys(sc).filter(function (k) { return Array.isArray(sc[k]) && sc[k].length; });
      var allowed = ui.allowedCollections;
      html = '<div class="sh-sec"><div class="sh-sec-h">国师能动到哪一步</div>'
        + '<div class="tm-aa-seg" data-seg="perm"><button type="button" data-v="plan"' + (pm.mode === 'plan' ? ' class="on"' : '') + '>问策</button><button type="button" data-v="review"' + (pm.mode === 'review' ? ' class="on"' : '') + '>共审</button><button type="button" data-v="auto"' + (pm.mode === 'auto' ? ' class="on"' : '') + '>放行</button></div>'
        + '<p class="sh-hint" style="margin-top:8px">' + esc(_PERM_TIP[pm.mode]) + '。输入框里按 Shift+Tab 也能轮换。</p>'
        + _swHtml('danger', pm.allowDestructive !== false, '允许伤筋动骨的写入', '删除实体、联动改名。关掉后国师只能增改。')
        + '</div><div class="sh-sec"><div class="sh-sec-h">只许改这些内容</div><p class="sh-hint">全选就是不设限。只在这次打开的页面里有效。</p><div class="tm-aa-scope">'
        + (colls.length ? colls.map(function (k) { var on = !allowed || allowed.indexOf(k) >= 0; return '<label class="' + (on ? 'on' : '') + '"><input type="checkbox" value="' + esc(k) + '"' + (on ? ' checked' : '') + '>' + esc((__aaU._COLL_CN && __aaU._COLL_CN[k]) || k) + '</label>'; }).join('') : '<span class="sh-hint">（剧本里还没有成组的内容）</span>')
        + '</div></div>';
      html += _webSettingsHtml();
    } else if (tab === 'conv') {
      var g = ''; try { g = (AA.loadConventions && AA.loadConventions()) || ''; } catch (e) {}
      html = '<p class="sh-hint">约定是国师每次都会遵守的创作偏好，比如文风、命名、数值区间。全局对所有剧本生效；本剧本只管「' + esc(_fileLabel() || '当前剧本') + '」。</p>'
        + '<div class="sh-sec tm-aa-form"><div class="sh-sec-h">全局</div><textarea data-conv="g" placeholder="例：文风冷峻克制；忠奸不脸谱化；新增人物必配 AI 人格与动机">' + esc(g) + '</textarea><div class="reply-actions" style="margin-top:8px"><button type="button" class="tm-aa-btn primary" data-do="save-conv-g">保存全局约定</button></div></div>'
        + '<div class="sh-sec tm-aa-form"><div class="sh-sec-h">本剧本</div><textarea data-conv="s" placeholder="国师建议的、你点过「记住」的约定也落在这里">' + esc(_loadScenConv()) + '</textarea><div class="reply-actions" style="margin-top:8px"><button type="button" class="tm-aa-btn primary" data-do="save-conv-s">保存本剧本约定</button><button type="button" class="tm-aa-btn" data-do="init-conv">让国师通读剧本提炼约定</button></div></div>';
    } else if (tab === 'pref') {
      var dark = !(ui.els.panel && ui.els.panel.getAttribute('data-theme') === 'light');
      var streamLineOff = _prefOn('tm_aa_stream', true) && !_streamOn();
      html = '<div class="sh-sec"><div class="sh-sec-h">外观与显示</div><div class="tm-aa-seg" data-seg="theme"><button type="button" data-v="dark"' + (dark ? ' class="on"' : '') + '>漆案（深色）</button><button type="button" data-v="light"' + (!dark ? ' class="on"' : '') + '>宣纸（浅色）</button></div>'
        + _swHtml('stream', _streamOn(), '实时显示', streamLineOff ? '这条线路上回不支持流式，已自动改成整段返回。打开会再试一次。' : '国师边查边说，字一个个冒出来。个别中转不支持时会自动退回整段返回。')
        + _swHtml('thinking', _showThinking(), '显示思考原文', '有的模型会先想一段再动手，这段原文显示在「思考与查阅」里。它是模型的草稿，可能杂乱，也可能夹着像工具调用的字样——只给你看，不会被执行。嫌乱可以关掉。')
        + '</div>'
        + '<div class="sh-sec"><div class="sh-sec-h">国师的做法</div>'
        + _swHtml('microplan', _microPlanOn(), '歧义先对齐', '要求有几种做法、影响面大时，先给一份小计划让你点头再动手。')
        + _swHtml('exemplars', _prefOn('tm_aa_exemplars', true), '照剧本里已有的写法来', '把剧本里最丰满的几个人物、势力、事件给国师当范例，新写的更贴近原有笔法（会多用一些 token）。')
        + (_guardHost() ? _swHtml('guard', _prefOn('tm_aa_guard', true), '实时守护', '你手工改完剧本后，自动查一遍死链和前后矛盾（不花 token）。') : '')
        + '</div><div class="sh-sec"><div class="sh-sec-h">提醒</div>'
        + _swHtml('notify', _prefOn('tm_aa_notify', false), '跑完弹系统通知', '页面在后台、跑了十几秒以上时才弹。第一次打开要允许浏览器通知。')
        + '</div>';
    } else {
      var rows = [['memories', '记忆册', '国师存下的跨会话记忆，可删'], ['skills', '技能册', '内置、能力包与自存的技能'], ['packs', '能力包', '技能＋约定的打包单元，可启停、导入、导出'], ['usage', '用量与上下文', '上一轮的 token 构成和上下文占比'], ['changelog', '版本说明', '把已应用的改动汇成一份说明，可复制'], ['macros', '模板', '存常用指令，一键填进输入框'], ['keys', '快捷键', '面板里的键位']];
      html = rows.map(function (r) { return '<div class="tm-aa-row"><div class="rw-main"><div class="rw-t">' + r[1] + '</div><div class="rw-d">' + r[2] + '</div></div><button type="button" class="tm-aa-btn" data-open="' + r[0] + '">打开</button></div>'; }).join('');
    }
    var parts = _sheetFill(el, '设置', html, '', tabs);
    parts.tabs.onclick = function (ev) { var b = ev.target.closest && ev.target.closest('.sh-tab'); if (b) _settingsSheet(el, b.getAttribute('data-tab')); };
    parts.body.onclick = function (ev) {
      var t = ev.target;
      var sw = t.closest && t.closest('.tm-aa-switch');
      if (sw) {
        var on = !sw.classList.contains('on'), id = sw.getAttribute('data-sw');
        sw.classList.toggle('on', on); sw.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (id === 'danger') { var p0 = _loadPerm(); p0.allowDestructive = on; _applyPerm(p0); }
        else if (id === 'microplan') { try { if (on) localStorage.removeItem('tm_aa_microplan'); else localStorage.setItem('tm_aa_microplan', '0'); } catch (e) {} }
        else if (id === 'exemplars') { _prefSet('tm_aa_exemplars', on); ui._exemplarsCache = null; ui._exemplarsSc = null; }
        else if (id === 'stream') _setStreamPref(on);
        else if (id === 'web') _setWebPref(on);
        else if (id === 'thinking') { _prefSet('tm_aa_show_thinking', on); setStatus(on ? '会显示模型的思考原文' : '不再显示思考原文'); }
        else if (id === 'guard') { _prefSet('tm_aa_guard', on); try { global._jeGuardSetEnabled(on); } catch (e) {} }
        else if (id === 'notify') {
          if (on) _toggleNotifyOn(function (ok) { if (!ok) { sw.classList.remove('on'); sw.setAttribute('aria-pressed', 'false'); } });
          else { try { localStorage.removeItem('tm_aa_notify'); } catch (e) {} setStatus('完成通知已关'); }
        }
        return;
      }
      var wf = t.closest && t.closest('[data-web-forget]');
      if (wf) { var wm = _webSites(); delete wm[wf.getAttribute('data-web-forget')]; _webSaveSites(wm); _settingsSheet(el, 'perm'); setStatus('已移除，下次读这个网站会再问你'); return; }
      var segB = t.closest && t.closest('.tm-aa-seg button');
      if (segB) {
        var seg = segB.parentNode, v = segB.getAttribute('data-v'), which = seg.getAttribute('data-seg');
        Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) { b.classList.toggle('on', b === segB); });
        if (which === 'perm') { var p1 = _loadPerm(); p1.mode = v; _applyPerm(p1); setStatus(_PERM_TIP[v]); _settingsSheet(el, 'perm'); }
        else if (which === 'theme') _setTheme(v);
        else if (which === 'think') { var proto = parts.body.querySelector('[data-sel="proto"]'); _saveThinking(v, proto ? proto.value : 'auto'); setStatus(v === 'on' ? '思考已开' : (v === 'off' ? '思考已关' : '思考跟模型默认走')); }
        return;
      }
      var sc0 = t.closest && t.closest('.tm-aa-scope label');
      if (sc0) {
        setTimeout(function () {
          var boxes = [].slice.call(parts.body.querySelectorAll('.tm-aa-scope input'));
          boxes.forEach(function (b) { b.parentNode.classList.toggle('on', b.checked); });
          var checked = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; });
          ui.allowedCollections = (boxes.length && checked.length < boxes.length) ? checked : null;   // 全勾=不限制
          setStatus(ui.allowedCollections ? '这次只许国师改：' + checked.map(function (k) { return (__aaU._COLL_CN && __aaU._COLL_CN[k]) || k; }).join('、') : '国师能改的内容不设限');
        }, 0);
        return;
      }
      var op = t.closest && t.closest('[data-open]');
      if (op) {
        var k = op.getAttribute('data-open');
        if (k === 'macros' || k === 'keys') { _toggleSheet(k, true); return; }
        _closeSheet();
        if (k === 'memories') showMemoriesUI(); else if (k === 'skills') showSkillsUI(); else if (k === 'packs') showPacksUI(); else if (k === 'usage') showUsageUI(); else if (k === 'changelog') runChangelogUI();
        return;
      }
      var d = t.closest && t.closest('[data-do]'); if (!d) return;
      var act = d.getAttribute('data-do');
      if (act === 'edit-conn') { _closeSheet(); if (ui.els.model) ui.els.model.click(); }
      else if (act === 'test-conn') {
        var st = parts.body.querySelector('[data-st="conn"]');
        if (!AA || typeof AA.testConnection !== 'function') { if (st) st.textContent = '国师核心没载入'; return; }
        if (st) st.textContent = '测试中…'; d.disabled = true;
        Promise.resolve().then(function () { return AA.testConnection(); }).then(function (r) { if (st) st.textContent = (r && r.ok ? '✓ ' : '✗ ') + ((r && r.detail) || ''); }, function (e) { if (st) st.textContent = '✗ ' + ((e && e.message) || e); }).then(function () { d.disabled = false; });
      }
      else if (act === 'save-conv-g') {
        var tg = parts.body.querySelector('[data-conv="g"]');
        _commitUserWrite({ operation: 'convention-global-save', target: 'global', failureLabel: '保存全局约定', run: function () { return AA.saveConventions ? AA.saveConventions(tg.value) : false; }, successMessage: (tg.value || '').trim() ? '全局约定已保存，之后每次都会遵守' : '全局约定已清空' });
      }
      else if (act === 'save-conv-s') {
        var ts = parts.body.querySelector('[data-conv="s"]');
        _commitUserWrite({ operation: 'convention-save', target: _fileKey(), failureLabel: '保存本剧本约定', run: function () { return _saveScenConv(ts.value); }, successMessage: (ts.value || '').trim() ? '本剧本约定已保存' : '本剧本约定已清空' });
      }
      else if (act === 'init-conv') { _closeSheet(); _execCmdByKey('initconv'); }
    };
    var proto = parts.body.querySelector('[data-sel="proto"]');
    if (proto) proto.onchange = function () { var on = parts.body.querySelector('[data-seg="think"] .on'); _saveThinking(on ? on.getAttribute('data-v') : 'auto', proto.value); setStatus('思考协议：' + proto.options[proto.selectedIndex].text); };
  }
  function _execCmdByKey(k) { var def = null; _cmdDefs().forEach(function (c) { if (!def && c.k === k) def = c; }); if (def) def.run(); }

  // 导入素材：粘一段史料 / 设定 / 笔记 → 国师抽成实体入草稿（只增不改，照常过目再应用）
  function _importSheet(el) {
    var parts = _sheetFill(el, '导入素材', '<p class="sh-hint">粘贴史料、设定或笔记，国师从中抽出贴合本剧本的人物、势力、事件等，新增进草稿。只新增，不动已有内容；照常逐项过目后再应用。</p><div class="tm-aa-form"><textarea data-in="text" style="min-height:260px" placeholder="在这里粘贴素材…"></textarea></div>',
      '<button type="button" class="tm-aa-btn ghost" data-do="cancel">取消</button><button type="button" class="tm-aa-btn primary" data-do="go">抽取入草稿</button>');
    var ta = parts.body.querySelector('[data-in="text"]');
    if(_localReferenceAvailable()) {
      var alt=document.createElement('button');alt.type='button';alt.className='tm-aa-btn ghost';
      alt.textContent='素材是大文件？打开本机资料';alt.onclick=function(){_openLocalReference();};
      parts.body.insertBefore(alt,parts.body.querySelector('.tm-aa-form'));
    }
    setTimeout(function () { try { ta.focus(); } catch (e) {} }, 0);
    parts.foot.onclick = function (ev) {
      var d = ev.target.closest && ev.target.closest('[data-do]'); if (!d) return;
      if (d.getAttribute('data-do') === 'cancel') { _closeSheet(); return; }
      var text = (ta.value || '').trim();
      if (!text) { setStatus('先粘贴素材'); return; }
      if (_localReferenceAvailable()&&text.length>100000) {
        var tip=parts.body.querySelector('[data-lr-import-limit]');
        if(!tip){tip=document.createElement('p');tip.dataset.lrImportLimit='true';tip.className='sh-hint';tip.setAttribute('role','status');parts.body.prepend(tip);}
        tip.textContent='整段素材过长，原文仍在，未发送。请缩成一小段，或用本机资料查看原文件。';
        return;
      }
      if (ui.running) { setStatus('国师还在忙，等这一轮做完再导入'); return; }
      _closeSheet();
      ui.els.req.value = '下面是一段素材（史料 / 设定 / 笔记），请从中抽取出贴合本剧本背景的人物、势力、事件等，新增进剧本草稿——与现有设定保持一致、字段尽量完整、中文显示名；只新增、不改动已有内容。素材如下：\n\n' + text;
      onGenerate();
    };
  }
  // 批量扩写：选集合＋数量＋风格 → 内嵌现有范例的批量提示词 → bulkAdd 一次生成 → 过目后应用
  var _BATCH_CN = { characters: '人物', factions: '势力', parties: '党派', events: '事件', items: '物品', families: '家族', relations: '关系', cities: '城市', classes: '阶层', traitDefinitions: '特质', goals: '目标', openingLetters: '开场信' };
  function _batchSheet(el) {
    var sc = (ui.adapter && ui.adapter.getScenario) ? (ui.adapter.getScenario() || {}) : {};
    var opts = Object.keys(sc).filter(function (k) { return Array.isArray(sc[k]); }).map(function (k) { return '<option value="' + esc(k) + '">' + esc(_BATCH_CN[k] || k) + (sc[k].length ? '（现有 ' + sc[k].length + '）' : '') + '</option>'; }).join('') || '<option value="characters">人物</option>';
    var parts = _sheetFill(el, '批量扩写', '<p class="sh-hint">一次新增一批同类实体，国师会参考剧本里现有的范例，保持一样的笔法和字段丰满度。改动先进草稿，过目后再应用。</p>'
      + '<div class="tm-aa-form"><label class="fl">加哪一类<select data-in="coll">' + opts + '</select></label><label class="fl">加几个<input type="number" data-in="n" min="1" max="50" value="5"></label><label class="fl">风格或侧重（可不填）<input type="text" data-in="note" placeholder="比如：偏武将；东林背景；晚明世情"></label></div>',
      '<button type="button" class="tm-aa-btn ghost" data-do="cancel">取消</button><button type="button" class="tm-aa-btn primary" data-do="go">开始扩写</button>');
    parts.foot.onclick = function (ev) {
      var d = ev.target.closest && ev.target.closest('[data-do]'); if (!d) return;
      if (d.getAttribute('data-do') === 'cancel') { _closeSheet(); return; }
      if (ui.running) { setStatus('国师还在忙，等这一轮做完再扩写'); return; }
      var coll = parts.body.querySelector('[data-in="coll"]').value, n = Math.max(1, Math.min(50, parseInt(parts.body.querySelector('[data-in="n"]').value, 10) || 5)), note = (parts.body.querySelector('[data-in="note"]').value || '').trim();
      var collCN = _BATCH_CN[coll] || coll;
      var ex = (AA && AA.buildExemplars) ? AA.buildExemplars(sc, { collections: [coll], perColl: 2 }) : '';
      _closeSheet();
      ui.els.req.value = '请批量新增 ' + n + ' 个' + collCN + '（集合 ' + coll + '），与现有内容保持一致的笔法、字段完整度与设定风格' + (note ? ('；风格侧重：' + note) : '') + '。中文显示名，涉及引用（如 faction）必须用剧本已存在的；优先用 bulkAdd 一次性添加，改完用 validateDraft 自查。' + (ex ? '\n【参考现有范例·照其字段丰满度生成】\n' + ex : '');
      onGenerate();
    };
  }
  // 实体捆绑：导出一个势力连同人物、关系；导入别处导出的包（重名自动改名），照常过目后应用
  function _bundleSheet(el) {
    var sc = (ui.adapter && ui.adapter.getScenario) ? (ui.adapter.getScenario() || {}) : {};
    var facs = (sc.factions || []).filter(function (f) { return f && f.name; }).map(function (f) { return '<option>' + esc(f.name) + '</option>'; }).join('') || '<option value="">（没有势力）</option>';
    var parts = _sheetFill(el, '实体捆绑', '<p class="sh-hint">导出：选一个势力，连同它的人物、关系打成包。导入：粘贴别处导出的包，合并进本剧本（势力去重、重名自动改名），照常过目后再应用。</p>'
      + '<div class="tm-aa-form"><div class="mp-row"><select data-in="fac" style="flex:1">' + facs + '</select><button type="button" class="tm-aa-btn" data-do="export">导出这个势力</button><button type="button" class="tm-aa-btn" data-do="download" hidden>下载 .json</button></div>'
      + '<textarea data-in="text" style="min-height:220px;font-family:var(--f-mono);font-size:12px" placeholder="导出的包会出现在这里（可复制）；也可以把要导入的包粘在这里"></textarea></div>',
      '<button type="button" class="tm-aa-btn ghost" data-do="cancel">关闭</button><button type="button" class="tm-aa-btn primary" data-do="import">导入这个包</button>');
    var ta = parts.body.querySelector('[data-in="text"]'), sel = parts.body.querySelector('[data-in="fac"]'), dl = parts.body.querySelector('[data-do="download"]');
    function on(ev) {
      var d = ev.target.closest && ev.target.closest('[data-do]'); if (!d) return;
      var a = d.getAttribute('data-do');
      if (a === 'cancel') { _closeSheet(); return; }
      if (a === 'export') { var b = exportBundle(sel.value); if (!b) { ta.value = '导出失败（先选一个势力）'; return; } ta.value = JSON.stringify(b, null, 2); dl.hidden = false; return; }
      if (a === 'download') {
        try { var blob = new Blob([ta.value], { type: 'application/json' }); var link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = '势力捆绑-' + (sel.value || 'bundle') + '.json'; document.body.appendChild(link); link.click(); setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 100); } catch (e) { setStatus('下载失败'); }
        return;
      }
      if (a === 'import') {
        var parsed; try { parsed = JSON.parse(ta.value); } catch (e) { setStatus('导入失败：这不是一个合法的 JSON 包'); return; }
        if (ui.running) { setStatus('国师还在忙，等这一轮做完再导入'); return; }
        if (importBundle(parsed)) _closeSheet();
      }
    }
    parts.body.onclick = on; parts.foot.onclick = on;
  }
  // 模板：存常用指令，一键填进输入框
  function _macrosSheet(el) {
    var list = listMacros();
    var cur = (ui.els.req && ui.els.req.value || '').trim();
    var parts = _sheetFill(el, '模板', '<p class="sh-hint">把常用的指令存成模板，用时一点就填进输入框（不会自己发出去）。</p>'
      + '<div class="sh-sec tm-aa-form"><div class="sh-sec-h">把输入框里的话存成模板</div><div class="mp-row"><input type="text" data-in="name" placeholder="起个名字"' + (cur ? '' : ' disabled') + '><button type="button" class="tm-aa-btn" data-do="save"' + (cur ? '' : ' disabled') + '>存</button></div>' + (cur ? '<p class="sh-hint">「' + esc(cur.slice(0, 60)) + (cur.length > 60 ? '…' : '') + '」</p>' : '<p class="sh-hint">输入框是空的，先写好再来存。</p>') + '</div>'
      + '<div class="sh-sec"><div class="sh-sec-h">已存（' + list.length + '）</div>' + (list.length ? list.map(function (m) { return '<div class="tm-aa-row"><div class="rw-main"><div class="rw-t">' + esc(m.name) + '</div><div class="rw-d">' + esc(String(m.prompt || '').slice(0, 90)) + '</div></div><button type="button" class="tm-aa-btn" data-use="' + esc(m.id) + '">用</button><button type="button" class="tm-aa-btn ghost danger" data-del="' + esc(m.id) + '" aria-label="删除">' + _icon('trash', 14) + '</button></div>'; }).join('') : '<p class="sh-hint">还没有模板。</p>') + '</div>');
    parts.body.onclick = function (ev) {
      var t = ev.target;
      var u = t.closest && t.closest('[data-use]'); if (u) { applyMacro(u.getAttribute('data-use')); _closeSheet(); try { ui.els.req.focus(); } catch (e) {} return; }
      var d = t.closest && t.closest('[data-del]'); if (d) { deleteMacro(d.getAttribute('data-del')); _macrosSheet(el); return; }
      var s = t.closest && t.closest('[data-do="save"]');
      if (s) { var nm = parts.body.querySelector('[data-in="name"]').value; if (saveMacro(nm, ui.els.req.value)) { setStatus('存好了'); _macrosSheet(el); } else setStatus('起个名字再存'); }
    };
  }
  // 快捷键
  function _keysSheet(el) {
    var mod = /Mac|iPhone|iPad/.test((navigator && navigator.platform) || '') ? '⌘' : 'Ctrl';
    var groups = [
      ['说话', [['Enter', '发送'], ['Shift + Enter', '换行'], ['↑ / ↓', '输入框空着时翻以前说过的话'], ['@', '点名剧本里的人物、势力或字段'], ['/', '行首敲斜杠：命令面板'], ['Esc', '国师在忙时（输入框空着）停下']]],
      ['模式', [['Shift + Tab', '问策 → 共审 → 放行 轮换'], [mod + ' + K', '命令面板']]],
      ['看', [[mod + ' + F', '在对话里查找（焦点在面板里时）'], ['Esc', '收起弹层、叠页']]]
    ];
    _sheetFill(el, '快捷键', groups.map(function (g) {
      return '<div class="sh-sec"><div class="sh-sec-h">' + g[0] + '</div>' + g[1].map(function (r) { return '<div class="tm-aa-row"><div class="rw-main"><div class="rw-t">' + esc(r[1]) + '</div></div>' + r[0].split(' + ').map(function (k) { return '<span class="tm-aa-kbd">' + esc(k) + '</span>'; }).join('<span style="color:var(--tx4)">＋</span>') + '</div>'; }).join('') + '</div>';
    }).join(''));
  }
  // 改动史（第一版：运行记录＋检查点；改动账接上后换成逐次可撤销的账本）
  function _ledgerSheet(el) {
    if (typeof ui._renderLedger === 'function') { ui._renderLedger(el); return; }
    var hist = listHistory(), cps = listCheckpoints();
    var html = '<div class="sh-sec"><div class="sh-sec-h">检查点（' + cps.length + '）<span class="tm-aa-flex"></span><button type="button" class="tm-aa-btn" data-do="ckpt">存一个</button></div>'
      + (cps.length ? cps.map(function (c) { return '<div class="tm-aa-row"><div class="rw-main"><div class="rw-t">' + esc(c.label) + '</div><div class="rw-d">' + esc(c.when) + '</div></div><button type="button" class="tm-aa-btn" data-restore="' + c.id + '">回到这里</button></div>'; }).join('') : '<p class="sh-hint">还没有检查点。每次应用国师的改动前会自动存一个（只在这次打开的页面里）。</p>') + '</div>'
      + '<div class="sh-sec"><div class="sh-sec-h">运行记录（' + hist.length + '）</div>' + (hist.length ? hist.slice(0, 30).map(function (r) { return '<div class="tm-aa-row"><div class="rw-main"><div class="rw-t">' + esc(r.request || r.kind || '') + '</div><div class="rw-d">' + esc((r.kind || '') + ' · ' + (r.when || '') + (r.applied ? ' · 已应用' : '') + (r.summary ? ' · ' + String(r.summary).slice(0, 60) : '')) + '</div></div></div>'; }).join('') : '<p class="sh-hint">还没有运行记录。</p>') + '</div>';
    var parts = _sheetFill(el, '改动史', html);
    parts.body.onclick = function (ev) {
      var r = ev.target.closest && ev.target.closest('[data-restore]'); if (r) { restoreCheckpoint(+r.getAttribute('data-restore')); _ledgerSheet(el); return; }
      if (ev.target.closest && ev.target.closest('[data-do="ckpt"]')) { manualCheckpoint(); _ledgerSheet(el); }
    };
  }
  var _SHEETS = { 'local-reference': _localReferenceSheet, settings: function (el) { _settingsSheet(el); }, import: _importSheet, batch: _batchSheet, bundle: _bundleSheet, macros: _macrosSheet, keys: _keysSheet, ledger: _ledgerSheet };

  // 打开面板（工坊停靠时顺带把坞态挂上）
  function _openPanel() {
    var p = ensurePanel();
    if (_WS) _wsDocumentChanged();
    if (!p.classList.contains('open')) {
      p.classList.add('open');
      _syncEmpty(); _reflectWorldKind(); _maybeRestoreThread(); _autoWinMode();
    } else if (_WS) _wsAutoRestore();
    return p;
  }
  // 宿主（工坊各处的「问国师」「AI 生成」按钮）把一句话交给国师：默认填进输入框等人确认，opts.run=true 直接发
  function askGuoshi(text, opts) {
    opts = opts || {};
    _openPanel();
    if (!ui.els || !ui.els.req) return false;
    if (ui._deskBrief?.restoredScope || ui._deskBriefBlocked) {
      setStatus('先处理恢复的交办，或明确移除它的范围。没有替换输入或发送。'); return false;
    }
    if (ui.running && opts.run) { setStatus('国师还在忙，先停下或等这一轮做完'); return false; }
    ui.els.req.value = String(text == null ? '' : text);
    try { ui.els.req.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    _autoGrowReq();
    if (opts.status) setStatus(opts.status);
    if (opts.run) { onGenerate(); return true; }
    try { ui.els.req.focus(); var L = ui.els.req.value.length; ui.els.req.setSelectionRange(L, L); } catch (e) {}
    if (ui.els.composer) { ui.els.composer.classList.remove('flash'); void ui.els.composer.offsetWidth; ui.els.composer.classList.add('flash'); }
    return true;
  }

  var DESK_BRIEF='【工坊交办】';
  function deskRoots(allowed,roots) { return roots.filter(function(x){return !Array.isArray(allowed)||allowed.indexOf(x)>=0;}); }
  function deskGrant() {
    var p=_loadPerm();
    return JSON.stringify([p.mode,p.allowDestructive,ui.allowedCollections || null]);
  }
  function sameDeskScope(a,b) {
    return !!(a?.durable && b?.durable && typeof a.key==='string' && a.key.startsWith('work:') &&
      a.key===b.key && a.revision!=null && a.revision===b.revision && (a.projectId || null)===(b.projectId || null));
  }
  // A validation docket can narrow, never broaden, the existing chapter grant.
  function deskExact(b){
    if(b.exactFields==null)return true;
    if(b.mode!=='orchestrate'||!Array.isArray(b.roots)||!Array.isArray(b.exactFields)||!b.exactFields.length||b.exactFields.length>2)return false;
    var fields=new Set(),world=ui.adapter?.getScenario?.();
    return b.exactFields.every(function(row){
      if(!row||fields.has(row.path)||!AA.checkWorkbookExactField?.(row,world,b.roots))return false;
      fields.add(row.path);return true;
    });
  }
  function deskManuscript(b,bounded){
    return b.manuscriptPath==null||Array.isArray(bounded)&&bounded.length===1&&
      bounded[0]===b.manuscriptPath&&!!AA.checkWorkbookManuscript?.(b,ui.adapter?.getScenario?.());
  }
  function stageEditorBrief(brief) {
    if(!_wsRailHost()||!brief||!['review','orchestrate'].includes(brief.mode)||
      typeof brief.text!=='string'||!brief.text.startsWith(DESK_BRIEF)||typeof brief.label!=='string'||typeof brief.context!=='string'||
      typeof brief.scopeNames!=='string'||!Array.isArray(brief.roots)||brief.roots.some(function(root){return !/^[A-Za-z][A-Za-z0-9]*$/.test(root);})||
      !ui.adapter.isLeaseCurrent(brief.lease,true)||!_contextReady()||ui.running||ui._scopeBriefDispatch||
      ui.els.req.value.trim()||ui.draft||ui._pendingPlan||ui._pendingClarify||ui._recovery||ui._att?.pending||
      ui._att?.files?.length||ui._att?.images?.length||_loadPerm().mode!=='review'||ui.autonomy==='auto')return false;
    if(brief.mode==='orchestrate'&&!deskRoots(ui.allowedCollections,brief.roots).length){setStatus('当前允许的范围与此委托不相交。没有发送。');return false;}
    if(!deskExact(brief)||brief.exactFields!=null&&deskRoots(ui.allowedCollections,brief.roots).length!==brief.roots.length){
      setStatus('所选字段或章节已变化。没有带入，请回到校验核对。');return false;
    }
    if(!deskManuscript(brief,deskRoots(ui.allowedCollections,brief.roots))){
      setStatus('本篇范围或正文已变化。没有带入，请回到正文。');return false;
    }
    ui._deskBrief=Object.assign({},brief,{adapter:ui.adapter,archiveGrant:deskGrant()});
    if(brief.manuscriptPath!=null)ui._deskBrief.binding=JSON.parse(JSON.stringify(brief.binding));
    if(brief.exactFields!=null)ui._deskBrief.exactFields=JSON.parse(JSON.stringify(brief.exactFields));
    if(_WS&&!ui._workSession)_wsCreate('未发送 · '+brief.label,'交办');
    askGuoshi(brief.text,{run:false,status:'已带入原条目和范围，未发送。'});_refreshCtxChip();_wsSchedule();return true;
  }
  function deskSendReady(b,request) {
    if (!request) { setStatus('请先填写要核对的内容，或移除范围。未发送。'); return false; }
    if (!b || b.adapter!==ui.adapter || !ui.adapter.isLeaseCurrent(b.lease,true)) {
      setStatus('原范围未能核对。请从原条目重新交办，或明确移除范围。未发送。'); return false;
    }
    if (ui.running || ui._sessionSwitch || ui._wsReadOnly) { setStatus('先等当前工作或会话切换结束。未发送。'); return false; }
    if (document.documentElement.hasAttribute('data-tm-offline')&&(b.mode!=='review'||!global.TM.ScrollRehearsal?.localBriefReview)) {
      setStatus('本机预览不连接模型。没有发送。'); return false;
    }
    var at=_attState(), bounded=deskRoots(ui.allowedCollections,b.roots);
    if (at.pending || at.files.length || at.images?.length) { setStatus('请先移除附件，或移除此处的范围后另发。未发送。'); return false; }
    if (_loadPerm().mode!=='review'||ui.autonomy==='auto'||ui.planMode || (b.mode==='orchestrate'&&!bounded.length) ||
        b.restoredScope && (!sameDeskScope(b.restoredScope,_wsScope()) || b.archiveGrant!==deskGrant() || ui.draft ||
          ui._recovery || ui._goal || ui._pendingPlan || ui._pendingClarify)) {
      setStatus('此委托需保持共审与原范围。未发送，也没有改权限。'); return false;
    }
    if (!deskExact(b) || b.exactFields!=null&&bounded.length!==b.roots.length) {
      setStatus('所选条目、显示名或章节已变化。未发送，请重新校验。'); return false;
    }
    if (!deskManuscript(b,bounded)) { setStatus('本篇范围或正文已变化。没有发送，请回到正文。'); return false; }
    return true;
  }
  function dispatchDeskBrief(b) {
    // Keep a scope marker in the recorded request even when its human title
    // was edited away. A later ordinary retry must never send it unscoped.
    if (!ui.els.req.value.trim().startsWith(DESK_BRIEF))
      ui.els.req.value=DESK_BRIEF+b.label+'\n'+ui.els.req.value;
    ui._scopeBriefDispatch=true;
    try { if (b.mode==='review') runReview(); else runOrchestratedUI(); }
    finally { ui._scopeBriefDispatch=false; }
  }
  function routeDeskBrief(gesture) {
    var b=ui._deskBrief, request=ui.els.req.value.trim();
    if (!b && !ui._deskBriefBlocked && !request.startsWith(DESK_BRIEF)) return false;
    if (!deskSendReady(b,request)) return true;
    if (!b.restoredScope) { dispatchDeskBrief(b); return true; }
    if (gesture!==true) { setStatus('已恢复的交办只从输入框发送。没有发送。'); return true; }
    if (ui._deskBriefCheck) return true;
    var app=_wsRailHost(), source=_wsRailCapture(), checking={};
    ui._deskBriefCheck=checking;
    setStatus('正在核对本卷的保存与交办范围…');
    Promise.resolve().then(function(){return app?.verifyAuthoringSessionHead();}).then(function(ok) {
      if (ui._deskBriefCheck!==checking || ui._deskBrief!==b) return;
      if (!ok) { setStatus('案卷保存未能核对。请从原条目重新交办。没有发送。'); return; }
      if (!_wsRailSame(source)) { setStatus('输入、案卷或权限已变化。请重新核对后再发送。'); return; }
      if (deskSendReady(b,request)) dispatchDeskBrief(b);
    }).catch(function() {
      if (ui._deskBriefCheck===checking && ui._deskBrief===b) setStatus('案卷保存未能核对。没有发送。');
    }).finally(function(){if (ui._deskBriefCheck===checking) ui._deskBriefCheck=null;});
    return true;
  }
  // Recovery can only prepare a fresh request. Its old approval/checkpoint
  // never moves to the new thread; the editor must validate the original scope.
  function interruptedBriefText(record) {
    var run=record.state?.run, events=record.events || [];
    var first=run?.taskOrigin && events.find(function(e){return e.type==='user' && e.value?.workMessageId===run.taskOrigin;});
    var text=first?.value?.input || run?.request;
    return typeof text==='string' ? text.trim() : '';
  }
  function prepareInterruptedBrief(record) {
    var snap=record.state, run=snap?.run, b=run?.workshopBrief, scope=_wsScope();
    if (!_wsRailHost() || !ui._wsRestored || ui._wsReadOnly || !ui.draft || ui._recovery || snap?.goal ||
        (snap?.phase!=='running' && snap?.phase!=='requesting') || !b || !record.meta || ui._wsExpected!==snap ||
        ui._workSession?.meta.id!==record.meta?.id || record.meta.fileKey!==scope.key ||
        (record.meta.projectId || snap.scope?.projectId || null)!==(scope.projectId || null) ||
        !_wsMatches(snap) || !_wsPermissionMatches(run) || _loadPerm().mode!=='review' || ui.autonomy==='auto' || ui.planMode)
      return null;
    return rebindDeskBrief(b,interruptedBriefText(record));
  }
  // Reuse recorded scope, never let the current section add a new write root.
  function rebindDeskBrief(b,text) {
    var roots=b.roots, binding=b.binding, handoff=global.TM.ScrollHandoff, world=ui.adapter.getScenario();
    if (!text || !handoff?.inspect || typeof b.context!=='string' || !Array.isArray(roots) || new Set(roots).size!==roots.length ||
        !Array.isArray(binding?.allowedDraftRoots) || roots.some(function(r){return !binding.allowedDraftRoots.includes(r);}) ||
        (b.mode==='review' ? roots.length || binding.allowedDraftRoots.length : b.mode!=='orchestrate' || !roots.length || deskRoots(ui.allowedCollections,roots).length!==roots.length)) return null;
    var original=handoff.inspect(world,binding.path), saved=binding.record, owner=original?.owner;
    if (!original || (owner ? !owner.unique || !saved?.disambiguated || saved.path!==owner.path || saved.idKey!==owner.idKey || saved.id!==owner.id : saved!==null)) return null;
    var names=roots.map(function(r){return handoff.inspect(world,r)?.label;});
    if (names.some(function(name){return !name;}) || !deskExact(b) || !deskManuscript(b,roots)) return null;
    var lease=ui.adapter.captureLease?.();
    if (!lease || !ui.adapter.isLeaseCurrent(lease,true)) return null;
    var label=(typeof b.label==='string' && b.label.trim()) ||
      (text.startsWith(DESK_BRIEF) ? text.slice(DESK_BRIEF.length).split('\n')[0].trim() : '') || original.label;
    var next={mode:b.mode, roots:roots.slice(), binding:binding, context:b.context, lease:lease,
      label:String(label).slice(0,115), scopeNames:names.length ? names.join('、') : '只读',
      text:text.startsWith(DESK_BRIEF) ? text : DESK_BRIEF+label+'\n'+text};
    if (b.exactFields!=null) next.exactFields=b.exactFields;
    if (b.manuscriptPath!=null) next.manuscriptPath=b.manuscriptPath;
    return next;
  }
  function interruptedBriefChanged() {
    return _wsRailMessage('原案卷、字段或共审权限已变化，或记录没有完整范围。原会话仍保留；请从校验或正文的原条目重新交办。',false);
  }
  function bindInterruptedRedo(button,record) {
    var scoped=!!record.state?.run?.workshopBrief || interruptedBriefText(record).startsWith(DESK_BRIEF);
    button.textContent=scoped?'按原范围重开交办':'在新对话准备重做';
    button.addEventListener('click',function(){
      if (ui.running || !ui._wsRestored || ui._sessionSwitch) return;
      if (scoped) return _wsRailAction('new',null,null,record);
      var lastUser=(record.events || []).slice().reverse().find(function(e){return e.type==='user';});
      // An older archive may have lost the envelope; never turn a marked
      // handoff into an ordinary unscoped request.
      var input=lastUser?.value?.input;
      if (typeof input==='string' && input.trim().startsWith(DESK_BRIEF)) return interruptedBriefChanged();
      newConversation();
      if (typeof input==='string' && input.trim()) askGuoshi(input,{run:false,status:'原话已填到新对话。尚未发送。'});
    });
  }
  function unapprovedDeskRoute() {
    if(!ui._scopeBriefDispatch&&!(ui._resumeNext&&ui._recovery?.workshopBrief)&&(ui._deskBrief||ui._deskBriefBlocked||ui.els?.req?.value?.trim().startsWith(DESK_BRIEF))){
      setStatus('请用输入框的发送来确认这条工坊交办，或先移除它的范围。');return true;
    }
    return false;
  }

  // Full work archive, separate from the bounded provider conversation. Only
  // explicit UI actions can continue a restored run, approve a plan or write.

  function _wsRailHost() {
    var app = global.TM_SCENARIO_EDITOR_RESET_APP;
    return _WS && ui.adapter && ui.adapter.id === 'scenario-editor-reset' && app &&
      typeof app.getAuthoringSwitchStatus === 'function' && app.getAuthoringSwitchStatus() !== null ? app : null;
  }
  function _wsRailBusy() {
    return ui.running || ui._activeUiRun || ui._sessionSwitch || _attState().pending;
  }
  function _wsRailCapture() {
    var scope = _wsScope(), a = _attState(), owner = _captureOwner();
    return { owner: owner, scope: scope, archive: ui._workSession, draft: ui.draft, goal: ui._goal,
      text: ui.els.req.value, files: a.files.slice(), images: a.images.slice(),
      selected: Array.from(ui._diffRejected || []).join(','), plan: !!ui._pendingPlan, question: !!ui._pendingClarify,
      perm: JSON.stringify([_loadPerm(),ui.allowedCollections || null]) };
  }
  function _wsRailSame(source, tolerateProjectSave) {
    var now = _wsRailCapture();
    function sameList(a,b) { return a.length===b.length && a.every(function(v,i){return v===b[i];}); }
    return _ownerCurrent(source.owner) && (!ui.adapter.isLeaseCurrent || ui.adapter.isLeaseCurrent(source.owner.lease,true)) &&
      now.scope.key===source.scope.key && now.scope.revision===source.scope.revision &&
      (tolerateProjectSave || now.scope.projectId===source.scope.projectId) && now.archive===source.archive &&
      now.draft===source.draft && now.goal===source.goal && now.text===source.text && now.selected===source.selected &&
      now.plan===source.plan && now.question===source.question && now.perm===source.perm &&
      sameList(now.files,source.files) && sameList(now.images,source.images) && !_attState().pending && !ui.running;
  }
  function _wsRailPending(s) {
    return !ui._wsReadOnly && !!(s.text.trim() || s.files.length || s.images.length || s.goal || s.plan || s.question ||
      s.draft && (ui._recovery || ui._lastErr || ui._pendingSideEffects && ui._pendingSideEffects.length || ui._lastDiffs && ui._lastDiffs.length));
  }
  function _wsRailMessage(message, expose) {
    if (expose) _railOpen(false);
    var status = ui.els.panel.querySelector('#tm-aa-railstatus');
    if (status) { status.textContent = message || ''; status.hidden = !message; }
    if (message) setStatus(message);
    return false;
  }
  function _wsRailConfirm(offer) {
    ui._wsRailOffer = offer;
    _railOpen(false);
    var box = ui.els.panel.querySelector('#tm-aa-railconfirm');
    box.hidden = !offer;
    if (offer) {
      box.querySelector('p').textContent = offer.message;
      var button = box.querySelector('[data-railconfirm]');
      button.textContent = offer.save ? '保存本卷并继续' : '保留会话并继续';
      button.focus({preventScroll:true});
    }
    return false;
  }
  function _wsRailCancel() {
    ui._wsRailOffer = null;
    var box = ui.els && ui.els.panel.querySelector('#tm-aa-railconfirm');
    if (box) box.hidden = true;
  }
  async function _wsRailPreserve(source, app) {
    if (ui._wsReadOnly) return source;
    var a = source.archive, pending = _wsRailPending(source);
    if (pending && !a) {
      if (!await app.ensureAuthoringSessionBase() || !_wsRailSame(source))
        throw new Error('本卷未确认保存，未切换。当前输入与附件仍在。');
      a = _wsCreate('未发送的会话', '未发送');
      source.archive = a;
      source.scope = _wsScope();
    }
    if (a) {
      // Preserve only the live old thread while it still owns this volume.
      if (pending) { a.stateScheduled=false; await _wsPersist(a,true,true); }
      else await _wsFlush(a);
      if (a.error) throw new Error('本会话未确认保存，未切换。此页仍保留当前工作。');
    }
    return source;
  }
  function _wsProjectHints(record) {
    return { key: record.meta.fileKey, projectId: record.meta.projectId || record.state && record.state.scope && record.state.scope.projectId || null };
  }
  async function _wsRailAction(kind, id, approved, redo) {
    var app = _wsRailHost();
    if (!app) return false;
    if (_wsRailBusy()) return _wsRailMessage('请先停止国师、等附件读完，或等当前切换结束。未切换。',true);
    if (kind==='select' && (id===ui._sessId || id===ui._wsViewingId)) { _railClose(true); return true; }
    if (approved && !_wsRailSame(approved.source))
      return _wsRailMessage('当前编辑或会话已变化，请重新选择。未切换。',true);
    var redoRecord=kind==='new' && (approved ? approved.redoRecord : redo);
    if (redoRecord && !prepareInterruptedBrief(redoRecord)) return interruptedBriefChanged();
    var source = _wsRailCapture(), token = {}, record = null, target = null;
    var actualSwitch = false, save = false;
    ui._sessionSwitch = token; ui.els.req.readOnly=true; _syncEmpty();
    try {
      if (kind!=='new') {
        if (_wsMeta[id]) record = await _WS.read(id);
        if (kind==='select' && !record && !_wsMeta[id]) {
          var legacy = _sessIndex().find(function(m){return m && m.id===id;});
          if (legacy) record={legacy:legacy,body:_sessBody(id)};
        }
        if (!record || !record.legacy && (!record.meta || !record.state || !/^[12]$/.test(String(record.state.version))))
          return _wsRailMessage('该会话已不存在，或没有完整的本地记录。未切换。',true);
      }
      if (ui._sessionSwitch!==token || !_wsRailSame(source)) return _wsRailMessage('当前工作已变化，未切换。',true);
      var hint = record && record.meta && _wsProjectHints(record);
      var cross = !!hint && (hint.key!==source.scope.key || !!hint.projectId && hint.projectId!==source.scope.projectId);
      if (kind==='fork' && (!hint || cross || ui._wsReadOnly ||
          !record.state.scope || !record.state.scope.durable || record.state.scope.revision!==source.scope.revision))
        return _wsRailMessage('先打开原案卷中仍可续做的会话，再创建分支。未建立分支。',true);
      if (kind==='select' && cross) {
        try { target=await app.resolveAuthoringSessionProject(hint); }
        catch (_) { target=null; } // Missing, conflicting or corrupt original: read only, never guess.
        if (target && target.id===source.scope.projectId) target=null; // stale work identity must not reset the current volume
        actualSwitch=!!target;
      }
      if (ui._sessionSwitch!==token || !_wsRailSame(source)) return _wsRailMessage('当前工作已变化，未切换。',true);
      var host = app.getAuthoringSwitchStatus();
      if (!host) return _wsRailMessage('工坊已关闭，未切换。',true);
      if ((actualSwitch || kind==='fork') && host.blocked) return _wsRailMessage(host.blocked,true);
      save = actualSwitch && host.dirty || kind==='fork' && (host.dirty || !source.scope.projectId);
      var pending=_wsRailPending(source);
      var destination=actualSwitch?'打开「'+target.name+'」':kind==='new'?(redoRecord?'新开对话并带入原交办':'新开对话'):kind==='fork'?'建立独立分支':
        cross||record.legacy?'查看归档（只读）':'打开所选会话';
      var proofKey=JSON.stringify([id || null, actualSwitch && target.id, actualSwitch && target.revision,
        actualSwitch && target.worldHash, record && record.meta && record.meta.rev]);
      if ((save || pending) && (!approved || approved.key!==proofKey || approved.save!==save)) {
        return _wsRailConfirm({kind:kind,id:id,source:source,key:proofKey,save:save,redoRecord:redoRecord,message:
          (save?'本卷正文未入库。先确认保存本卷，再':'')+destination+'。'+
          (pending?'当前未发送的输入、附件和待审选择会留在原会话，不会发送或应用。':'不会发送或应用。')});
      }
      if (kind==='new' || kind==='fork' || kind==='select') await _wsRailPreserve(source,app);
      if (ui._sessionSwitch!==token || !_wsRailSame(source)) return _wsRailMessage('当前工作已变化，未切换。',true);
      if (save) {
        var oldId=source.scope.projectId, saved=await app.saveProjectSnapshot(oldId && source.scope.projectLabel || _fileLabel(),{scrollReceipt:true});
        if (!saved || !saved.workbenchRoot || (oldId && saved.id!==oldId) || !_wsRailSame(source,true) || !await app.verifyAuthoringSessionHead())
          return _wsRailMessage('未能核对本卷的入库回执。未切换，当前工作仍在。',true);
        source.scope=_wsScope();
      }
      if (ui._sessionSwitch!==token || !_wsRailSame(source)) return _wsRailMessage('当前工作已变化，未切换。',true);
      if (kind==='new') {
        var a = ui._workSession, nextBrief=null;
        if (redoRecord && (!await app.verifyAuthoringSessionHead() || !_wsRailSame(source) || ui._sessionSwitch!==token ||
            !prepareInterruptedBrief(redoRecord))) return interruptedBriefChanged();
        await _WS.setActive(source.scope.key,null);
        if (!_wsRailSame(source) || ui._sessionSwitch!==token || redoRecord && !(nextBrief=prepareInterruptedBrief(redoRecord))) {
          if (a) await _WS.setActive(source.scope.key,a.meta.id);
          return redoRecord ? interruptedBriefChanged() : _wsRailMessage('当前工作已变化，未另开会话。',true);
        }
        newConversation(token);
        _railClose(false);
        if (nextBrief) {
          _wsEndSwitch(token);
          if (!stageEditorBrief(nextBrief)) return interruptedBriefChanged();
          setStatus('已在新对话带入原交办和核对后的范围。旧会话仍保留，未发送或应用。');
        } else ui.els.req.focus({preventScroll:true});
        return true;
      }
      if (kind==='fork') {
        if (!await app.verifyAuthoringSessionHead() || !_wsRailSame(source))
          return _wsRailMessage('原卷的保存或权限已变，未建立分支。',true);
        var latest=await _WS.read(id), snap=latest.state;
        if (!latest.meta || !snap || !snap.scope || snap.scope.key!==source.scope.key ||
            snap.scope.revision!==source.scope.revision || !_wsRailSame(source) ||
            snap.run && !_wsPermissionMatches(snap.run,true))
          return _wsRailMessage('原会话或授权已变化，未建立分支。',true);
        var branch = await _WS.fork(latest.meta.id, latest.meta.rev, {
          id:_WS.newId(), ts:Date.now(), projectId:source.scope.projectId, fileLabel:_wsCopy(source.scope.projectLabel || _fileLabel())
        }, _wsCopy({version:2,phase:'open',scope:source.scope,context:snap.context || null, permission:_loadPerm()}));
        _wsMeta[branch.meta.id]=branch.meta;
        if (!_wsRailSame(source) || ui._sessionSwitch!==token)
          return _wsRailMessage('分支已保存在会话簿；当前工作已变化，未切换。',true);
        record=branch;
      }
      if (actualSwitch) {
        token.target=target.key;
        var opened=await app.openAuthoringSessionProject(target,function() {
          var status=app.getAuthoringSwitchStatus();
          return ui._sessionSwitch===token && _wsRailSame(source) && status && !status.blocked && !status.dirty;
        });
        if (!opened || ui._sessionSwitch!==token || _wsScope().key!==target.key || _wsScope().projectId!==target.id)
          return _wsRailMessage('目标原卷已变化或未能打开。没有切到其他案卷；请重新选择。',true);
        ui._wsAutoScope=target.key;
      }
      if (record.legacy) {
        _wsUnbind(false); _clearDraft(); _clearAttach(); ui.els.req.value=''; _autoGrowReq();
        ui._sessId=null; ui.conversation=null; ui._conversationOwner=null;
        ui._pendingPlan=false; ui._pendingClarify=false; ui._wsReadOnly=true; ui._wsRestoring=true;
        try { if (record.body) _showLegacySavedBody(record.body,record.legacy); else resetResults(false); }
        finally { ui._wsRestoring=false; }
        ui._wsViewingId=id;ui.els.req.readOnly=true;
        var legacyNotice=_legacyBodyLimit(record.legacy)||'旧版会话只读。当前案卷没有切换；不会续做或写入。';
        _wsState('readonly',legacyNotice);
        setStatus(legacyNotice);
      } else {
        var unavailable=cross&&!actualSwitch;
        var finalSource=actualSwitch ? _wsRailCapture() : source;
        if (!await _wsRestoreChecked(record, unavailable, token, {
          explicit:true, missing:unavailable, guard:function(){return _wsRailSame(finalSource);}
        })) return _wsRailMessage('当前编辑或会话已变化，未替换对话。',true);
      }
      _railClose(false);
      if (ui._wsReadOnly) {
        ui.els.logWrap.setAttribute('tabindex','-1'); ui.els.logWrap.focus({preventScroll:true});
      } else ui.els.req.focus({preventScroll:true});
      return true;
    } catch (e) { return _wsRailMessage(e && e.message || '本地会话暂不可用，未完成切换。',true); }
    finally { ui.els.req.readOnly=!!ui._wsReadOnly; _wsEndSwitch(token); }
  }

  var _WS = TM.AuthoringWorkSessions, _wsMeta = Object.create(null), _wsIndexRead = null, _wsPointerBarrier = Promise.resolve();
  var _wsStatus = { status: 'idle', detail: '', id: null, projectKey: null, phase: null };
  function getWorkSessionStatus() { return Object.assign({}, _wsStatus); }
  function _wsState(code, detail, a) {
    if (a && ui._workSession !== a) return;
    a = a || ui._workSession;
    _wsStatus = { status: code, detail: detail || '', id: a ? a.meta.id : null, projectKey: a ? a.meta.fileKey : _fileKey(), phase: a ? a.phase : null };
    if (ui.els && ui.els.panel) {
      ui.els.panel.setAttribute('data-work-session-status', code);
      var el = ui.els.panel.querySelector('.tm-aa-work-session-status');
      if (el) { el.textContent = detail || ''; el.hidden = !detail; }
    }
    try { document.dispatchEvent(new global.Event('tm-aa-worksession-state')); } catch (_) {}
  }
  function _wsError(e, a) {
    var code = e && e.code === 'archive-conflict' ? 'conflict' : 'unavailable';
    if (a) a.error = e || new Error('本地会话未保存');
    _wsState(code, code === 'conflict' ? '另一页已更新会话；这页的内容未覆盖保存记录。' : '完整会话未保存：浏览器存储不可用或已满。最后确认保存的进度仍保留。', a);
  }
  function _wsNotify() {
    if (typeof ui._onSessionsChange === 'function') { try { ui._onSessionsChange(); } catch (_) {} }
    if (ui.els && ui.els.panel.classList.contains('railon')) _renderRail(ui._railQ || '');
  }
  function _wsList() {
    if (!_WS) return Promise.resolve();
    if (!_wsIndexRead) _wsIndexRead = _WS.list().then(function (rows) {
      var fresh = Object.create(null);
      rows.forEach(function (row) { fresh[row.id] = row; });
      _wsMeta = fresh; _wsNotify();
    }).catch(function (e) { _wsError(e); }).finally(function () { _wsIndexRead = null; });
    return _wsIndexRead;
  }
  function _wsScope() {
    var fileKey = _fileKey(), app = global.TM_SCENARIO_EDITOR_RESET_APP;
    if (app && ui.adapter && ui.adapter.id === 'scenario-editor-reset' && typeof app.getAuthoringSessionScope === 'function') {
      var x = app.getAuthoringSessionScope();
      if (x && typeof x.key === 'string' && x.key) return { key: x.key, revision: x.revision == null ? null : x.revision,
        projectId:x.projectId || null, projectLabel:x.projectLabel || '', durable: x.durable === true };
    }
    return { key: fileKey, revision: null, durable: /^proj:/.test(fileKey) };
  }
  function _wsCopy(value) {
    if (value === undefined) return undefined;
    var secrets = [];
    try {
      var cfg = AA.loadEditorApiConfig && AA.loadEditorApiConfig();
      ['key', 'key2', 'apiKey', 'token', 'password'].forEach(function (k) {
        if (cfg && typeof cfg[k] === 'string' && cfg[k]) secrets.push(cfg[k]);
      });
    } catch (_) {}
    return JSON.parse(JSON.stringify(value, function (k, v) {
      if (/^(api[-_]?key\d*|access[-_]?token|refresh[-_]?token|authorization|password|client[-_]?secret|provider[-_]?key|cookie)$/i.test(k) ||
          /^(key\d*|token)$/i.test(k) && this && (this.endpoint || this.baseUrl || this.apiUrl || this.url && (this.model || this.provider))) return '[已隐去连接凭据]';
      if (typeof v !== 'string') return v;
      for (var j = 0; j < secrets.length; j++) {
        if (v === secrets[j] || secrets[j].length >= 6 && v.indexOf(secrets[j]) >= 0) v = v.split(secrets[j]).join('[已隐去连接凭据]');
      }
      return v.replace(/\b(Bearer|Basic)\s+[a-zA-Z0-9._~+\/-]{8,}=*/gi, '$1 [已隐去连接凭据]')
        .replace(/([?&](?:api[_-]?key|access[_-]?token)=)[^\s&#]+/gi, '$1[已隐去连接凭据]');
    }));
  }
  function _wsCreate(text, kind) {
    var scope = _wsScope(), now = Date.now();
    var a = { meta: { id: _WS.newId(), fileKey: scope.key, projectId:scope.projectId || null, fileLabel: _wsCopy(scope.projectLabel || _fileLabel()), title: _wsCopy(String(text || '')).trim().slice(0, 60) || '（未命名会话）', ts: now, created: now, msgs: 0, kind: kind || '编辑', format: 1 }, scope: scope,
      phase: 'open', ready: _wsPointerBarrier, pending: [], result: null, run: null, checkpoint: null };
    ui._workSession = a; ui._sessId = a.meta.id;
    ui._conversationOwner = _captureOwner();
    _notifyComposerTelemetry();
    return a;
  }
  function _wsResult(r) {
    var out = {};
    // Do not persist cfg/provider objects or internal callback/credential state.
    ['summary', 'notes', 'suggestedConventions', 'plan', 'clarification', 'remonstrance', 'qa', 'answer', 'explanation', 'explain', 'review', 'critiques', 'findings', 'steps', 'goalChecks', 'goalIndex', 'goalApproved', 'stopReason', 'finished', 'completion', 'finalValidation', 'uncertainties', 'todos', 'tokensUsed'].forEach(function (k) {
      if (!r || !Object.prototype.hasOwnProperty.call(r, k)) return;
      out[k] = k === 'steps' && Array.isArray(r.steps) ? r.steps.map(function (step) {
        if (!step || typeof step !== 'object' || !step.result) return step;
        return { role: step.role, task: step.task, summary: _runSummaryOf(step.result), stopReason: step.result.stopReason, finished: step.result.finished };
      }) : r[k];
    });
    return _wsCopy(out);
  }
  function _mergeWorkEffects(previous, added) {
    var seen = new Set();
    return (previous || []).concat(added || []).filter(function (f) {
      if (!f || !f.id) return !!f;
      if (seen.has(f.id)) return false;
      seen.add(f.id); return true;
    });
  }
  function _wsDigest(value) {
    if (!value || !global.crypto || !global.crypto.subtle || typeof global.TextEncoder !== 'function') return Promise.resolve(null);
    try {
      var input = new global.TextEncoder().encode(JSON.stringify(value));
      return global.crypto.subtle.digest('SHA-256', input).then(function (buffer) {
        return Array.from(new Uint8Array(buffer)).map(function (n) { return n.toString(16).padStart(2, '0'); }).join('');
      }, function () { return null; });
    } catch (_) { return Promise.resolve(null); }
  }
  // Unsent composer metadata is separate from run/checkpoint/review state.
  // Do not serialize the host, live lease, scenario, or any approval token.
  function deskInputForArchive() {
    var text=ui.els?.req?.value||'', b=ui._deskBrief;
    return (b||ui._deskBriefBlocked)&&text.trim()&&!text.trim().startsWith(DESK_BRIEF) ?
      DESK_BRIEF+(b?.label || '原交办')+'\n'+text:text;
  }
  function deskComposerForArchive(a,hasDraft,input) {
    var b=ui._deskBrief;
    if (a!==ui._workSession || !_wsRailHost() || !b && !ui._deskBriefBlocked && !input.trim().startsWith(DESK_BRIEF)) return null;
    var stopped={version:1,blocked:true};
    if (!b || !input.trim() || hasDraft || ui.running || ui._recovery || ui._goal || ui._pendingPlan ||
        ui._pendingClarify || ui._wsReadOnly || !sameDeskScope(a.scope,_wsScope()) || b.adapter!==ui.adapter ||
        !ui.adapter.isLeaseCurrent(b.lease,true) || b.archiveGrant!==deskGrant() ||
        _loadPerm().mode!=='review' || ui.autonomy==='auto' || ui.planMode) return stopped;
    var roots=deskRoots(ui.allowedCollections,b.roots);
    if (b.mode==='orchestrate' && (!roots.length || (b.exactFields!=null || b.manuscriptPath!=null) && roots.length!==b.roots.length)) return stopped;
    return {version:1, mode:b.mode, roots:roots, label:b.label, context:b.context, binding:b.binding,
      exactFields:b.exactFields, manuscriptPath:b.manuscriptPath, grant:b.archiveGrant};
  }
  function restoreDeskComposer(record,input,oldInput,hasDraft,inFlight) {
    // Existing text typed during hydration belongs to the active composer, not to a different saved input.
    if (oldInput || !_wsRailHost()) return false;
    var snap=record.state, saved=snap.composerBrief;
    if (!saved && !input.trim().startsWith(DESK_BRIEF)) return false;
    ui._deskBriefBlocked=true;
    var scope=_wsScope(), a=ui._workSession;
    if (!saved || saved.version!==1 || saved.blocked || !input.trim().startsWith(DESK_BRIEF) ||
        hasDraft || inFlight || ui._wsReadOnly || !a || a.meta.id!==record.meta.id || a.meta.fileKey!==scope.key ||
        (a.meta.projectId || null)!==(scope.projectId || null) || !sameDeskScope(snap.scope,scope) ||
        saved.grant!==deskGrant() || _loadPerm().mode!=='review' || ui.autonomy==='auto' || ui.planMode ||
        (record.events || []).slice(record.stateSeq || 0).some(function(e){return /^(run-start|request|tool-start|decision)$/.test(e.type);})) return false;
    // _wsRestoreChecked already checked the durable host head. Rebind only to
    // its current lease and the actual current entries, without invoking Send.
    var b=rebindDeskBrief(saved,input);
    if (!b) return false;
    ui._deskBrief=Object.assign(b,{adapter:ui.adapter,archiveGrant:saved.grant,restoredScope:scope});
    ui._deskBriefBlocked=false;
    return true;
  }
  function _wsSnapshot(a) {
    var owner = ui._draftOwner, hasDraft = ui._workSession === a && ui.draft && owner && _ownerCurrent(owner);
    var goal = ui._goal && Object.assign({}, ui._goal), result = a.result;
    var input=deskInputForArchive(), composerBrief=deskComposerForArchive(a,hasDraft,input);
    if (goal) {
      delete goal.sameEndpoint; delete goal.partial;
      // Result data can become durable before the caller renders native chips.
      // Derive saved control state from its authoritative outcome as well as UI.
      if (result) {
        goal.phase = result.finished ? 'review' : (result.clarification || result.remonstrance) ? 'question' :
          /^goal/.test(result.stopReason || '') ? result.stopReason : 'goalPaused';
        if (Array.isArray(result.steps)) goal.steps = result.steps;
        if (result.goalIndex != null) goal.index = result.goalIndex;
        if (Array.isArray(result.goalChecks)) goal.checks = result.goalChecks;
        if (result.completion && result.completion.openingDecision) goal.decision = result.completion.openingDecision;
      }
    }
    return _wsCopy({
      version: 2, phase: a.phase, scope: a.scope, run: a.run,
      result: a.result, checkpoint: a.checkpoint, context: a.context || (Array.isArray(ui.conversation) ? ui.conversation : null),
      // The host already durably owns the actual base. Store only its exact
      // digest and the complete proposed patch, including contents before/after.
      // Do not keep or rewrite two complete maps for each completed tool.
      hasDraft: !!hasDraft, baseDigest: hasDraft ? a.baseDigest : null,
      draftPatch: hasDraft ? AA.computeDiff(ui.baseScenario, ui.draft) : null,
      completion: ui._completion, goal: goal, permission: _loadPerm(),
      todos: a.todos || a.result && a.result.todos || ui._restoredTodos || null,
      stagedEffects: hasDraft ? _mergeWorkEffects(ui._pendingSideEffects, a.phase === 'running' ? a.activeSideEffects : null) : [],
      attachments: hasDraft ? ui._attachmentCarry : null,
      planAttachments: hasDraft ? ui._planAttachments : null,
      pendingPlan: !!ui._pendingPlan || !!(a.phase === 'plan' && result && result.plan),
      pendingClarify: !!ui._pendingClarify || !!(a.phase === 'clarify' && result && (result.clarification || result.remonstrance)),
      rejected: (ui._lastDiffs || []).filter(function (d) { return ui._diffRejected && ui._diffRejected.has(d.__idx); }).map(function (d) { return [d.type, d.path]; }),
      focus: ui._ctx ? { pinned: !!ui._ctx.pinned, value: ui._ctx.pinned ? ui._ctx.value : '',
        ...(_wsRailHost() && ui._ctx.pinned && ui._ctx.caption ? {caption:ui._ctx.caption} : {}),
        mentions:_wsRailHost() ? ui._mentions || [] : [] } : null,
      status: ui.els && ui.els.status ? ui.els.status.textContent : '',
      application: a.application || null, input: input, composerBrief:composerBrief,
      composerAttachments: _wsRailHost() && ui._att ? {files:ui._att.files,images:ui._att.images} : null
    });
  }
  function _wsPersist(a, state, necessary) {
    if (!_WS || !a || ui._wsRestoring) return Promise.resolve();
    if (a.error) return necessary ? Promise.reject(a.error) : Promise.resolve();
    var snapshot, events = a.pending.splice(0);
    try { if (state) snapshot = _wsSnapshot(a); }
    catch (e) {
      a.pending = events.concat(a.pending);
      _wsError(e, a); return necessary ? Promise.reject(e) : Promise.resolve();
    }
    if (!events.length && snapshot === undefined) return a.ready;
    var scope = _wsScope();
    var meta = Object.assign({}, a.meta, { ts: Date.now() }, scope.key===a.meta.fileKey && scope.projectId ?
      {projectId:scope.projectId,fileLabel:_wsCopy(scope.projectLabel || a.meta.fileLabel)} : null);
    _wsState('saving', '正在保存完整会话…', a);
    var pendingWrite = a.ready.then(function () {
      if (a.error) throw a.error;
      return _WS.put(meta, a.meta.rev || 0, events, snapshot, !a.background);
    }).then(function (row) {
      var first = !a.meta.rev, retitled = a.meta.title !== row.title;
      a.meta = row; _wsMeta[row.id] = row;
      if (first || retitled || events.some(function (e) { return e.type === 'user' || e.type === 'result' || e.type === 'decision'; })) _wsNotify();
      if (ui._workSession === a && a.ready === pendingWrite) _wsState('saved', '完整会话已保存在此浏览器', a);
    }, function (e) {
      a.unsaved = (a.unsaved || []).concat(events);
      _wsError(e, a);
      if (necessary) throw e;
    });
    // Preserve ordering for every writer (including ones already queued before failure).
    a.ready = pendingWrite;
    if (!necessary) pendingWrite.catch(function () {});
    return pendingWrite;
  }
  function _wsEvent(type, value, a) {
    a = a || ui._workSession;
    if (!_WS || !a || ui._wsRestoring) return;
    var event;
    try { event = { type: type, time: Date.now(), value: _wsCopy(value) }; }
    catch (e) { _wsError(e, a); return; }
    if (type === 'user' || type === 'result' || type === 'text') a.meta.msgs++;
    a.pending.push(event);
  }
  function _wsSchedule(a) {
    a = a || ui._workSession;
    if (!_WS || !a || ui._wsRestoring || a.stateScheduled || ui._wsReadOnly) return;
    a.stateScheduled = true;
    Promise.resolve().then(function () {
      if (!a.stateScheduled) return;
      a.stateScheduled = false;
      if (ui._workSession === a && !a.error && _wsScope().key === a.meta.fileKey) _wsPersist(a, true, false);
    });
  }
  function _wsBoundary(a, type, value, keepCheckpoint) {
    if (!a) return Promise.resolve();
    if (ui._workSession !== a || _wsScope().key !== a.meta.fileKey) return Promise.reject(_ownerError());
    if (!keepCheckpoint) a.checkpoint = null;
    _wsEvent(type, value, a);
    a.stateScheduled = false;
    var preserveState = type !== 'request' && type !== 'tool-start' && !(type === 'tool' && !(value.result && (value.result.changed || value.result.staged || value.result.receipt && value.result.receipt.changed)));
    return _wsPersist(a, preserveState, true);
  }
  function _wsFlush(a) {
    if (!a) return Promise.resolve();
    if (a.stateScheduled && !a.error && _wsScope().key === a.meta.fileKey) {
      a.stateScheduled = false;
      _wsPersist(a, true, false);
    }
    return a.ready.catch(function () {});
  }
  function _wsDocumentChanged() {
    if (!_WS || !ui.els || ui._wsRestoring) return false;
    var scope = _wsScope(), a = ui._workSession;
    var previous = a ? a.meta.fileKey : ui._wsObservedScope;
    ui._wsObservedScope = scope.key;
    if (!previous || previous === scope.key) return false;
    if (ui._sheetKind==='local-reference') _closeSheet();
    // This is a different loaded document, not a request to erase the old
    // archive. Flush only queued old events; never attach B's UI state to A.
    if (a && ui.running) {
      if (AA && AA.abort) AA.abort();
      var task=_wsTaskFor(a);
      if (task) _wsTaskChange(a,task.origin,{type:'phase',phase:'interrupted',reason:'已离开原案卷，未在另一卷继续。'},true,true);
      _wsEvent('phase', { label: '已离开原案卷', data: '旧案卷上的工作中断，未转入新案卷' }, a);
      _wsPersist(a, false, false);
    }
    var autoLoad = ui._sessionSwitch;
    if (autoLoad && autoLoad.target!==scope.key) ui._sessionSwitch = null;
    _wsUnbind(false);
    ui._workbenchTask=null;ui._workbenchCheckpoint=null;ui._budgetedRun=false;
    ui._wsAutoScope = null; ui._conversationOwner = null; ui.conversation = null; ui._sessId = null;
    ui._restoredTodos = null; ui._attachmentCarry = null; ui._pendingPlan = false; ui._pendingClarify = false;
    if (_wsRailHost()) { ui._mentions=[];_renderMentionChips(); }
    ui._lastDiffs = []; ui._diffRejected = new Set(); ui._lastRequest = ''; ui._lastErr = null;
    _clearDraft(); _clearAttach();
    if (ui.els.req) { ui.els.req.value = ''; _autoGrowReq(); }
    resetResults(false); _resetComposerTelemetry(); _syncEmpty();
    if (ui.els.status) ui.els.status.textContent = '';
    _wsNotify();
    return true;
  }
  function _wsUnbind(setPointer) {
    var a = ui._workSession, scope = _wsScope();
    _wsFlush(a);
    ui._workSession = null; ui._wsReadOnly = false; ui._wsRestored = false; ui._wsViewingId=null;
    if (ui.els && ui.els.req) ui.els.req.readOnly=false;
    if (setPointer) ui._wsAutoScope = _wsScope().key;
    ui._wsExpected = null; ui._emptySendMode = null; ui._goalResumeConsent = null;
    ui._deskBrief=null;ui._deskBriefBlocked=false;ui._deskBriefCheck=null;
    if (_WS && setPointer) {
      var oldReady = a ? a.ready.catch(function () {}) : Promise.resolve();
      _wsPointerBarrier = Promise.all([_wsPointerBarrier, oldReady]).then(function () { return _WS.setActive(scope.key, null); })
        .catch(function (e) { _wsError(e); });
    }
    _wsState('idle', '');
  }
  function _wsMatches(snap) {
    try {
      var current = _wsScope(), source = snap && snap.scope;
      if (!(source && source.durable && current.durable && source.key === current.key &&
        JSON.stringify(source.revision) === JSON.stringify(current.revision))) return false;
      if (snap.version === 2) {
        return !!(snap.baseDigest && snap.baseDigest === snap._verifiedDigest &&
          (!ui._wsExpected || snap !== ui._wsExpected || !ui.adapter.isLeaseCurrent || ui._draftOwner && ui.adapter.isLeaseCurrent(ui._draftOwner.lease, true)));
      }
      return !!(snap.base && JSON.stringify(snap.base) === JSON.stringify(ui.adapter.getScenario()));
    } catch (_) { return false; }
  }
  function _wsDetail(root, name, data, className) {
    var section = document.createElement('details'), label = document.createElement('summary'), content = document.createElement('pre');
    section.className = className || 'tm-aa-archive-detail';
    label.textContent = name;
    content.textContent = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    section.appendChild(label); section.appendChild(content); root.appendChild(section);
  }
  function _wsReplay(events, viewOnly) {
    var log = ui.els.log, stream = '', thinking = '', previews = {}, process = null;
    var taskViews=Object.create(null), cards=_wsTaskCards();
    function showStream() {
      if (stream) _wsDetail(log, '中断前已接收的回复片段', stream, 'tm-aa-archive-stream');
      if (thinking) _wsDetail(group(), '实时显示过的片段', thinking);
      if (Object.keys(previews).length) _wsDetail(group(), '响应时显示的工具片段（不表示已执行）', previews);
      stream = ''; thinking = ''; previews = {};
    }
    function group() {
      if (!process) {
        process = document.createElement('details'); process.className = 'tm-aa-archive-process';
        var l = document.createElement('summary'); l.textContent = '工具与工作过程'; process.appendChild(l); log.appendChild(process);
      }
      return process;
    }
    resetResults(false);
    ui.els.logWrap.style.display = '';
    (events || []).forEach(function (ev) {
      var v = ev.value || {};
      if (ev.type === 'user') {
        showStream(); process = null;
        var b = _appendUserMsg(v.display, { input: v.input, kind: v.kind, workMessageId:v.workMessageId });
        // Archived edit/retry would branch model context that may already have
        // been compacted; preserve copy/expand, not a fabricated rollback.
        if (b) Array.prototype.forEach.call(b.querySelectorAll('.mu-act:not([data-act="copy"])'), function (button) { button.remove(); });
      } else if (ev.type === 'task-progress') {
        var saved=cards && v.version===1 && cards.hydrate(v.state,v.origin);
        if(saved)taskViews[saved.origin]=saved;
      } else if (ev.type === 'stream') {
        if (v.kind === 'reset') showStream();
        else if (v.kind === 'text') stream += v.text || '';
        else if (v.kind === 'think') thinking += v.text || '';
        else if (v.kind === 'tool' || v.kind === 'args') {
          var key = String(v.index || 0), slot = previews[key] || (previews[key] = { name: '', args: '' });
          if (v.kind === 'tool') slot.name += v.name || ''; else slot.args += v.text || '';
        }
      } else if (ev.type === 'text') {
        if (stream && stream !== v.text && stream.trim() !== String(v.text || '').trim()) showStream();
        stream = '';
        _beginReplyCard(''); ui._reply.classList.add('tm-aa-archive-assistant');
        ui.els.summary.textContent = v.text || ''; ui.els.summary.style.display = ''; _freezeLastReply(); process = null;
      } else if (ev.type === 'tool') {
        _wsDetail(group(), '工具 · ' + String(v.name || ''), { input: v.input, result: v.result, durationMs: v.durationMs }, 'tm-aa-archive-tool');
      } else if (ev.type === 'tool-start') {
        _wsDetail(group(), '调用 · ' + String(v.name || ''), v.input, 'tm-aa-archive-call');
      } else if (ev.type === 'run-start' && (v.attachments && v.attachments.length || v.images && v.images.length)) {
        var attachments = group();
        (v.attachments || []).forEach(function (f) { _wsDetail(attachments, '附件 · ' + String(f.name || ''), f.text || ''); });
        (v.images || []).forEach(function (value) {
          var url = typeof value === 'string' ? value : value && (value.dataUrl || value.url);
          if (typeof url === 'string' && /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(url)) {
            var img = document.createElement('img'); img.src = url; img.alt = '会话图像附件'; img.loading = 'lazy'; img.style.maxWidth = '100%'; attachments.appendChild(img);
          }
        });
      } else if (ev.type === 'result') {
        showStream();
        _beginReplyCard(v.kind || ''); ui._reply.classList.add('tm-aa-archive-result');
        var info = v.data || {};
        // Planning receipts are historical facts, not a competing current progress count.
        // Keep the entire original result in the visible, expandable full receipt.
        var phaseReceipt=cards && v.kind==='orchestrate' && info.stopReason==='goalPlan' ? '计划已列出。当时还未获准执行。' : '';
        var rows = [v.error || phaseReceipt || _runSummaryOf(info) || info.summary || ''];
        if (info.plan) rows.push('计划：\n' + (info.plan.steps || []).map(function (x) { return typeof x === 'string' ? x : JSON.stringify(x); }).join('\n'));
        if (info.clarification) rows.push('请教：\n' + (info.clarification.questions || []).map(function (x) { return typeof x === 'string' ? x : JSON.stringify(x); }).join('\n'));
        if (info.remonstrance) rows.push('进谏：' + (info.remonstrance.concern || '') + '\n' + (info.remonstrance.suggestion || ''));
        ui.els.summary.textContent = rows.filter(Boolean).join('\n\n') || '本轮结束';
        ui.els.summary.style.display = '';
        _wsDetail(ui.els.summary, '完整本轮结果', info);
        _freezeLastReply(); process = null;
      } else if (ev.type === 'draft-diff') {
        _wsDetail(group(), '历史草稿改动（只读）', v);
      } else if (ev.type === 'decision' || ev.type === 'phase' || ev.type === 'note') {
        _wsDetail(group(), v.label || '工作状态', v.data);
      }
    });
    showStream();
    if (viewOnly) log.setAttribute('data-archive-read-only', 'true');
    else log.removeAttribute('data-archive-read-only');
    ui._logPinned = true;
    _logScrollMaybe(true);
    return taskViews;
  }
  function _wsRestore(record, viewOnly, options) {
    var workshop = !!_wsRailHost(), explicit=!!(options && options.explicit);
    var meta = record.meta, snap = record.state;
    if (!meta || !snap || !/^[12]$/.test(String(snap.version))) { setStatus('这个会话缺少可读的保存记录。'); return false; }
    var hasDraft = snap.version === 2 ? !!snap.hasDraft : !!snap.draft;
    var pendingPlan = snap.pendingPlan || snap.phase === 'plan' && snap.result && snap.result.plan;
    var pendingClarify = snap.pendingClarify || snap.phase === 'clarify' && snap.result && (snap.result.clarification || snap.result.remonstrance);
    if (snap.version === 2 && snap.phase === 'review' && snap.result && snap.result.finished &&
      (!snap.draftPatch || !snap.draftPatch.length) && (!snap.stagedEffects || !snap.stagedEffects.length) && !snap.goal && !pendingPlan && !pendingClarify)
      hasDraft = false; // A completed read-only turn is ordinary chat, not a pending draft.
    var same = !viewOnly && _wsScope().key === meta.fileKey && snap.scope && snap.scope.durable && _wsScope().durable;
    var scope=_wsScope(), archiveProject=(meta.projectId || snap.scope && snap.scope.projectId);
    if (workshop && archiveProject && archiveProject!==scope.projectId) same=false;
    var currentPerm=_loadPerm(), savedPerm=snap.permission;
    var permOkay=!workshop || (snap.run ? _wsPermissionMatches(snap.run,true) :
      !savedPerm || (savedPerm.mode===currentPerm.mode && savedPerm.allowDestructive===currentPerm.allowDestructive));
    var eligible = same && permOkay && _wsMatches(snap), inFlight = /^(running|applying|requesting)$/.test(snap.phase);
    var app = global.TM_SCENARIO_EDITOR_RESET_APP;
    var canCheckApplication = same && snap.phase === 'applying' && snap.application && !snap.application.sideEffects &&
      app && typeof app.hasAuthoringApplication === 'function';
    var confirmedScenario = canCheckApplication && app.hasAuthoringApplication(snap.application.id) === true;
    // Only an unchanged durable local/project head can disprove a pure body
    // write. Cross-store effects or map package transitions remain uncertain
    // without a positive receipt. Re-offer the original review, never replay.
    var unapplied = !!(canCheckApplication && !confirmedScenario && eligible && !snap.application.map &&
      snap.application.priorPhase === 'review' && snap.result && snap.result.finished);
    var checkpointDirty = (record.events || []).slice(record.stateSeq || 0).some(function (event) { return event.type === 'tool-start'; });
    var oldInput = explicit ? '' : ui.els.req.value;
    _wsUnbind(false);
    ui._wsRestoring = true;
    try {
      _clearDraft(); ui._pendingPlan = false; ui._pendingClarify = false; ui._restoredTodos = null;
      ui._conversationOwner = null; ui.conversation = null; ui._sessId = null;
      if (workshop) {
        ui._lastDiffs=[];ui._diffRejected=new Set();ui._prevDiffPaths=null;ui._applyValid=null;
        ui._lastRequest='';ui._lastSummary='';ui._stateNotes=[];
      }
      ui._wsReadOnly = !same || (hasDraft && !confirmedScenario && (!eligible || snap.phase === 'applying' && !unapplied)) ||
        (workshop && !confirmedScenario && (!permOkay || snap.scope.revision!==scope.revision));
      ui._wsViewingId=ui._wsReadOnly ? meta.id : null;
      if (explicit) {
        ui._workbenchTask=null;ui._workbenchCheckpoint=null;ui._budgetedRun=false;
        ui._attachmentCarry=null;ui._ctx=null;ui._contextSource=null;
        ui._mentions=[];_renderMentionChips();_refreshCtxChip();
        _clearAttach();ui.els.req.value='';_autoGrowReq();
      }
      ui._wsRestored = true;
      var taskViews=_wsReplay(record.events, ui._wsReadOnly), cards=_wsTaskCards();
      if(cards){
        var liveTask=snap.run&&taskViews[snap.run.taskOrigin];
        var awaitingReview=snap.phase==='review' && snap.result && snap.result.finished && hasDraft &&
          ((snap.draftPatch || []).length || (snap.stagedEffects || []).length);
        if(liveTask && (confirmedScenario || unapplied || awaitingReview || inFlight || /^(working|decompose|applying)$/.test(liveTask.phase))){
          var revivedPhase=confirmedScenario?'applied':unapplied||awaitingReview?'review':'interrupted';
          var reason=confirmedScenario?'案卷回执已核实，没有重复写入。':
            unapplied?'未写入案卷；原选择保留。':awaitingReview?'已恢复保存的拟稿，未自动应用。':'已恢复最后保存的任务进度，没有自动重发或写入。';
          taskViews[liveTask.origin]=cards.reduce(liveTask,{type:'phase',phase:revivedPhase,reason:reason});
        }
        Object.keys(taskViews).forEach(function(id){
          var view=taskViews[id];
          // Forks have no active run. A copied running snapshot is a read-only historical interruption.
          if(/^(working|decompose|applying)$/.test(view.phase)){
            view=cards.reduce(view,{type:'phase',phase:'interrupted',reason:'保留的历史进度，没有自动续做。'});
            taskViews[id]=view;
          }
          cards.paint(ui.els.log,view,{archiveReadOnly:ui._wsReadOnly});
        });
      }
      if (same && (!workshop || !ui._wsReadOnly)) {
        var a = { meta: meta, scope: confirmedScenario && workshop ? scope : snap.scope, phase: confirmedScenario ? 'applied' : unapplied ? 'review' : inFlight ? 'interrupted' : snap.phase, ready: Promise.resolve(), pending: [], result: snap.result, checkpoint: checkpointDirty ? null : snap.checkpoint, run: snap.run, context: snap.context, baseDigest: snap.baseDigest || snap._verifiedDigest, taskViews:taskViews };
        ui._workSession = a; ui._sessId = meta.id;
        ui._conversationOwner = _captureOwner();
        ui.conversation = snap.context;
        ui._restoredTodos = snap.todos;
        if (!viewOnly) _WS.setActive(meta.fileKey, meta.id).catch(function (e) { _wsError(e, a); });
      }
      if (confirmedScenario) {
        _beginReplyCard('已应用');
        renderSummary('案卷保存记录确认上次修改已写入。恢复没有重新应用。', null, null, false); _freezeLastReply();
      } else if (hasDraft) {
        // A stale or interrupted commit exposes only the saved proposal, never
        // a live draft that another control could apply to the loaded project.
        var bindDraft = !ui._wsReadOnly && eligible && (snap.phase !== 'applying' || unapplied);
        var preview = snap.version === 2 ? (snap.draftPatch || []) : AA.computeDiff(snap.base, snap.draft);
        var restoredBase, restoredDraft;
        var restoreBrief = workshop && snap.version === 2 && snap.run?.workshopBrief;
        if (bindDraft) {
          try {
            restoredBase = snap.version === 2 ? ui.adapter.getScenario() : snap.base;
            restoredDraft = snap.version === 2 ?
              AA.applySelectedDiffs(restoredBase, null, preview, null, {restoreWorkshopBrief:restoreBrief}) :
              AA.makeDraft(snap.draft);
          } catch (_) { bindDraft = false; ui._wsReadOnly = true; }
        }
        _beginReplyCard(!bindDraft ? '归档草稿（只读）' : inFlight && !unapplied ? '已中断 · 保存的草稿' : '恢复的工作草稿');
        if (bindDraft) {
          _setDraftFromBase(restoredBase, restoredDraft, !!restoreBrief);
          ui._wsExpected = snap;
          ui._goal = snap.goal || null;
          if (ui._goal) {
            if (inFlight && !unapplied) ui._goal.phase = 'goalPaused';
            ui._goal.restored = true;
          }
          ui._completion = snap.completion;
          ui._pendingSideEffects = snap.stagedEffects || [];
          ui._attachmentCarry = snap.attachments || [];
          ui._planAttachments = snap.planAttachments || [];
          if (!checkpointDirty && (pendingClarify || !(snap.result && snap.result.finished)) && snap.checkpoint && snap.run && AA.restoreWorkCheckpoint && _wsPermissionMatches(snap.run)) {
            try {
              var handle = AA.restoreWorkCheckpoint(snap.checkpoint, ui.draft);
              if (handle) ui._recovery = Object.assign({}, snap.run, { state: handle, draft: ui.draft, owner: ui._draftOwner });
            } catch (_) {}
          }
        }
        renderSummary(!bindDraft ? '当前案卷版本或提交状态无法确认。以下只供查阅，不能续做或应用。' :
          unapplied ? '上次应用过程中断，已确认案卷正文没有变化。请核对后再点应用。' :
          inFlight ? '上次工作未正常结束。已保存的草稿留在这里，没有自动发送或应用。' :
          (snap.result && _runSummaryOf(snap.result)) || '从本地恢复的未应用草稿。', null, null, false);
        renderDiff(preview, snap.result && snap.result.uncertainties, snap.rejected);
        if (!bindDraft) {
          ui.els.diff.onclick = null; _freezeLastReply();
        } else if (pendingPlan && snap.result && snap.result.plan && !inFlight) {
          ui._pendingPlan = true; renderPlan(snap.result.plan);
          ui.els.actions.style.display = ''; ui.els.apply.textContent = '批准并执行'; ui.els.discard.textContent = '不要这个计划';
        } else if (pendingClarify && ui._recovery && snap.result && !inFlight) {
          ui._pendingClarify = true;
          if (snap.result.clarification) renderClarify(snap.result.clarification.questions, snap.result.clarification.choices);
          else if (snap.result.remonstrance) renderRemonstrance(snap.result.remonstrance);
        } else {
          var finished = (snap.phase === 'review' || unapplied) && snap.result && snap.result.finished && (!snap.goal || snap.goal.phase === 'review');
          if (finished && (preview.length || ui._pendingSideEffects.length)) _finishReplyActions(snap.result.finalValidation || AA.validateDraft(ui.draft), preview);
          if (!finished && !pendingClarify && ui._recovery && !snap.goal) {
            ui._lastErr = { kind: snap.run.kind, request: '从已保存的工作检查点继续。请勿重做已完成的操作。', message: '上次工作已中断', owner: ui._draftOwner };
            _recoveryButtons(ui.els.summary, ui._lastErr);
          } else if (!finished && bindDraft && !ui._recovery && inFlight) {
            var fresh = document.createElement('button'); fresh.type = 'button'; fresh.className = 'ec-restart';
            bindInterruptedRedo(fresh,record);
            ui.els.summary.appendChild(fresh);
          } else if (!finished && ui._recovery && ui._goal) {
            var actions = { goalPaused: ['resume', '继续目标'], goalPlan: ['approve', '批准目标计划'], goalMissing: ['repair', '批准补缺'] };
            var action = actions[ui._goal.phase];
            if (action) {
              var resume = document.createElement('button'); resume.type = 'button'; resume.className = 'ec-retry';
              resume.textContent = action[1]; resume.addEventListener('click', function () { controlGoal(action[0]); });
              ui.els.summary.appendChild(resume);
            }
          }
        }
        _refreshPending();
      }
      if (workshop && same && !ui._wsReadOnly && snap.focus && Array.isArray(snap.focus.mentions)) {
        ui._mentions=snap.focus.mentions.filter(function(label){return typeof label==='string';});
        _renderMentionChips();
      }
      if (same && !ui._wsReadOnly && snap.focus && snap.focus.pinned && typeof snap.focus.value === 'string') {
        ui._ctx = { pinned: true, value: snap.focus.value, _sig: null,
          caption: workshop && typeof snap.focus.caption === 'string' ? snap.focus.caption : '' };
        ui._contextSource = { adapter: ui.adapter, lease: ui.adapter.captureLease && ui.adapter.captureLease() };
        _refreshCtxChip();
      }
      var archivedInput=typeof snap.input==='string' ? snap.input : '', deskRestored=false;
      if (same && !ui._wsReadOnly) deskRestored=restoreDeskComposer(record,archivedInput,oldInput,hasDraft,inFlight);
      if (oldInput || same && !ui._wsReadOnly && archivedInput) { ui.els.req.value = oldInput || archivedInput; _autoGrowReq(); }
      if (workshop && ui._wsReadOnly && archivedInput && (snap.composerBrief || archivedInput.trim().startsWith(DESK_BRIEF)))
        _wsDetail(ui.els.log,'未发送的交办草稿（只读）',archivedInput);
      if (deskRestored || ui._deskBriefBlocked || oldInput || archivedInput) _refreshCtxChip();
      if (workshop && same && !ui._wsReadOnly && snap.composerAttachments) {
        var composerAttachments=snap.composerAttachments, att=_attState();
        att.files=_mergeTextAttachments(att.files,composerAttachments.files);
        att.images=(att.images || []).concat((composerAttachments.images || []).filter(function(url){
          return typeof url==='string' && /^data:image\/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/.test(url);
        })).slice(0,3);
        _renderAttach();
      }
      _refreshFileSub();
      _resetComposerTelemetry(ui._conversationOwner, ui.conversation);
      var notice = options && options.missing ? '只读回看：原案卷已删除、尚未入库或无法核验。当前案卷没有切换。' :
        '只读回看：原案卷、正文或权限未核对一致。未续做、未写入。';
      if (workshop && ui._wsReadOnly) { ui.els.req.readOnly=true; _wsState('readonly',notice); }
      else _wsState('saved','完整会话从此浏览器恢复');
      setStatus(ui._wsReadOnly ? notice :
        confirmedScenario ? '已核实上次应用成功；没有重复写入。' :
        unapplied ? '上次应用中断，没有写入。原选择已保留，可再次审阅。' :
        inFlight ? '上次工作已中断。不会自动重发或应用。' :
        deskRestored ? '已恢复原范围和未发送的草稿。由你决定是否发送。' :
        ui._deskBriefBlocked ? '原范围未能核对，文字仍保留。请从原条目重新交办，或明确移除范围。没有发送。' :
        '已恢复会话「' + meta.title + '」。未发送、未应用。');
      _wsNotify();
    } finally { ui._wsRestoring = false; }
    return true;
  }
  function _wsPermissionMatches(run, forApply) {
    var p = _loadPerm();
    return !!(run && run.permission && run.permission.mode === p.mode && run.permission.allowDestructive === p.allowDestructive &&
      JSON.stringify(run.collections || null) === JSON.stringify(ui.allowedCollections || null) && (forApply || !run.budgeted));
  }
  function _wsSwitch(id) {
    var cached = _wsMeta[id];
    if (ui.running || ui._sessionSwitch || !cached) return false;
    var token = {}; ui._sessionSwitch = token;
    return _wsFlush(ui._workSession).then(function () { return _WS.read(id); }).then(function (record) {
      if (ui._sessionSwitch !== token) return false;
      if (!record.meta) { setStatus('会话已在另一个页面删除。'); return false; }
      _wsMeta[id] = record.meta;
      return _wsRestoreChecked(record, record.meta.fileKey !== _wsScope().key, token);
    }).catch(function (e) { _wsError(e); return false; }).finally(function () { _wsEndSwitch(token); });
  }
  function _wsEndSwitch(token) {
    if (ui._sessionSwitch !== token) return;
    ui._sessionSwitch = null; _syncEmpty();
    // Repaint native and docked controls only after the load barrier clears.
    // Re-read existing text directly: a restore must not schedule a write.
    if (ui.els && ui.els.status && ui.els.status.textContent) ui.els.status.textContent = ui.els.status.textContent;
    try { document.dispatchEvent(new global.Event('tm-aa-worksession-state')); } catch (_) {}
  }
  function _wsRestoreChecked(record, viewOnly, token, options) {
    var app = global.TM_SCENARIO_EDITOR_RESET_APP, owner = _captureOwner(), state = record.state;
    var verify = !viewOnly && app && typeof app.verifyAuthoringSessionHead === 'function' ? app.verifyAuthoringSessionHead() : Promise.resolve(!viewOnly);
    return Promise.resolve(verify).catch(function () { return false; }).then(function (ok) {
      if (ui._sessionSwitch !== token) return false;
      var headOkay = !!ok && _ownerCurrent(owner);
      var needDigest = state && (state.base || state.baseDigest);
      return (headOkay && needDigest ? _wsDigest(ui.adapter.getScenario()) : Promise.resolve(null)).then(function (digest) {
        if (ui._sessionSwitch !== token || options && options.guard && !options.guard()) return false;
        var stillSame = !ui.adapter.isLeaseCurrent || ui.adapter.isLeaseCurrent(owner.lease, true);
        if (state) state._verifiedDigest = stillSame ? digest : null;
        return _wsRestore(record, viewOnly || !headOkay || !stillSame, options);
      });
    });
  }
  // Only restore text entered in a zero-message workshop composer through a
  // user-confirmed reload of the same saved project and exact revision. Session
  // archives remain authoritative for real threads, reviews and scoped briefs.
  var RELOAD_COMPOSER_KEY='tm_workshop_reload_composer_v1';
  function _wsReloadComposer(scope) {
    var panel=ui.els && ui.els.panel;
    return _wsRailHost() && panel && panel.matches('[slot="full-agent"]') &&
      panel.closest('#tm-scroll-editor[data-studio-complete]') &&
      scope.durable && scope.projectId && scope.revision && ui._wsAutoScope===scope.key && ui.els.req &&
      !ui.running && !ui._sessionSwitch && !ui._wsRestoring && !ui._wsReadOnly &&
      !ui._workSession && !ui.draft && !ui._pendingPlan && !ui._pendingClarify &&
      !ui._goal && !ui._recovery && !ui._deskBrief && !ui._deskBriefBlocked &&
      !ui._criticsArmed && !ui._autoModeArmed && !ui._emptySendMode &&
      !(ui._ctx && ui._ctx.pinned) && !(ui._mentions || []).length &&
      !(ui.conversation || []).length && !(ui.els.log && ui.els.log.children.length);
  }
  function _wsLeaveComposer(event) {
    if (event.persisted) return; // the original live page is still in the back/forward cache
    try {
      global.sessionStorage.removeItem(RELOAD_COMPOSER_KEY);
      var scope=_wsScope();
      if (!_wsReloadComposer(scope)) return;
      var att=_attState(), text=ui.els.req.value;
      if (att.pending || att.files.length || (att.images || []).length ||
          !text.trim() || text.length>120000 || _wsCopy({input:text}).input!==text) return;
      global.sessionStorage.setItem(RELOAD_COMPOSER_KEY,JSON.stringify({
        key:scope.key,projectId:scope.projectId,revision:scope.revision,text:text
      }));
    } catch (_) {} // unavailable tab storage leaves the existing unload warning in force
  }
  function _wsResumeComposer(scope) {
    try {
      if (global.performance.getEntriesByType('navigation')[0]?.type!=='reload') return;
      var entry=global.sessionStorage.getItem(RELOAD_COMPOSER_KEY);
      if (!entry) return;
      var saved=JSON.parse(entry);
      // A refresh buffer is one-shot: an older pending text must not reappear
      // after typing, sending or starting another conversation.
      global.sessionStorage.removeItem(RELOAD_COMPOSER_KEY);
      if (saved.key!==scope.key || saved.projectId!==scope.projectId || saved.revision!==scope.revision ||
          !_wsReloadComposer(scope) || ui.els.req.value || typeof saved.text!=='string' ||
          !saved.text.trim() || saved.text.length>120000) return;
      ui.els.req.value=saved.text;
      _autoGrowReq(); _syncEmpty();
      setStatus('已恢复本标签页未发出的文字，没有发送。');
    } catch (_) {}
  }
  global.addEventListener('pagehide',_wsLeaveComposer);
  function _wsAutoRestore() {
    if (ui._workSession || ui.running || ui._sessionSwitch || ui._wsReadOnly || !ui.els) return;
    var scope = _wsScope(), token = {}, noSavedThread=false;
    // A dock can mount before IndexedDB hydration of the app's project slot.
    // A transient placeholder ID must not mark that document as checked.
    if (!scope.durable || ui._wsAutoScope === scope.key) return;
    var composer = _wsRailHost() ? _wsRailCapture() : null;
    ui._sessionSwitch = token; _syncEmpty();
    _wsList().then(function () { return _WS.active(scope.key); }).then(function (ptr) {
      if (!ptr) return null;
      if (!ptr.id) return { explicitlyBlank: true };
      return _WS.read(ptr.id);
    }).then(function (record) {
      if (ui._sessionSwitch !== token || scope.key !== _wsScope().key || !_wsScope().durable) return;
      ui._wsAutoScope = scope.key;
      if (record && record.meta && record.meta.fileKey === scope.key) {
        if (composer && (_wsRailPending(composer) || !_wsRailSame(composer))) {
          setStatus('保留本页的新输入。上次会话可从会话簿打开。'); return false;
        }
        return _wsRestoreChecked(record, false, token, composer ? {guard:function(){
          if (_wsRailSame(composer)) return true;
          setStatus('保留本页的新输入。上次会话可从会话簿打开。'); return false;
        }} : null);
      }
      noSavedThread=!record||record.explicitlyBlank===true;
      if (!record) _migrateLegacyThread();
    }).catch(function (e) { _wsError(e); }).finally(function () {
      if (ui._sessionSwitch!==token) return;
      _wsEndSwitch(token);
      if (noSavedThread) _wsResumeComposer(_wsScope());
    });
  }

  // S5(CC sessions 对照) · 会话体系：会话=独立线程·绑定剧本文件（fileKey）·切会话即切剧本。
  //   索引 tm_aa_sessions（meta·新→旧·cap 20）+ 正文 tm_aa_sessbody_<id>（只保最新 10 条·护 quota）·
  //   活动指针 tm_aa_sess_active{fileKey,sessId}（「＋ 新对话」把 sessId 置空 → 开面板不再拉回旧线程·
  //   对应 CC --continue 取「当前项目最近会话」的语义）·旧单线程 tm_aa_thread 首次开面板迁移成一条会话。
  var THREAD_KEY = 'tm_aa_thread';   // 旧单线程键·仅迁移用
  var SESS_KEY = 'tm_aa_sessions', SESS_BODY = 'tm_aa_sessbody_', SESS_PTR = 'tm_aa_sess_active';
  var SESS_MAX = 20, SESS_BODY_KEEP = 10, SESS_FRESH_MS = 48 * 3600 * 1000;
  function _scenKey() {
    try { var sc = ui.adapter && ui.adapter.getScenario ? ui.adapter.getScenario() : null; return String((sc && (sc.id || sc.editingScenarioId || sc.name)) || 'default'); }
    catch (e) { return 'default'; }
  }
  function _fileKey() {
    try { return (ui.adapter && typeof ui.adapter.getFileKey === 'function') ? String(ui.adapter.getFileKey()) : ('name:' + _scenKey()); }
    catch (e) { return 'name:' + _scenKey(); }
  }
  function _fileLabel() {
    try {
      if (ui.adapter && typeof ui.adapter.getFileLabel === 'function') return String(ui.adapter.getFileLabel());
      var sc = ui.adapter && ui.adapter.getScenario ? ui.adapter.getScenario() : null;
      return String((sc && sc.name) || '');
    } catch (e) { return ''; }
  }
  function _sessIndex() { try { var v = JSON.parse(localStorage.getItem(SESS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function _sessIndexSave(list) { try { localStorage.setItem(SESS_KEY, JSON.stringify(list.slice(0, SESS_MAX))); } catch (e) {} }
  function _sessBody(id) { try { var v = JSON.parse(localStorage.getItem(SESS_BODY + id) || 'null'); return (v && Array.isArray(v.conversation) && v.conversation.length) ? v : null; } catch (e) { return null; } }
  function _sessPtr() { try { return JSON.parse(localStorage.getItem(SESS_PTR) || 'null') || {}; } catch (e) { return {}; } }
  function _sessPtrSet(fileKey, sessId) { try { localStorage.setItem(SESS_PTR, JSON.stringify({ fileKey: fileKey, sessId: sessId || null, ts: Date.now() })); } catch (e) {} }
  // 从「构建后的 user 消息」提取玩家原话（回放气泡/会话标题用）：剥掉【用户需求】等标记头与草稿现状等附文
  function _rawReq(text) {
    var t = String(text || '').replace(/^【曾附图 \d+ 张】/, '').trim();
    var m = t.match(/^【[^】]{1,14}】\n?([\s\S]*)$/);
    var body = m ? m[1] : t;
    var cut = body.search(/\n【|\n（在上面已改|\n（当前编辑上下文|\n（提示：/);
    if (cut > 0) body = body.slice(0, cut);
    return body.trim().slice(0, 300);
  }
  // 正文只保最新 N 条（quota）·索引之外的孤儿正文一并清（SESS_PTR 不带 SESS_BODY 前缀·不会被误清）
  function _evictSessBodies(extra, preserveId) {
    try {
      var keep = {};
      if (preserveId) keep[SESS_BODY + preserveId] = 1;
      _sessIndex().slice(0, Math.max(0, SESS_BODY_KEEP - (extra || 0))).forEach(function (m) { if (m && m.id) keep[SESS_BODY + m.id] = 1; });
      var kill = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(SESS_BODY) === 0 && !keep[k]) kill.push(k); }
      kill.forEach(function (k) { try { localStorage.removeItem(k); } catch (e0) {} });
    } catch (e) {}
  }
  // 先写新、后删旧：读不懂或写不进（配额满）时旧记录原样留着，下回再迁，不会两头落空
  function _migrateLegacyThread() {
    try {
      var raw = localStorage.getItem(THREAD_KEY); if (!raw) return;
      var pack;
      try { pack = JSON.parse(raw); } catch (e0) { return; }
      if (!pack || !Array.isArray(pack.conversation) || !pack.conversation.length) { localStorage.removeItem(THREAD_KEY); return; }
      var same = pack.sid && pack.sid === _scenKey();
      var id = 's' + (pack.ts || Date.now()) + '-mig';
      var meta = { id: id, ts: pack.ts || Date.now(), created: pack.ts || Date.now(),
        fileKey: same ? _fileKey() : ('name:' + (pack.sid || 'default')), fileLabel: same ? _fileLabel() : String(pack.sid || ''),
        title: _rawReq(pack.conversation[0] && pack.conversation[0].text) || '上次会话', msgs: pack.conversation.length, tokens: 0, kind: '编辑', summary: '' };
      localStorage.setItem(SESS_BODY + id, JSON.stringify({ id: id, ts: meta.ts, todos: pack.todos || [], conversation: pack.conversation }));
      var idx = _sessIndex();
      if (!idx.some(function (m) { return m && m.id === id; })) { idx.unshift(meta); _sessIndexSave(idx); }
      if (!_sessIndex().some(function (m) { return m && m.id === id; })) return;   // 索引没存进去：旧记录先留着
      localStorage.removeItem(THREAD_KEY);
    } catch (e) {}
  }
  // 每轮跑完落盘到当前会话（无则新建）：meta 进索引·正文分键存（压缩副本·体量上限护 quota）
  function _legacyBodyLimit(meta) {
    return meta?.bodyLag==='previous'?'旧版会话未能保存本轮。只保留上次成功记录，不续接旧上下文。':
      meta?.bodyLag==='missing'?'旧版会话未能保存本轮正文。': '';
  }
  function _showLegacySavedBody(body,meta) {
    _renderConversation(body.conversation,meta);
    if (!meta?.bodyLag || !Array.isArray(body.todos)) return;
    var marks={pending:'待办',in_progress:'进行中',completed:'已完成',blocked:'受阻'};
    var text=body.todos.map(function(row) {
      var title=row && (row.content || row.title || row.text);
      return typeof title==='string'&&title.trim() ? (marks[row.status]||'记录')+'：'+title : '';
    }).filter(Boolean).join('\n');
    if (text && ui.els?.log) _wsDetail(ui.els.log,'上次保存的任务进度（仅回看）',text);
  }
  function _saveSession(res, request, kind) {
    if (_WS && ui._workSession) {
      if (res && Array.isArray(res.conversation)) ui._workSession.context = res.conversation;
      _wsSchedule(); return;
    }
    try {
      if (ui._conversationOwner && !_ownerCurrent(ui._conversationOwner)) return;
      if (!res || !Array.isArray(res.conversation) || !res.conversation.length) return;
      var copy = JSON.parse(JSON.stringify(res.conversation));
      copy.forEach(function (m) { if (m && m.images && m.images.length) { m.text = '【曾附图 ' + m.images.length + ' 张】' + (m.text || ''); delete m.images; } });   // S2 · 像素不进 localStorage(体量)
      try { AA._compactOldToolResults(copy, 4); } catch (e0) {}
      ui._sessSeq = (ui._sessSeq || 0) + 1;
      var hadSession = !!ui._sessId;
      var id = ui._sessId || ('s' + Date.now() + '-' + ui._sessSeq);
      ui._sessId = id;
      if (!hadSession) _notifyComposerTelemetry();
      var body = { id: id, ts: Date.now(), todos: (res.todos || []).slice(0, 20), conversation: copy };
      var s = JSON.stringify(body);
      if (s.length > 900000) { try { AA._compactOldToolResults(copy, 1); } catch (e1) {} s = JSON.stringify(body); }
      var all = _sessIndex();
      var old = null, rest = [];
      all.forEach(function (m) { if (m && m.id === id) old = m; else if (m) rest.push(m); });
      var meta = {
        id: id, ts: Date.now(), created: old ? (old.created || old.ts) : Date.now(),
        fileKey: _fileKey(), fileLabel: _fileLabel(),
        title: (old && old.title) || _rawReq(String(request || '')) || _rawReq(copy[0] && copy[0].text) || '（未命名会话）',
        msgs: copy.length, tokens: ((old && old.tokens) || 0) + ((res && res.tokensUsed) || 0),
        kind: kind || (old && old.kind) || '编辑',
        summary: String(_runSummaryOf(res) || '').slice(0, 240)
      };
      var saved = false;
      if (s.length <= 900000) {
        try { localStorage.setItem(SESS_BODY + id, s); saved = true; }
        catch (eq) {
          _evictSessBodies(3, id);
          try { localStorage.setItem(SESS_BODY + id, s); saved = true; } catch (eq2) {}
        }
      }
      if (!saved) {
        // A failed new write must never erase the last readable text/tasks.
        // Do not persist a partial model context that could later be resumed.
        var priorBody = _sessBody(id);
        meta.bodyLag = priorBody ? 'previous' : 'missing';
        meta.msgs = priorBody ? priorBody.conversation.length : 0;
        meta.summary = priorBody && old ? old.summary || '' : '';
      }
      rest.unshift(meta); _sessIndexSave(rest);
      _evictSessBodies(0, id);
      _sessPtrSet(meta.fileKey, id);
      if (!saved) setStatus(_legacyBodyLimit(meta));
      if (saved && !old && !ui._workSession?.run?.workshopBrief) _autoTitle(id, request, meta.summary);   // S8 · 新会话首存后异步起短标题(CC ai-title)
      if (typeof ui._onSessionsChange === 'function') { try { ui._onSessionsChange(); } catch (e3) {} }
    } catch (e) {}
  }
  // 把会话正文回放进消息流（CC 恢复会话即见完整往来对照）：user 气泡=玩家原话；
  //   assistant/tool 段聚合成一张只读回应卡（取该轮最后一条有文字的 assistant·统计工具数）。
  function _renderConversation(conv, meta) {
    if (!ui.els || !Array.isArray(conv)) return;
    resetResults(false);
    if (ui.els.empty) ui.els.empty.style.display = 'none';
    var i = 0;
    while (i < conv.length) {
      var turn = conv[i];
      if (turn && turn.role === 'user') { var t = _rawReq(turn.text); if (t) { var ub = _appendUserMsg(t, { input: t }); if (ub) { ub._kind = 'generate'; ub._convBefore = i ? conv.slice(0, i) : null; } } i++; continue; }
      var lastTxt = '', tools = 0;
      while (i < conv.length && conv[i] && conv[i].role !== 'user') {
        var a = conv[i];
        if (a.role === 'assistant') {
          if (String(a.text || '').trim()) lastTxt = String(a.text).trim();
          tools += Array.isArray(a.toolCalls) ? a.toolCalls.length : 0;
        }
        i++;
      }
      if (lastTxt || tools) {
        _beginReplyCard();
        if (ui.els.summary) { ui.els.summary.innerHTML = lastTxt ? _md(lastTxt.slice(0, 4000)) : '<span class="tm-aa-stream" style="color:var(--tx3)">（这一轮主要是查和改，没留下说明）</span>'; ui.els.summary.style.display = ''; }
        var tag = ui._reply && ui._reply.querySelector('.reply-tag'); if (tag && tools) tag.textContent = '这一轮用了 ' + tools + ' 次工具';
        _freezeLastReply();
      }
    }
    if (meta && meta.summary) {   // 收尾档卡：当轮 finish 的改动说明存在 meta 里（正文里只有工具调用）
      _beginReplyCard();
      if (ui.els.summary) { ui.els.summary.innerHTML = _md(String(meta.summary)); ui.els.summary.style.display = ''; }
      _freezeLastReply();
    }
    if (ui.els.log && ui.els.log.children.length) {   // 回放的分隔：往下是接着聊的
      var sep = document.createElement('div'); sep.className = 'tm-aa-sec'; sep.style.cssText = 'justify-content:center;opacity:.8';
      sep.textContent = '—— 以上是之前的对话 ——';
      ui.els.log.appendChild(sep);
    }
    ui._logPinned = true;
    if (ui.els.logWrap) { try { ui.els.logWrap.scrollTop = ui.els.logWrap.scrollHeight; } catch (e) {} }
  }
  // 开面板自动续接（CC --continue 语义）：优先活动指针指的会话·否则本剧本最新会话；
  //   玩家点过「＋ 新对话」（指针 sessId=null）或过陈(48h)则不拉回。
  function _maybeRestoreThread() {
    if (_WS) { _wsAutoRestore(); return; }
    _maybeRestoreLegacyThread();
  }
  function _maybeRestoreLegacyThread() {
    try {
      if (ui.running || (ui.conversation && ui.conversation.length)) return false;
      _migrateLegacyThread();
      var fk = _fileKey(), ptr = _sessPtr(), idx = _sessIndex();
      if (ptr && ptr.fileKey === fk && !ptr.sessId && Date.now() - (ptr.ts || 0) < SESS_FRESH_MS) return false;
      var cand = null;
      if (ptr && ptr.fileKey === fk && ptr.sessId) idx.forEach(function (m) { if (!cand && m && m.id === ptr.sessId && m.fileKey === fk) cand = m; });
      if (!cand) idx.forEach(function (m) { if (!cand && m && m.fileKey === fk) cand = m; });
      if (!cand || cand.bodyLag || Date.now() - (cand.ts || 0) > SESS_FRESH_MS) return false;
      var body = _sessBody(cand.id); if (!body) return false;
      ui.conversation = body.conversation;
      ui._conversationOwner = _captureOwner();
      ui._restoredTodos = Array.isArray(body.todos) ? body.todos : null;
      ui._sessId = cand.id;
      _resetComposerTelemetry(ui._conversationOwner, body.conversation);
      _renderConversation(body.conversation, cand);
      var pend = (ui._restoredTodos || []).filter(function (t) { return t && t.status !== 'completed'; }).length;
      setStatus('已续上会话「' + (cand.title || '') + '」（' + body.conversation.length + ' 条消息' + (pend ? '·' + pend + ' 项任务未完' : '') + '）· 直接输入续接；不需要就点「＋ 新对话」');
      return true;
    } catch (e) { return false; }
  }
  // 跨剧本切换后刷新顶栏副标题（仅当副标题仍是我方默认值/带「 · 」分隔时才动——工坊 dock 的自定义 sub 不碰）
  function _refreshFileSub() {   // 顶栏副标题 = 眼下的剧本名（切会话跨剧本、换案卷后跟着变）
    try {
      var sub = ui.els && ui.els.panel ? ui.els.panel.querySelector('#tm-aa-hd .sub') : null;
      if (!sub) return;
      var fl = _fileLabel() || String((ui.adapter && ui.adapter.label) || '');
      if (sub.textContent !== fl) { sub.textContent = fl; sub.title = fl + ' · 点一下打开命令面板（Ctrl+K）'; }
    } catch (e) {}
  }
  // 切换会话（CC resume 对照）：绑定的剧本≠当前 → 先让宿主按键打开那个剧本（案卷库），成功才续接；
  //   打不开（已删/未入库/宿主不支持）→ 只读回看正文，不绑定，防止把 A 剧本的会话续在 B 剧本上。
  function switchSession(id) {
    if (ui.els && ui.els.panel.hasAttribute('data-r13-archive') && _wsRailHost()) return _wsRailAction('select',id);
    if (_WS && _wsMeta[id]) {
      if (ui.running) { setStatus('运行中 · 先停止再切换会话'); return false; }
      return _wsSwitch(id);
    }
    if (ui.running) { setStatus('运行中 · 先停止再切换会话'); return; }
    var meta = null;
    _sessIndex().forEach(function (m) { if (!meta && m && m.id === id) meta = m; });
    if (!meta) { setStatus('该会话已不存在'); return; }
    if (_WS) {
      var legacy = _sessBody(id);
      _wsUnbind(false); _clearDraft(); ui._sessId = null; ui.conversation = null; ui._conversationOwner = null;
      ui._pendingPlan = false; ui._pendingClarify = false; ui._wsReadOnly = true; ui._wsRestoring = true;
      try {
        if (legacy) _showLegacySavedBody(legacy,meta); else resetResults(false);
        setStatus(_legacyBodyLimit(meta)||'旧版会话只读。仅显示旧版留下的记录，不会续做或改动案卷。');
      } finally { ui._wsRestoring = false; }
      return true;
    }
    var body = _sessBody(id), fk = _fileKey(), switchOwner = {};
    ui._sessionSwitch = switchOwner;
    _resetComposerTelemetry();
    function bind(viewOnly) {
      if (ui._sessionSwitch !== switchOwner) return;
      ui._sessionSwitch = null;
      if (_WS) _wsUnbind(false);
      ui._conversationOwner = null;
      ui._attachmentCarry = null;
      ui._planAttachments = null;
      if (!viewOnly && meta.fileKey !== _fileKey()) viewOnly = true;
      ui._pendingPlan = false; ui._pendingClarify = false; _clearDraft(); ui._autoCont = 0;
      if (ui._criticsArmed) _disarmCriticsVisual();
      if (meta.bodyLag) {
        ui.conversation = null; ui._restoredTodos = null; ui._sessId = null;
        if (body) _showLegacySavedBody(body,meta); else {resetResults(false); _syncEmpty();}
        setStatus(_legacyBodyLimit(meta));
      } else if (body && !viewOnly) {
        ui.conversation = body.conversation;
        ui._conversationOwner = _captureOwner();
        ui._restoredTodos = Array.isArray(body.todos) ? body.todos : null;
        ui._sessId = id;
        _sessPtrSet(meta.fileKey, id);
        _renderConversation(body.conversation, meta);
        setStatus('已切到会话「' + (meta.title || '') + '」· 剧本「' + (meta.fileLabel || '') + '」· 直接输入续接');
      } else if (body && viewOnly) {
        ui.conversation = null; ui._restoredTodos = null; ui._sessId = null;
        _renderConversation(body.conversation, meta);
        setStatus('只读回看：会话绑定的剧本「' + (meta.fileLabel || '') + '」当前打不开（可能已删或未入案卷库）· 未续接，输入会对当前打开的剧本生效');
      } else {
        ui.conversation = null; ui._restoredTodos = null; ui._sessId = viewOnly ? null : id;
        resetResults(false); _syncEmpty();
        if (!viewOnly) _sessPtrSet(meta.fileKey, id);
        setStatus('该会话正文已按容量清理（只余档卡）' + (viewOnly ? '·且其剧本打不开' : ' · 已就位，直接输入开新一轮'));
      }
      _resetComposerTelemetry(ui._conversationOwner, ui.conversation);
      if (typeof ui._onSessionsChange === 'function') { try { ui._onSessionsChange(); } catch (e) {} }
    }
    if (meta.bodyLag) bind(true);
    else if (meta.fileKey && meta.fileKey !== fk && ui.adapter && typeof ui.adapter.openFile === 'function') {
      setStatus('正在切换到剧本「' + (meta.fileLabel || '') + '」…');
      try {
        ui.adapter.openFile(meta.fileKey).then(function (okv) {
          if (okv) { try { _reflectWorldKind(); } catch (e0) {} _refreshFileSub(); bind(false); }
          else bind(true);
        }, function () { bind(true); });
      } catch (e) { bind(true); }
    } else if (meta.fileKey && meta.fileKey !== fk) {
      bind(true);   // 宿主没有 openFile（旧适配器/极端环境）
    } else bind(false);
  }
  function deleteSession(id) {
    if (ui.running || ui._sessionSwitch) return false;
    if (_WS && _wsMeta[id]) {
      var current = ui._workSession, selected = current && current.meta.id === id ? current : null;
      return _wsFlush(selected).then(function () { return _WS.remove(id, (selected ? selected.meta : _wsMeta[id]).rev); }).then(function (ok) {
        if (selected && ui._workSession === selected) newConversation();
        delete _wsMeta[id]; _wsNotify();
        if (ok) setStatus('已删除本地工作会话');
        return ok;
      }).catch(function (e) { _wsError(e, selected); return false; });
    }
    var idx = _sessIndex(), meta = null;
    idx.forEach(function (m) { if (!meta && m && m.id === id) meta = m; });
    _sessIndexSave(idx.filter(function (m) { return m && m.id !== id; }));
    try { localStorage.removeItem(SESS_BODY + id); } catch (e) {}
    if (ui._sessId === id) { ui._sessId = null; ui.conversation = null; ui._restoredTodos = null; _resetComposerTelemetry(); }
    var p = _sessPtr(); if (p && p.sessId === id) _sessPtrSet(p.fileKey, null);
    setStatus('已删除会话' + (meta && meta.title ? '「' + String(meta.title).slice(0, 24) + '」' : ''));
    if (typeof ui._onSessionsChange === 'function') { try { ui._onSessionsChange(); } catch (e2) {} }
  }
  function listSessions(query) {
    var l = _sessIndex().slice();
    if (_WS) l = Object.keys(_wsMeta).map(function (id) { return _wsMeta[id]; }).concat(l).sort(function (a, b) { return b.ts - a.ts; });
    var q = String(query || '').trim().toLowerCase();
    if (q) l = l.filter(function (m) { return ((m.title || '') + ' ' + (m.fileLabel || '') + ' ' +
      (_wsRailHost() ? _wsRailLabel(m) : '') + ' ' + (m.kind || '') + ' ' + (m.summary || '')).toLowerCase().indexOf(q) >= 0; });
    return l;
  }
  // CC custom-title 对照：玩家改名永远压过自动标题（titleKind=custom·AI 标题不再覆盖）
  function renameSession(id, title) {
    title = String(title || '').trim().slice(0, 60);
    if (!title) return false;
    if (_WS && _wsMeta[id]) {
      return _WS.rename(id, _wsCopy(title)).then(function (row) {
        if (!row) return false;
        _wsMeta[id] = row;
        if (ui._workSession && ui._workSession.meta.id === id) { ui._workSession.meta.title = row.title; ui._workSession.meta.titleKind = row.titleKind; }
        _wsNotify(); return true;
      }).catch(function (e) { _wsError(e); return false; });
    }
    var idx = _sessIndex(), hit = false;
    idx.forEach(function (m) { if (m && m.id === id) { m.title = title; m.titleKind = 'custom'; hit = true; } });
    if (hit) { _sessIndexSave(idx); if (typeof ui._onSessionsChange === 'function') { try { ui._onSessionsChange(); } catch (e) {} } }
    return hit;
  }
  // S8(CC /branch + --fork-session 对照) · 会话分叉：正文快照复制成新会话（新 id·同剧本绑定），
  //   从这一点分头演化——原会话不动，试两种改法/保底探索都不怕弄脏原线。
  function forkSession(id) {
    if (ui.els && ui.els.panel.hasAttribute('data-r13-archive') && _wsRailHost()) return _wsRailAction('fork',id);
    if (_WS && _wsMeta[id]) {
      if (ui.running || ui._sessionSwitch) return null;
      return _wsFlush(ui._workSession).then(function () { return _WS.read(id); }).then(function (r) {
        if (!r.meta || !r.state) return null;
        var now = Date.now(), meta = Object.assign({}, r.meta, { id: _WS.newId(), ts: now, created: now, title: String(r.meta.title || '会话').slice(0, 52) + '·分支', titleKind: 'custom' });
        var snapshot = Object.assign({}, r.state);
        // A fork is conversation context, never a second approval or receipt.
        snapshot.draft = null; snapshot.base = null; snapshot.hasDraft = false; snapshot.draftPatch = null; snapshot.baseDigest = null; snapshot.phase = 'open';
        snapshot.checkpoint = null; snapshot.goal = null; snapshot.stagedEffects = []; snapshot.pendingPlan = false; snapshot.pendingClarify = false;
        return _WS.put(meta, 0, r.events, snapshot, false).then(function (row) { _wsMeta[row.id] = row; _wsNotify(); return switchSession(row.id); });
      }).catch(function (e) { _wsError(e); return null; });
    }
    var src = null;
    _sessIndex().forEach(function (m) { if (!src && m && m.id === id) src = m; });
    if (!src) { setStatus('该会话已不存在'); return null; }
    if (src.bodyLag) { setStatus('这段会话最新一轮未保存，只能回看已有记录，不能分叉续做。'); return null; }
    var body = _sessBody(id);
    if (!body) { setStatus('该会话正文已按容量清理·无从分叉'); return null; }
    ui._sessSeq = (ui._sessSeq || 0) + 1;
    var nid = 's' + Date.now() + '-' + ui._sessSeq + 'f';
    try { localStorage.setItem(SESS_BODY + nid, JSON.stringify({ id: nid, ts: Date.now(), todos: body.todos || [], conversation: body.conversation })); }
    catch (e) { setStatus('分叉失败（本地空间不足·可先删几条旧会话）'); return null; }
    var meta = { id: nid, ts: Date.now(), created: Date.now(), fileKey: src.fileKey, fileLabel: src.fileLabel,
      title: String(src.title || '会话').slice(0, 52) + '·分支', titleKind: src.titleKind === 'custom' ? 'custom' : 'auto',
      msgs: src.msgs, tokens: 0, kind: src.kind, summary: src.summary || '' };
    var idx = _sessIndex(); idx.unshift(meta); _sessIndexSave(idx);
    _evictSessBodies(0);
    setStatus('已从「' + String(src.title || '').slice(0, 20) + '」分叉 · 正切换到分支');
    switchSession(nid);
    return nid;
  }
  // S8(CC ai-title 对照) · 会话首轮跑完后异步起短标题：走次要模型（没配则主模型）·一次结构化小调用·
  //   静默失败保持首句标题·玩家改过名(titleKind=custom)绝不覆盖。
  function _autoTitle(id, request, summary) {
    if(ui._workbenchTask||ui._budgetedRun)return; // Task-budgeted runs do not issue uncounted auxiliary title requests.
    try {
      if (!AA || typeof AA.callWithTools !== 'function' || typeof AA.loadEditorApiConfig !== 'function') return;
      var cfg = AA.loadEditorApiConfig() || {};
      if (!cfg.key || !cfg.url) return;
      if (cfg.model2 && cfg.model2 !== cfg.model) { cfg = JSON.parse(JSON.stringify(cfg)); cfg.model = cfg.model2; }
      var tools = [{ name: 'setTitle', description: '提交会话标题', parameters: { type: 'object', properties: { title: { type: 'string', description: '不超过 12 个字的中文标题·名词短语·不带引号句号' } }, required: ['title'] } }];
      AA.callWithTools([{ role: 'user', text: '给这轮剧本编辑会话起一个不超过 12 个字的中文短标题（概括意图·名词短语），调用 setTitle 提交。\n玩家需求：' + String(request || '').slice(0, 300) + (summary ? '\n完成摘要：' + String(summary).slice(0, 200) : '') }], tools, { cfg: cfg, maxTok: 260, system: '你只负责起标题。必须调用 setTitle 工具提交，不要输出其他内容。' })
        .then(function (r) {
          var tc = r && Array.isArray(r.toolCalls) ? r.toolCalls.filter(function (c) { return c && c.name === 'setTitle'; })[0] : null;
          var t = tc && tc.input && String(tc.input.title || '').trim().replace(/^["'「『]+|["'」』。]+$/g, '').slice(0, 16);
          if (!t) return;
          var idx = _sessIndex(), hit = false;
          idx.forEach(function (m) { if (m && m.id === id && m.titleKind !== 'custom') { m.title = t; m.titleKind = 'ai'; hit = true; } });
          if (hit) { _sessIndexSave(idx); if (typeof ui._onSessionsChange === 'function') { try { ui._onSessionsChange(); } catch (e0) {} } }
        }, function () {});
    } catch (e) {}
  }
  function clearSessions() {
    if (ui.running || ui._sessionSwitch) return false;
    if (_WS) return _wsFlush(ui._workSession).then(function () { return _WS.list(); }).then(function (rows) {
      return Promise.all(rows.map(function (row) { return _WS.remove(row.id, row.rev); }));
    }).then(function () {
      try { _sessIndex().forEach(function (m) { localStorage.removeItem(SESS_BODY + m.id); }); localStorage.removeItem(SESS_KEY); } catch (_) {}
      _wsMeta = Object.create(null); newConversation(); _wsNotify(); setStatus('会话已清空。改动史保留。'); return true;
    }).catch(function (e) { _wsError(e); return false; });
    try { _sessIndex().forEach(function (m) { if (m && m.id) { try { localStorage.removeItem(SESS_BODY + m.id); } catch (e0) {} } }); localStorage.removeItem(SESS_KEY); } catch (e) {}
    ui._sessId = null;
    _resetComposerTelemetry();
    if (typeof ui._onSessionsChange === 'function') { try { ui._onSessionsChange(); } catch (e2) {} }
  }

  // ── S9 · 约定分层（CC CLAUDE.md 层级对照：~/.claude/CLAUDE.md=全局·项目 CLAUDE.md=本剧本）：
  //    全局约定 tm_aa_conventions（工坊「剧本约定」抽屉继续管）+ 本剧本约定 tm_aa_conv_s::<fileKey>。
  //    每轮 run 注入两层合并；「记住」与国师 recordConvention 的建议默认记到本剧本层
  //    （CC 默认记进项目 CLAUDE.md 同款）——绍宋的文风约定不再灌进天启。 ──
  function _scenConvKey() { return 'tm_aa_conv_s::' + _fileKey(); }
  function _loadScenConv() { try { return String(localStorage.getItem(_scenConvKey()) || '').slice(0, 2600); } catch (e) { return ''; } }
  function _saveScenConv(text) { try { localStorage.setItem(_scenConvKey(), String(text == null ? '' : text).slice(0, 2600)); return true; } catch (e) { return false; } }
  function _convForRun() {
    var g = '', s = _loadScenConv();
    try { g = (AA.loadConventions && AA.loadConventions()) || ''; } catch (e) {}
    if (g && s) return '【全局约定·所有剧本通用】\n' + g + '\n\n【本剧本约定·仅当前剧本】\n' + s;
    return s ? ('【本剧本约定】\n' + s) : g;
  }
  function rememberConvention(conv) {   // 建议/手记 → 本剧本层（同句去重）
    conv = String(conv || '').trim();
    if (!conv) return false;
    var cur = _loadScenConv(), lines = cur ? cur.split('\n') : [];
    if (lines.indexOf(conv) >= 0) return true;
    lines.push(conv);
    return _commitUserWrite({
      operation: 'convention-save',
      target: _fileKey(),
      failureLabel: '记住本剧本约定',
      run: function () { return _saveScenConv(lines.join('\n')); }
    });
  }
  // S11 · 审阅报告尾追加「发现的约定」记住签（复用本剧本层落点）
  function _renderConvSuggest(sug) {
    if (!Array.isArray(sug) || !sug.length || !ui.els || !ui.els.summary) return;
    var box = document.createElement('div');
    box.className = 'tm-aa-cl-md';
    box.innerHTML = '<b>发现的创作约定</b>' + sug.slice(0, 12).map(function (c, i) {
      return '<div>· ' + esc(c) + ' <button type="button" class="tm-aa-cl-copy" data-ci="' + i + '">记住</button></div>';
    }).join('');
    box.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('[data-ci]') : null;
      if (!b || b.disabled) return;
      if (rememberConvention(sug[+b.getAttribute('data-ci')])) { b.textContent = '已记住 ✓（本剧本）'; b.disabled = true; }
    });
    ui.els.summary.appendChild(box);
  }
  // S10(Codex·CC /compact 对照) · 手动压缩前情：跑的间隙把当前会话线程压成七段摘要（一次小结调用·优先次模）
  function runCompactUI() {
    if (!_contextReady()) return;
    if (ui.running) { setStatus('运行中 · 等本轮结束再压缩'); return; }
    if (!ui.conversation || ui.conversation.length < 6) { setStatus('当前会话不长 · 无需压缩'); return; }
    var draft = ui.draft || (AA.makeDraft && ui.adapter && ui.adapter.getScenario ? AA.makeDraft(ui.adapter.getScenario()) : null);
    if (!draft || typeof AA.compactConversation !== 'function') { setStatus('压缩不可用'); return; }
    var beforeN = ui.conversation.length;
    var compactOwner = ui._conversationOwner || _captureOwner(), compactConversation = ui.conversation;
    setStatus('正在压缩前情…（一次小结调用 · 优先走次要模型）');
    AA.compactConversation(ui.conversation, draft, {}).then(function (r) {
      if (!_ownerCurrent(compactOwner) || ui.conversation !== compactConversation || ui.running) { setStatus('案卷或会话已变化，未替换当前前情'); return; }
      if (!r || !r.ok) { setStatus(r && r.reason === 'too-small' ? '对话太短 · 无需压缩' : (r && r.reason === 'no-reduction' ? '摘要未缩小上下文 · 原对话和草稿已保留，请拆分剩余任务' : '压缩失败（模型没给出可信摘要）· 原对话未动')); return; }
      ui.conversation = r.conversation;
      // Re-estimate the compacted thread, not the invalidated pre-compaction request prefix.
      if (_composerState && _ownerCurrent(_composerState.owner)) {
        _composerState.snapshot.context = _retainedContext(r.conversation, _composerState.snapshot.context.limitTokens);
        ui._lastRunMeta = null;
        _notifyComposerTelemetry();
      }
      _saveSession({ conversation: r.conversation, todos: ui._restoredTodos || [], tokensUsed: 0 }, '压缩前情', null);
      _infoCard('压缩前情', function () {
        if (ui.els.summary) { ui.els.summary.innerHTML = '<b>前情压好了</b><span class="tm-aa-stream">' + beforeN + ' 条 → ' + r.after + ' 条（摘要约 ' + Math.round(r.summaryChars / 100) / 10 + 'k 字，最近几条原话照留）。接着聊不断片，往后每轮也省上下文。</span>'; ui.els.summary.style.display = ''; }
      });
      setStatus('前情压好了：' + beforeN + ' → ' + r.after + ' 条，直接接着说');
    }, function (e) { setStatus('压缩失败：' + ((e && e.message) || e) + ' · 原对话未动'); });
  }
  // S12(Codex notify 对照) · 完成通知：页面切后台时跑完弹系统通知（palette 开/关·授权在开启时申请）
  function _toggleNotify() {
    try {
      if (localStorage.getItem('tm_aa_notify') === '1') { localStorage.removeItem('tm_aa_notify'); setStatus('完成通知已关'); return; }
      if (typeof Notification === 'undefined') { setStatus('此环境不支持系统通知'); return; }
      if (Notification.permission === 'granted') { localStorage.setItem('tm_aa_notify', '1'); setStatus('完成通知已开 · 页面切后台时跑完会弹通知'); }
      else Notification.requestPermission().then(function (p) {
        if (p === 'granted') { localStorage.setItem('tm_aa_notify', '1'); setStatus('完成通知已开 · 页面切后台时跑完会弹通知'); }
        else setStatus('浏览器未授权通知 · 未开启');
      });
    } catch (e) { setStatus('通知开启失败'); }
  }
  function _toggleNotifyOn(cb) {
    try {
      if (typeof Notification === 'undefined') { setStatus('这里不支持系统通知'); if (cb) cb(false); return; }
      if (Notification.permission === 'granted') { localStorage.setItem('tm_aa_notify', '1'); setStatus('完成通知已开'); if (cb) cb(true); return; }
      Notification.requestPermission().then(function (pm) {
        if (pm === 'granted') { localStorage.setItem('tm_aa_notify', '1'); setStatus('完成通知已开'); if (cb) cb(true); }
        else { setStatus('浏览器没允许通知，没开成'); if (cb) cb(false); }
      });
    } catch (e) { setStatus('通知没开成'); if (cb) cb(false); }
  }
  function _maybeNotify() {
    try {
      if (localStorage.getItem('tm_aa_notify') !== '1') return;
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      if (typeof document === 'undefined' || !document.hidden) return;   // 页面可见就不打扰
      var dur = Math.round((ui._lastRunMs || 0) / 1000);
      if (dur < 12) return;   // 快跑不值一条系统通知
      if (ui._runOutcome === 'stopped') return;   // 自己停的，不用通知
      var body = ui._runOutcome === 'error' ? '这一轮出错停下了（用时 ' + _fmtDur(dur) + '）· 回来看看' : '这一轮做完了（用时 ' + _fmtDur(dur) + '）· 回来看看结果';
      new Notification('国师', { body: body, tag: 'tm-aa-run' });
    } catch (e) {}
  }
  function showConventionsUI() {   // /创作约定 · 两层透视（CC /memory 对照）
    if (ui.running) { setStatus('国师还在忙，等这一轮做完'); return; }
    var g = ''; try { g = (AA.loadConventions && AA.loadConventions()) || ''; } catch (e) {}
    var s = _loadScenConv(), fl = _fileLabel();
    _infoCard('创作约定', function () {
    if (ui.els.summary) {
      ui.els.summary.innerHTML = '<b>创作约定</b><div class="note" style="margin:0 0 4px">国师每一轮都会遵守。在「设置 · 约定」里可以直接改。</div>'
        + '<div class="tm-aa-cl-md"><b>全局 · 所有剧本通用</b>' + (g ? _md(g) : '<div style="color:var(--tx3)">（空）</div>')
        + '<b>本剧本 · ' + esc(fl || '当前剧本') + '</b>' + (s ? _md(s) : '<div style="color:var(--tx3)">（空 · 点过「记住」的约定会落在这里）</div>')
        + (s ? '<button type="button" class="tm-aa-conv-clear">清空本剧本约定</button>' : '') + '</div>';
      ui.els.summary.style.display = '';
      var cb = ui.els.summary.querySelector('.tm-aa-conv-clear');
      if (cb) cb.addEventListener('click', function () {
        _commitUserWrite({
          operation: 'convention-clear',
          target: _fileKey(),
          failureLabel: '清空本剧本约定',
          run: function () { return _saveScenConv(''); },
          onSuccess: function () { cb.textContent = '已清空 ✓'; cb.disabled = true; },
          successMessage: '本剧本约定已清空'
        });
      });
    }
    });
    setStatus('约定两层：全局' + (g ? ' ' + g.split('\n').filter(Boolean).length + ' 条' : '空') + ' · 本剧本' + (s ? ' ' + s.split('\n').filter(Boolean).length + ' 条' : '空'));
  }

  /* ═══ CC 三件套 UI 曝光（2026-07-03·记忆册/技能册/能力包）+ 用量·上下文卡 ═══ */
  function _mgmtCard(title, bodyHtml, status) {
    if (ui.running) { setStatus('国师还在忙，等这一轮做完'); return null; }
    var host = null;
    _infoCard('', function () {   // 只读信息卡：不顶掉正在待审的那张
      if (!ui.els.summary) return;
      ui.els.summary.innerHTML = '<b>' + title + '</b><div class="tm-aa-cl-md">' + bodyHtml + '</div>';
      ui.els.summary.style.display = '';
      host = ui.els.summary;
    });
    if (status) setStatus(status);
    return host;
  }
  function showMemoriesUI() {   // /记忆册 · ≈CC /memory 的记忆目录视图
    var ms = []; try { ms = (AA.memories && AA.memories.list()) || []; } catch (e) {}
    var TYPE_ZH = { user: '玩家', feedback: '反馈', project: '进行中', reference: '资料' };
    var body = ms.length
      ? ms.map(function (m) {
          return '<div style="border-bottom:1px solid var(--bd);padding:6px 0"><b>' + esc(m.name) + '</b> <span style="color:var(--tx3);font-size:11px">[' + (TYPE_ZH[m.type] || m.type) + '] ' + esc(m.description || '') + '</span>'
            + '<div style="color:var(--tx2);font-size:12px;margin-top:2px;white-space:pre-wrap">' + esc(m.body || '') + '</div>'
            + '<button type="button" class="tm-aa-conv-clear" data-mem-del="' + esc(m.name) + '">删除</button></div>';
        }).join('')
      : '<div style="color:var(--tx3)">（空 · 国师在共事中了解到推导不出的背景时会自动存；也可让它「把XX记住」）</div>';
    var host = _mgmtCard('记忆册（跨会话背景 · 按需求召回注入 · 存 ' + ms.length + ' 条）', body, '记忆 ' + ms.length + ' 条');
    if (host) host.querySelectorAll('[data-mem-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        var name = b.getAttribute('data-mem-del');
        _commitUserWrite({
          operation: 'memory-remove', target: name, failureLabel: '删除记忆',
          run: function () { return AA.memories.remove(name); },
          onSuccess: function () { b.closest('div').style.opacity = '.35'; b.textContent = '已删 ✓'; b.disabled = true; },
          successMessage: '已删除记忆「' + name + '」'
        });
      });
    });
  }
  function showSkillsUI() {   // /技能册 · ≈CC Skill 目录
    var sk = []; try { sk = (AA.skills && AA.skills.list()) || []; } catch (e) {}
    var userNames = {}; try { JSON.parse(localStorage.getItem('tm_aa_skills') || '[]').forEach(function (s) { userNames[s.name] = 1; }); } catch (e) {}
    var biNames = {}; try { (AA.skills.builtin || []).forEach(function (s) { biNames[s.name] = 1; }); } catch (e) {}
    var body = sk.length
      ? sk.map(function (s) {
          var src = biNames[s.name] ? '内置' : (userNames[s.name] ? '自存' : '能力包');
          return '<div style="border-bottom:1px solid var(--bd);padding:6px 0"><b>' + esc(s.name) + '</b> <span style="color:var(--tx3);font-size:11px">[' + src + '] ' + esc(s.whenToUse || s.description || '') + '</span>'
            + '<details style="margin-top:2px"><summary style="cursor:pointer;color:var(--tx3);font-size:11px">展开指令全文</summary><div style="color:var(--tx2);font-size:12px;white-space:pre-wrap">' + esc(s.body || '') + '</div></details>'
            + (userNames[s.name] ? '<button type="button" class="tm-aa-conv-clear" data-skill-del="' + esc(s.name) + '">删除</button>' : '') + '</div>';
        }).join('')
      : '<div style="color:var(--tx3)">（空）</div>';
    var host = _mgmtCard('技能册（打磨过的操作指令包 · 国师做对应事时自动展开照做 · ' + sk.length + ' 项）', body, '技能 ' + sk.length + ' 项');
    if (host) host.querySelectorAll('[data-skill-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        var name = b.getAttribute('data-skill-del');
        _commitUserWrite({
          operation: 'skill-remove', target: name, failureLabel: '删除技能',
          run: function () { return AA.skills.remove(name); },
          onSuccess: function () { b.closest('div').style.opacity = '.35'; b.textContent = '已删 ✓'; b.disabled = true; },
          successMessage: '已删除技能「' + name + '」'
        });
      });
    });
  }
  function showPacksUI() {   // /能力包 · ≈CC /plugin（启停/导入/导出）
    var ps = []; try { ps = (AA.packs && AA.packs.list()) || []; } catch (e) {}
    var body = ps.map(function (p) {
      return '<div style="border-bottom:1px solid var(--bd);padding:6px 0"><b>' + esc(p.name) + '</b> <span style="color:var(--tx3);font-size:11px">v' + esc(p.version || '1.0') + (p.builtin ? ' · 内置' : ' · 玩家装') + ' · ' + p.skills + ' 技能</span>'
        + '<div style="color:var(--tx2);font-size:12px">' + esc(p.description || '') + '</div>'
        + '<button type="button" class="tm-aa-conv-clear" data-pack-tg="' + esc(p.name) + '">' + (p.enabled ? '停用' : '启用') + '</button>'
        + '<button type="button" class="tm-aa-conv-clear" data-pack-exp="' + esc(p.name) + '">导出 JSON</button>'
        + (!p.builtin ? '<button type="button" class="tm-aa-conv-clear" data-pack-rm="' + esc(p.name) + '">卸载</button>' : '') + '</div>';
    }).join('') + '<div style="margin-top:6px"><button type="button" class="tm-aa-conv-clear" data-pack-imp="1">导入能力包 JSON（粘贴）</button></div>';
    var host = _mgmtCard('能力包（技能+约定的打包单元 · 可跨玩家分享 · ' + ps.length + ' 个）', body, '能力包 ' + ps.length + ' 个');
    if (!host) return;
    host.querySelectorAll('[data-pack-tg]').forEach(function (b) {
      b.addEventListener('click', function () {
        var n = b.getAttribute('data-pack-tg'), now = b.textContent === '停用' ? false : true;
        _commitUserWrite({
          operation: 'pack-set-enabled', target: n, failureLabel: now ? '启用能力包' : '停用能力包',
          run: function () { return AA.packs.setEnabled(n, now); },
          onSuccess: function () { b.textContent = now ? '停用' : '启用'; },
          successMessage: '「' + n + '」已' + (now ? '启用' : '停用') + '（下轮生效）'
        });
      });
    });
    host.querySelectorAll('[data-pack-exp]').forEach(function (b) {
      b.addEventListener('click', function () {
        var j = ''; try { j = AA.packs.exportJSON(b.getAttribute('data-pack-exp')) || ''; } catch (e) {}
        if (j && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(j); b.textContent = '已复制 ✓'; }
        else if (j) { window.prompt('复制此 JSON 分享给其他玩家：', j); }
      });
    });
    host.querySelectorAll('[data-pack-rm]').forEach(function (b) {
      b.addEventListener('click', function () {
        var name = b.getAttribute('data-pack-rm');
        _commitUserWrite({
          operation: 'pack-remove', target: name, failureLabel: '卸载能力包',
          run: function () { return AA.packs.remove(name); },
          onSuccess: function () { b.closest('div').style.opacity = '.35'; b.textContent = '已卸 ✓'; b.disabled = true; },
          successMessage: '已卸载能力包「' + name + '」（下轮生效）'
        });
      });
    });
    var ib = host.querySelector('[data-pack-imp]');
    if (ib) ib.addEventListener('click', function () {
      var j = window.prompt('粘贴能力包 JSON：', '');
      if (!j) return;
      _commitUserWrite({
        operation: 'pack-import', target: 'clipboard-json', failureLabel: '导入能力包',
        run: function () { return AA.packs.importJSON(j); },
        onSuccess: function () { showPacksUI(); },
        successMessage: function (r) { return '已导入「' + r.imported + '」（' + r.skills + ' 技能·下轮生效）'; }
      });
    });
  }
  function showUsageUI() {   // /用量·上下文 · CC /context+/cost 对照（本地 codex-token-usage / claude-hud 思路）
    function fmt(n) { return n >= 10000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n || 0)); }
    function bar(part, total, color, label) {
      var pct = total > 0 ? Math.min(100, Math.round(part * 100 / total)) : 0;
      return '<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin:2px 0"><span style="flex:0 0 92px;color:var(--tx2)">' + label + '</span>'
        + '<span style="flex:1;height:8px;background:var(--sunken);border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:' + pct + '%;background:' + color + '"></i></span>'
        + '<span style="flex:0 0 88px;text-align:right;color:var(--tx3)">' + fmt(part) + ' · ' + pct + '%</span></div>';
    }
    var active = getComposerTelemetry(), m = ui._lastRunMeta, context = active.context;
    var budget = context.limitTokens;
    var est = function (o) { try { return Math.ceil(((JSON.stringify(o) || '').replace(/[^一-鿿]/g, '').length) * 1.3 + ((JSON.stringify(o) || '').replace(/[一-鿿]/g, '').length) * 0.25); } catch (e) { return 0; } };
    var convTok = ui.conversation && ui.conversation.length ? AA.estimateRetainedConversation(ui.conversation) : 0;
    var memTok = 0, skillTok = 0;
    try { memTok = est((AA.memories.list() || []).map(function (x) { return x.name + x.description; })); } catch (e) {}
    try { skillTok = est((AA.skills.list() || []).map(function (x) { return x.name + (x.whenToUse || ''); })); } catch (e) {}
    var body = '<div style="font-size:12px;color:var(--tx2);margin:4px 0 10px">' +
      (context.source === 'estimated-thread' ? '当前会话前情：<b>' : '当前请求上下文：<b>') +
      (context.usedTokens === null ? '暂未测得' : '约 ' + fmt(context.usedTokens) + ' tokens') + '</b>' +
      (context.source === 'provider-anchored' ? '（据最近的服务商输入用量及后续消息估算）' :
        (context.source === 'estimated-thread' ? '（估算；尚未计入下次请求的系统词和工具）' : '')) +
      (budget ? ' · 工坊预算上限 ' + fmt(budget) + ' tokens（不是模型窗口上限）' : '') + '</div>';
    if (m && m.tokensBreakdown) {
      var b = m.tokensBreakdown, tot = b.system + b.tools + b.conversation;
      body += '<b style="font-size:12px">最近一轮（' + esc(m.kind || '') + ' · ' + m.iterations + ' 轮迭代' + (m.macroCompactions ? ' · 宏压缩×' + m.macroCompactions : '') + (m.steered ? ' · 插话×' + m.steered : '') + '）</b>'
        + bar(b.system, tot, 'var(--ac)', '系统词')
        + bar(b.tools, tot, 'var(--warn)', '工具schema')
        + bar(b.conversation, tot, 'var(--ok)', '对话与结果')
        + '<div style="font-size:12px;color:var(--tx2);margin:4px 0 10px">上方三项为最近一轮的构成估算。</div>';
    } else {
      body += '<div style="color:var(--tx3);font-size:12px;margin-bottom:8px">（本会话还没跑过——跑一轮后这里显示真口径构成）</div>';
    }
    if (m && m.metrics) {
      var measured=m.metrics;
      var cacheLine = measured.cacheReports ? ('<br>Prompt Cache：命中读 ' + (measured.cacheReadReports ? fmt(measured.cacheReadTokens) : '未知') + ' / 写入 ' + (measured.cacheWriteReports ? fmt(measured.cacheWriteTokens) : '未知') + ' tokens' + (typeof measured.cacheHitRate === 'number' ? '（命中率 ' + Math.round(measured.cacheHitRate * 100) + '%）' : '')) : '';
      body += '<div class="tm-aa-request-metrics" style="font-size:12px;margin:8px 0">本任务累计：逻辑请求 '+fmt(measured.logicalRequests)+' · HTTP尝试 '+fmt(measured.httpRequests)+' · 传输重试 '+fmt(measured.retries)
        + '<br>服务商已报告：'+(measured.usageResponses ? ('输入 '+(measured.inputReports?fmt(measured.inputTokens):'未知')+' / 输出 '+(measured.outputReports?fmt(measured.outputTokens):'未知')+' tokens') : '未提供 usage（未知，不记为零消耗）')
        + (measured.incompleteUsage ? ' · 数据不完整，仅统计已报告部分' : '') + cacheLine + '<br>请求累计经过时间 '+((measured.requestElapsedMs || 0)/1000).toFixed(1)+' 秒（含等待/并行，不是主线程阻塞时间或计费金额）</div>';
    }
    body += '<b style="font-size:12px">当前会话线程</b>'
      + '<div style="font-size:12px;color:var(--tx2)">消息 ' + ((ui.conversation && ui.conversation.length) || 0) + ' 条 · ' + (convTok === null ? '线程体量暂未测得' : '线程体量约 ' + fmt(convTok) + ' tokens') + '（续跑时计入下轮请求）</div>'
      + '<b style="font-size:12px;display:block;margin-top:8px">常驻注入面（每轮都发）</b>'
      + '<div style="font-size:12px;color:var(--tx2)">记忆清单候选 ~' + fmt(memTok) + ' · 技能清单 ~' + fmt(skillTok) + ' tokens（记忆正文只在被召回时注入·技能全文只在 useSkill 时展开）</div>';
    _mgmtCard('用量 · 上下文（估算与服务商报告分列）', body, context.usedTokens !== null
      ? ((context.source === 'estimated-thread' ? '会话前情约 ' : '当前约 ') + fmt(context.usedTokens) + ' tokens' +
        (budget && context.source !== 'estimated-thread' ? ' · 占工坊预算 ' + Math.round(context.usedTokens * 100 / budget) + '%' : '')) : '暂无当前请求的上下文数据');
  }

  // 方向M · 运行历史/审计日志（持久·可搜·跨刷新存活·不存大快照避 quota·cap 50）
  var HISTORY_KEY = 'tm_aa_run_history';
  function _loadHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch (e) { return []; } }
  function _saveHistory(h) { try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(-50))); } catch (e) {} }
  function _runSummaryOf(res) {
    if (!res) return '';
    if (res.clarification) return '需澄清：' + ((res.clarification.questions || []).slice(0, 2).join('；'));
    if (res.remonstrance) return '进谏：' + String(res.remonstrance.concern || '').slice(0, 40);
    if (res.plan) return '出计划：' + (res.plan.summary || ((res.plan.steps || []).length + ' 步'));
    if (res.review) return '审阅：' + (res.review.summary || ((res.review.findings || []).length + ' 条问题'));
    if (res.answer) return '回答：' + String(res.answer.answer || '').slice(0, 100);
    return res.summary || '（无说明）';
  }
  // 刀③(2026-07-10 智能升级D1)：微计划开关（默认开·localStorage 持久·家规=新行为必配开关）
  function _microPlanOn() { try { return localStorage.getItem('tm_aa_microplan') !== '0'; } catch (e) { return true; } }
  function _toggleMicroPlan() {
    try {
      if (_microPlanOn()) { localStorage.setItem('tm_aa_microplan', '0'); setStatus('「歧义先对齐」已关 · 国师将直接按理解动手'); }
      else { localStorage.setItem('tm_aa_microplan', '1'); setStatus('「歧义先对齐」已开 · 需求多解时国师先给微计划确认'); }
    } catch (e) {}
  }

  // 刀③(2026-07-10 智能升级D2)：运行教训回喂——最近数次运行结局一行一条·新对话首轮注入（此前审计日志与上下文割裂·每次从零）
  function _runHistoryBrief() {
    try {
      var fk = _fileKey();
      var h = (_loadHistory() || []).filter(function (r) { return r && r.fileKey && r.fileKey === fk; });   // 只看本剧本的结局
      if (!h.length) return '';
      return h.slice(-5).map(function (r) {
        var outcome = (r.stopReason === 'finish' || r.stopReason === 'imported') ? ('完成' + (r.applied ? '·玩家已应用' : '')) : ('未完成:' + (r.stopReason || '?'));
        return '· [' + (r.kind || '?') + '] ' + String(r.request || '').slice(0, 40) + ' → ' + outcome + (r.summary ? '（' + String(r.summary).slice(0, 60) + '）' : '');
      }).join('\n');
    } catch (e) { return ''; }
  }

  function _logRun(kind, request, res) {
    ui._histSeq = (ui._histSeq || 0) + 1;
    var rec = {
      id: 'r' + Date.now() + '-' + ui._histSeq,
      ts: Date.now(),
      when: (function() { try { return new Date().toLocaleString('zh-CN', { hour12: false }); } catch (e) { return ''; } })(),
      kind: kind,
      fileKey: _fileKey(),   // 教训回喂与版本说明按剧本分开
      request: String(request || '').slice(0, 200),
      summary: String(_runSummaryOf(res) || '').slice(0, 240),
      tokensUsed: (res && res.tokensUsed) || 0,
      iterations: (res && res.iterations) || 0,
      stopReason: (res && res.stopReason) || '',
      applied: false
    };
    /* 用量卡数据：最近一轮的真口径构成(G1)与压缩/插话计数(所有模式都经此汇点) */
    if (res && (res.tokensUsed != null || res.metrics)) ui._lastRunMeta = { kind: kind, tokensUsed: res.tokensUsed || 0, tokensBreakdown: res.tokensBreakdown || null, metrics:res.metrics || null, iterations: res.iterations || 0, macroCompactions: res.macroCompactions || 0, steered: res.steered || 0, ts: Date.now() };
    var h = _loadHistory(); h.push(rec); _saveHistory(h);
    ui._lastRunId = rec.id;
    if (typeof ui._onHistoryChange === 'function') { try { ui._onHistoryChange(); } catch (e) {} }
    return rec.id;
  }
  function markLastApplied(excluded) {   // onApply 后把最近一条 run 标记为已应用
    if (!ui._lastRunId) return;
    var h = _loadHistory();
    for (var i = h.length - 1; i >= 0; i--) { if (h[i].id === ui._lastRunId) {
      h[i].applied = true;
      if (excluded) h[i].partial = String(excluded).slice(0, 180);
      break;
    } }
    _saveHistory(h);
    if (typeof ui._onHistoryChange === 'function') { try { ui._onHistoryChange(); } catch (e) {} }
  }
  function listHistory(query) {   // 新→旧·可按关键词过滤
    var h = _loadHistory().slice().reverse();
    var q = String(query || '').trim().toLowerCase();
    if (q) h = h.filter(function(r) { return (r.request + ' ' + r.summary + ' ' + r.kind).toLowerCase().indexOf(q) >= 0; });
    return h;
  }
  function clearHistory() { try { localStorage.removeItem(HISTORY_KEY); } catch (e) {} if (typeof ui._onHistoryChange === 'function') { try { ui._onHistoryChange(); } catch (e) {} } }

  // 方向O · 自动 changelog：把历史里【已应用的改动】汇总成人话版本说明（确定性·零 token·摘要本就是 agent 给的改动理由）。
  var _CHANGE_KINDS = { '编辑': 1, '计划执行': 1, '分解执行': 1, '澄清': 1, '导入捆绑': 1 };
  function buildChangelog(opts) {
    opts = opts || {};
    var onlyApplied = opts.onlyApplied !== false;   // 默认只汇总已应用的（真落地的改动）
    var h = _loadHistory(), fk = _fileKey();   // 旧→新
    var changes = h.filter(function(r) { return r.fileKey === fk && _CHANGE_KINDS[r.kind] && (!onlyApplied || r.applied); });
    if (!changes.length) return { text: '', count: 0 };
    var lines = ['## 本次更新', ''];
    changes.forEach(function(r) {
      var sum = String(r.summary || r.request || '').replace(/^(改动说明|回答|审阅|出计划)[:：]?/, '').trim();
      if (sum) lines.push('- ' + sum);
    });
    return { text: lines.join('\n'), count: changes.length };
  }

  // 方向R · 模板/宏：玩家自定义、持久的常用指令库（一键载入输入框·可直接生成或再编辑）
  var MACROS_KEY = 'tm_aa_macros';
  function _loadMacros() { try { return JSON.parse(localStorage.getItem(MACROS_KEY) || '[]'); } catch (e) { return []; } }
  function _saveMacros(m) { try { localStorage.setItem(MACROS_KEY, JSON.stringify(m.slice(0, 40))); } catch (e) {} }
  function listMacros() { return _loadMacros(); }
  function saveMacro(name, prompt) {
    name = String(name || '').trim(); prompt = String(prompt || '').trim();
    if (!name || !prompt) return false;
    var m = _loadMacros();
    var existing = m.filter(function(x) { return x.name === name; })[0];
    if (existing) { existing.prompt = prompt; }   // 同名覆盖
    else { ui._macroSeq = (ui._macroSeq || 0) + 1; m.push({ id: 'm' + Date.now() + '-' + ui._macroSeq, name: name, prompt: prompt }); }
    _saveMacros(m);
    if (typeof ui._onMacrosChange === 'function') { try { ui._onMacrosChange(); } catch (e) {} }
    return true;
  }
  function deleteMacro(id) {
    _saveMacros(_loadMacros().filter(function(x) { return x.id !== id; }));
    if (typeof ui._onMacrosChange === 'function') { try { ui._onMacrosChange(); } catch (e) {} }
  }
  function applyMacro(id) {
    var mm = _loadMacros().filter(function(x) { return x.id === id; })[0];
    if (mm && ui.els && ui.els.req) {
      ui.els.req.value = mm.prompt; ui.els.req.focus();
      try { ui.els.req.dispatchEvent(new Event('input')); } catch (e) {}
      setStatus('已载入模板「' + mm.name + '」· 可直接生成，或编辑后再跑');
    }
  }

  function resetResults(keepLog) {
    if (!ui.els) return;
    _cancelTypewriter();   // UI·P · 新一轮/重置时停掉在途的打字机动画
    ui._thinkEl = null; ui._thinkCount = 0;   // 新一轮起一个新的「思考与查阅」块
    if (ui.els.empty) ui.els.empty.style.display = 'none';
    if (ui.els.body) ui.els.body.classList.remove('tm-aa-blank');
    if (ui._searchMarks && ui._searchMarks.length) { ui._searchMarks = []; ui._searchIdx = -1; _searchCount(); }
    if (!keepLog && ui._workSession && !ui._wsRestoring && !ui._wsReadOnly) keepLog = true;
    if (!keepLog) { ui.els.log.innerHTML = ''; ui.els.logWrap.style.display = 'none'; ui._logPinned = true; if (ui.els.toBottom) ui.els.toBottom.hidden = true; ui._reply = null; ui._prevDiffPaths = null; }   // 新对话才清流
    ui._clampBtn = null;
    if (ui.els.meter) { ui.els.meter.textContent = ''; ui._runStart = null; }
    // 聊天化：summary/diff/val/actions 是「当前回应卡」的子元素，由 _beginReplyCard 每轮新建，旧卡留在流里
  }
  var _KIND_LABEL = { generate: '', plan: '计划', 'plan-execute': '按计划执行', review: '审阅', qa: '问答', explain: '讲解', orchestrate: '分解编排', critics: '三堂会审', preflight: '体检' };
  function _nowHM() { try { var d = new Date(); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); } catch (e) { return ''; } }
  function _buildReplyCard(kind) {
    var card = document.createElement('div');
    card.className = 'tm-aa-reply';
    var kl = kind ? (_KIND_LABEL[kind] != null ? _KIND_LABEL[kind] : kind) : '';
    card.innerHTML = '<div class="reply-who"><span class="reply-ava">师</span><b>国师</b>' + (kl ? '<span class="reply-kind">' + esc(kl) + '</span>' : '') + '<span class="reply-time">' + _nowHM() + '</span><span class="tm-aa-flex"></span><button type="button" class="reply-copy" title="复制这条回复" aria-label="复制这条回复">' + _icon('copy', 14) + '</button></div>'
      + '<div class="tm-aa-summary" style="display:none"></div>'
      + '<div class="tm-aa-sec" data-sec="diff" style="display:none">改动</div>'
      + '<div class="tm-aa-diff" style="display:none"></div>'
      + '<div class="tm-aa-val" style="display:none"></div>'
      + '<div class="reply-actions" style="display:none"><button type="button" class="reply-apply">应用到剧本</button><button type="button" class="reply-discard">放弃</button></div>'
      + '<div class="reply-tag"></div>'
      + '<div class="reply-meta"></div>';
    var rm = card.querySelector('.reply-meta');
    if (rm) rm.addEventListener('click', function () { showUsageUI(); });
    var cp = card.querySelector('.reply-copy');
    if (cp) cp.addEventListener('click', function () {
      var sm = card.querySelector('.tm-aa-summary');
      var txt = (sm && sm.innerText) || card.innerText || '';
      try { navigator.clipboard.writeText(txt.trim()).then(function () { cp.innerHTML = _icon('check', 14); setTimeout(function () { cp.innerHTML = _icon('copy', 14); }, 900); }, function () { setStatus('复制失败（浏览器不让写剪贴板）'); }); }
      catch (e) { setStatus('复制失败'); }
    });
    return card;
  }
  function _pointElsAt(card) {
    ui.els.summary = card.querySelector('.tm-aa-summary');
    ui.els.diffSec = card.querySelector('[data-sec="diff"]');
    ui.els.diff = card.querySelector('.tm-aa-diff');
    ui.els.val = card.querySelector('.tm-aa-val');
    ui.els.actions = card.querySelector('.reply-actions');
    ui.els.apply = card.querySelector('.reply-apply');
    ui.els.discard = card.querySelector('.reply-discard');
  }
  // 聊天化：每轮国师「实质回应」在对话流里建一张回应卡，把结果元素引用重指到卡内子元素，
  //   于是现有 render*（用 ui.els.summary/diff/val/actions）自动渲进当前卡。多轮 → 多卡，历史留在流里。
  function _beginReplyCard(kind) {
    if (!ui.els || !ui.els.log) return;
    _freezeLastReply();   // 上一张卡冻结为历史（只最新一轮可应用/放弃）
    if (ui.els.logWrap) ui.els.logWrap.style.display = '';
    var card = _buildReplyCard(kind);
    ui.els.log.appendChild(card);
    _pointElsAt(card);
    ui.els.apply.addEventListener('click', onApply);
    ui.els.discard.addEventListener('click', onDiscard);
    ui._reply = card;
    ui._todoBarEl = null;
    ui._clampBtn = null;   // 长总结折叠按钮归属新卡
    _logScrollMaybe(true);   // 设 pinned·生成中跟随
    // summary/diff 在本函数返回后才同步渲染，故用 rAF 在下一帧把新卡顶滚入视口，让人从回复开头读起
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { try { _followReply(); } catch (e) {} });
  }
  // 只读信息卡（体检/版本说明/约定/记忆册…）：不冻结、不顶掉正在待审的那张卡；渲完把元素引用还回去
  function _infoCard(kind, fn) {
    if (!ui.els || !ui.els.log) return null;
    var saved = { reply: ui._reply, summary: ui.els.summary, diffSec: ui.els.diffSec, diff: ui.els.diff, val: ui.els.val, actions: ui.els.actions, apply: ui.els.apply, discard: ui.els.discard, clamp: ui._clampBtn };
    if (ui.els.logWrap) ui.els.logWrap.style.display = '';
    if (ui.els.empty) ui.els.empty.style.display = 'none';
    if (ui.els.body) ui.els.body.classList.remove('tm-aa-blank');
    var card = _buildReplyCard(kind);
    card.classList.add('info', 'frozen');
    ui.els.log.appendChild(card);
    _pointElsAt(card);
    ui._clampBtn = null;
    try {
      fn(card);
      if (ui._workSession && !ui._wsRestoring && !ui._wsReadOnly) {
        _wsEvent('text', { text: card.innerText || card.textContent || '', kind: kind });
        _wsSchedule();
      }
    }
    finally {
      ui._reply = saved.reply; ui.els.summary = saved.summary; ui.els.diffSec = saved.diffSec; ui.els.diff = saved.diff; ui.els.val = saved.val;
      ui.els.actions = saved.actions; ui.els.apply = saved.apply; ui.els.discard = saved.discard; ui._clampBtn = saved.clamp;
    }
    _logScrollMaybe(true);
    return card;
  }
  // 冻结上一张回应卡：隐藏操作按钮（历史只读）。它的改动还没应用、又接着聊 → 改动并入下一轮，老卡收成一行。
  function _freezeLastReply() {
    var c = ui._reply;
    if (!c || !c.isConnected) { ui._reply = null; return; }
    var pendingCarry = !!(ui.draft && (ui._lastDiffs || []).length && !c.classList.contains('applied') && !c.classList.contains('discarded'));
    if (pendingCarry) {
      var seen = {}; (ui._lastDiffs || []).forEach(function (d) { if (d && d.path) seen[d.path] = 1; });
      ui._prevDiffPaths = seen;
      _supersedeDiff(c);
    } else ui._prevDiffPaths = null;
    c.classList.add('frozen');
    var act = c.querySelector('.reply-actions'); if (act) act.style.display = 'none';
    ui._reply = null;
  }
  // UI·B · 会话流：把一条用户消息作为气泡追加进流（开启一轮对话）
  // UI·Y · 消息操作：悬停出 复制 / 编辑重发 / 重试。opts.input=真正要回填的文本；opts.kind=重试时派发到对应运行器。
  var _MSG_FOLD = 600;
  function _appendUserMsg(text, opts) {
    if (!ui.els || !ui.els.log) return null;
    opts = opts || {};
    ui.els.logWrap.style.display = '';
    if (ui.els.empty) ui.els.empty.style.display = 'none';
    if (ui.els.body) ui.els.body.classList.remove('tm-aa-blank');
    var b = document.createElement('div');
    b.className = 'tm-aa-msg-user' + (opts.kind === 'steer' ? ' steer' : '');
    var input = (opts.input != null ? opts.input : text) || '';
    var workMessageId = ui._wsRestoring && typeof opts.workMessageId==='string' ? opts.workMessageId : null;
    if (_WS && !ui._wsRestoring && !ui._wsReadOnly) {
      var a = ui._workSession;
      if (!a) a = _wsCreate(input || text, opts.kind);
      if (_wsScope().key === a.meta.fileKey) {
        if (_wsTaskCards()) workMessageId=_WS.newId();
        if (opts.kind !== 'steer') {ui._wsUserKind = opts.kind || 'generate';a.taskMessage=workMessageId;}
        var event={display:text,input:input,kind:opts.kind || 'generate'};
        if(workMessageId)event.workMessageId=workMessageId;
        _wsEvent('user', event, a);
        if (opts.kind === 'steer') _wsPersist(a, false, false);
      }
    }
    b._msgText = String(input);   // 完整原话（复制/编辑/重试用，不截断）
    b.setAttribute('data-msg', String(input).slice(0, 2000));
    b.setAttribute('data-kind', opts.kind || 'generate');
    if (workMessageId) b.setAttribute('data-work-message-id',workMessageId);
    if (opts.convLen != null) b.setAttribute('data-conv', String(opts.convLen));
    var shown = String(text || ''), long = shown.length > _MSG_FOLD;
    b.innerHTML = '<span class="mu-who">你</span><span class="mu-text">' + esc(long ? shown.slice(0, _MSG_FOLD) + '…' : shown) + '</span>'
      + (long ? '<button type="button" class="mu-more">展开全文（' + shown.length + ' 字）</button>' : '')
      + '<span class="tm-aa-msg-acts">'
      + '<button type="button" class="mu-act" data-act="copy" title="复制" aria-label="复制">' + _icon('copy', 13) + '</button>'
      + (opts.kind === 'steer' ? '' : '<button type="button" class="mu-act" data-act="edit" title="改了重发" aria-label="改了重发">' + _icon('edit', 13) + '</button>')
      + '<button type="button" class="mu-act" data-act="retry" title="再来一次" aria-label="再来一次">' + _icon('retry', 13) + '</button>'
      + '</span>';
    if (long) b._fullText = shown;
    ui.els.log.appendChild(b);
    _ensureMsgActions();
    _logScrollMaybe(true);   // 用户刚发消息 → 强制滚到底并重新跟随
    return b;
  }
  // UI·Y · 气泡操作的委托监听（在 log 容器上绑一次）
  function _ensureMsgActions() {
    if (!ui.els || !ui.els.log || ui._msgActsBound) return;
    ui._msgActsBound = true;
    ui.els.log.addEventListener('click', function(ev) {
      var more = ev.target && ev.target.closest ? ev.target.closest('.mu-more') : null;
      if (more) {
        var mb = more.closest('.tm-aa-msg-user'), tx = mb && mb.querySelector('.mu-text');
        if (tx && mb._fullText) { var open = more.getAttribute('data-open') === '1'; tx.textContent = open ? mb._fullText.slice(0, _MSG_FOLD) + '…' : mb._fullText; more.setAttribute('data-open', open ? '0' : '1'); more.textContent = open ? '展开全文（' + mb._fullText.length + ' 字）' : '收起'; }
        return;
      }
      var lgU = ev.target && ev.target.closest ? ev.target.closest('.rt-act[data-lg-undo]') : null;
      if (lgU) { _undoEntry(lgU.getAttribute('data-lg-undo'), { host: lgU.closest('.tm-aa-reply') }); return; }
      var lgR = ev.target && ev.target.closest ? ev.target.closest('.rt-act[data-lg-redo]') : null;
      if (lgR) { _redoEntry(lgR.getAttribute('data-lg-redo'), { host: lgR.closest('.tm-aa-reply') }); return; }
      var btn = ev.target && ev.target.closest ? ev.target.closest('.mu-act') : null;
      if (!btn) return;
      var bubble = btn.closest('.tm-aa-msg-user'); if (!bubble) return;
      var text = bubble._msgText != null ? bubble._msgText : (bubble.getAttribute('data-msg') || ''), kind = bubble.getAttribute('data-kind') || 'generate';
      var act = btn.getAttribute('data-act');
      if (act === 'copy') {
        try { navigator.clipboard.writeText(text).then(function() { var o = btn.innerHTML; btn.innerHTML = _icon('check', 13); setTimeout(function() { btn.innerHTML = o; }, 900); }, function() { setStatus('复制失败（浏览器不让写剪贴板）'); }); }
        catch (e) { setStatus('复制失败'); }
        return;
      }
      if (ui.running) { setStatus('国师还在忙，先停下再' + (act === 'edit' ? '改了重发' : '重试')); return; }
      if (act === 'edit') {
        if (typeof ui._editPrompt === 'function') { ui._editPrompt(bubble, text, kind); return; }
        ui.els.req.value = text; try { ui.els.req.dispatchEvent(new Event('input')); } catch (e) {}
        ui.els.req.focus();
        setStatus('原话放回输入框了，改好再发');
        return;
      }
      if (act === 'retry') {   // 按原 kind 重跑
        ui.els.req.value = text; try { ui.els.req.dispatchEvent(new Event('input')); } catch (e) {}
        if (kind === 'review') runReview();
        else if (kind === 'qa') runQaUI();
        else if (kind === 'explain') runExplainUI();
        else if (kind === 'orchestrate') runOrchestratedUI();
        else if (kind === 'critics') runWithCriticsUI();
        else onGenerate();
      }
    });
  }
  // UI·AB · 滚动跟随 + 回到底部：跟随只在「贴底」时生效；用户上翻则暂停跟随并浮出「↓ 最新」。
  function _logScrollMaybe(force) {
    var el = ui.els && ui.els.logWrap; if (!el) return;   // 聊天化：logwrap 是对话流滚动容器
    if (force) ui._logPinned = true;
    if (ui._logPinned) {
      var a=ui._workSession,t=_wsTaskFor(a),card;
      if(ui.running && a && a.taskFollow!==false && t && /^(decompose|working)$/.test(t.phase))
        card=Array.prototype.find.call(ui.els.log.querySelectorAll('[data-task-progress]'),function(n){return n.dataset.taskId===t.id;});
      if(card && card.getClientRects().length){
        var gap=card.querySelector('summary').getBoundingClientRect().top-card.parentElement.getBoundingClientRect().top;
        var anchor=gap<el.clientHeight-53?card.parentElement:card;
        el.scrollTop=Math.max(0,el.scrollTop+anchor.getBoundingClientRect().top-el.getBoundingClientRect().top-6);
      }else el.scrollTop = el.scrollHeight;
      ui._autoScrollAt = el.scrollTop;
      if (ui.els.toBottom) ui.els.toBottom.hidden = !card || el.scrollHeight-el.scrollTop-el.clientHeight<24;
    }
  }
  function _ensureLogFollow() {
    if (!ui.els || !ui.els.logWrap || ui._logFollowBound) return;
    ui._logFollowBound = true;
    if (ui._logPinned == null) ui._logPinned = true;
    var el = ui.els.logWrap;
    el.addEventListener('scroll', function() {
      // 程序自己滚的那一下（贴底/停卡头）晚一拍才触发 scroll：别把它当成人往上翻，否则跟随会被误关
      if (ui._autoScrollAt != null && Math.abs(el.scrollTop - ui._autoScrollAt) < 4) return;
      ui._autoScrollAt = null;
      if (ui._workSession && ui.running && _wsTaskFor(ui._workSession)) ui._workSession.taskFollow=false;
      var nearBottom = (el.scrollHeight - el.scrollTop - el.clientHeight) < 24;
      ui._logPinned = nearBottom;
      if (ui.els.toBottom) ui.els.toBottom.hidden = nearBottom || (el.scrollHeight <= el.clientHeight + 2);   // 没溢出也不显
    });
    if (ui.els.toBottom) ui.els.toBottom.addEventListener('click', function() {
      if (ui._workSession) ui._workSession.taskFollow=false;
      ui._logPinned = true; el.scrollTop = el.scrollHeight; ui.els.toBottom.hidden = true;
    });
  }

  // UI·AI · 面板可调宽度 + 全屏（Claude Code/Codex 桌面端面板招牌）。宽度持久；docked 时同步 CSS 变量给 preview 槽宽。
  var PANEL_W_KEY = 'tm_aa_panel_width';
  function _applyPanelWidth(w) {
    var p = ui.els && ui.els.panel; if (!p || p._fs) return;
    var docked = false; try { docked = document.body.classList.contains('je-guoshi-docked'); } catch (e) {}
    var maxW = Math.round(window.innerWidth * (docked ? 0.6 : 0.92));
    w = Math.max(320, Math.min(w, maxW));
    p.style.width = w + 'px';
    try { document.body.style.setProperty('--tm-aa-dock-w', w + 'px'); } catch (e) {}   // preview 案侧槽宽随动
    try { localStorage.setItem(PANEL_W_KEY, String(w)); } catch (e) {}
  }
  function _ensurePanelResize() {
    if (!ui.els || !ui.els.resize || ui._resizeBound) return;
    ui._resizeBound = true;
    try { var saved = parseInt(localStorage.getItem(PANEL_W_KEY) || '0', 10); if (saved >= 320) _applyPanelWidth(saved); } catch (e) {}
    var dragging = false;
    ui.els.resize.addEventListener('mousedown', function(e) { if (ui.els.panel._fs) return; e.preventDefault(); dragging = true; document.body.style.userSelect = 'none'; });
    document.addEventListener('mousemove', function(e) { if (!dragging) return; _applyPanelWidth(Math.round(ui.els.panel.getBoundingClientRect().right - e.clientX)); });
    document.addEventListener('mouseup', function() { if (dragging) { dragging = false; document.body.style.userSelect = ''; } });
  }
  function _toggleFullscreen(origin) {
    var p = ui.els && ui.els.panel; if (!p) return;
    if (p._fs) {
      p._fs = false; p.classList.remove('fs');
      if (ui.els.fs) { ui.els.fs.innerHTML = _icon('expand', 16); ui.els.fs.title = '展开'; }
      if (origin === 'user') { try { localStorage.setItem('tm_aa_winmode', 'dock'); } catch (e) {} }   // 只记亲手的选择
    } else {
      p._fs = true; p.classList.add('fs');
      if (ui.els.fs) { ui.els.fs.innerHTML = _icon('restore', 16); ui.els.fs.title = '还原'; }
      if (origin === 'user') { try { localStorage.setItem('tm_aa_winmode', 'fs'); } catch (e) {} }
    }
  }
  // 浮窗（旧编辑器）首开默认展开，此后尊重上次亲手的选择。剧本工坊把面板钉成案侧常驻（body.je-guoshi-docked），停靠即窗态，不再叠加展开。
  function _autoWinMode() {
    setTimeout(function () {   // 推迟一拍：宿主停靠胶水在 fab.click() 之后才挂 je-guoshi-docked
      try {
        if (document.body.classList.contains('je-guoshi-docked')) return;
        if (!ui.els || !ui.els.panel || !ui.els.panel.classList.contains('open')) return;
        var m = localStorage.getItem('tm_aa_winmode');
        if ((m === 'fs' || !m) && !ui.els.panel._fs) _toggleFullscreen();
      } catch (e) {}
    }, 0);
  }

  // UI·AJ · 过程区内搜索（⌘F）：在结果/过程区里查关键词，高亮 + 上下跳（浏览器 find 的面板版）。
  function _searchClear() {
    (ui._searchMarks || []).forEach(function(m) {
      if (m.parentNode) { var t = document.createTextNode(m.textContent); var par = m.parentNode; par.replaceChild(t, m); try { par.normalize(); } catch (e) {} }
    });
    ui._searchMarks = []; ui._searchIdx = -1;
  }
  function _searchCount() { var n = (ui._searchMarks || []).length; if (ui.els.searchCount) ui.els.searchCount.textContent = (n ? (ui._searchIdx + 1) : 0) + '/' + n; }
  function _searchActivate() {
    var marks = ui._searchMarks || [];
    marks.forEach(function(m, i) { m.classList.toggle('active', i === ui._searchIdx); });
    var cur = marks[ui._searchIdx];
    if (cur && cur.scrollIntoView) { try { cur.scrollIntoView({ block: 'center' }); } catch (e) {} }
  }
  function _searchRun(query) {
    _searchClear();
    query = (query || '');
    if (!query || !ui.els.body) { _searchCount(); return; }
    var marks = [], nodes = [];
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { if (c.nodeValue && c.nodeValue.indexOf(query) >= 0) nodes.push(c); }
        else if (c.nodeType === 1 && !/^(textarea|input|script|style|mark)$/i.test(c.tagName) && !(c.classList && c.classList.contains('tm-aa-search'))) walk(c);
      }
    })(ui.els.body);
    nodes.forEach(function(tn) {
      var text = tn.nodeValue, idx, last = 0, frag = document.createDocumentFragment(), any = false;
      while ((idx = text.indexOf(query, last)) >= 0) {
        any = true;
        if (idx > last) frag.appendChild(document.createTextNode(text.slice(last, idx)));
        var mk = document.createElement('mark'); mk.className = 'tm-aa-hl'; mk.textContent = text.substr(idx, query.length);
        frag.appendChild(mk); marks.push(mk);
        last = idx + query.length;
      }
      if (any) { if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last))); tn.parentNode.replaceChild(frag, tn); }
    });
    ui._searchMarks = marks; ui._searchIdx = marks.length ? 0 : -1;
    _searchActivate(); _searchCount();
  }
  function _searchNav(delta) {
    var marks = ui._searchMarks || []; if (!marks.length) return;
    ui._searchIdx = (ui._searchIdx + delta + marks.length) % marks.length;
    _searchActivate(); _searchCount();
  }
  function _searchToggle(show) {
    if (!ui.els.search) return;
    if (show) {
      ui.els.search.hidden = false;
      if (ui.els.searchIn) { ui.els.searchIn.focus(); ui.els.searchIn.select(); _searchRun(ui.els.searchIn.value); }
    } else {
      _searchClear(); ui.els.search.hidden = true; if (ui.els.searchIn) ui.els.searchIn.value = ''; _searchCount();
    }
  }
  function _ensureSearch() {
    if (!ui.els || !ui.els.search || ui._searchBound) return;
    ui._searchBound = true;
    ui.els.searchIn.addEventListener('input', function() { _searchRun(ui.els.searchIn.value); });
    ui.els.searchIn.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') { e.preventDefault(); _searchToggle(false); ui.els.req && ui.els.req.focus(); }
      else if (e.key === 'Enter') { e.preventDefault(); _searchNav(e.shiftKey ? -1 : 1); }
    });
    var prev = ui.els.search.querySelector('#tm-aa-search-prev'), next = ui.els.search.querySelector('#tm-aa-search-next'), x = ui.els.search.querySelector('#tm-aa-search-x');
    if (prev) prev.addEventListener('click', function() { _searchNav(-1); ui.els.searchIn.focus(); });
    if (next) next.addEventListener('click', function() { _searchNav(1); ui.els.searchIn.focus(); });
    if (x) x.addEventListener('click', function() { _searchToggle(false); });
    // ⌘F / Ctrl+F：仅当焦点在国师面板内时拦截（否则放行浏览器 find）
    document.addEventListener('keydown', function(e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'f' || e.key === 'F')) {
        var p = ui.els.panel;
        if (p && p.contains(document.activeElement)) { e.preventDefault(); _searchToggle(true); }
      }
    });
  }

  // UI·AD · 空状态欢迎 + 建议提示（Claude.ai/ChatGPT 新会话招牌）：面板刚开、还没跑时给个上手引导 + 可点 chips。
  //   fill 类 → 回填输入框让玩家审阅再发；act 类（体检/审阅/讲解）→ 直接跑对应运行器。
  var _EMPTY_CHIPS = [
    { label: '体检（免 API）', act: 'preflight', ic: 'pulse' },
    { label: '补齐缺失字段', ic: 'pen', fill: '请用 listGaps 找出游戏运行时必需但缺失的字段，逐一补齐，让剧本完整可玩；改完用 validateDraft 自查。' },
    { label: '校验并列问题', ic: 'search', fill: '请用 validateDraft 全面校验本剧本，列出所有引用冲突、人口/区划不一致等问题（先只报告，不要改）。' },
    { label: '加 3 个人物', ic: 'plus', fill: '请按「人物塑造章法」技能（useSkill 展开）新增 3 名贴合本剧本背景的人物：含姓名、势力归属、官职、性格与 AI 人格；势力名必须用剧本里已存在的势力。' },
    { label: '生成人物立绘', ic: 'image', fill: '请按「人物立绘生成规范」技能（useSkill 展开）给主角与 2-3 名核心人物生成立绘：先读各自人设字段再生成；已有立绘的跳过不覆盖；未配生图 API 就告诉我怎么配。' },
    { label: '审阅（需模型）', ic: 'scroll', fill: '请审阅这份剧本，按严重度列出问题和建议，不要改动。', sentAs: 'review' },
    { label: '讲解（需模型）', ic: 'book', fill: '请讲解这份剧本的时代背景、主要势力和游玩切入点，不要改动。', sentAs: 'explain' },
    { label: '三堂会审', act: 'critics', ic: 'scale' }
  ];
  function _greeting() {
    var h = new Date().getHours();
    return h < 5 ? '夜深了' : (h < 9 ? '早' : (h < 11 ? '上午好' : (h < 13 ? '午安' : (h < 18 ? '下午好' : '晚上好'))));
  }
  function _renderEmpty() {
    if (!ui.els || !ui.els.empty || ui._emptyBuilt) return;
    ui._emptyBuilt = true;
    var workshop=!!_wsRailHost();
    var dockLabels = ['体检','补齐缺失字段','校验并列问题','加 3 个人物','生成人物立绘','审阅出报告','讲解剧本','三堂会审'];
    var chips = _EMPTY_CHIPS.map(function(c, i) {
      var hint = i === 0 ? '在本机运行，免 API'
        : i === 7 ? '只切换会审模式，写好要求并发送才调用模型'
        : '只预填要求，按发送才调用模型';
      return '<button type="button" class="emp-chip" data-i="' + i + '"' + (c.fill != null ? ' data-fill-example' : '') +
        (workshop ? ' title="' + esc(dockLabels[i] + '：' + hint) + '"' : '') + '>'
        + _icon(c.ic || 'chevron', 13)
        + (workshop ? '<span class="emp-welcome-default">'+esc(c.label)+'</span>'
          + '<span class="emp-welcome-dock" hidden>'+esc(dockLabels[i])+'</span>'
          + '<span class="emp-welcome-hint" hidden>（'+esc(hint)+'）</span>' : esc(c.label)) + '</button>';
    }).join('');
    if (workshop) ui.els.empty.setAttribute('data-dock-welcome','');
    ui.els.empty.innerHTML = '<div class="emp-seal" aria-hidden="true">師</div><div class="emp-title">'+(workshop?'国师在此':'想从哪里开始？')+'</div>'
      + '<div class="emp-sub">'+(workshop
        ? '<span class="emp-welcome-default">可以体检、查缺或讲解。需要模型的委托先填好，按发送才开始。</span><span class="emp-welcome-dock" hidden><span class="emp-greet">'+esc(_greeting())+'</span>。想查什么、改什么？</span>'
        : '可以请国师一起核对史实、理顺官制，或先看看这份剧本哪里需要补齐。')+'</div>'
      + (workshop ? '<div class="emp-start" hidden><span class="emp-start-case"></span><h3>从这一卷开始</h3>'
        + '<p>可先体检会不会卡住开局（不联网），也可以先写下想核对的事。</p></div>' : '')
      + '<div class="emp-chips">' + chips + '</div><div class="emp-recent" hidden></div>';
    ui.els.empty.addEventListener('click', function(ev) {
      var rec = ev.target && ev.target.closest ? ev.target.closest('.emp-rec') : null;
      if (rec) { switchSession(rec.getAttribute('data-sess')); return; }
      var btn = ev.target && ev.target.closest ? ev.target.closest('.emp-chip') : null;
      if (!btn) return;
      var c = _EMPTY_CHIPS[+btn.getAttribute('data-i')]; if (!c) return;
      if (c.act === 'preflight') { runPreflightUI(); return; }
      if (c.act === 'critics') { _armCritics(); return; }   // 武装会审：写下要求后发送即走三堂会审
      if (c.fill != null) {   // 回填 → 看过再自己发（不自动跑·省 API）
        if (ui.els.empty.dataset.studioWelcome !== undefined && ui.els.req.value.trim()) {
          ui.els.req.focus();
          setStatus('输入框里还有未发出的文字。清空后再使用这条示例。');
          return;
        }
        ui.els.req.value = c.fill; try { ui.els.req.dispatchEvent(new Event('input')); } catch (e) {}
        ui._emptySendMode = c.sentAs || null;
        if (c.sentAs) setStatus('这项会使用模型。内容填好了，确认后按发送。');
        ui.els.req.focus(); _syncEmpty();
      }
    });
    _refreshEmptyRecent();
  }
  // 欢迎态下列出这个剧本最近的三段会话，点了接着聊
  function _refreshEmptyRecent() {
    var box = ui.els && ui.els.empty && ui.els.empty.querySelector('.emp-recent'); if (!box) return;
    var fk = _WS ? _wsScope().key : _fileKey(), rows = listSessions('').filter(function (m) { return m && m.fileKey === fk && (m.format || _sessBody(m.id)); }).slice(0, 3);
    if (!rows.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<div class="emp-recent-h">接着聊</div>' + rows.map(function (m) {
      return '<button type="button" class="emp-rec" data-sess="' + esc(m.id) + '">' + _icon('chat', 13) + '<span class="er-t">' + esc(m.title || '（未命名会话）') + '</span><span class="er-m">' + esc(_railGroupOf(m.ts || 0)) + ' · ' + (m.msgs || 0) + ' 条</span></button>';
    }).join('');
  }
  // 输入框自动增高 + 实时字数
  function _autoGrowReq() {
    var el = ui.els && ui.els.req; if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 200) + 'px';
    var n = (el.value || '').length;
    var cc = ui.els.charCount;
    if (cc) { cc.hidden = n < 200; cc.textContent = n + ' 字'; }
  }
  // 仅在「面板空闲、什么都没有」时显示欢迎态
  function _syncEmpty() {
    if (!ui.els || !ui.els.empty) return;
    var hasLog = !!(ui.els.log && ui.els.log.children.length);
    var panel = ui.els.empty.closest('#tm-aa-panel');
    var studio = !!(global.matchMedia('(min-width:1000px)').matches && panel && panel.matches('[slot="full-agent"]') &&
      panel.closest('#tm-scroll-editor[data-studio-complete]') && ui.els.empty.hasAttribute('data-dock-welcome'));
    var hasText = !!(ui.els.req && ui.els.req.value.trim());
    var idle = !ui.running && !ui._sessionSwitch && !ui._wsRestoring &&
      (!ui._workSession || (studio && ui._workSession.meta && ui._workSession.meta.msgs === 0)) &&
      !ui._wsReadOnly && !ui.draft && !ui._recovery && !ui._pendingPlan && !ui._pendingClarify && !ui._goal &&
      !hasLog && !(ui.conversation && ui.conversation.length);
    var blank = idle && !hasText;
    var showWelcome = idle && (studio || !hasText);
    var empty = ui.els.empty;
    empty.style.display = showWelcome ? '' : 'none';
    empty.toggleAttribute('data-studio-welcome', studio);
    var start = empty.querySelector('.emp-start');
    if (start) {
      start.hidden = !studio;
      ['.emp-title', '.emp-sub'].forEach(function (sel) {
        var el = empty.querySelector(sel);
        if (studio) el.style.setProperty('display', 'none', 'important');
        else el.style.removeProperty('display');
      });
    }
    empty.toggleAttribute('data-studio-composing', studio && hasText);
    if (ui.els.body) ui.els.body.classList.toggle('tm-aa-blank', showWelcome);
    if (showWelcome) {
      var g = empty.querySelector('.emp-greet'); if (g) g.textContent = _greeting();
      var name = empty.querySelector('.emp-start-case'); if (name) name.textContent = _fileLabel();
      _refreshEmptyRecent();
    }
    return blank;
  }

  // 计划模式 · 批准后按计划执行（续规划线程、全工具）
  function executePlan() {
    if (ui.running || !ui.draft) return;
    if (!_contextReady()) return;
    if (_attState().pending) { setStatus('附件仍在读取，请等待读取完成后再执行计划'); return; }
    var _planAttachments = _mergeTextAttachments(ui._planAttachments, _attState().files);
    resetResults(true);   // 聊天化：保留对话流（结果作为新卡 append，不清历史）
    setRunning(true);
    setStatus('正在按计划执行…');
    ui._planAttachments = null;
    _clearAttach();
    ui._wsUserKind = 'plan-execute';
    _runOwned('runAuthoringLoop', ui.draft, '按上面的计划执行这些改动；改完用 validateDraft 自查后调用 finish。', {
      conventions: _convForRun(),   /* S9 · 两层约定注入(全局+本剧本) */
      attachments: _planAttachments,
      priorConversation: ui.conversation,
      editorContext: _editorContext(),
      allowedCollections: ui.allowedCollections || null,
      allowDestructive: ui.allowDestructive !== false,
      exemplars: _exemplars(),                              // 方向J · 从剧本已有实体学丰满度（治空内容）
      onStep: function(step) { appendLog(step); _stepStatus(step); },
      onText: function(text, iter) { appendText(text, iter); }
    }).then(function(res) {
      setRunning(false);
      ui.conversation = res.conversation;
      _captureSideEffects(res, true);
      if (res.clarification || res.remonstrance) {
        ui._pendingPlan = false; ui._pendingClarify = true;
        if (res.clarification) renderClarify(res.clarification.questions, res.clarification.choices);
        else renderRemonstrance(res.remonstrance);
        setStatus(ui.planMode ? '计划执行中有疑问。请切到共审，再回复并接着拟稿。' : '草稿已保留。请回复国师，继续已批准的计划。');
        return;
      }
      if (!res.finished) { _renderIncomplete(res, 'plan-execute', '按已批准的计划继续执行'); return; }
      _logRun('计划执行', '(按计划执行)', res);   // 方向M
      _beginReplyCard('按计划执行');
      renderSummary(res.summary, res.notes, res.suggestedConventions, true);   // UI·P · 流式
      renderDiff(_draftDiff(), res.uncertainties);   // 以开工基线审阅，实时剧本留到应用时做冲突合并
      var _vdPlan = _finishReplyActions(res.finalValidation, ui._lastDiffs || []);
      setStatus(_doneStatus(res, '按计划完成了'));
      _autoApplyFinished(res, _vdPlan);
    }).catch(function(err) { renderError('plan-execute', '(按计划执行)', err); });   // UI·AC · 错误卡+重试
  }

  // 方向D · 审阅模式：只读巡查 → 出体检报告（不产生可应用改动）。输入框文字（若有）作审阅重点。
  function runReview() {
    if (ui.running) return;
    if (!_contextReady()) return;
    if (!AA || typeof AA.runAuthoringLoop !== 'function') { setStatus('agent 核心未加载'); return; }
    if (_attState().pending) { setStatus('附件仍在读取，请等待读取完成后再发送'); return; }
    var _attTxt = _attachPrefix(), _textAttachments = _takeTextAttachments();
    resetResults(true);   // 聊天化：保留对话流（结果作为新卡 append，不清历史）
    var focus = (ui.els.req.value || '').trim();
    if (!_guardPendingDraft('审阅')) { ui.els.req.value = focus; return; }
    ui.els.req.value = ''; _autoGrowReq();
    _stampUserMsg(_appendUserMsg(focus || '审阅整个剧本', { kind: 'review', input: focus }), 'review');   // 会话流 + 重试/改了重发派发
    _prepareRunDraft('runAuthoringLoop');   // 重试复用原草稿/恢复点，正常审阅另起只读快照。
    ui.conversation = null; ui._pendingPlan = false;
    setRunning(true);
    setStatus('正在审阅剧本…（agent 只读巡查，出体检报告，可能需要数十秒）');
    _clearAttach();
    _runOwned('runAuthoringLoop', ui.draft, focus + _attTxt, {
      conventions: _convForRun(),   /* S9 · 两层约定注入(全局+本剧本) */
      reviewOnly: true,
      attachments: _textAttachments,
      editorContext: _editorContext(),
      onStep: function(step) { appendLog(step); _stepStatus(step, '审阅 · '); },
      onText: function(text, iter) { appendText(text, iter); }
    }).then(function(res) {
      setRunning(false);
      _captureSideEffects(res, false);
      if (!res.finished) { _renderIncomplete(res, 'review', focus); return; }
      _logRun('审阅', focus || '(全面体检)', res);   // 方向M
      ui.els.req.value = ''; _autoGrowReq();
      _clearDraft();   // 审阅不产生可应用改动
      if (res.review) {
        _beginReplyCard('review');
        renderReview(res.review, true);   // UI·P · 流式
        _renderConvSuggest(res.suggestedConventions);   // S11 · 审阅中发现的约定 → 记住(本剧本层)
        setStatus(_doneStatus(res, '审阅完了，只看不改'));
      } else {
        setStatus('审阅停下了，没出报告，可以再试一次');
      }
    }).catch(function(err) { renderError('review', focus, err); });   // UI·AC · 错误卡+重试
  }

  // 方向E · 运行时体检（确定性·无需 API）：对当前剧本跑 preflight，报告会影响运行的 blockers + 建议性 warnings
  function runPreflightUI() {
    if (ui.running) return;
    if (!AA || typeof AA.preflight !== 'function') { setStatus('agent 核心未加载'); return; }
    resetResults(true);   // 聊天化：保留对话流（结果作为新卡 append，不清历史）
    var pf;
    try { pf = AA.preflight(AA.makeDraft(ui.adapter.getScenario())); }
    catch (e) { setStatus('体检失败：' + (e && e.message || e)); return; }
    var _idm = __aaU._idNameMap ? __aaU._idNameMap() : {}, _rv = function (t) { return __aaU._readableViolation ? __aaU._readableViolation(t, _idm) : t; };
    _infoCard('preflight', function () {   // 只读信息卡：不顶掉正在待审的那张
      if (ui.els.summary) { ui.els.summary.innerHTML = '<b>运行时体检</b>' + esc(pf.bootable ? (pf.warnings.length ? '能正常开局，另有几处建议' : '能正常开局，没发现问题') : (pf.blockers.length + ' 处会挡住开局，可以交给国师修')); ui.els.summary.style.display = ''; }
      ui.els.diffSec.style.display = ''; ui.els.diff.style.display = '';
      ui.els.diffSec.textContent = '体检结果 · ' + pf.blockers.length + ' 处会挡住开局 · ' + pf.warnings.length + ' 条建议';
      var rows = [];
      pf.blockers.forEach(function(b) { rows.push('<div class="tm-aa-finding"><span class="sev rm">挡开局</span>' + esc(_rv(b)) + '</div>'); });
      pf.warnings.slice(0, 30).forEach(function(w) { rows.push('<div class="tm-aa-finding"><span class="sev ch">建议</span>' + esc(_rv(w)) + '</div>'); });
      if (pf.warnings.length > 30) rows.push('<div class="ln">… 还有 ' + (pf.warnings.length - 30) + ' 条建议</div>');
      if (!rows.length) rows.push('<div class="ln ok">运行时体检通过，能正常开局</div>');
      ui.els.diff.innerHTML = rows.join('');
    });
    setStatus(pf.bootable ? ('体检：能正常开局' + (pf.warnings.length ? '，' + pf.warnings.length + ' 条建议' : '')) : ('体检：' + pf.blockers.length + ' 处会挡住开局，可以交给国师修'));
  }

  // 方向W · 实体捆绑：导出当前剧本某势力的包；导入捆绑包→合并进草稿→走 diff/应用审。
  function exportBundle(factionName) {
    if (!AA || !AA.buildEntityBundle) return null;
    try { return AA.buildEntityBundle(ui.adapter.getScenario(), factionName); } catch (e) { return null; }
  }
  function importBundle(bundle) {
    if (!AA || !AA.mergeEntityBundle) { setStatus('agent 核心未加载'); return false; }
    var cur = ui.adapter.getScenario();
    var res = AA.mergeEntityBundle(cur, bundle);
    if (res.error) { setStatus('导入失败：' + res.error); return false; }
    resetResults(true);   // 聊天化：保留对话流（结果作为新卡 append，不清历史）
    _setDraftFromBase(cur, res.scenario); ui.conversation = null; ui._pendingPlan = false; ui._pendingClarify = false;
    var renamedN = res.renamed ? Object.keys(res.renamed).length : 0;
    ui._lastRequest = '导入实体捆绑包';
    var sm = '已合并捆绑包：势力 +' + res.added.factions + ' · 人物 +' + res.added.characters + ' · 关系 +' + res.added.relations + (renamedN ? ' · 重名已改 ' + renamedN + ' 个' : '');
    _logRun('导入捆绑', '捆绑包导入', { summary: sm, tokensUsed: 0, iterations: 0, stopReason: 'imported' });   // 方向M · 记历史 + 让 markLastApplied 生效
    _beginReplyCard('导入捆绑');
    renderSummary(sm, null, null);
    renderDiff(_draftDiff());
    _finishReplyActions(AA.validateDraft(ui.draft), ui._lastDiffs || []);
    setStatus('捆绑包已并进草稿，看过再应用');
    return true;
  }

  // 方向O · 生成版本说明（确定性·无需 API）：汇总已应用改动 + 一键复制
  function _changelogFromLedger(ents) {
    var C = __aaU._COLL_CN || {}, lines = ['## 本次更新', ''];
    ents.forEach(function (e) {
      var sum = String(e.summary || '').replace(/\*\*|__|`/g, '').replace(/^\s*[-*#>]+\s*/gm, '').replace(/\s+/g, ' ').trim();
      if (!sum) sum = String(e.request || '').replace(/\s+/g, ' ').trim();
      if (sum.length > 160) sum = sum.slice(0, 158) + '…';
      var nm = (e.names || []).slice(0, 8).map(function (n) { return (n.op === 'add' ? '新增' : (n.op === 'rm' ? '删除' : '修改')) + (C[n.top] || n.top) + (n.name ? '「' + n.name + '」' : ''); });
      if ((e.names || []).length > 8) nm.push('等 ' + e.names.length + ' 项');
      lines.push('- ' + (sum || '国师的改动') + (nm.length ? '（' + nm.join('、') + '）' : ''));
    });
    return { text: lines.join('\n'), count: ents.length };
  }
  function runChangelogUI() {
    if (ui.running) { setStatus('请等当前运行结束'); return; }
    // 只认改动账：运行记录不知道哪些后来撤销了，拿它兜底会把撤销过的又写进说明
    var L = Ledger();
    var src = L ? L.list(_fileKey(), _fileLabel()).then(function (lst) { return lst.mine || []; }, function () { return []; }) : Promise.resolve([]);
    src.then(function (mine) {
      var ents = mine.filter(function (e) { return !e.undone; }).sort(function (a, b) { return a.ts - b.ts; });
      if (!ents.length) { setStatus(mine.length ? '这个剧本应用过的改动都已撤销，没有要写进版本说明的' : '这个剧本还没有应用过的改动可汇总（应用过国师的改动后，版本说明会自动攒起来）'); return; }
      var cl = _changelogFromLedger(ents);
      _infoCard('版本说明', function () {   // 只读信息卡：不顶掉正在待审的那张
        ui.els.summary.innerHTML = '<b>版本说明（' + cl.count + ' 次改动）<button type="button" class="tm-aa-cl-copy">复制</button></b>'
          + '<div class="tm-aa-cl-md">' + _md(cl.text) + '</div>';
        ui.els.summary.style.display = '';
        var btn = ui.els.summary.querySelector('.tm-aa-cl-copy');
        if (btn) btn.addEventListener('click', function() {
          try { navigator.clipboard.writeText(cl.text).then(function() { btn.textContent = '已复制 ✓'; }, function() { btn.textContent = '复制失败'; }); }
          catch (e) { btn.textContent = '复制失败'; }
        });
      });
      setStatus('版本说明已生成（' + cl.count + ' 次改动，撤销过的不算）· 可复制');
    });
  }

  // 方向L · 剧本问答（只读）：玩家问关于剧本的问题，agent 查清后直接回答，不碰剧本
  function runQaUI() {
    if (ui.running) return;
    if (!_contextReady()) return;
    var question = (ui.els.req.value || '').trim();
    if (!question) { setStatus('先在输入框写下想问的'); return; }
    if (!_guardPendingDraft('问答')) return;
    if (!AA || typeof AA.runAuthoringLoop !== 'function') { setStatus('agent 核心未加载'); return; }
    if (_attState().pending) { setStatus('附件仍在读取，请等待读取完成后再发送'); return; }
    var _attTxt = _attachPrefix(), _textAttachments = _takeTextAttachments();
    resetResults(true);   // 聊天化：保留对话流（结果作为新卡 append，不清历史）
    ui.els.req.value = ''; _autoGrowReq();
    _stampUserMsg(_appendUserMsg(question, { kind: 'qa', input: question }), 'qa');   // 会话流 + 重试/改了重发派发
    _prepareRunDraft('runAuthoringLoop');   // 只读快照或同案卷恢复点
    ui.conversation = null; ui._pendingPlan = false; ui._pendingClarify = false;
    setRunning(true);
    setStatus('正在查证并回答…（只读，不改剧本）');
    _clearAttach();
    _runOwned('runAuthoringLoop', ui.draft, question + _attTxt, {
      conventions: _convForRun(),   /* S9 · 两层约定注入(全局+本剧本) */
      qaOnly: true,
      attachments: _textAttachments,
      editorContext: _editorContext(),
      onStep: function(step) { appendLog(step); _stepStatus(step, '查证 · '); },
      onText: function(text, iter) { appendText(text, iter); }
    }).then(function(res) {
      setRunning(false);
      _logRun('问答', question, res);   // 方向M
      if (!res.finished) { _renderIncomplete(res, 'qa', question); return; }
      _clearDraft(); ui.els.req.value = ''; _autoGrowReq();
      if (res.answer) {
        _beginReplyCard('qa');
        renderAnswer(question, res.answer.answer, true);   // UI·P · 流式
        setStatus(_doneStatus(res, '答完了，只查不改'));
      } else {
        setStatus('没得到回答，可以再问一次');
      }
    }).catch(function(err) { renderError('qa', question, err); });   // UI·AC · 错误卡+重试
  }
  function renderAnswer(question, answer, stream) {
    if (!ui.els || !ui.els.summary) return;
    ui.els.summary.innerHTML = '<span class="tm-aa-stream">' + _md(answer || '（没有回答）') + '</span>';
    ui.els.summary.style.display = '';
    _streamThenLink(ui.els.summary.querySelector('.tm-aa-stream'), stream);   // UI·P 吐字 + UI·AH linkify（只对答案部分）
  }

  // 方向N · 解释/教学（只读）：讲解剧本设计意图与机制脉络，给接手者 onboarding
  function runExplainUI() {
    if (ui.running) return;
    if (!_contextReady()) return;
    if (!AA || typeof AA.runAuthoringLoop !== 'function') { setStatus('agent 核心未加载'); return; }
    if (_attState().pending) { setStatus('附件仍在读取，请等待读取完成后再发送'); return; }
    var _attTxt = _attachPrefix(), _textAttachments = _takeTextAttachments();
    var focus = (ui.els.req.value || '').trim();
    if (!_guardPendingDraft('讲解')) return;
    resetResults(true);   // 聊天化：保留对话流（结果作为新卡 append，不清历史）
    ui.els.req.value = ''; _autoGrowReq();
    _stampUserMsg(_appendUserMsg(focus || '讲解剧本', { kind: 'explain', input: focus }), 'explain');   // 会话流 + 重试/改了重发派发
    _prepareRunDraft('runAuthoringLoop');   // 只读快照或同案卷恢复点
    ui.conversation = null; ui._pendingPlan = false; ui._pendingClarify = false;
    setRunning(true);
    setStatus('正在通读剧本并讲解…（只读，不改剧本）');
    _clearAttach();
    _runOwned('runAuthoringLoop', ui.draft, focus + _attTxt, {
      conventions: _convForRun(),   /* S9 · 两层约定注入(全局+本剧本) */
      explainOnly: true,
      attachments: _textAttachments,
      editorContext: _editorContext(),
      onStep: function(step) { appendLog(step); _stepStatus(step, '通读 · '); },
      onText: function(text, iter) { appendText(text, iter); }
    }).then(function(res) {
      setRunning(false);
      _logRun('讲解', focus || '(全面 onboarding)', res);
      if (!res.finished) { _renderIncomplete(res, 'explain', focus); return; }
      _clearDraft(); ui.els.req.value = ''; _autoGrowReq();
      if (res.explanation) {
        _beginReplyCard('explain');
        renderExplanation(res.explanation, true);   // UI·P · 流式
        setStatus(_doneStatus(res, '讲完了，只讲不改'));
      } else {
        setStatus('没讲出来，可以再试一次');
      }
    }).catch(function(err) { renderError('explain', focus, err); });   // UI·AC · 错误卡+重试
  }
  function renderExplanation(ex, stream) {
    if (!ui.els) return;
    if (ui.els.summary) {
      ui.els.summary.innerHTML = '<b>剧本讲解</b><span class="tm-aa-stream">' + _md((ex && ex.summary) || '（没有总览）') + '</span>'; ui.els.summary.style.display = '';
      _streamThenLink(ui.els.summary.querySelector('.tm-aa-stream'), stream);   // UI·P 吐字 + UI·AH linkify（总览部分）
    }
    ui.els.diffSec.style.display = ''; ui.els.diff.style.display = '';
    var points = (ex && ex.points) || [];
    ui.els.diffSec.textContent = '要点 · ' + points.length + ' 条';
    if (!points.length) { ui.els.diff.innerHTML = '<div class="ln">（没有分要点）</div>'; return; }
    ui.els.diff.innerHTML = points.slice(0, 20).map(function(p, i) {
      p = p || {};
      return '<div class="plan-step"><span class="ps-n">' + (i + 1) + '</span><span><b>' + esc(p.topic || '') + '</b><div class="iss">' + _md(p.detail || '') + '</div></span></div>';
    }).join('');
  }

  // UI·AC · 错误态卡片 + 一键重试（Claude.ai/ChatGPT 网页端范式）：失败不再只是一行灰状态字，
  //   渲一张醒目错误卡（核心已 _classifyApiError 给中文可操作提示）+「重试」(按 kind 重跑) +「复制错误」。
  function renderError(kind, request, err) {
    if (!ui._runOutcome) ui._runOutcome = 'error';
    setRunning(false);
    if (err && err.code === 'editor-document-changed') {
      ui._lastErr = null; // 旧请求不能通过“重试”重新套到当前案卷。
      if (ui.els && ui.els.actions) ui.els.actions.style.display = 'none';
      setStatus(err.message);
      return;
    }
    if (err?.code==='archive-conflict' && ui._workSession?.run?.workshopBrief) {
      ui._lastErr=null;
      if (ui.els?.actions) ui.els.actions.style.display='none';
      setStatus('另一页已更新本会话。这页没有覆盖保存记录，请从会话簿重新打开核对，不要重复发送。');
      return;
    }
    ui._lastErr = { kind: kind, request: request || '', message: (err && err.message) || String(err || '未知错误'), owner: ui._draftOwner };
    if (!ui.els) { setStatus('失败：' + ui._lastErr.message); return; }
    _beginReplyCard(kind);   // 错误也作为对话流里一张卡
    if (!ui.els.summary) { setStatus('失败：' + ui._lastErr.message); return; }
    ui.els.summary.innerHTML = '<div class="tm-aa-errcard">'
      + '<div class="ec-head">' + _icon('alert', 15) + '这一轮出错了</div>'
      + '<div class="ec-msg">' + esc(ui._lastErr.message) + '</div>'
      + (ui._recovery ? '<div class="note" style="margin-top:6px">没应用的草稿、任务清单和对话都留着，可以接着做。</div>' : '')
      + '<div class="ec-acts"><button type="button" class="ec-copy">' + _icon('copy', 13) + '复制错误</button></div>'
      + '</div>';
    ui.els.summary.style.display = '';
    if (ui.els.diffSec) ui.els.diffSec.style.display = 'none';
    if (ui.els.diff) ui.els.diff.style.display = 'none';
    if (ui.els.val) ui.els.val.style.display = 'none';
    if (ui.els.actions) ui.els.actions.style.display = 'none';
    _recoveryButtons(ui.els.summary.querySelector('.tm-aa-errcard'), ui._lastErr);
    // 流式回复在路上被传坏（正文不成 JSON / 事件流断开）：多半是中转不善流式，给个一键关掉实时显示
    var ecode = (err && (err.code || (err.cause && err.cause.code))) || '';
    var brokenResponse = /^authoring-response-(invalid-json|incomplete-stream|invalid-event)$/.test(ecode) ||
      /事件流|不符合 JSON 格式|未返回有效 JSON/.test(ui._lastErr.message);
    if (brokenResponse && ui._recovery) {
      var errCard = ui.els.summary.querySelector('.tm-aa-errcard');
      errCard.classList.add('ec-broken');
      var simple = document.createElement('div');
      simple.className = 'ec-concise'; simple.hidden = true;
      simple.textContent = '这次回复没能读完。草稿和对话都在，正文没改。';
      errCard.insertBefore(simple, errCard.firstChild);
    }
    if (_streamOn() && brokenResponse) {
      var ec = ui.els.summary.querySelector('.tm-aa-errcard'), tip = document.createElement('div');
      tip.className = 'note ec-stream';
      tip.innerHTML = '有的中转会把边说边传的回复传坏。关掉「实时显示」后回复整段返回，通常就好了。<button type="button" class="tm-aa-btn ghost ec-stream-off">关掉实时显示</button>';
      ec.insertBefore(tip, ec.querySelector('.ec-acts'));
      tip.querySelector('.ec-stream-off').addEventListener('click', function () { _setStreamPref(false); this.disabled = true; this.textContent = '已关，再试一次即可'; });
    }
    var cp = ui.els.summary.querySelector('.ec-copy');
    if (cp) cp.addEventListener('click', function() {
      try { navigator.clipboard.writeText(ui._lastErr.message).then(function() { cp.textContent = '已复制'; setTimeout(function() { cp.innerHTML = _icon('copy', 13) + '复制错误'; }, 900); }, function() {}); } catch (e) {}
    });
    setStatus(ui._recovery ? '出错了：草稿和对话都留着，可以接着做' : '出错了：可以再试一次，或从当前剧本重来');
  }
  function _retryLast(expected) {
    var e = ui._lastErr; if (!e || ui.running) return;
    if (expected && expected !== e) { setStatus('此恢复入口已过期'); return; }
    if (!_contextReady() || !_ownerCurrent(e.owner)) return;
    if (ui._recovery) {
      if (ui._wsRestored && ui._workSession && !_wsPermissionMatches(ui._workSession.run)) { setStatus('权限已变化，不能继续已恢复的工作。'); return; }
      if (!_recoveryReady(ui._recovery)) { setStatus(_recoveryError().message); return; }
      if (ui.planMode && !ui._recovery.planOnly && !ui._recovery.reviewOnly && !ui._recovery.qaOnly && !ui._recovery.explainOnly && e.kind !== 'plan-execute') { setStatus('当前为问策，不能续做写入任务；请切换共审/放行或重新规划'); return; }
      ui._resumeNext = true;
    }
    ui.els.req.value = e.request || '';
    try { ui.els.req.dispatchEvent(new Event('input')); } catch (er) {}
    _dispatchRetry(e.kind);
  }

  // 方向H · 子代理/任务分解：大需求先分解、再逐步在同一草稿上聚焦执行（共享草稿即合并）
  // 独立验收、同卷续做。批准只对刚展示的计划和当前的一次性恢复材料生效。
  function beginGoal(spec, sameEndpoint) {
    if (!spec || !spec.request || ui.running || ui._sessionSwitch || ui.draft || ui._recovery ||
        ui._workbenchTask || ui._workbenchCheckpoint || ui._pendingPlan || ui._pendingClarify ||
        ui.els.req.value.trim() || _loadPerm().mode !== 'review' || ui.autonomy === 'auto' || ui.planMode ||
        _attState().pending || _attState().files.length || (_attState().images || []).length || !_contextReady()) return false;
    if (sameEndpoint && !sameEndpoint()) return false;
    ui.els.req.value=spec.request;
    runOrchestratedUI({spec:spec,phase:'starting',index:0,steps:[],checks:[],sameEndpoint:sameEndpoint});
    return !!ui.running;
  }
  function controlGoal(action) {
    var goal=ui._goal;
    if (!goal) return;
    if (ui.running) {
      if (action==='pause') {goal.pause=true;_wsEvent('decision',{label:'请求在当前步骤结束后暂停',data:goal.index});_wsSchedule();setStatus('本步完成后暂停。当前仍是草稿。');}
      return;
    }
    if (action==='cancel') {onDiscard();return;}
    if (goal.restored && !/^(approve|repair|resume)$/.test(action)) return;
    if (goal.restored && !_wsPermissionMatches(ui._workSession && ui._workSession.run)) {
      setStatus('原权限已变化。恢复原权限后才可重新确认目标；未发送。'); return;
    }
    if (!ui._recovery || !_recoveryReady(ui._recovery)) {setStatus(_recoveryError().message);return;}
    if ((action==='approve' && goal.phase==='goalPlan') || (action==='repair' && goal.phase==='goalMissing') ||
        (action==='resume' && goal.phase==='goalPaused')) {
      if (goal.restored && document.documentElement.hasAttribute('data-tm-offline') && global.TM.ScrollRehearsal && global.TM.ScrollRehearsal.isDemo) {
        // The packaged offline rehearsal has no provider address or auth.
        goal.restored = false;
        goal.sameEndpoint = function () { return document.documentElement.hasAttribute('data-tm-offline') && !!(global.TM.ScrollRehearsal && global.TM.ScrollRehearsal.isDemo); };
      }
      if (goal.restored) {
        // Original provider consent was intentionally not serialized.
        // Take a fresh, one-page consent on the currently selected endpoint.
        var cfg = AA.loadEditorApiConfig && AA.loadEditorApiConfig() || {};
        var token = JSON.stringify([cfg.url, cfg.key, cfg.model, cfg.model2, cfg.format]);
        if (!cfg.url || !cfg.key) { setStatus('先在设置中选择当前模型连接，未发送。'); return; }
        if (ui._goalResumeConsent !== token + action) {
          ui._goalResumeConsent = token + action;
          setStatus('上次模型授权未保存在会话。当前为「' + (cfg.model || '所选模型') + '」，再次点击同一按钮才会发送。'); return;
        }
        ui._goalResumeConsent = null; goal.restored = false;
        goal.sameEndpoint = function () {
          var now = AA.loadEditorApiConfig && AA.loadEditorApiConfig() || {};
          return token === JSON.stringify([now.url, now.key, now.model, now.model2, now.format]);
        };
      }
      _wsEvent('decision', { label: '已选择目标操作', data: action });
      ui._resumeNext=true;
      ui.els.req.value=goal.spec.request;
      runOrchestratedUI(null,action);
    }
  }
  function runOrchestratedUI(start, action) {
    if (ui.running) return;
    var goal=(start && start.spec ? start : ui._goal);
    if (goal && (_loadPerm().mode!=='review' || ui.autonomy==='auto' || (goal.sameEndpoint && !goal.sameEndpoint()))) {
      setStatus('模型或权限已变化。请恢复原来的连接与共审模式，未继续。'); return;
    }
    if (goal && goal===ui._goal && (!ui._resumeNext || !ui._recovery || !_recoveryReady(ui._recovery) ||
       (!action && goal.phase!=='question' && goal.phase!=='goalPaused'))) { setStatus('请先核定当前计划或审阅草稿。');return; }
    if (!_contextReady()) return;
    if (ui.planMode) { setStatus('问策仅规划；分解执行前请切换为共审/放行，或先生成并批准计划。'); return; }
    var request = (ui.els.req.value || '').trim();
    if (!request) { setStatus('请先输入需求（大任务会被分解为多步执行）'); return; }
    if (!AA || typeof AA.runOrchestrated !== 'function') { setStatus('agent 核心未加载'); return; }
    if (_attState().pending) { setStatus('附件仍在读取，请等待读取完成后再发送'); return; }
    var _attTxt = _attachPrefix(), _textAttachments = _takeTextAttachments();
    if (!_guardPendingDraft('分解编排')) return;
    resetResults(true);   // 聊天化：保留对话流（结果作为新卡 append，不清历史）
    ui.els.req.value = ''; _autoGrowReq();
    _stampUserMsg(_appendUserMsg(request, { kind: 'orchestrate', input: request }), 'orchestrate');   // 会话流 + 重试/改了重发派发
    ui._lastRequest = request;
    _prepareRunDraft('runOrchestrated');
    if (goal) {ui._goal=goal;goal.phase='working';goal.pause=false;ui._pendingClarify=false;ui._lastRequest=goal.spec.request;}
    ui.conversation = null; ui._pendingPlan = false;
    setRunning(true);
    setStatus('正在分解任务…（先拆子任务，再逐步执行）');
    // UI·D · 步骤清单 + 实时勾：分解任务渲染成清单，子任务 待办○/进行中⟳/完成✓ 实时更新
    var _clSteps = [], _clEl = null;
    function _renderChecklist(currentIdx, allDone) {
      if (_wsTaskCards() || !_clSteps.length || !ui.els) return;
      if (!_clEl) {
        _clEl = document.createElement('div'); _clEl.className = 'tm-aa-checklist';
        ui.els.logWrap.style.display = '';
        ui.els.log.appendChild(_clEl);   // 跟在这一轮的话后面（原先插在整个流最上头，多轮后找不到）
      }
      _clEl.innerHTML = '<div class="cl-head">拆成 ' + _clSteps.length + ' 步' + (allDone ? '（都做完了）' : '') + '</div>' + _clSteps.map(function(s, k) {
        var st = (allDone || k < currentIdx) ? 'done' : (k === currentIdx ? 'run' : 'pend');
        var ic = st === 'done' ? '✓' : (st === 'run' ? '⟳' : '○');
        return '<div class="cl-item ' + st + '"><span class="cl-ic">' + ic + '</span>' + esc((k + 1) + '. ' + s) + '</div>';
      }).join('');
    }
    _clearAttach();
    _runOwned('runOrchestrated', ui.draft, request + _attTxt, {
      authorGoal:goal && goal.spec,goalApprove:action==='approve',goalRepair:action==='repair',
      pauseRequested:function(){return !!(goal && goal.pause);},
      conventions: _convForRun(),   /* S9 · 两层约定注入(全局+本剧本) */
      attachments: _textAttachments,
      editorContext: _editorContext(),
      allowedCollections: ui.allowedCollections || null,
      allowDestructive: !goal && ui.allowDestructive !== false,
      exemplars: _exemplars(),                              // 方向J · 从剧本已有实体学丰满度（治空内容）
      memory: _buildMemory(),                               // 跨会话记忆：注入近期已做的事
      onStep: function(step) {
        appendLog(step);
        if (goal) {goal.checks=global.TM.ScrollGoal.check(ui.draft,goal.spec,goal.decision);}
      },
      onText: function(text, iter) { appendText(text, iter); },
      onSubtask: function(p) {
        if (goal) {
          if (p.steps) goal.steps=p.steps.slice();
          if (p.phase==='subtask') goal.index=p.index-1;
          if (p.phase==='decompose') goal.index=-1;
        }
        if (p.phase === 'decompose') setStatus('正在分解任务…');
        else if (p.phase === 'plan') { _clSteps = p.steps || []; _renderChecklist(-1, false); setStatus('已分解为 ' + _clSteps.length + ' 个子任务'); }
        else if (p.phase === 'single') setStatus('任务较简单，直接执行…');
        else if (p.phase === 'subtask') { _renderChecklist(p.index - 1, false); setStatus('执行子任务 ' + p.index + '/' + p.total + '…'); }
      }
    }).then(function(res) {
      setRunning(false);
      _captureSideEffects(res, false);
      if (goal) {
        goal.index=res.goalIndex || 0;
        goal.steps=res.steps || [];
        goal.checks=res.goalChecks || [];
        goal.decision=res.completion.openingDecision;
        goal.phase=res.finished?'review':(res.clarification||res.remonstrance?'question':
          (/^goal/.test(res.stopReason)?res.stopReason:'goalPaused'));
        if (goal.phase==='question') {
          ui._pendingClarify=true;
          if(res.clarification)renderClarify(res.clarification.questions,res.clarification.choices);
          else renderRemonstrance(res.remonstrance);
          setStatus('请答复后继续。尚未应用。');return;
        }
        if (!res.finished) {
          _renderChecklist(goal.index-1,false);
          setStatus(goal.phase==='goalPlan'?'只读计划已拟定，未编辑。':goal.phase==='goalMissing'?'仍有缺项，等待批准。':
            goal.phase==='goalBlocked'?'补缺次数已用完，请调整目标。':'已暂停，保留当前草稿。');
          return;
        }
      }
      if (!res.finished) { _renderIncomplete(res, 'orchestrate', request); return; }
      if (_clSteps.length) _renderChecklist(_clSteps.length, true);   // 全部 ✓
      _logRun('分解执行', request, res);   // 方向M
      ui.els.req.value = ''; _autoGrowReq();
      _beginReplyCard('orchestrate');
      renderSummary(res.summary, null, null, true);   // UI·P · 流式
      var diffs = _draftDiff();
      renderDiff(diffs);
      var _vdOr = _finishReplyActions(res.finalValidation, diffs);
      setStatus(_doneStatus(res, res.orchestrated ? '分成 ' + res.steps.length + ' 步完成了' : '完成了'));
      if (!goal && !ui._workSession?.run?.workshopBrief) _autoApplyFinished(res, _vdOr);
    }).catch(function(err) {
      if (goal && ui._goal===goal) {goal.phase=ui._recovery?'goalPaused':'goalBlocked';goal.problem=String(err.message||err);}
      renderError('orchestrate', request, err);
    });   // UI·AC · 错误卡+重试
  }

  // ───────────────────────────────────────────────
  //  刀3 · 对抗式三角色（三堂会审）：国师拟稿 → 史官查史+谏官批平衡 → 据谏修订 → 走 diff/应用审
  //  入口走「武装」式：点 🏛️ chip 武装，玩家写需求后点发送即走会审（区别于普通生成）。引擎在 AA.runWithCritics。
  // ───────────────────────────────────────────────
  var _REQ_PLACEHOLDER = '跟国师说要改什么，比如：给主角势力补两个文官，要有籍贯和派系';
  function _armAutoMode() {
    if (ui._criticsArmed) _disarmCriticsVisual();
    ui._autoModeArmed = true;
    if (!ui.running) _goIdleFace();
    if (ui.els && ui.els.req) { ui.els.req.placeholder = '【智选】写下要做的事，国师只为这一次挑最合适的做法'; ui.els.req.focus(); }
    setStatus('下一次发送由国师挑做法（直接改 / 先计划 / 分解编排 / 三堂会审）。只管这一次，不改权限模式');
  }
  function _disarmAutoVisual() {
    ui._autoModeArmed = false;
    if (!ui.running) _goIdleFace();
    if (ui.els && ui.els.req && !ui._criticsArmed && !ui.running) ui.els.req.placeholder = _REQ_PLACEHOLDER;
  }
  function _armCritics() {
    if (ui._autoModeArmed) _disarmAutoVisual();
    ui._criticsArmed = true;
    if (!ui.running) _goIdleFace();
    if (ui.els && ui.els.req) { ui.els.req.placeholder = '【三堂会审】写下要新增或修改什么：国师拟稿，史官查史实、谏官批平衡，据谏修订后交你过目'; ui.els.req.focus(); }
    setStatus('三堂会审已备好：写下要求再发送。会比平常多两三次调用');
  }
  function _disarmCriticsVisual() {
    ui._criticsArmed = false;
    if (!ui.running) _goIdleFace();
    if (ui.els && ui.els.req && !ui._autoModeArmed && !ui.running) ui.els.req.placeholder = _REQ_PLACEHOLDER;
  }
  function runWithCriticsUI() {
    if (!_contextReady()) return;
    if (ui.running) return;
    if (ui.planMode) { setStatus('问策仅规划；三堂会审包含实际拟稿，请先切换为共审/放行。'); return; }
    var request = (ui.els.req.value || '').trim();
    if (!request) { _armCritics(); setStatus('三堂会审需要一个需求：先写下要新增/改什么，再点发送'); return; }
    if (!AA || typeof AA.runWithCritics !== 'function') { setStatus('agent 核心未加载'); return; }
    if (_attState().pending) { setStatus('附件仍在读取，请等待读取完成后再发送'); return; }
    var _attTxt = _attachPrefix(), _textAttachments = _takeTextAttachments();
    if (!_guardPendingDraft('三堂会审')) return;
    resetResults(true);   // 聊天化：保留对话流（结果作为新卡 append，不清历史）
    ui.els.req.value = ''; _autoGrowReq();
    _stampUserMsg(_appendUserMsg(request, { kind: 'critics', input: request }), 'critics');
    ui._lastRequest = request;
    _prepareRunDraft('runWithCritics');
    ui.conversation = null; ui._pendingPlan = false;
    setRunning(true);
    setStatus('三堂会审 · 国师拟稿中…');
    _beginReplyCard('critics');   // 会审开始就建卡，进度清单 + 两官报告 + 修订改动都进同一张卡
    var _card = ui._reply;
    var _phase = { draft: 'run', review: 'pend', revise: 'pend' }, _info = { hist: null, bal: null }, _el = null;
    function _render(done) {
      if (!ui.els) return;
      if (!_el) { _el = document.createElement('div'); _el.className = 'tm-aa-checklist'; var _anchor = _card && _card.querySelector('.tm-aa-summary'); if (_card && _anchor) _card.insertBefore(_el, _anchor); else if (ui.els.log) ui.els.log.insertBefore(_el, ui.els.log.firstChild); }
      function row(st, label) { var ic = st === 'done' ? '✓' : (st === 'run' ? '⟳' : '○'); return '<div class="cl-item ' + st + '"><span class="cl-ic">' + ic + '</span>' + label + '</div>'; }
      var rv = (_info.hist != null) ? ('（史官 ' + _info.hist + ' 条 · 谏官 ' + _info.bal + ' 条）') : '';
      _el.innerHTML = '<div class="cl-head">三堂会审' + (done ? '（已完成）' : '') + '</div>'
        + row(_phase.draft, '① 国师拟稿') + row(_phase.review, '② 史官查史实 + 谏官批平衡' + rv) + row(_phase.revise, '③ 国师据谏修订');
    }
    _render(false);
    _clearAttach();
    _runOwned('runWithCritics', ui.draft, request + _attTxt, {
      conventions: _convForRun(),   /* S9 · 两层约定注入(全局+本剧本) */
      attachments: _textAttachments,
      editorContext: _editorContext(),
      allowedCollections: ui.allowedCollections || null,
      allowDestructive: ui.allowDestructive !== false,
      exemplars: _exemplars(),
      memory: _buildMemory(),
      onStep: function(step) { appendLog(step); },
      onText: function(text, iter) { appendText(text, iter); },
      onCritique: function(p) {
        if (p.phase === 'draft') { _phase.draft = 'run'; setStatus('三堂会审 · 国师拟稿中…'); }
        else if (p.phase === 'review') { _phase.draft = 'done'; _phase.review = 'run'; setStatus('三堂会审 · 史官与谏官同时审阅中…'); }
        else if (p.phase === 'revise') { _phase.review = 'done'; _phase.revise = 'run'; setStatus('三堂会审 · 国师据谏修订中…'); }
        _render(false);
      }
    }).then(function(res) {
      setRunning(false);
      // 拟稿阶段被国师进谏/澄清打断 → 渲染对应卡片，提示玩家调整需求后重新发起（会审不做续接，避免与主流程纠缠）
      if (res.stopReason === 'needsConfirmation' && res.remonstrance) { _logRun('三堂会审', request, res); renderRemonstrance(res.remonstrance); setStatus('国师对此需求有异议（见上）· 调整需求后可重新发起三堂会审'); return; }
      if (res.stopReason === 'needsClarification' && res.clarification) { _logRun('三堂会审', request, res); renderClarify(res.clarification.questions, res.clarification.choices); setStatus('国师拟稿前需澄清（见上）· 补充需求后可重新发起三堂会审'); return; }
      _captureSideEffects(res, false);
      if (!res.finished) { _renderIncomplete(res, 'critics', request); return; }
      _info.hist = ((res.critiques && res.critiques.history && res.critiques.history.findings) || []).length;
      _info.bal = ((res.critiques && res.critiques.balance && res.critiques.balance.findings) || []).length;
      _phase.draft = 'done'; _phase.review = 'done'; _phase.revise = 'done'; _render(true);
      _logRun('三堂会审', request, res);
      ui.els.req.value = ''; _autoGrowReq();
      renderCriticsReport(res);
      var diffs = _draftDiff();
      renderDiff(diffs);
      var val = res.finalValidation || AA.validateDraft(ui.draft);
      var _vdCr = renderValidation(val);
      if (diffs.length || (ui._pendingSideEffects || []).length) _vdCr = _finishReplyActions(val, diffs);
      setStatus(_doneStatus(res, '三堂会审完了，' + (res.revised ? '已据谏修订' : '两官没有异议')));
      _autoApplyFinished(res, _vdCr);
    }).catch(function(err) { renderError('critics', request, err); });
  }
  // 刀3 · 会审报告：史官 + 谏官两份意见并列展示（只读·让玩家看到博弈），修订后的 diff 在下方走应用审
  function renderCriticsReport(res) {
    if (!ui.els || !ui.els.summary) return;
    function block(icon, title, rev) {
      var fs = (rev && rev.findings) || [];
      var head = '<b>' + title + ' · ' + fs.length + ' 条</b>' + (rev && rev.summary ? '<div class="note" style="margin:0 0 4px">' + esc(rev.summary) + '</div>' : '');
      if (!fs.length) return head + '<div class="ln" style="color:var(--ok);margin:2px 0 10px">没有异议</div>';
      var sevRank = { '高': 0, '中': 1, '低': 2 };
      fs = fs.slice().sort(function(a, b) { return (sevRank[a && a.severity] != null ? sevRank[a.severity] : 3) - (sevRank[b && b.severity] != null ? sevRank[b.severity] : 3); });
      return head + '<div class="tm-aa-diff" style="margin:4px 0 10px">' + fs.slice(0, 20).map(function(f) { return __aaU._findingHtml(f); }).join('') + '</div>';
    }
    var hist = (res.critiques && res.critiques.history) || null;
    var bal = (res.critiques && res.critiques.balance) || null;
    ui.els.summary.innerHTML = '<b>三堂会审</b><span class="tm-aa-stream">' + _md(res.summary || '') + '</span>'
      + '<div class="tm-aa-cl-md">' + block('', '史官 · 查史实', hist) + block('', '谏官 · 批平衡与可玩', bal) + '</div>'
      + (res.revised ? '<div class="note">下面的改动是国师据两官意见修订后的终稿。</div>'
                     : '<div class="note">两官没提要改的，下面就是拟稿终稿。</div>');
    ui.els.summary.style.display = '';
  }

  // UI·Q · 停止/中断生成：调 agent core 的 abort()（立即取消在途请求·不施未完成的改动）。
  // 适用于所有运行类型(普通编辑/计划执行/审阅/问答/讲解/分解执行)——abort() 终止当前 _activeRun。
  function onStop() {
    if (!ui.running || ui._stopping) return;
    ui._stopping = true;
    ui._runOutcome = 'stopped';
    var stopped = false;
    try { stopped = !!(AA && AA.abort && AA.abort()); } catch (e) {}
    if (ui.els && ui.els.go) { ui.els.go.innerHTML = '<span class="lv-spin" style="display:inline-block;width:12px;height:12px;border-radius:50%;border:1.6px solid rgba(253,238,221,.4);border-top-color:#fdeedd;animation:tm-aa-spin .8s linear infinite"></span>'; ui.els.go.disabled = true; }
    _cancelTypewriter();   // 打字机若在途也立即落定
    setStatus(stopped ? '正在停下…（已撤回在途请求，没做完的改动不会落下）' : '眼下没有在跑的');
  }
  // 「生成」键的统一入口：运行中→停止，空闲→生成
  function onGoClick(event) {
    if (ui.running) { onStop(); return; }
    if (routeDeskBrief(event?.isTrusted===true))return;
    var mode = ui._emptySendMode; ui._emptySendMode = null;
    _pushPromptHistory(ui.els.req.value);
    if (mode === 'review') runReview();
    else if (mode === 'explain') runExplainUI();
    else onGenerate();
  }

  // 刀G9(CC message queue 对照) · 运行中插话：agent 跑着时在输入框回车 → 新指示排队·
  //   本轮工具结果落定后注入(agent 下一轮即见·"完成当前一步后必须处理")·不打断当前轮。
  function onSteer() {
    if (!ui.running || ui._stopping) return;
    var t = (ui.els.req.value || '').trim();
    if (!t) return;
    var okQ = false;
    try { okQ = !!(AA && typeof AA.steer === 'function' && AA.steer(t)); } catch (e) {}
    if (!okQ) { setStatus('插话未送达（运行正在收尾）· 可等本轮结束后作为追加需求发送'); return; }
    _appendUserMsg('（插话）' + t, { kind: 'steer', input: t });   // 气泡回显·retry 时按普通需求重发
    ui.els.req.value = ''; _autoGrowReq();
    setStatus('已插话 · agent 完成当前一步后会按你的新指示调整');
  }

  // “本次问策”只能收窄空白共审会话的首轮工具，不修改持久权限，也不能批准自己的计划。
  function planOnce() {
    if (ui.running || ui._sessionSwitch || ui._workbenchTask || ui._criticsArmed || ui._autoModeArmed ||
        ui.draft || ui._recovery || ui._pendingPlan || ui._pendingClarify || ui.conversation && ui.conversation.length ||
        _loadPerm().mode !== 'review' || ui.autonomy === 'auto') {
      setStatus('请先核对会话和权限；本次问策尚未发送。'); return;
    }
    onGenerate(true);
  }

  function onGenerate(once) {
    if (ui.running) return;
    if (routeDeskBrief())return;
    if (!_contextReady()) return;
    // Native Enter and host Send share onGenerate, as do old editor controls.
    if (ui._emptySendMode) {
      var mode = ui._emptySendMode; ui._emptySendMode = null;
      if (mode === 'review') { runReview(); return; }
      if (mode === 'explain') { runExplainUI(); return; }
    }
    if (ui._wsRestored && ui._workSession && ui._workSession.phase === 'interrupted' && !ui._resumeNext) {
      setStatus('上次工作已中断。请明确选择“继续未完成的部分”，或新开对话。'); return;
    }
    if (ui._wsRestored && ui._pendingClarify && ui._workSession && !_wsPermissionMatches(ui._workSession.run)) {
      setStatus('权限已变化：请恢复原权限再回复，未发送。'); return;
    }
    if (ui._recovery?.workshopBrief?.mode==='review' && ui.draft && ui._recovery.method==='runAuthoringLoop') {
      if (!_recoveryReady(ui._recovery)) {setStatus(_recoveryError().message);return;}
      ui._resumeNext=true;runReview();return;
    }
    if (ui._recovery && ui.draft && ui._recovery.method !== 'runAuthoringLoop') {
      if (!_recoveryReady(ui._recovery)) { setStatus(_recoveryError().message); return; }
      ui._resumeNext = true;
      if (ui._recovery.method === 'runOrchestrated') { runOrchestratedUI(); return; }
      if (ui._recovery.method === 'runWithCritics') { runWithCriticsUI(); return; }
    }
    if (ui._criticsArmed) { _disarmCriticsVisual(); runWithCriticsUI(); return; }   // 刀3 · 已武装会审 → 改走三堂会审
    var request = (ui.els.req.value || '').trim();
    if (!request) { setStatus('请先输入需求'); return; }
    if (!AA || typeof AA.runAuthoringLoop !== 'function') { setStatus('agent 核心未加载'); return; }
    if (_attState().pending) { setStatus('附件仍在读取，请等待读取完成后再发送'); return; }
    var _autoSelection = null;
    if (ui._autoModeArmed && typeof AA.selectWorkMode === 'function') {
      _autoSelection = AA.selectWorkMode(request, ui.adapter && ui.adapter.getScenario ? ui.adapter.getScenario() : null, { permissionMode: _loadPerm().mode });
      _disarmAutoVisual();
      if (_autoSelection.mode === 'orchestrate') { setStatus('自动选择 → 分解编排：' + _autoSelection.reason); runOrchestratedUI(); return; }
      if (_autoSelection.mode === 'critics') { setStatus('自动选择 → 三堂会审：' + _autoSelection.reason); runWithCriticsUI(); return; }
    }
    if (ui._pendingClarify && ui.planMode && ui._recovery && !ui._recovery.planOnly) {
      setStatus('当前是只读问策；请切到共审后再回复，草稿保留。'); return;
    }
    var planOnly = once === true || !!ui.planMode || !!(ui._recovery && ui._recovery.planOnly) || !!(_autoSelection && _autoSelection.mode === 'plan');   // 权限问策或手动自动选模判为计划
    // 真·连续会话：只要对话线程还在就续接（哪怕上一轮已应用·draft 已清）。计划模式总从当前剧本起新计划。
    //   ——治「每发一条指令都是新对话」：之前续接还要求 ui.draft，应用后 draft 没了就被迫重置；现在线程贯穿整个会话。
    var resuming = !!(ui._recovery && ui._recovery.method === 'runAuthoringLoop' && ui.draft);
    if (resuming && !_recoveryReady(ui._recovery)) { setStatus(_recoveryError().message); return; }
    if (ui._pendingClarify) ui._pendingClarify = false;
    var continuing = resuming || (!planOnly && !!(ui.conversation && ui.conversation.length && !ui._pendingPlan));
    ui._resumeNext = false;
    var _attTxt = _attachPrefix();   // S2 · 文本附件内联为参考上下文
    var _imgs = _takeImages();       // S2 · 图片走视觉通道
    var _textAttachments = _takeTextAttachments(); // 大文件正文由 readAttachment 分段读取
    var _attN = (_imgs ? _imgs.length : 0) + _attState().files.length;
    resetResults(continuing);   // UI·B · 会话流：续接保留线程+消息流、新对话清空
    var _ub = _appendUserMsg(request + (_attN ? '（附 ' + _attN + ' 件）' : ''), { input: request });    // 回显用户消息气泡
    _stampUserMsg(_ub, 'generate');
    if (_ub && !continuing) { _ub._convBefore = null; _ub._draftDiff = null; }   // 这句开的是新话头
    if (!/^继续完成上面尚未完成的改动/.test(request)) ui._lastRequest = request;   // 记进改动账的标题（自动续做那句不算）
    ui.els.req.value = ''; _autoGrowReq();   // 发出去就清空输入框（运行中再打字就是插话）
    setRunning(true);
    var _autoPrefix = _autoSelection ? ('自动选择 → ' + _autoSelection.label + '（' + _autoSelection.reason + '）· ') : '';
    setStatus(_autoPrefix + (planOnly ? '正在规划…（agent 先只读、出计划）' : '正在生成…（agent 多轮编辑+自校验，可能需要数十秒）'));
    if (!continuing) { _startDraft(); if (!planOnly) ui.conversation = null; }
    else if (!ui.draft) { ui._wsRestored = false; _startDraft(); }   // 续接但上轮已应用 → 从当前(已更新)剧本新建 draft，对话线程保留

    var _rtd = ((resuming || (!_wsTaskCards() && continuing)) && ui._restoredTodos && ui._restoredTodos.length) ? ui._restoredTodos : null;   // 刀H3 · 恢复的任务表一次性回灌
    ui._restoredTodos = null;
    ui._planAttachments = planOnly ? _textAttachments.slice() : null;
    _clearAttach();   // S2 · 附件随本轮发出·签行清空
    _runOwned('runAuthoringLoop', ui.draft, request + _attTxt, {
      conventions: _convForRun(),   /* S9 · 两层约定注入(全局+本剧本) */
      planOnly: planOnly,
      images: _imgs,
      attachments: _textAttachments,
      initialTodos: _rtd,
      priorConversation: continuing ? ui.conversation : null,
      memory: continuing ? '' : _buildMemory(),             // 跨会话记忆：新对话才注入历史；续接已在线程里
      runHistory: continuing ? '' : _runHistoryBrief(),     // 刀③D2 · 运行教训回喂（新对话首轮）
      microPlanConfirm: _microPlanOn(),                     // 刀③D1 · 歧义先对齐微计划（默认开·＋菜单可关）
      editorContext: _editorContext(),
      allowedCollections: ui.allowedCollections || null,   // 方向F · 范围沙箱
      allowDestructive: ui.allowDestructive !== false,      // 方向F · 危险操作开关
      exemplars: _exemplars(),                              // 方向J · 从剧本已有实体学丰满度（治空内容）（开关式）
      onStep: function(step) { appendLog(step); _stepStatus(step); },
      onText: function(text, iter) { appendText(text, iter); }
    }).then(function(res) {
      setRunning(false);
      ui.conversation = res.conversation;   // 维度1 · 存住线程
      _saveSession(res, request, res.remonstrance ? '进谏' : (res.clarification ? '澄清' : (res.plan ? '计划' : '编辑')));   // S5 · 落盘到当前会话(跨刷新/跨剧本可切回)
      _captureSideEffects(res, continuing);   // saveMemory/saveSkill 先暂存，随草稿一起批准/放弃
      // Only continue a round limit after new verified writes. Repeating an
      // unchanged over-budget context cannot restore space and spends requests.
      if (!planOnly && !res.finished && res.stopReason === 'maxIterations' && res.progress && res.progress.changedWrites > 0 && (ui._autoCont || 0) < 3) {
        ui._autoCont = (ui._autoCont || 0) + 1;
        setStatus('这一轮的轮数用完了，本轮已有实际改动，接着做（第 ' + ui._autoCont + '/3 次）…');
        ui.els.req.value = '继续完成上面尚未完成的改动，全部完成后再调用 finish，不要重复已做的。';
        var nextOwner = ui._draftOwner, nextConversation = ui.conversation;
        setTimeout(function() { if (_ownerCurrent(nextOwner) && ui.conversation === nextConversation) onGenerate(); }, 60);
        return;
      }
      ui._autoCont = 0;
      _logRun(res.remonstrance ? '进谏' : (res.clarification ? '澄清' : (res.plan ? '计划' : '编辑')), request, res);   // 方向M · 记一条历史
      ui.els.req.value = ''; _autoGrowReq();
      var stopMap = { finish: '完成', maxIterations: '达迭代上限', tokenBudget: '达 token 上限', outputLimit: '达单次输出上限', finishBlocked: '校验未过·已停', noToolCalls: 'agent 未再操作', aborted: '已停止', planned: '已出计划', needsClarification: '需澄清', needsConfirmation: '需定夺' };
      if (res.clarification) {              // 方向K · 交互式澄清：气泡 + 输入框作答续接（聊天化·无独立按钮）
        ui._pendingPlan = false; ui._pendingClarify = true;
        renderClarify(res.clarification.questions, res.clarification.choices);
        setStatus(res.clarification.choices && res.clarification.choices.length ?
          '等待回复 · 仍是草稿，尚未写入' : '回复后继续这次委托。');
      } else if (res.remonstrance) {        // 刀1 · 国师进谏：气泡 + 输入框回应续接（聊天化·无独立按钮）
        ui._pendingPlan = false; ui._pendingClarify = true;
        renderRemonstrance(res.remonstrance);
        setStatus('国师有异议：采纳、坚持（说说理由）或换个要求，发出去就接着干');
      } else if (res.plan) {                // 计划模式：展示计划 + 批准/重规划（进对话流回应卡）
        _beginReplyCard('plan');
        renderPlan(res.plan);
        ui.els.actions.style.display = '';
        ui.els.apply.className = 'reply-apply plan-approve';
        ui.els.apply.textContent = '批准并执行';
        ui.els.discard.textContent = '不要这个计划';
        ui._pendingPlan = true;
        setStatus('计划出来了：批准就照着做；想改就直接说哪里不对');
      } else if (planOnly) {
        ui._pendingPlan = false;
        ui.els.actions.style.display = 'none';
        setStatus('问策停下了（' + (stopMap[res.stopReason] || res.stopReason) + '），没出可批的计划，剧本没动');
      } else {                              // 普通：改动折子 + 应用（进对话流回应卡）
        if (!res.finished) { _renderIncomplete(res, 'generate', request); return; }
        _beginReplyCard();
        ui._pendingPlan = false;
        renderSummary(res.summary, res.notes, res.suggestedConventions, true);   // UI·P · 流式
        var diffs = _draftDiff();
        renderDiff(diffs, res.uncertainties);   // 置信度标注：高亮没把握的改动
        var _vdGen = (diffs.length || (ui._pendingSideEffects || []).length) ? _finishReplyActions(res.finalValidation, diffs) : renderValidation(res.finalValidation);
        if (!diffs.length) { ui.els.diffSec.style.display = 'none'; ui.els.diff.style.display = 'none'; if (_vdGen.ok) ui.els.val.style.display = 'none'; }
        setStatus(_doneStatus(res, res.completion && res.completion.status === 'unchanged' ? '看过了' : '完成了'));
        // 放行：做完且没带来新问题就自动应用（无需点）
        _autoApplyFinished(res, _vdGen);
      }
    }).catch(function(err) { renderError('generate', request, err); });   // UI·AC · 错误卡+重试（重试走 onGenerate·仍按当前 planMode）
  }

  // UI·X · 逐条接受/拒绝：永远从实时剧本起只落接受 hunk；全接受也不能整份旧草稿覆盖用户并行编辑。
  function _applyScenario() {
    if (!_ownerCurrent(ui._draftOwner)) throw _ownerError();
    var diffs = ui._lastDiffs || [], rej = ui._diffRejected || new Set();
    if (AA && typeof AA.applySelectedDiffs === 'function') {
      var brief=_wsRailHost()&&ui._workSession?.run?.workshopBrief;
      return AA.applySelectedDiffs(ui.adapter.getScenario(),ui.draft,diffs,function(d){return !rej.has(d.__idx);},
        {reviewedReferences:!!brief,reviewedManuscript:brief?.manuscriptPath!=null?brief:null});
    }
    throw new Error('缺少安全的逐项应用器，已拒绝覆盖当前剧本');
  }

  // 选择性应用会破坏原草稿内部一致性，因此按“相对实时剧本新增的问题”重新跑结构+运行时契约。
  function _validateSelectedScenario(live, candidate) {
    var groups = ['admin-population', 'faction-refs', 'region-coverage', 'timeline-compliance', 'char-completeness', 'relation-consistency', 'runtime-chars', 'runtime-office', 'runtime-boot'];
    var added = [];
    groups.forEach(function(group) {
      var before = AA.validateDraft(live, group), after = AA.validateDraft(candidate, group);
      var known = {};
      (before.violations || []).forEach(function(v) { known[v] = 1; });
      (after.violations || []).forEach(function(v) { if (!known[v]) added.push(v); });
    });
    if (typeof AA.validateRosterSelection === 'function') {
      var roster = AA.validateRosterSelection(live, candidate, ui.draft, ui._completion && ui._completion.openingDecision);
      (roster.violations || []).forEach(function(v) { added.push('[roster-refs] ' + v); });
    }
    if (AA.preflight) {
      var beforePf = AA.preflight(live), afterPf = AA.preflight(candidate), knownBlockers = {};
      (beforePf.blockers || []).forEach(function(v) { knownBlockers[v] = 1; });
      (afterPf.blockers || []).forEach(function(v) { if (!knownBlockers[v]) added.push(v); });
    }
    return { ok: added.length === 0, violations: added, results: {}, stats: { checked: groups.length, failed: added.length ? 1 : 0 } };
  }

  function _commitPendingSideEffects() {
    var effects = ui._pendingSideEffects || [];
    if (!effects.length) return 0;
    if (!AA || typeof AA.commitSideEffects !== 'function') throw new Error('缺少记忆/技能提交器，未确认保存');
    var result = AA.commitSideEffects(effects);
    if (!result || result.ok !== true) throw new Error((result && result.error) || '记忆/技能提交未确认');
    return effects.length;
  }
  async function onApply() {
    if (ui.running || !_contextReady()) return;
    if (ui._wsRestored && ui._wsExpected && !ui._pendingPlan && (!_wsPermissionMatches(ui._workSession && ui._workSession.run, true) ||
      ui._workSession.phase !== 'review')) { setStatus('已保存的工作不是当前权限下可应用的审阅草稿。'); return; }
    if (ui._goal && (ui._goal.phase!=='review' || _loadPerm().mode!=='review' || ui.autonomy==='auto')) {
      setStatus('目标尚未交付，或已离开共审模式。没有写入。');return;
    }
    var unfinished = !!(!ui._pendingClarify && !ui._pendingPlan && ui._completion && !/^(completed|unchanged|planned)$/.test(ui._completion.status));
    if (unfinished && !ui._partialApplyConfirmed) {
      ui._partialApplyConfirmed = true;
      ui.els.apply.textContent = '再点一下：确认应用部分结果';
      setStatus('任务还没完成。再点一下就只应用眼下采纳的这几处，没完成的另说'); return;
    }
    if (ui._pendingClarify) {   // 方向K · 提交澄清回答 → 续接 onGenerate（输入框里是玩家的回答）
      if (!(ui.els.req.value || '').trim()) { setStatus('请先在输入框回答问题'); return; }
      ui._pendingClarify = false;
      onGenerate();   // ui.draft + ui.conversation 仍在 → 作为续接运行，把回答当追加需求
      return;
    }
    if (ui._pendingPlan) { _wsEvent('decision', { label: '已批准计划', data: '按计划起草，尚未写入案卷' }); ui._pendingPlan = false; executePlan(); return; }   // 计划模式：批准 → 执行
    if (!ui.draft) {
      try { console.warn('[国师 onApply] 无待应用 draft · pendingClarify=' + !!ui._pendingClarify + ' pendingPlan=' + !!ui._pendingPlan + ' lastDiffs=' + ((ui._lastDiffs || []).length) + ' reply=' + !!ui._reply); } catch (e) {}
      setStatus('应用未生效：当前没有待应用的草稿（本轮可能没产出改动，或草稿已被清空）· 可重发需求');
      return;
    }
    var appId = null, archive = ui._workSession, writeConfirmed = false, touchedExternal = false;
    async function startApplication() {
      if (!archive) return null;
      var scoped=!!(archive.run?.workshopBrief&&AA.getReviewedApplyRoots?.(_finalSc,ui.adapter.getScenario()));
      var source=scoped?AA.captureReviewedApplySource(ui.adapter.getScenario()):JSON.stringify(ui.adapter.getScenario()),
        app=global.TM_SCENARIO_EDITOR_RESET_APP;
      var draft = ui.draft, owner = ui._draftOwner, selected = JSON.stringify(Array.from(ui._diffRejected || []).sort());
      appId = _WS.newId();
      archive.application = { id: appId, sideEffects: !!(ui._pendingSideEffects || []).length,
        map: !!(_finalSc && _finalSc.authoringWorkbench), priorPhase: archive.phase };
      archive.phase = 'applying';
      _wsTaskPhase('applying','已明确确认，正在核验并保存所选改动。',true,archive);
      setRunning(true);
      try {
        if (app && ui.adapter.id === 'scenario-editor-reset' && typeof app.verifyAuthoringSessionHead === 'function') {
          if (typeof app.ensureAuthoringSessionBase === 'function' && !await app.ensureAuthoringSessionBase()) throw _ownerError();
          if (!await app.verifyAuthoringSessionHead()) throw _ownerError();
        }
        if (ui._stopping) throw new Error('已停止。尚未应用改动。');
        await _wsBoundary(archive, 'decision', { label: '请求应用到案卷', data: { receipt: appId, rejected: Array.from(ui._diffRejected || []) } }, false);
        if (ui._stopping) throw new Error('已停止。尚未应用改动。');
      } finally { setRunning(false); }
      if (!_contextReady() || !_ownerCurrent(owner) || draft !== ui.draft || !(scoped?AA.isReviewedApplySourceCurrent(source,ui.adapter.getScenario()):source===JSON.stringify(ui.adapter.getScenario())) ||
        selected !== JSON.stringify(Array.from(ui._diffRejected || []).sort()) || !_wsPermissionMatches(archive.run, true) && ui._wsRestored) throw _ownerError();
      return { authoringApplicationId: appId };
    }
    function applied(detail) {
      if (!archive) return;
      archive.phase = 'applied'; archive.checkpoint = null;
      var scope = _wsScope();
      if (_wsRailHost() && scope.key===archive.meta.fileKey && scope.durable) archive.scope=scope;
      _wsTaskPhase('applied','所选改动已确认写入；未选项不写入。',true,archive);
      _wsEvent('decision', { label: '已应用／已提交', data: detail }, archive);
      _wsSchedule(archive);
    }
    try {
      var diffs = ui._lastDiffs || [], rej = ui._diffRejected || new Set();
      if (!diffs.length) {
        if (!(ui._pendingSideEffects || []).length) { setStatus('本轮没有可应用的改动'); return; }
        if (archive) await startApplication();
        touchedExternal = true;
        var onlyEffects = _commitPendingSideEffects(); writeConfirmed = true;
        applied({ changes: 0, memoryAndSkills: onlyEffects });
        markLastApplied();
        setStatus('已提交 ' + onlyEffects + ' 条记忆/技能，未改动剧本' + (unfinished ? '（任务仍有未完成项）' : ''));
        if (ui._reply) { ui._reply.classList.add('applied'); var effectTag = ui._reply.querySelector('.reply-tag'); if (effectTag) effectTag.textContent = '✓ 记忆/技能已提交' + (unfinished ? '（任务未完成）' : ''); }
        _freezeLastReply(); _clearDraft(); return;
      }
      if (diffs.length && rej.size >= diffs.length) { setStatus('已拒绝全部改动，未应用'); return; }
      var _liveBefore = ui.adapter.getScenario();
      var _finalSc = _applyScenario();
      if (ui._goal) {
        var missingGoals=global.TM.ScrollGoal.check(_finalSc,ui._goal.spec,ui._goal.decision).filter(function(c){return !c.ok;});
        if (missingGoals.length) {
          var confirmKey=JSON.stringify(Array.from(rej).sort());
          if (ui._goal.partial!==confirmKey) {
            ui._goal.partial=confirmKey;ui._goal.warning=missingGoals.map(function(c){return c.label;}).join('；');
            setStatus('未达到全部目标。再次应用只写入已选项。');return;
          }
          unfinished=true;
        }
      }
      // 应用的是作者实际看见并采纳的差异。元素输入由拟稿工具在审稿前解析。
      // 不在这里修整卷容器：旧卷的 timeline 可合法分为 past / future，
      // 同根未采纳的条目也必须原样留下。只重新验证，不改写候选。
      var _selectedValidation = _validateSelectedScenario(_liveBefore, _finalSc);
      if (!_selectedValidation.ok) {
        renderValidation(_selectedValidation);
        ui.els.apply.className = 'warn';
        setStatus('选择后的剧本新增 ' + _selectedValidation.violations.length + ' 项一致性问题，已拒绝应用；请调整接受项');
        return;
      }
      var application = archive ? await startApplication() : null;
      _pushCheckpoint('应用前 '+_ckptTime(),!!(archive?.run?.workshopBrief&&AA.getReviewedApplyRoots?.(_finalSc,_liveBefore)));   // 通过冲突与选择后校验后才建检查点
      var _workbench=global.TM&&global.TM.AuthoringExtensions&&global.TM.AuthoringExtensions.getWorkbench();
      if(_finalSc.authoringWorkbench&&_workbench){
        if(rej.size||(ui._pendingSideEffects||[]).length)throw new Error('地图、归属、引用属于同一操作包，不能部分应用或混合记忆写入；请整包审阅');
        setRunning(true);setStatus('正在校验并原子提交地图操作包…');
        try { touchedExternal = true; await _workbench.commitDraft(_finalSc,ui._draftOwner,application); }
        finally { setRunning(false); }
      } else {
        touchedExternal = true;
        var committed = _commitCurrent(_finalSc, ui._draftOwner, application);
        if (application && committed.durable) {
          setRunning(true);setStatus('正在保存采纳的改动…请等写入回执。');
          try {
            if (!await committed.durable) throw new Error('编辑器已收到改动，但本地未确认持久化。没有自动重试，请检查当前案卷。');
          } finally { setRunning(false); }
        }
      }   // 逐项冲突合并后仍须由同一案卷确认提交。
      var _fxN;
      try { _fxN = _commitPendingSideEffects(); }
      catch (effectError) {
        try { _commitCurrent(_liveBefore, ui._draftOwner); }
        catch (rollbackError) { throw new Error('记忆/技能提交失败；剧本回滚未确认，请检查当前案卷：' + (rollbackError && rollbackError.message || rollbackError)); }
        throw new Error('剧本附带的记忆/技能提交失败，已回滚剧本：' + (effectError && effectError.message || effectError));
      }
      writeConfirmed = true;
      ui._pendingSideEffects = [];
      applied({ changes: diffs.length - rej.size, rejected: diffs.filter(function (d) { return rej.has(d.__idx); }).map(function (d) { return d.path; }), memoryAndSkills: _fxN });
      var partial = rej.size > 0;
      var excluded = partial ? diffs.filter(function(d) { return rej.has(d.__idx); })
        .slice(0, 6).map(function(d) { return d.path; }).join('、') : '';
      markLastApplied(excluded);
      try {   // N4 · 通知编辑器：在折子里高亮国师刚改的字段 + 精确跳到首处改动
        var _touched = {}, _rejN = ui._diffRejected || new Set(), _firstPath = null;
        (ui._lastDiffs || []).forEach(function (d) { if (_rejN.has(d.__idx)) return; var top = String(d.path || '').split(/[.[]/)[0]; if (top) _touched[top] = 1; if (!_firstPath && d.path) _firstPath = d.path; });
        var _app = global.TM_SCENARIO_EDITOR_RESET_APP;
        if (_app && typeof _app.markAgentTouched === 'function') _app.markAgentTouched(Object.keys(_touched));
        if (_firstPath && _app && typeof _app.revealPath === 'function') _app.revealPath(_firstPath);
      } catch (e) {}
      var _accN = diffs.length - rej.size;
      if (partial) _noteState('上次只采纳了 ' + _accN + ' 处。以下候选未写入，不要重做或按它们推断现状：' +
        excluded);
      setStatus('已应用到剧本：' + _accN + ' 处' + (partial ? '（没要的 ' + rej.size + ' 处留在外面）' : '') + (unfinished ? '，任务仍有未完成项' : '') + (_fxN ? '，另存了 ' + _fxN + ' 条记忆/技能' : ''));
      if (ui._reply) {
        ui._reply.classList.add('applied');
        var _atag = ui._reply.querySelector('.reply-tag');
        if (_atag) {
          _atag.innerHTML = _icon('check', 13) + '<span>已应用 ' + _accN + ' 处' + (unfinished ? '（任务未完成）' : '') + (partial ? '，没要 ' + rej.size + ' 处' : '') + '</span>';
          if (typeof ui._onApplied === 'function') { try { ui._onApplied(ui._reply, _atag, { diffs: (ui._lastDiffs || []).filter(function (d) { return !rej.has(d.__idx); }), before: _liveBefore, after: _finalSc, request: ui._lastRequest || '', summary: ui._lastSummary || '' }); } catch (eA) {} }
        }
      }
      _freezeLastReply();   // 聊天化：应用后冻结当前卡（按钮隐藏·成历史只读）
      _clearDraft();
      // 真·连续会话：应用后【保留】对话线程，下条指令在同一会话里续接（draft 已清·续接时从当前剧本新建）。
      //   想另起新对话用「＋ 新对话」或「放弃」。线程上限交 runAuthoringLoop 的 token 预算自然收口。
    } catch (e) {
      if (archive && appId && !writeConfirmed && !touchedExternal) {
        archive.phase = 'review'; archive.application = null;
        _wsTaskPhase('review','这次没有写入，请看具体回执。',true,archive);
        _wsEvent('decision', { label: '未应用', data: e && e.message || String(e) }, archive); _wsSchedule(archive);
      } else if (appId && !writeConfirmed) {
        _wsTaskPhase('interrupted','应用结果尚未核实，请查看案卷与原回执。',false,archive);
      }
      if (e && e.code === 'edit-conflict') {
        var paths = (e.conflicts || []).slice(0, 3).map(function(c) { return __aaU._friendlyPath ? __aaU._friendlyPath(c.path) : c.path; }).join('、');
        setStatus('和你的手工改动冲突：国师干活期间这几处被改过，一处都没应用' + (paths ? '：' + paths : '') + '。可以让国师按现在的剧本重做');
      } else setStatus('没应用成：' + (e && e.message || e));
    }
  }

  function onDiscard() {
    if (ui.running) return;
    if (ui._workSession) {
      ui._workSession.phase = 'discarded'; ui._workSession.checkpoint = null; ui._workSession.context = null;
      _wsTaskPhase('discarded','本轮拟稿已被放弃，没有写入。',true);
      _wsEvent('decision', { label: '已放弃本轮草稿', data: '未应用' });
    }
    ui._wsExpected = null;
    _clearDraft();
    ui._attachmentCarry = null;
    ui._conversationOwner = null;
    ui.conversation = null;   // 维度1 · 放弃后结束会话
    _resetComposerTelemetry();
    ui._pendingPlan = false;
    ui._pendingClarify = false;
    if (ui._reply) { ui._reply.classList.add('discarded'); var _dtag = ui._reply.querySelector('.reply-tag'); if (_dtag) _dtag.textContent = '这一轮的改动放弃了'; }
    _freezeLastReply();   // 放弃后冻结当前卡（留在流里·只读）
    _refreshPending();
    setStatus('放弃了。接着说会开一段新的话头');
    _syncEmpty();   // UI·AD · 回到干净状态则重现欢迎态
  }
  // 真·连续会话：另起新对话（清空当前线程+消息流；上一会话已存入历史·下次新对话会注入记忆延续）。
  function requestNewConversation() {
    if (ui.els && ui.els.panel.hasAttribute('data-r13-archive') && _wsRailHost()) return _wsRailAction('new');
    return newConversation();
  }
  function newConversation(confirmedToken) {
    if (ui.running) { setStatus('国师还在忙，先停下再开新对话'); return; }
    if (ui._sessionSwitch && ui._sessionSwitch!==confirmedToken) { setStatus('正在切换案卷，等它载完'); return; }
    ui._workbenchTask=null;ui._workbenchCheckpoint=null;ui._budgetedRun=false;
    _wsUnbind(!confirmedToken);
    if (confirmedToken) {
      ui._wsAutoScope=_wsScope().key;
      ui._lastDiffs=[];ui._diffRejected=new Set();ui._prevDiffPaths=null;ui._applyValid=null;
      ui._lastRequest='';ui._lastSummary='';ui._stateNotes=[];ui._mentions=[];_renderMentionChips();
      ui._ctx=null;ui._contextSource=null;_refreshCtxChip();
    }
    if (_WS && ui.els && ui.els.req) { ui.els.req.value = ''; _autoGrowReq(); _clearAttach(); }
    _clearDraft(); ui.conversation = null; ui._pendingPlan = false; ui._pendingClarify = false;
    ui._attachmentCarry = null;
    ui._conversationOwner = null;
    ui._restoredTodos = null; ui._sessId = null; _resetComposerTelemetry(); _sessPtrSet(_fileKey(), null);   // S5 · 新对话=新会话·旧会话留侧栏可切回·指针置空(开面板不再拉回)
    if (ui._criticsArmed) _disarmCriticsVisual();   // 刀3 · 新对话清掉未用的会审武装
    if (ui._autoModeArmed) _disarmAutoVisual();
    resetResults(false);
    _syncEmpty();
    _refreshPending();
    setStatus('新对话。上一段留在会话侧栏里，随时能切回');
  }

  // 方向G · 检查点栈：把"应用前快照"升级为可命名、多级回溯的检查点（session 内存态·不持久，避免大剧本撑爆 localStorage）。
  function _ckptTime() { try { var d = new Date(); function p(n) { return (n < 10 ? '0' : '') + n; } return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); } catch (e) { return ''; } }
  function _pushCheckpoint(label,scoped) {
    if (!ui.adapter || typeof ui.adapter.getScenario !== 'function') return null;
    var copy=scoped&&AA.makeReviewedReferenceDraft||AA.makeDraft;
    var cp={id:++ui._ckptSeq,label:label||'检查点',when:_ckptTime(),owner:_captureOwner(),snapshot:copy(ui.adapter.getScenario())};
    ui._checkpoints.push(cp);
    if (ui._checkpoints.length > MAX_CKPT) ui._checkpoints.shift();   // 淘汰最旧
    if (typeof ui._onCheckpointsChange === 'function') { try { ui._onCheckpointsChange(); } catch (e) {} }
    return cp;
  }
  // 撤销 = 弹出并恢复最近的检查点（回到上次应用/回退前）
  function undoLastApply() {
    if (ui.running) { setStatus('运行中，请先停止再撤销'); return false; }
    if (!ui._checkpoints.length) { setStatus('无可撤销的检查点'); return false; }
    try {
      var cp = ui._checkpoints[ui._checkpoints.length - 1];
      _commitCurrent(cp.snapshot, cp.owner);
      ui._checkpoints.pop();
      _clearDraft(); ui.conversation = null; ui._sessId = null; _resetComposerTelemetry(); _sessPtrSet(_fileKey(), null);   // S5 · 剧本已回退·脱离当前会话(旧会话留档不删)
      ui._conversationOwner = null;
      if (typeof ui._onCheckpointsChange === 'function') { try { ui._onCheckpointsChange(); } catch (e) {} }
      setStatus('已撤销，回到「' + cp.label + '」(' + cp.when + ') ↩');
      return true;
    } catch (e) { setStatus('撤销失败：' + (e && e.message || e)); return false; }
  }
  // 手动存检查点（命名存档点）
  function manualCheckpoint(label) {
    var cp = _pushCheckpoint(label || ('手动存档 ' + _ckptTime()));
    if (cp) setStatus('已存检查点「' + cp.label + '」(' + cp.when + ')');
    return cp;
  }
  // 回到指定检查点（先把当前状态存一个"回退前"·使回退本身可再撤销）
  function restoreCheckpoint(id) {
    if (ui.running) { setStatus('运行中，请先停止再回退'); return false; }
    var cp = null;
    for (var i = 0; i < ui._checkpoints.length; i++) { if (ui._checkpoints[i].id === id) { cp = ui._checkpoints[i]; break; } }
    if (!cp) { setStatus('找不到该检查点'); return false; }
    try {
      if (!_ownerCurrent(cp.owner)) throw _ownerError();
      _pushCheckpoint('回退前 ' + _ckptTime());
      _commitCurrent(AA.makeDraft(cp.snapshot), cp.owner);
      _clearDraft(); ui.conversation = null; ui._sessId = null; _resetComposerTelemetry(); _sessPtrSet(_fileKey(), null);   // S5 · 同上·回退后脱离会话(留档)
      ui._conversationOwner = null;
      setStatus('已回到检查点「' + cp.label + '」(' + cp.when + ')');
      return true;
    } catch (e) { setStatus('回退失败：' + (e && e.message || e)); return false; }
  }
  // 列出检查点元数据（新→旧·供 UI 渲染）
  function listCheckpoints() {
    return ui._checkpoints.slice().reverse().map(function(c) { return { id: c.id, label: c.label, when: c.when }; });
  }

  function mountLauncher() {
    if (document.getElementById('tm-aa-fab')) return;
    var fab = document.createElement('button');
    fab.id = 'tm-aa-fab';
    fab.innerHTML = '<span class="fab-seal">师</span>国师';
    fab.addEventListener('click', function() {
      var p = ensurePanel();
      p.classList.toggle('open');
      if (p.classList.contains('open')) { _syncEmpty(); _reflectWorldKind(); _maybeRestoreThread(); _autoWinMode(); }   // UI·AD · 开面板时按需显欢迎态 + 反映当前世界类型；刀H3 · 同剧本自动恢复上次线程
    });
    document.body.appendChild(fab);
  }

  function init() {
    if (!AA || typeof AA.detectAdapter !== 'function') {
      console.warn('[authoring-ui] TM.AuthoringAgent 未加载，跳过');
      return;
    }
    var adapter = AA.detectAdapter(global);
    if (!adapter) return; // 非剧本编辑器页面
    ui.adapter = adapter;
    if (_WS) {
      _wsList();
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'hidden') _wsFlush(ui._workSession);
        else _wsList();
      });
    }
    injectStyles();
    _ensureCodeCopy();   // UI·AA · 代码块复制键委托
    _ensureEntityNav();   // UI·AH · 行内实体引用跳转委托
    mountLauncher();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 暴露给测试/调试
  global.TM_AuthoringAgentUI = { init: init, _ui: ui, _commitUserWrite: _commitUserWrite, undo: undoLastApply, stop: onStop, review: runReview, orchestrate: runOrchestratedUI, preflight: runPreflightUI, qa: runQaUI, explain: runExplainUI, autoMode: _armAutoMode, checkpoint: manualCheckpoint, checkpoints: listCheckpoints, restore: restoreCheckpoint, history: listHistory, clearHistory: clearHistory, changelog: buildChangelog, runChangelog: runChangelogUI, macros: listMacros, saveMacro: saveMacro, deleteMacro: deleteMacro, applyMacro: applyMacro, exportBundle: exportBundle, importBundle: importBundle, detectModels: _detectModels, saveApiCfg: _saveApiCfg, permMode: function (m) { if (m && _PM_LABEL[m]) { var p = _loadPerm(); p.mode = m; _applyPerm(p); } return _loadPerm().mode; }, attachIngest: _ingestFiles, showMemories: showMemoriesUI, showSkills: showSkillsUI, showPacks: showPacksUI, showUsage: showUsageUI,
    listSessions: listSessions, switchSession: switchSession, deleteSession: deleteSession, renameSession: renameSession, forkSession: forkSession, rememberConvention: rememberConvention,
    // 宿主接口（2026-10-15）：工坊各处的「问国师」「AI 生成」按钮走这里，不再直接改 ui.els
    getComposerTelemetry: getComposerTelemetry, getWorkSessionStatus: getWorkSessionStatus, documentChanged: _wsDocumentChanged,
    beginGoal: beginGoal, controlGoal: controlGoal, ask: askGuoshi, stageEditorBrief: stageEditorBrief, planOnce: planOnce, open: _openPanel, sheet: function (kind) { _openPanel(); _toggleSheet(kind, true); }, palette: _openCmdPalette,
    newConversation: newConversation, requestNewConversation: requestNewConversation, closeSessionDrawer: _railClose };
})(typeof window !== 'undefined' ? window : this);
