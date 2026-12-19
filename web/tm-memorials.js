// @ts-check
/// <reference path="types.d.ts" />
// ============================================================
// tm-memorials.js — 奏疏系统 (R124 从 tm-world.js L1564-6549 拆出)
// 姊妹: tm-world.js (AI 上下文) + tm-office-panel.js (官制+编年)
// 包含: generateMemorials/genMemorialsAI/renderMemorials/_approveMemorial/
//       _rejectMemorial/_annotateMemorial/_referMemorial/_courtDebateMemorial 等
// ============================================================


// ⚠️⚠️⚠️ 警告：本函数被 tm-save-lifecycle.js (line 1009) generateMemorials=function... 覆盖
//   要修改本函数行为·请去 tm-save-lifecycle.js 改·此处仅占位·实际运行版在 save-lifecycle
// ⚠️⚠️⚠️ 警告：本函数被 tm-save-lifecycle.js (line 1009) generateMemorials=function... 覆盖
//   要修改本函数行为·请去 tm-save-lifecycle.js 改·此处仅占位·实际运行版在 save-lifecycle
// Both opening papers and original NPC submissions use the same structured
// classifications. A known recipient never overrides a sealed paper marker.
function _memPublicPaperClass(paper, allowLegacyNull=false) {
  if(!paper||typeof paper!=='object'||Array.isArray(paper))return false;
  const sealed = ['intelligence','情报','密折','密揭','密报','密奏'];
  if([paper.type,paper.subtype,paper.category].some(v=>typeof v==='string'&&sealed.includes(v.trim().toLowerCase())))return false;
  if(['hidden','_hidden','isHidden','private','_private','isPrivate','secret','_secret','isSecret',
      'screened','_screened','confidential','_confidential','isConfidential'].some(k=>paper[k]))return false;
  if(allowLegacyNull ? paper.public===false : paper.public!==undefined&&paper.public!==true)return false;
  return [paper.visibility,paper.access,paper.accessPolicy,paper.audience].every(v=>
    v===undefined||v==='public'||(allowLegacyNull&&v===null));
}
// These are optional corroborating identities, not alternative authority.
function _memExplicitPetitionIdsMatch(row,senderId,recipientId){
  return [row.fromId,row.senderId,row.authorId,row.presenterId,row.actorId,
    row.fromCharacterId,row.senderCharacterId,row.authorCharacterId,row.presenterCharacterId,row.actorCharacterId]
    .every(value=>value==null||value===senderId)&&
    [row.toId,row.recipientId,row.receiverId,row.targetId,row.toCharacterId,
      row.recipientCharacterId,row.receiverCharacterId,row.targetCharacterId]
      .every(value=>value==null||value===recipientId);
}
// A same-court petition cannot have a second explicit organizational scope.
function _memExplicitPetitionOrganizationMatches(row,org){
  return [row.factionId,row.organizationId,row.orgId,row.authorityFactionId,
    row.actorFactionId,row.actorOrganizationId,row.sourceFactionId,row.sourceOrganizationId,
    row.fromFactionId,row.fromOrganizationId,row.senderFactionId,row.senderOrganizationId,
    row.authorFactionId,row.authorOrganizationId,row.presenterFactionId,row.presenterOrganizationId,
    row.toFactionId,row.toOrganizationId,row.recipientFactionId,row.recipientOrganizationId,
    row.receiverFactionId,row.receiverOrganizationId,row.targetFactionId,row.targetOrganizationId]
    .every(value=>value==null||value===org.id)&&
    [row.factionName,row.organizationName,row.fromFactionName,row.senderFactionName,row.recipientFactionName,row.targetFactionName]
    .every(value=>value==null||value===''||value===org.name)&&
    [row.faction,row.organization,row.fromFaction,row.senderFaction,row.toFaction,row.recipientFaction,row.targetFaction]
    .every(value=>value==null||value===''||value===org.id||value===org.name);
}
function _memPetitionAuthorInOrganization(actor,org){
  return actor.factionId===org.id&&(!actor.faction||[org.id,org.name].includes(actor.faction))&&
    (!actor.factionName||actor.factionName===org.name);
}
function _memPlayerNameMap(){
  var names = {};
  function add(v) {
    if (v == null) return;
    var s = String(v).trim();
    if (s) names[s] = true;
  }
  try {
    if (typeof P !== 'undefined' && P && P.playerInfo) {
      add(P.playerInfo.characterName);
      add(P.playerInfo.emperorName);
      add(P.playerInfo.rulerName);
      add(P.playerInfo.name);
    }
  } catch(_) {}
  try {
    if (typeof GM !== 'undefined' && GM) {
      add(GM.playerName);
      add(GM.emperorName);
      add(GM.rulerName);
      (GM.chars || []).forEach(function(c) {
        if (c && (c.isPlayer || c.player || c.playerControlled || c.controlledBy === 'player' || c.owner === 'player' || c.side === 'player')) add(c.name);
      });
    }
  } catch(_) {}
  return names;
}

function _memIsPlayerChar(c){
  if (!c) return false;
  var name = c.name == null ? '' : String(c.name).trim();
  var key = '';
  try {
    if (typeof personKey === 'function') key = personKey(c);
  } catch(_) {}
  var playerNames = _memPlayerNameMap();
  return !!(
    c.isPlayer ||
    c.player ||
    c.playerControlled ||
    c.controlledBy === 'player' ||
    c.owner === 'player' ||
    c.side === 'player' ||
    c.id === 'player' ||
    c.key === 'player' ||
    key === 'player' ||
    (name && playerNames[name])
  );
}

function _memIsIllegalPresenterName(name){
  if (name == null) return false;
  var n = String(name).trim();
  if (!n || n === '\u6709\u53F8') return false;
  if (_memPlayerNameMap()[n]) return true;
  try {
    if (typeof findCharByName === 'function') return _memIsPlayerChar(findCharByName(n));
  } catch(_) {}
  return false;
}

// 玩家势力(君上本朝)·奏疏是臣→君·只有本朝臣子能上奏。返回 {name,id} 或 null(判不出→兜底不限)。
function _memPlayerFaction(){
  try {
    var pc = (GM.chars||[]).find(function(x){ return x && (x.isPlayer || (GM.playerCharacterId && (x.id===GM.playerCharacterId || x.name===GM.playerCharacterId))); });
    if (pc && (pc.faction || pc.factionId)) return { name: pc.faction || pc.factionName || '', id: pc.factionId || '' };
    if (typeof P !== 'undefined' && P && P.playerInfo && P.playerInfo.factionName) return { name: P.playerInfo.factionName, id: '' };
  } catch(_) {}
  return null;
}
// 该人物是否本朝(玩家势力)·容忍子势力前缀(「宋朝廷·内廷」属「宋朝廷」)·factionId 优先。
function _memSameFactionAsPlayer(c){
  var pf = _memPlayerFaction();
  if (!pf || (!pf.name && !pf.id)) return true; // 判不出玩家势力→不限(兜底·旧行为)
  if (pf.id && c.factionId) return c.factionId === pf.id;
  var cf = c.faction || c.factionName || '';
  if (!cf) return false;
  return cf === pf.name || cf.indexOf(pf.name) === 0 || (pf.name && pf.name.indexOf(cf) === 0);
}
function _memCanPresent(c){
  // 防御:死者(alive===false 或 dead===true)不得上奏·兼容只设 dead 不设 alive 的半死路径。
  // 势力根治(owner 2026-06)：奏疏=臣→君·只本朝臣子能上奏·非玩家势力(尤其敌对)首脑不该给玩家上「为你着想、损己利你」的奏疏。
  return !!(c && c.alive !== false && !c.dead && !_memIsPlayerChar(c) && _memSameFactionAsPlayer(c));
}

function _memSafePresenterName(name){
  if (name == null) return '';
  var n = String(name).trim();
  return _memIsIllegalPresenterName(n) ? '' : n;
}

function _memMarkIllegalPresenter(m, where){
  if (!m || !_memIsIllegalPresenterName(m.from)) return false;
  m._invalidPresenter = true;
  m.status = 'invalid_presenter';
  try { console.warn('[memorials] skip illegal presenter at ' + (where || 'unknown') + ':', m.from); } catch(_) {}
  return true;
}

// TM_RETENTION_GUARD: generateMemorials-origin-wrapped-not-dead.
// tm-save-lifecycle.js captures this function as _origGenMem and calls it from
// the runtime wrapper, so this original body is live even though the global name
// is overwritten later.
// Retain source-bound task reports when ordinary or AI-generated memorials refresh.
function _memMergeTaskReports(next){
 var O=typeof TM!=='undefined'&&TM.ImperialOrders;
 if(O&&O.mergeMemorials)return O.mergeMemorials(GM,next);
 var keep=(GM.memorials||[]).filter(function(m){return m&&m._taskLedgerGenerated&&!m._playerRead&&!m.read;});
 var seen=new Set();return keep.concat(next||[]).filter(function(m){var key=m&&(m._taskReportId||m.id);if(key&&seen.has(key))return false;if(key)seen.add(key);return !!m;});
}
// The no-model refresh can discard generic papers. Only an actual original
// NPC submission to this sovereign, still awaiting a verdict, is carried.
function _memPendingSubmittedNpcPetitions(){
  var seat=TM.Referee?.Pending?.playerSeat?.(GM),receipts=GM._npcActionState?.receipts;
  if(!seat?.ruler||!receipts||typeof _npcShortText!=='function')return new Set();
  var papers=GM.memorials||[],chars=GM.chars||[],ids=new Map(),sources=new Map();
  papers.forEach(function(m){
    if(!m)return;
    ids.set(m.id,(ids.get(m.id)||0)+1);
    if(m._actionId)sources.set(m._actionId,(sources.get(m._actionId)||0)+1);
  });
  return new Set(papers.filter(function(m){
    return m&&!m._commitApplied&&['pending','pending_review'].includes(m.status)&&
      m.id&&ids.get(m.id)===1&&typeof m._actionId==='string'&&sources.get(m._actionId)===1&&
      !!_memOriginalNpcPetition(m,GM.turn,seat,chars,receipts);
  }));
}
function _memOriginalNpcPetition(m,turn,seat,chars,receipts){
    if(!seat?.ruler||!receipts||typeof _npcShortText!=='function'||m._npcAutonomous!==true||
       m.reviewed!==false||m._replyLetterSent||typeof m._actionId!=='string'||!m._actionId)return null;
    var key=JSON.stringify([m._actionId,'execute']),entry=Object.hasOwn(receipts,key)&&receipts[key],r=entry?.result;
    if(!r||r.schemaVersion!==2||r.outcome!=='submitted'||r.behaviorType!=='petition'||r.phase!=='execute'||r.actionId!==m._actionId||
       r.targetId!==seat.a.id||[m.toId,m.targetId,m.recipientId].some(x=>x!=null&&x!==r.targetId)||
       !Number.isSafeInteger(r.turn)||r.turn<1||r.turn>turn||m.turn!==r.turn||m.createdTurn!==r.turn||
       !Array.isArray(r.operationRefs)||r.operationRefs.length!==1||r.operationRefs[0]?.kind!=='memorial'||r.operationRefs[0]?.id!==m.id)return null;
    var senders=chars.filter(c=>c&&c.id===r.actorId),a=senders.length===1&&senders[0];
    if(!a||a===seat.a||a.factionId!==seat.f.id||!a.name||_memIsPlayerChar(a)||
       chars.filter(c=>c&&c.name===a.name).length!==1||[r.actor,m.from,m.author,m.presenter].some(x=>x!==a.name))return null;
    var signed;
    try{signed=JSON.parse(entry.signature);}catch(_){return null;}
    if(signed?.behaviorType!=='petition'||signed.actorId!==a.id||signed.targetId!==seat.a.id)return null;
    var body=signed.content||signed.intent;
    return typeof body==='string'&&!!body.trim()&&m.content===_npcShortText(body,'',260)?{actor:a,entry:entry,signed:signed}:null;
}
var _memLegacyRequests = new WeakMap();
function _memStopLegacyGeneration(g){
  var requests=_memLegacyRequests.get(g);
  _memLegacyRequests.delete(g);
  requests?.forEach(function(request){request.abort();});
}
function _memConfiguredRefresh(g){
  return typeof TM!=='undefined' && TM.Referee?.Turn?.configuredLocalSupplements?.(g)===true;
}
function generateMemorials(keepRefereePetitions){
  // Configured trials use the player's real archive. Paint what the native
  // engine has already delivered without replacing, deduplicating or proving it.
  if(_memConfiguredRefresh(GM)){renderMemorials();return;}
  var isolatedRefresh=keepRefereePetitions===true && typeof TM!=='undefined' &&
    TM.Referee?.Rehearsal?.ownsView(GM,P)===true;
  // tokens 预算 16000·原 2-4 份奏疏利用不足·按 tokens 量力而为生成更多
  // 默认提高到 6-10 份·玩家在编辑器可通过 memorialMin/memorialMax 覆盖
  var minCount = P.conf.memorialMin || 6;
  var maxCount = P.conf.memorialMax || 10;
  var count = minCount + Math.floor(random() * (maxCount - minCount + 1));
  if(!GM.chars || GM.chars.length === 0){ GM.memorials = _memMergeTaskReports([]); renderMemorials(); return; }
  // 开局首回合：保留剧本预置奏疏(_sid 标记)·不被生成/AI 覆盖（修「开局空占位奏疏」bug：
  //   绍宋等剧本由 tm-patches 在 doActualStart 把 sc.memorials 真内容载入 GM.memorials，
  //   随后本函数被调用会把它们冲掉，故首回合若已有剧本预置奏疏则原样保留）
  if((GM.turn||1) <= 1){
    var _scMems = (GM.memorials||[]).filter(function(m){ return m && m._sid; });
    if(_scMems.length){ GM.memorials = _memMergeTaskReports(_scMems); renderMemorials(); return; }
  }
  if(!isolatedRefresh && P.ai.key){ genMemorialsAI(count); return; }
  // 无AI：不再凭空生成空占位奏疏（原「<官>奏报：臣以为当务之急…」无实义·只会塞满空奏疏）。
  //   保留剧本预置(若有)·否则留空——等玩家配置 AI 或由剧本作者预置开局奏疏。
  var carry=isolatedRefresh?_memPendingSubmittedNpcPetitions():null;
  GM.memorials = _memMergeTaskReports((GM.memorials||[]).filter(function(m){ return m && (m._sid||carry?.has(m)); }));
  renderMemorials();
}

async function genMemorialsAI(count){
  if(_memConfiguredRefresh(GM))return;
  var _memAbort=typeof AbortController==='function'?new AbortController():null;
  var _memRequests=_memLegacyRequests.get(GM);
  if(_memAbort){
    if(!_memRequests){_memRequests=new Set();_memLegacyRequests.set(GM,_memRequests);}
    _memRequests.add(_memAbort);
  }
  var _memSession = {
    gmRef: GM,
    sid: GM && GM.sid,
    turn: GM && GM.turn,
    startEpoch: (typeof window !== 'undefined') ? window._tmStartPrewarmEpoch : undefined
  };
  function _memSessionCurrent(){
    return !_memAbort?.signal.aborted && typeof GM !== 'undefined' &&
      GM === _memSession.gmRef && GM.sid === _memSession.sid && GM.turn === _memSession.turn && !_memConfiguredRefresh(GM)
      && (_memSession.startEpoch == null || typeof window === 'undefined' || window._tmStartPrewarmEpoch === _memSession.startEpoch);
  }
  try{
    // 构建极丰富上下文prompt
    var prompt = getTSText(GM.turn) + '第' + GM.turn + '回合。\n';

    // ★ 首 3 回合·优先从 aiPlanFirstTurnEvents 生成的候选事件池抽取·保证贴剧本开局
    if (GM.turn <= 3 && Array.isArray(GM._candidateEvents) && GM._candidateEvents.length > 0) {
      var _pool = GM._candidateEvents.filter(function(e) {
        return e && !e._fired && (e.type === 'memorial' || e.type === 'urgent_memorial') && !_memIsIllegalPresenterName(e.presenter);
      });
      if (_pool.length > 0) {
        prompt += '\n【首回合候选事件池·优先采用，除非玩家已用诏令解决】\n';
        _pool.slice(0, Math.min(count, 6)).forEach(function(ev) {
          prompt += '  · ' + ev.presenter + '·' + ev.title + '·' + String(ev.payload).slice(0, 150) + '\n';
        });
        prompt += '★ 若上述事件与当前局势契合·请以其为基础撰写奏疏·from 字段填 presenter。\n';
      }
    }

    // 完整局势摘要
    if (GM.eraState) {
      prompt += '局势：' + (GM.eraState.dynastyPhase || '') + '，统一' + Math.round((GM.eraState.politicalUnity||0.5)*100) + '% 集权' + Math.round((GM.eraState.centralControl||0.5)*100) + '% 稳定' + Math.round((GM.eraState.socialStability || 0.5) * 100) + '% 经济' + Math.round((GM.eraState.economicProsperity || 0.5) * 100) + '% 文化' + Math.round((GM.eraState.culturalVibrancy||0.5)*100) + '%\n';
    }
    // 失真层S7·奏疏口径：官员知道的是官账(据奏)——严格史实+开关下·喂AI的数字改据奏口径·
    // 粉饰后危机省可落阈值之下=「该奏不奏」的壅蔽涌现·解药=查案/密报揭真(docs/design-reported-view-2026-07.md)
    var _rvS7 = (typeof TM !== 'undefined' && TM && TM.ReportedView) ? TM.ReportedView : null;
    var _s7on = !!(_rvS7 && _rvS7.active(P));
    function _s7(k, v, dir) { return _s7on ? _rvS7.value('provinceStats', k, Number(v) || 0, { direction: dir }).shown : v; }
    if (GM.taxPressure !== undefined) prompt += '税压' + Math.round(_s7on ? _rvS7.value('fiscal', 'taxPressure', GM.taxPressure || 0, { direction: 'bad' }).shown : (GM.taxPressure || 0)) + '\n';

    // 全部变量
    var topVars = [];
    Object.entries(GM.vars || {}).forEach(function(e) { topVars.push(e[0] + ':' + Math.round(e[1].value)); });
    if (topVars.length) prompt += '资源：' + topVars.join('，') + '\n';

    // 显著矛盾（让奏疏内容围绕矛盾展开）
    if (P.playerInfo && P.playerInfo.coreContradictions && P.playerInfo.coreContradictions.length > 0) {
      prompt += '\n【显著矛盾——奏疏内容应围绕这些矛盾】\n';
      P.playerInfo.coreContradictions.forEach(function(c) { prompt += '  [' + c.dimension + '] ' + c.title + (c.parties?'('+c.parties+')':'') + '\n'; });
    }

    // 危机省份（让地方官上疏）·失真层下按据奏值过滤——粉饰后落阈值下的省不入奏(壅蔽本体·揭真可破)
    if (GM.provinceStats) {
      var _critProv2 = Object.entries(GM.provinceStats).map(function(e){
        return [e[0], { unrest: _s7(e[0] + '.unrest', e[1].unrest, 'bad'), corruption: _s7(e[0] + '.corruption', e[1].corruption, 'bad') }];
      }).filter(function(e){return e[1].unrest>40||e[1].corruption>50;});
      if (_critProv2.length > 0) {
        prompt += '危机省份：' + _critProv2.map(function(e){return e[0]+'(民变'+Math.round(e[1].unrest)+' 腐'+Math.round(e[1].corruption)+')';}).join('、') + '\n';
      }
    }

    // 深度阅读摘要（让奏疏内容更有深度）
    if (GM._aiScenarioDigest) {
      if (GM._aiScenarioDigest.masterDigest) prompt += '\n剧本理解：' + GM._aiScenarioDigest.masterDigest.substring(0, 300) + '\n';
      if (GM._aiScenarioDigest.etiquetteNorms) prompt += '礼仪规范：' + GM._aiScenarioDigest.etiquetteNorms.substring(0, 100) + '\n';
      if (GM._aiScenarioDigest.writtenStyle) prompt += '公文行文：' + GM._aiScenarioDigest.writtenStyle.substring(0, 100) + '\n';
    }

    // 空缺岗位
    var vacantNames = [];
    if (GM.officeTree) {
      (function _vac(nodes) { nodes.forEach(function(n) { if (n.positions) n.positions.forEach(function(p) { if (!p.holder) vacantNames.push(n.name + p.name); }); if (n.subs) _vac(n.subs); }); })(GM.officeTree);
    }
    if (vacantNames.length) prompt += '空缺官职：' + vacantNames.slice(0, 4).join('，') + '\n';

    // 官制职能分工（奏疏必须由对口部门的官员提出）
    if (typeof getOfficeFunctionSummary === 'function') {
      var _ofSummary = getOfficeFunctionSummary();
      if (_ofSummary) prompt += '\n' + _ofSummary + '\n【核心规则】每份奏疏的from(上奏者)必须是对口部门的官员。军务由兵部/卫尉提出，财政由户部/度支提出，人事由吏部/铨曹提出。请根据上述职能分工精确匹配。\n\n';
    }

    // 游戏模式感知——影响奏疏风格
    var _gMode = (P.conf && P.conf.gameMode) || 'yanyi';
    if (_s7on) prompt += '【奏报口径】上列数字皆有司层层上报之官账（或有粉饰）。奏疏引用数字须与官账口径一致；除密奏、密报渠道外，臣工不得道出官账之外的实情。\n';
    if (_gMode === 'strict_hist') prompt += '【模式：严格史实】奏疏应严谨考据，引用真实典故，格式严格仿古\n';
    else if (_gMode === 'light_hist') prompt += '【模式：轻度史实】奏疏基于史实但可适度发挥\n';
    else prompt += '【模式：演义】奏疏可富于文学性和戏剧性\n';

    // 待铨进士——由官制中负责铨选的部门官员提议授官
    if (GM._kejuPendingAssignment && GM._kejuPendingAssignment.length > 0) {
      var _quanDept = (typeof findOfficeByFunction === 'function') ? (findOfficeByFunction('铨选') || findOfficeByFunction('选官') || findOfficeByFunction('吏') || findOfficeByFunction('人事')) : null;
      prompt += '【待铨进士】' + GM._kejuPendingAssignment.map(function(p){ return p.name + '(第' + p.rank + '名)'; }).join('、') + '\n';
      if (_quanDept && _quanDept.holder) {
        prompt += '  ※按本朝官制，铨选授官由' + _quanDept.dept + '负责，现任主官为' + _quanDept.holder + '——应由此人上疏建议为进士授官\n';
      } else if (_quanDept) {
        prompt += '  ※按本朝官制，铨选授官由' + _quanDept.dept + '负责（目前主官空缺，可由朝臣联名上疏）\n';
      } else {
        prompt += '  ※朝臣可就进士授官提出建议\n';
      }
    }

    // 近期事件
    if (GM.evtLog) {
      var recent = GM.evtLog.slice(-4);
      if (recent.length) prompt += '近事：' + recent.map(function(e) { return e.text; }).join('；').substring(0, 150) + '\n';
    }

    // 角色列表（含特质、目标、忠诚、弧线、亲疏）
    prompt += '\n上奏角色：\n';
    prompt += 'HARD RULE: from must be selected from the presenter list below; never use the player/emperor himself as from.\n';
    var candidates = GM.chars.filter(_memCanPresent);
    // 按"上奏动机"排序：野心高、忠诚极端、压力高的优先
    candidates.sort(function(a, b) {
      var sa = Math.abs((a.loyalty || 50) - 50) + (a.ambition || 50) + (a.stress || 0) * 0.5;
      var sb = Math.abs((b.loyalty || 50) - 50) + (b.ambition || 50) + (b.stress || 0) * 0.5;
      return sb - sa;
    });
    // 人2：开关开着时，每人的「特质（或性格）、目标」两栏换成人物统一底子的名单一行（性情、特质、所求、口吻，tm-person.js）。
    //   奏疏是一次替好几个人执笔，所以名单一行带口吻；官职、数值、党派、记忆等其余各栏两路相同。关着时逐字不变。
    var _personOn = !!(typeof TM !== 'undefined' && TM.Person && TM.Person.on());
    candidates.slice(0, Math.min(count + 2, 8)).forEach(function(ch, idx) {
      var traits = '';
      if (ch.traitIds && ch.traitIds.length > 0 && P.traitDefinitions) {
        var names = [], hints = [];
        ch.traitIds.forEach(function(tid) { var d = P.traitDefinitions.find(function(t) { return t.id === tid; }); if (d) { names.push(d.name); if (d.aiHint) hints.push(d.aiHint); } });
        traits = names.join('、') + (hints.length ? '(' + hints.join(';').substring(0, 60) + ')' : '');
      } else { traits = ch.personality || ''; }
      var goal = ch.personalGoal ? '目标:' + ch.personalGoal.substring(0, 25) : '';
      var arc = '';
      if (GM.characterArcs && GM.characterArcs[ch.name]) {
        var recentArc = GM.characterArcs[ch.name].slice(-2);
        if (recentArc.length) arc = '经历:' + recentArc.map(function(a) { return a.desc; }).join(';').substring(0, 40);
      }
      var aff = '';
      if (typeof AffinityMap !== 'undefined') {
        var topRels = AffinityMap.getRelations(ch.name).slice(0, 2);
        if (topRels.length) aff = '亲疏:' + topRels.map(function(r) { return r.name + (r.value > 0 ? '+' : '') + r.value; }).join(',');
      }
      // 后宫身份标注
      var spouseInfo = '';
      if (typeof _tmIsPlayerConsort === 'function' ? _tmIsPlayerConsort(ch) : ch.spouse === true) {
        var _rkN2 = {'empress':'\u7687\u540E','queen':'\u738B\u540E','consort':'\u5983','concubine':'\u59BE','attendant':'\u4F8D\u59BE'};
        spouseInfo = ' [\u540E\u5BAB:' + (_rkN2[ch.spouseRank] || '\u59BB\u5BA4');
        if (ch.motherClan) spouseInfo += ',\u6BCD\u65CF' + ch.motherClan;
        if (ch.children && ch.children.length > 0) spouseInfo += ',\u5B50' + ch.children.length;
        spouseInfo += ']';
      }
      // NPC记忆（影响奏疏态度）
      //   只取此人自己那段（personalOnly）：记忆开头是约 500 字的「我是谁」身份块，原来截 120 字全落在身份块里，
      //   真心绪一个字进不去，还把换行带进名单（2026-11-09 天启真档：魏忠贤「心绪:【我是魏忠贤】，号九千岁……」）。
      var memCtx = '';
      if (typeof NpcMemorySystem !== 'undefined') {
        var _mc = NpcMemorySystem.getMemoryContext(ch.name, { personalOnly: true });
        if (_mc) memCtx = ' 心绪:' + String(_mc).replace(/\s+/g, ' ').slice(0, 120);
      }
      // 位置与信息边界
      var _locInfo = '';
      var _capital2 = GM._capital || '京城';
      if (ch.location && !_isSameLocation(ch.location, _capital2)) {
        _locInfo = ' [远方:' + ch.location + ']';
        // 计算此NPC最后收到京城信息的时间
        var _lastInfo = 0;
        (GM.letters||[]).forEach(function(lt) {
          if (lt.to === ch.name && (lt.status === 'delivered' || lt.status === 'returned' || lt.status === 'replying')) {
            _lastInfo = Math.max(_lastInfo, lt.deliveryTurn || lt.sentTurn || 0);
          }
        });
        if (_lastInfo > 0) {
          _locInfo += '(最后知悉京城信息:T' + _lastInfo + ',即' + (GM.turn - _lastInfo) + '回合前)';
        } else {
          _locInfo += '(从未收到京城消息)';
        }
      } else {
        _locInfo = ' [在京]';
      }
      // 完善·官职(officialTitle 优先于 title)
      var _officeStr = ch.officialTitle || ch.title || '';
      if (ch.officialTitle && ch.title && ch.officialTitle !== ch.title) {
        _officeStr = ch.officialTitle + '·' + ch.title;
      }
      // 完善·党派 + 势力
      var _partyStr = '';
      if (ch.party || ch.faction) {
        _partyStr = ' 党:' + (ch.party || '无') + (ch.faction ? '·势:' + ch.faction : '');
      }
      // 完善·学识 + 家族 + 出身
      var _bgStr = '';
      if (ch.learning) _bgStr += ' 学:' + String(ch.learning).slice(0, 30);
      if (ch.family) _bgStr += ' 家:' + String(ch.family).slice(0, 16);
      if (ch.educationBg || ch.background) _bgStr += ' 出身:' + String(ch.educationBg || ch.background).slice(0, 16);
      // 完善·十维补齐(已有 loyalty/intelligence/valor/military/administration)
      var _moreAbi = '';
      if (typeof ch.ambition === 'number') _moreAbi += ' 野' + ch.ambition;
      if (typeof ch.benevolence === 'number') _moreAbi += ' 仁' + ch.benevolence;
      if (typeof ch.management === 'number') _moreAbi += ' 管' + ch.management;
      if (typeof ch.charisma === 'number') _moreAbi += ' 魅' + ch.charisma;
      if (typeof ch.diplomacy === 'number') _moreAbi += ' 外' + ch.diplomacy;
      // 完善·五常(wuchangOverride 仁义礼智信)
      var _wcStr = '';
      var _wc = ch.wuchangOverride || ch.wuchang;
      if (_wc && typeof _wc === 'object') {
        var _wcParts = [];
        ['仁','义','礼','智','信'].forEach(function(k){
          if (typeof _wc[k] === 'number') _wcParts.push(k + _wc[k]);
        });
        if (_wcParts.length > 0) _wcStr = ' 五常[' + _wcParts.join('·') + ']';
      }
      // 完善·名望/恩眷/压力
      var _statStr = '';
      if (typeof ch.prestige === 'number') _statStr += ' 名' + ch.prestige;
      if (typeof ch.favor === 'number') _statStr += ' 恩' + ch.favor;
      if (typeof ch.stress === 'number' && ch.stress > 20) _statStr += ' 压' + ch.stress;
      // 完善·近期记忆(直接列 3 条·补 NpcMemorySystem 心绪)
      var _memList = '';
      if (Array.isArray(ch._memory) && ch._memory.length > 0) {
        var _ms = ((typeof _tmFilterMemories === 'function') ? _tmFilterMemories(ch._memory, GM) : ch._memory).slice(-3).map(function(m){
          return (m.event || m.text || '').slice(0, 24);
        }).filter(Boolean);
        if (_ms.length > 0) _memList = ' 忆:[' + _ms.join('；') + ']';
      }
      prompt += (idx + 1) + '. ' + ch.name + '(' + _officeStr + ')' + _locInfo + spouseInfo
        + ' 忠' + (ch.loyalty || 50)
        + ' 智' + (ch.intelligence||50)
        + ' 武勇' + (ch.valor||50)
        + ' 军事' + (ch.military||50)
        + ' 政' + (ch.administration||50)
        + _moreAbi + _wcStr + _statStr + _partyStr + _bgStr
        + ' ' + (_personOn ? TM.Person.line(ch, { noName: true, goalMax: 25, speech: true, knows: true }) : traits + ' ' + goal) + ' ' + arc + ' ' + aff + memCtx + _memList + '\n';
    });

    // 帝王荒淫背景（影响奏疏内容——忠臣可能谏阻，佞臣可能献媚）
    if (GM._tyrantDecadence && GM._tyrantDecadence > 15) {
      prompt += '\n帝王荒淫值:' + GM._tyrantDecadence;
      if (GM._tyrantHistory && GM._tyrantHistory.length > 0) {
        var _lastActs = GM._tyrantHistory.slice(-2);
        var _actNames = [];
        _lastActs.forEach(function(th) {
          th.acts.forEach(function(id) {
            var a = typeof TYRANT_ACTIVITIES !== 'undefined' ? TYRANT_ACTIVITIES.find(function(x) { return x.id === id; }) : null;
            if (a && _actNames.indexOf(a.name) < 0) _actNames.push(a.name);
          });
        });
        if (_actNames.length) prompt += '（近期行径：' + _actNames.join('、') + '）';
      }
      prompt += '\n';
      if (GM._tyrantDecadence > 40) {
        prompt += '※ 至少一份奏疏应与帝王的荒淫行为相关——忠臣死谏/委婉劝导，或佞臣进献珍宝美人以迎合帝意。\n';
      }
    }

    prompt += '\n请为其中' + count + '人生成奏疏。\n\n';
    prompt += '【奏疏体裁】根据内容性质选择——\n';
    prompt += '  题本/奏本：正式官方文书，开头"臣某某谨题/谨奏为……事"，结尾"谨题/谨奏请旨"\n';
    prompt += '  上疏/疏奏：言路台谏建议性文书，开头"臣某某诚惶诚恐，稽首顿首，上疏曰"，敬辞密集\n';
    prompt += '  密折/密揭：亲信机密奏报，无固定格式但开头"臣某某密陈/密奏"，可含私心暗示\n';
    prompt += '【密折vs题本的制度区分——重要】\n';
    prompt += '  题本/上疏/表：经通政司正式渠道递交，其他官员知道"某某上了折子"（但不知内容）\n';
    prompt += '  密折/密揭：密封直达御前，不经通政司——其他官员完全不知此人上了折子\n';
    prompt += '  subtype字段必须准确：情报/告密/揭发/私人请求→密折；正式政务→题本；谏言建议→上疏；庆贺感恩→表\n';
    prompt += '【奏疏质量与NPC能力强关联——关键差异化】\n';
    prompt += '  智力高(>70)+政务高(>70)的NPC：奏疏逻辑严密、引经据典、条理清晰、方案可操作\n';
    prompt += '  智力中等(40-70)的NPC：奏疏基本通顺但观点平庸、建议笼统\n';
    prompt += '  智力低(<40)的NPC：奏疏逻辑混乱、抓不住重点、可能文不对题、方案不切实际\n';
    prompt += '  武将(军事高但政务低)写政务折：纸上谈兵或直来直去，措辞粗犷\n';
    prompt += '  文臣(政务高但军事低)写军务折：书生议兵，可能脱离实际\n';
    prompt += '  这种差异是给玩家"看人下折"的关键信号——帮助玩家判断谁可信谁不可信\n';
    prompt += '  表/笺：特别恭敬的上行文书，多用四六骈句，如谢恩表、贺表\n\n';
    prompt += '【正式奏疏的完整结构（必须遵守）】\n';
    prompt += '一、首称：\n';
    prompt += '   "臣某官某某，谨奏为某某事。"（题本格式）\n';
    prompt += '   或"臣某某诚惶诚恐，稽首顿首，谨上疏曰："（上疏格式）\n';
    prompt += '二、缘由：引经据典或追溯前因，说明为何上疏。\n';
    prompt += '   如："窃惟我朝立国以来……""臣闻古之圣王……""近日边报频传……"\n';
    prompt += '三、正论：陈述事实、分析利弊、提出主张。此为奏疏核心，应最为详尽。\n';
    prompt += '   可分条陈述："其一……其二……其三……"\n';
    prompt += '   或层层递进："今者……然则……况乎……"\n';
    prompt += '四、请旨：明确请求皇帝裁决或批准。\n';
    prompt += '   如："伏乞圣裁""伏望陛下俯准施行""请旨定夺"\n';
    prompt += '五、结语套语：\n';
    prompt += '   "臣不胜惶恐悚栗之至，谨具本奏闻。"\n';
    prompt += '   "臣诚惶诚恐，冒昧具陈，伏候圣鉴。"\n';
    prompt += '   "臣无任瞻天仰圣激切屏营之至。"\n\n';
    prompt += '【语气原则——关键叙事设计】\n';
    prompt += '  忠臣奏疏：内容正确但措辞冗长，让玩家感到"又被说教了"。反复劝说，引经据典，\n';
    prompt += '    以古讽今，道德绑架。"臣闻""臣恐""臣窃以为""伏望陛下""陛下不可不察"等出现多次。\n';
    prompt += '    越忠诚越絮叨——这正是帝王厌倦忠言的本质：正确但令人不快。\n';
    prompt += '  佞臣奏疏：让玩家读了心情好。简洁明快，奉承得体，主动替玩家着想分忧。\n';
    prompt += '    "臣已办妥""不劳圣虑""微臣不揣冒昧，略备薄礼"——内容空洞但读起来舒服。\n';
    prompt += '  野心者：表面恭顺，暗含自荐或排挤对手，言辞巧妙。\n';
    prompt += '  怨恨者：形恭实怨，隐晦批评，话中有话。\n\n';
    prompt += '【信息不对称——核心机制】玩家（皇帝）不是全知视角：\n';
    prompt += '  地方官夸大政绩/隐瞒灾情；武将虚报战功/隐瞒损失；\n';
    prompt += '  忠臣直言但视野有限；野心者编造信息陷害对手；\n';
    prompt += '  派系对立者描述同一事件互相矛盾。请自然体现偏差，不要标注。\n\n';
    prompt += '【字数与格式·硬约束】\n';
    prompt += '  ※ 忠臣/谏官奏疏：' + _charRangeText('memLoyal') + '·必须达到下限·越忠诚越长(让玩家体验"又臭又长"的忠言)\n';
    prompt += '  ※ 佞臣/普通奏疏：' + _charRangeText('memNormal') + '·必须达到下限·简洁得体\n';
    prompt += '  ※ 密折：' + _charRangeText('memSecret') + '·必须达到下限·言简意赅但暗含深意\n';
    // 文风设置（tm-wenfeng.js）：玩家选了别的档就换成那一档的说法；「照旧」时这一行原样不变
    var _wfMem = (typeof TM !== 'undefined' && TM.Wenfeng) ? TM.Wenfeng.directive('documents') : '';
    prompt += _wfMem ? '  ※ ' + _wfMem + '\n' : '  ※ 全部使用文言(半文言亦可)·善用四六骈句、对偶排比\n';
    prompt += '  ※ 奏疏正文中适当分段(每段一个论点)·便于阅读\n';
    prompt += '  ※※ 字数硬性要求·不可仅以套话凑字·须有实质内容(论点+论据+对策)\n';
    prompt += '  ※※ 字数严重不足者视为废稿·将被驳回重写\n';
    // 完善·按官职/性格的文体差异化
    prompt += '\n【文体随官职/性格差异化——必须体现】\n';
    prompt += '  · 言官(都察院/六科给事中/监察御史)：直言敢谏·"伏请陛下""臣窃以为""此非臣一人之言"·引经据典+道德绑架\n';
    prompt += '  · 阁臣/首辅次辅：婉转老成·先褒后规·"伏惟圣明""陛下虑及""微臣愚见"·绝不直冲圣意\n';
    prompt += '  · 武将/总兵/参将：粗犷直白·军情务实·"末将""战机稍纵即逝""请赐援兵"·少用骈偶\n';
    prompt += '  · 翰林/侍读侍讲/学士：词藻华丽·四六骈句·引经史·文学侍从本色\n';
    prompt += '  · 户部/工部技术官：陈述账目数字·"今岁""米X石""银Y两""请下部计议"\n';
    prompt += '  · 礼部官员：典章礼仪·"祖制""典故""体统"满篇\n';
    prompt += '  · 刑部/大理寺：律例条文·"律有明文""罪应""依律"\n';
    prompt += '  · 宦官/司礼监：低声下气·自称"奴婢"或"臣"·语简而情切\n';
    prompt += '  · 外戚后宫：题表式·谢恩贺·关切家事而不及国是\n';
    prompt += '  · 性格佞媚者：奉承得体·主动替帝分忧·内容空洞但读来舒服\n';
    prompt += '  · 性格刚直者：直言不讳·甚至以死谏·语带激切\n';
    prompt += '  · 性格阴险者：表面恭顺·暗含自荐或排挤·字字有机锋\n';
    prompt += '  · 性格庸懦者：套话堆砌·无实质主张·或顺势附和\n';
    prompt += '  · 智力低者(<40)：用词陈旧·引用错乱·逻辑跳跃·或文不对题\n';
    prompt += '  · 智力高者(>70)：条分缕析·引证精准·方案具体可行\n';
    prompt += '  · 学识"经学"者：引《尚书》《春秋》《孟子》多·学识"兵法"者引《孙子》《六韬》多·学识"律法"者引律例多\n';
    prompt += '\n【奏疏风格层叠差异化——5层依次叠加】\n';
    prompt += '  为每个上奏者，按以下5层依次计算其奏疏风格：\n';
    prompt += '  层1·能力基底：智力+政务决定分析深度和条理性。武勇(个人武力)≠军事(统兵指挥)≠文笔差\n';
    prompt += '  层2·学识修正：学识提供"引用库"——但引用是否切题取决于层1智力\n';
    prompt += '    学经学+智力低→引经据典但牵强附会；学兵法+智力高→军事分析精准\n';
    prompt += '  层3·五常+特质修正：决定"知道自己不擅长时怎么写"：\n';
    prompt += '    信高+坦诚→不写自己不懂的  信低+狡诈→不懂也写得头头是道\n';
    prompt += '    礼高→格式规范措辞谨慎  礼低→格式随意措辞粗犷\n';
    prompt += '  层4·信仰文化门第：影响措辞习惯，但可被高能力覆盖\n';
    prompt += '  层5·近期记忆经历：此人此刻的情绪——刚受赏=热切，刚被贬=冷淡或暗怨\n';
    prompt += '  重点：两个同为"武将"但智力85和35的人，奏疏天差地别\n';
    prompt += '  重点：高智+低武的文臣写军事奏疏→逻辑严密但脱离实际→纸上谈兵\n';
    prompt += '  层5·记忆影响奏疏态度：上奏者的"心绪"数据必须影响其奏疏基调\n';
    prompt += '    刚受赏→热切感恩；刚被贬→冷淡暗怨；丧亲中→悲切；有刻骨仇恨→可能借题发挥\n\n';
    // 续奏/联名/对奏/因果链指令
    prompt += '\u3010\u7EED\u594F\u4E0E\u56E0\u679C\u94FE\u3011\n';
    if (GM._approvedMemorials && GM._approvedMemorials.length > 0) {
      var _lastTurn = GM._approvedMemorials.filter(function(m) { return m.turn === GM.turn - 1; });
      if (_lastTurn.length > 0) {
        prompt += '\u4E0A\u56DE\u5408\u594F\u758F\u5904\u7406\u7ED3\u679C\uFF08\u672C\u56DE\u5408\u594F\u758F\u5FC5\u987B\u4E0E\u4E4B\u56E0\u679C\u5173\u8054\uFF09\uFF1A\n';
        var _aLbl = { approved:'\u51C6\u594F', rejected:'\u9A73\u56DE', annotated:'\u6279\u793A', referred:'\u8F6C\u6709\u53F8', court_debate:'\u53D1\u5EF7\u8BAE' };
        _lastTurn.forEach(function(m) {
          prompt += '  ' + (m.from||'') + '\u594F' + (m.type||'') + '\u2192' + (_aLbl[m.action]||'\u51C6\u594F');
          if (m.reply) prompt += '(\u6731\u6279:' + m.reply + ')';
          prompt += '\n';
        });
        prompt += '\u8981\u6C42\uFF1A\n';
        prompt += '  \u00B7 \u51C6\u594F\u7684\u2192\u5E94\u6709\u6267\u884C\u8FDB\u5C55\u6216\u65B0\u95EE\u9898\u7684\u594F\u62A5\n';
        prompt += '  \u00B7 \u9A73\u56DE\u7684\u2192\u5FE0\u81E3\u53EF\u80FD\u7EED\u594F\u6B7B\u8C0F\uFF08\u5FC5\u987B\u5F15\u7528\u4E0A\u6B21\u88AB\u9A73\u7684\u7406\u7531\u5E76\u52A0\u4EE5\u8FA9\u9A73\uFF09\uFF0C\u4F5E\u81E3\u53EF\u80FD\u8F6C\u800C\u6697\u4E2D\u6D3B\u52A8\n';
        prompt += '  \u00B7 \u6279\u793A\u7684\u2192\u5B98\u5458\u5E94\u6309\u6279\u793A\u6267\u884C\u540E\u56DE\u594F\u7ED3\u679C\n';
        prompt += '  · 转有司的\u2192该衙门主官应上奏议处结论\n';
      }
    }
    prompt += '\u3010\u8054\u540D\u4E0E\u5BF9\u594F\u3011\n';
    prompt += '\u00B7 \u591A\u540D\u5B98\u5458\u53EF\u8054\u540D\u4E0A\u4E66\uFF08from\u586B\u201C\u67D0\u67D0\u7B49N\u4EBA\u201D\uFF09\n';
    prompt += '\u00B7 \u5BF9\u540C\u4E00\u4E8B\u4EF6\uFF0C\u4E0D\u540C\u6D3E\u7CFB\u7684\u5B98\u5458\u53EF\u80FD\u4E0A\u5BF9\u7ACB\u7684\u594F\u758F\uFF0C\u7528relatedTo\u5B57\u6BB5\u6807\u6CE8\u5173\u8054\u7684\u53E6\u4E00\u4EFD\u594F\u758F\u7684from\n';

    // 演义模式紧急排序
    var _gameMode = (P.conf && P.conf.gameMode) || '';
    if (_gameMode === 'yanyi') {
      prompt += '\u3010\u6F14\u4E49\u6A21\u5F0F\u3011\u8BF7\u4E3A\u6BCF\u4EFD\u594F\u758F\u6DFB\u52A0priority\u5B57\u6BB5(urgent/normal)\uFF0C\u7D27\u6025\u519B\u60C5\u3001\u5929\u707E\u3001\u53DB\u4E71\u7B49\u4E3Aurgent\n';
    }

    // ── 远方NPC信息边界约束 ──
    prompt += '\n【远方NPC信息边界——绝对规则】\n';
    prompt += '标注[远方]的NPC，其奏疏内容只能基于其"最后知悉京城信息"时间点之前的信息。\n';
    prompt += '  例：某NPC最后知悉京城信息是3回合前→其奏疏不可提及此后发生的朝政变动、新任命、新诏令。\n';
    prompt += '  远方NPC的奏疏更可能涉及：本地军务/民情、边疆形势、请求增援/物资、弹劾同僚、个人陈情。\n';
    prompt += '  从未收到京城消息的NPC→只能写本地情况，不应评论朝政。\n';

    // ── 等回批→自行决断 ──
    var _waitingNpcs = [];
    var _cap3 = GM._capital || '京城';
    (GM._pendingMemorialDeliveries||[]).forEach(function(m) {
      if (_memIsIllegalPresenterName(m && m.from)) return;
      if (m.status === 'intercepted') {
        // 计算合理往返时间：去程 + 批阅缓冲2回合 + 回程 = deliveryTurns*2 + 2
        var _expectedRound = ((m._deliveryTurn||0) - (m._generatedTurn||0)) * 2 + 2;
        var _waited = GM.turn - (m._generatedTurn||GM.turn);
        _waitingNpcs.push({ name: m.from, waited: _waited, expectedRound: _expectedRound, intercepted: true, location: m._remoteFrom||'远方' });
      }
    });
    // 检查已到达但未收到批复回传的奏疏
    (GM.memorials||[]).forEach(function(m) {
      if (_memIsIllegalPresenterName(m && m.from)) return;
      if (m._remoteFrom && m._replyLetterSent && m._replyDeliveryTurn && GM.turn < m._replyDeliveryTurn) {
        _waitingNpcs.push({ name: m.from, waited: 0, awaitingReply: true, location: m._remoteFrom });
      }
      if (m._remoteFrom && !m._replyLetterSent && m.status !== 'pending' && m.status !== 'pending_review') {
        _waitingNpcs.push({ name: m.from, waited: GM.turn - (m._arrivedTurn||m.turn), location: m._remoteFrom });
      }
    });
    if (_waitingNpcs.length > 0) {
      prompt += '\n【等待回批的NPC——焦虑阈值基于实际往返路程】\n';
      _waitingNpcs.forEach(function(w) {
        if (w.intercepted) {
          var _overdue = w.waited > w.expectedRound;
          prompt += '  ' + w.name + '（' + w.location + '）：已等' + w.waited + '回合，合理往返约' + w.expectedRound + '回合';
          if (_overdue) {
            prompt += ' → ⚠ 已超期' + (w.waited - w.expectedRound) + '回合！NPC应体现焦虑或自行决断\n';
          } else {
            prompt += ' → 尚在合理等待期内，NPC不会焦虑\n';
          }
        } else if (w.awaitingReply) {
          prompt += '  ' + w.name + '（' + w.location + '）：朱批回传中→尚不知批复结果\n';
        }
      });
      prompt += '  焦虑/自行决断规则：只有等待时间超过合理往返时间后，NPC才会焦虑。\n';
      prompt += '  超期后→续奏询问"臣奏疏是否送达"；超期显著（超合理时间50%以上）→自行决断并上折禀告\n';
    }

    // ── 三通道使用指导 ──
    prompt += '\n【远方NPC三种通信渠道——选择指导】\n';
    prompt += '远方NPC上奏疏（本系统）：正式公务——军情汇报、弹劾、政策建议、请示裁决、陈情表态\n';
    prompt += '远方NPC写信（npc_letters）：非正式沟通——私人交情、紧急但不便走正式渠道、试探性建议\n';
    prompt += 'NPC间通信（npc_correspondence）：密谋串联、私下交易、情报交换——皇帝看不到但间谍可截获\n';
    prompt += '同一NPC同一话题不要同时走奏疏和来函两个渠道——选最合适的一个。\n';

    prompt += '\u8FD4\u56DEJSON: [{"from":"\u89D2\u8272\u540D","title":"\u5B98\u804C","type":"\u653F\u52A1|\u519B\u52A1|\u6C11\u751F|\u7ECF\u6D4E|\u4EBA\u4E8B|\u5BC6\u594F","subtype":"\u9898\u672C|\u4E0A\u758F|\u5BC6\u6298|\u8868|\u6539\u9769\u53CD\u5BF9|\u95E8\u751F\u4E0A\u4E66|\u540C\u5E74\u96C6\u4F1A","content":"\u594F\u758F\u5168\u6587","reliability":"high|medium|low","bias":"none|self_serving|factional|ignorance|deception","relatedTo":"\u5173\u8054\u7684\u53E6\u4E00\u4EFD\u594F\u758F\u7684from(\u53EF\u9009)|\u6216\u6539\u9769 id|\u5E08\u540D|cohortYear","priority":"urgent|normal(\u6F14\u4E49\u6A21\u5F0F\u65F6\u586B)"}]';

    // Phase L\u00B7L5/F2/F3\u00B7inject \u6539\u9769\u53CD\u5BF9 + \u95E8\u751F\u4E0A\u4E66 + \u540C\u5E74\u96C6\u4F1A prompt\u00B7\u8BA9\u4E3B LLM \u4E00\u5E76\u5199\u00B7\u5165 GM.memorials
    try {
      if (typeof window !== 'undefined') {
        if (typeof window._kjpL5InjectObjectionPrompt === 'function') prompt = window._kjpL5InjectObjectionPrompt(prompt);
        if (typeof window._kjF2InjectMemorialPrompt === 'function')   prompt = window._kjF2InjectMemorialPrompt(prompt);
        if (typeof window._kjF3InjectMemorialPrompt === 'function')   prompt = window._kjF3InjectMemorialPrompt(prompt);
      }
    } catch(_l5InjE) { try { console.warn('[memorials\u00B7L5/F2/F3 inject]', _l5InjE); } catch(_){} }

    // 完善·动态 max_tokens·按 count × 最长档位估算·中文 1 字 ≈ 1.5 token
    var _loyalRange = _getCharRange('memLoyal');
    var _normalRange = _getCharRange('memNormal');
    var _secretRange = _getCharRange('memSecret');
    var _maxPerMem = Math.max(_loyalRange[1], _normalRange[1], _secretRange[1]);
    var _dynamicMaxTok = Math.max(8000, Math.min(32000, count * _maxPerMem * 2 + 2000));
    // 完善·下限阈值用 memNormal 而非 memSecret(更严)·容差 0.7
    var _strictMin = Math.round(_normalRange[0] * 0.7);
    // 【降本2026-06-19·部分接受】原 maxRetries:3 + 字数不达标整批重投(最坏 3×32000≈96000)·改为：宽松生成(只硬挡非法上奏人/数量不足·偏短不整批废) → 达标的留 → 只对缺口补写一次(小 prompt)·worst case ≈ 2×_dynamicMaxTok + 一次小补写
    function _memPassesLength(m) {
      if (!m || !m.content) return false;
      var subt = m.subtype || '题本';
      var minReq = (subt === '密折' || subt === '密揭' || subt === '密报' || subt === '表' || subt === '笺') ? Math.round(_secretRange[0] * 0.85) : Math.round(_normalRange[0] * 0.85);
      return m.content.length >= minReq;
    }
    // ★ 平行历史时空约束·扫描奏疏主题上下文（矛盾/近事/候选事件·非呈奏候选人列表）中涉及人物·逐人标生死
    if (typeof _buildTemporalConstraint === 'function') {
      try {
        var _memTopicText = '';
        if (P.playerInfo && Array.isArray(P.playerInfo.coreContradictions)) _memTopicText += P.playerInfo.coreContradictions.map(function(x){ return (x && (x.title || '')) + ' ' + (x && (x.parties || '')); }).join(' ');
        if (Array.isArray(GM.evtLog)) _memTopicText += ' ' + GM.evtLog.slice(-6).map(function(e){ return (e && e.text) || ''; }).join(' ');
        if (Array.isArray(GM._candidateEvents)) _memTopicText += ' ' + GM._candidateEvents.slice(0, 12).map(function(e){ return (e && (e.title || '')) + ' ' + (e && (e.payload || '')); }).join(' ');
        var _memMentioned = (typeof _tcScanMentionedNames === 'function') ? _tcScanMentionedNames(_memTopicText, [], 10) : [];
        prompt += _buildTemporalConstraint(null, { mentionedNames: _memMentioned, topic: _memTopicText });
      } catch (_tcMemE) {}
    }
    var c = await callAISmart(prompt, _dynamicMaxTok, {
      signal: _memAbort?.signal,
      minLength: count * _strictMin,
      maxRetries: 2,
      tier: (typeof _useSecondaryTier === 'function' && _useSecondaryTier()) ? 'secondary' : undefined,  // 速度批一2026-07-21·奏疏=模板化文体·配了次要快模型就分流(未配零变化)

      validator: function(content) {
        var p = extractJSON(content);
        if (!Array.isArray(p) || p.length < Math.min(count, 2)) return { valid: false, reason: '奏疏数量不足' };
        var illegal = [];
        p.forEach(function(m, i) { if (m && _memIsIllegalPresenterName(m.from)) illegal.push((i + 1) + '·' + (m.from || '?')); });
        if (illegal.length > 0) return { valid: false, reason: '非法上奏人（玩家/皇帝本人不得给自己上奏）：' + illegal.join('；') };
        return true;  // 字数偏短不在此整批废·留给「部分接受」逐篇筛+补缺
      }
    });
    if (!_memSessionCurrent()) { console.warn('[genMemorialsAI] 丢弃过期结果'); return; }
    var _memRaw = extractJSON(c) || [];
    var _good = [], _shortN = 0;
    _memRaw.forEach(function(m) { if (m && !_memIsIllegalPresenterName(m.from)) { if (_memPassesLength(m)) _good.push(m); else _shortN++; } });
    // 只补不达标造成的缺口(一次·小 prompt·非整批重投)
    if (_good.length < count && _shortN > 0) {
      var _need = count - _good.length;
      var _topupPrompt = prompt + '\n\n【补写】上批有 ' + _shortN + ' 篇字数不足已弃·请再补写 ' + _need + ' 篇·务必每篇达对应字数下限(论点+论据+对策)·上奏人/主题与已有不重复·仅返回这 ' + _need + ' 篇 JSON 数组。';
      try {
        var _c2 = await callAISmart(_topupPrompt, Math.max(4000, Math.min(16000, _need * _maxPerMem * 2 + 1000)), {
          signal: _memAbort?.signal,
          maxRetries: 1,
          validator: function(content) { var p = extractJSON(content); return Array.isArray(p) && p.length >= 1; }
        });
        if (!_memSessionCurrent()) { console.warn('[genMemorialsAI] 丢弃过期补写结果'); return; }
        (extractJSON(_c2) || []).forEach(function(m) { if (_good.length < count && m && !_memIsIllegalPresenterName(m.from) && _memPassesLength(m)) _good.push(m); });
      } catch (_topupE) {
        if(!_memSessionCurrent())return;
        try { console.warn('[memorials·部分接受·补写失败]', _topupE); } catch (_) {}
      }
    }
    // 兜底：补写后仍太少 → 把原批偏短的也用上(总比缺斤少两强·保持原"少数偏短可接受"精神)
    if (_good.length < Math.min(count, 2)) { _memRaw.forEach(function(m) { if (m && !_memIsIllegalPresenterName(m.from) && _good.indexOf(m) < 0) _good.push(m); }); }
    var parsed = _good;
    if (Array.isArray(parsed)) {
      var capital = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
      var localMems = [];
      parsed.slice(0, count).forEach(function(m) {
        if (!m || _memIsIllegalPresenterName(m.from)) {
          try { console.warn('[memorials] drop illegal AI memorial presenter:', m && m.from); } catch(_) {}
          return;
        }
        var safeFrom = _memSafePresenterName(m.from || '');
        var mem = { id: uid(), from: safeFrom, title: m.title || '', type: m.type || '\u653F\u52A1', subtype: m.subtype || '\u9898\u672C', content: m.content || '', status: 'pending', turn: GM.turn, reply: '', reliability: m.reliability || 'medium', bias: m.bias || 'none', relatedTo: m.relatedTo || '', priority: m.priority || 'normal' };
        // 检查上奏者是否在京城
        var ch = findCharByName(mem.from);
        // 势力守卫(owner 2026-06)：奏疏=臣→君·上奏者须本朝臣子。防 AI 无视 HARD RULE 选出真实的非玩家势力(尤其敌对)角色给玩家上「损己利君」的奏疏。
        // 仅当 from 解析为「真实角色」且非本朝时丢弃；匿名职衔(ch=null·如「户部主事」)属本朝无名官·放行。
        if (ch && !_memSameFactionAsPlayer(ch)) {
          try { console.warn('[memorials] drop non-player-faction presenter:', mem.from, '(' + (ch.faction || ch.factionName || '?') + ')'); } catch(_) {}
          return;
        }
        // ★2026-07-01·「上奏即入上奏者记忆」·移到远方/在京分支之前(原仅远方分支写·在京大臣漏→其上奏行为不进记忆·而多数大臣在京)。
        //   批复后果由 _commitMemorialDecisions 另记(准/驳/批注/转交/廷议差异化+朱批原文)。二者合成:上奏与被批复皆入记忆·供推演续接。
        if (mem.from && typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
          try { NpcMemorySystem.remember(mem.from, '向天子上奏疏：' + (mem.content||'').slice(0,60), '平', 6); } catch(_) {}
        }
        var isRemote = ch && ch.alive !== false && ch.location && !_isSameLocation(ch.location, capital);
        if (isRemote) {
          // 远方NPC奏疏——进入驿递队列
          mem._remoteFrom = ch.location;
          mem._generatedTurn = GM.turn;
          // 奏疏经通政司走官驿急递（日行三百里），不按私人捎信的脚程
          var days = (typeof calcLetterDays === 'function') ? calcLetterDays(ch.location, capital, 'urgent') : 5;
          var dpv = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 15;
          mem._deliveryTurn = GM.turn + Math.max(1, Math.ceil(days / dpv));
          mem.status = 'in_transit';
          // 截获判定
          var _gMode = (P.conf && P.conf.gameMode) || '';
          var _canIntercept = _gMode === 'strict_hist' || _gMode === 'light_hist';
          if (_canIntercept) {
            var _hostileFacs = (GM.facs||[]).filter(function(f){ return TM.Factions.relationTo(f,GM) < -50; });
            var _interceptRate = 0.03; // 奏疏经通政司官方渠道，截获率远低于私信
            if (_hostileFacs.length > 0) _interceptRate += 0.08;
            if (typeof _ltIsRouteBlocked === 'function' && _ltIsRouteBlocked(ch.location, capital)) _interceptRate += 0.25;
            // 敌占区检查
            var _inHostile = (GM.facs||[]).some(function(f) {
              if (!(TM.Factions.relationTo(f,GM) < -20)) return false;
              var _t = f.territories || f.territory || [];
              if (typeof _t === 'string') _t = [_t];
              if (_t.indexOf(ch.location) >= 0) return true;
              var _fm = typeof TM !== 'undefined' && TM && TM.FactionMembership;
              if (_fm && typeof _fm.getActivityAreaPlaces === 'function') {
                if (_fm.getActivityAreaPlaces(f.name).indexOf(ch.location) >= 0) return true;
              } else if (Array.isArray(f.activityAreas)) {
                for (var _ai = 0; _ai < f.activityAreas.length; _ai++) {
                  var _ar = f.activityAreas[_ai];
                  if (_ar && (_ar.name === ch.location || (Array.isArray(_ar.accounts) && _ar.accounts.indexOf(ch.location) >= 0))) return true;
                }
              }
              return false;
            });
            if (_inHostile) _interceptRate += 0.20;
            if (Math.random() < _interceptRate) {
              mem.status = 'intercepted';
              var _int = _hostileFacs.length > 0 ? _hostileFacs[Math.floor(Math.random()*_hostileFacs.length)].name : '不明势力';
              mem._interceptedBy = _int;
              // 敌方获知情报
              if (!GM._interceptedIntel) GM._interceptedIntel = [];
              GM._interceptedIntel.push({
                turn: GM.turn, interceptor: _int,
                from: mem.from, to: '皇帝',
                content: '截获奏疏：' + (mem.content||'').slice(0,80),
                urgency: 'memorial', letterType: 'report'
              });
              if (typeof addEB === 'function') addEB('传书', mem.from + '的奏疏信使失踪');
            }
          }
          // 上奏记忆已在分支前统一写入(远方/在京一律)·此处不再重复
          if (!GM._pendingMemorialDeliveries) GM._pendingMemorialDeliveries = [];
          GM._pendingMemorialDeliveries.push(mem);
        } else {
          // 在京NPC——立即可批复
          localMems.push(mem);
        }
      });
      GM.memorials = _memMergeTaskReports(localMems);

      // Phase L·L5/F2/F3·post-spawn·detect 改革反对 / 门生上书 / 同年集会 subtype·写 NPC reformLean / memory
      try {
        if (typeof window !== 'undefined' && typeof window._kjpL5PostSpawnHook === 'function') {
          window._kjpL5PostSpawnHook(localMems);
        }
      } catch(_l5PostE) { try { console.warn('[memorials·L5 post-spawn]', _l5PostE); } catch(_){} }
    }
  } catch(e) { if (_memSessionCurrent()) console.warn('[genMemorialsAI]', e.message || e); }
  finally { if(_memAbort)_memRequests.delete(_memAbort); }
  if (_memSessionCurrent()) renderMemorials();
}
function renderMemorials(force){
  var el=_$("zouyi-list");if(!el)return;
  // 性能·奏疏面板隐藏时跳过重渲（切到 gt-memorial 时由 switchGTab force 渲染·面板可见的其它调用照常）
  if(!force && typeof _gtTabVisible==='function' && !_gtTabVisible('gt-memorial')) return;
  var _isYanyi = P.conf && P.conf.gameMode === 'yanyi';

  // 在途奏疏提示（保留）
  var _transitMems = (GM._pendingMemorialDeliveries||[]).filter(function(m) { return m && m.status === 'in_transit' && !_memMarkIllegalPresenter(m, 'transit'); });
  var _transitHtml = '';
  if (_transitMems.length > 0) {
    _transitHtml = '<div class="mem-transit"><div class="mem-transit-icon">\u9A7F</div>'
      + '<div><span class="lbl">\u9A7F \u7AD9 \u6765 \u62A5 \uFF1A</span>\u5C1A\u6709 <strong style="color:var(--amber-400);">' + _transitMems.length + '</strong> \u4EFD\u594F\u758F\u5728\u9014\u3002</div></div>';
  }

  // 渲染本回合全部奏疏
  var visible=GM.memorials.filter(function(m){
    if (!m || _memMarkIllegalPresenter(m, 'render')) return false;
    return m.turn===GM.turn || m.status==="pending" || m.status==="pending_review";
  });
  if(visible.length===0){
    el.innerHTML=_transitHtml + '<div class="mem-empty">\u6848\u724D\u6E05\u51C0\u3000\u767E\u5B98\u65E0\u4E8B\u542F\u594F</div>';
    return;
  }

  // 按组分类
  var gUrgent = [], gPending = [], gHeld = [], gDone = [];
  visible.forEach(function(m){
    if (m.status === 'pending_review') gHeld.push(m);
    else if (m.status === 'approved' || m.status === 'rejected' || m.status === 'annotated' || m.status === 'referred' || m.status === 'court_debate') gDone.push(m);
    else if (m.priority === 'urgent') gUrgent.push(m);
    else gPending.push(m);
  });

  // 渲染单张卡片
  function _renderCard(m) {
    var idx = GM.memorials.indexOf(m);
    // 稳定键: 按 id 而非数组下标·防 GM.memorials 被 genMemorialsAI 异步整组替换后·按钮里旧下标错位→点批复无反应(GM.memorials[idx]=undefined 静默 return)
    if (!m.id) m.id = (typeof uid === 'function') ? uid() : ('mem_' + idx);
    var key = m.id;
    var kq = "'" + String(key).replace(/'/g, '') + "'";
    var isHeld = m.status === 'pending_review';
    var isSystem = !m.from || m.from === '\u6709\u53F8';
    var _sender = isSystem ? null : findCharByName(m.from);

    // 卡片色条（按忠诚+可信度+紧急度）
    var _mcCls = 'mem-c-normal';
    if (m.priority === 'urgent') _mcCls = 'mem-c-danger';
    else if (_isYanyi && m.reliability === 'low') _mcCls = 'mem-c-suspect';
    else if (_sender) {
      var _loy = _sender.loyalty || 50;
      if (_loy < 25) _mcCls = 'mem-c-danger';
      else if (_loy < 40) _mcCls = 'mem-c-suspect';
      else if (_loy >= 75) _mcCls = 'mem-c-loyal';
    }

    // 头像
    var _initial = escHtml(String(m.from||'?').charAt(0));
    var _portrait = (_sender && _sender.portrait) ? '<img src="'+escHtml(_sender.portrait)+'">' : _initial;

    // 官衔（从 sender 官职 或 m.title）
    var _subTitle = '';
    if (_sender && _sender.officialTitle) _subTitle = _sender.officialTitle;
    else if (_sender && _sender.title) _subTitle = _sender.title;
    else if (m.title) _subTitle = m.title;

    // 状态徽记
    var _badges = '';
    if (m.priority === 'urgent') _badges += '<span class="mem-badge mem-badge-urgent">\u6025</span>';
    if (_isYanyi && m.reliability === 'low') _badges += '<span class="mem-badge mem-badge-reliab" title="\u6B64\u594F\u758F\u53EF\u4FE1\u5EA6\u53EF\u7591">\u26A0 \u5B58\u7591</span>';
    if (_isYanyi && m.reliability === 'medium') _badges += '<span class="mem-badge" style="color:var(--gold-400);background:rgba(184,154,83,0.08);border-color:var(--gold-400);">? \u5F85\u8BC1</span>';
    if (m.status === 'pending_review') _badges += '<span class="mem-badge mem-badge-held">\u7559\u4E2D</span>';
    if (m.status === 'approved') _badges += '<span class="mem-badge mem-badge-approved">\u2713 \u5DF2\u51C6\u594F</span>';
    if (m.status === 'rejected') _badges += '<span class="mem-badge mem-badge-rejected">\u2717 \u5DF2\u9A73\u56DE</span>';
    if (m.status === 'annotated') _badges += '<span class="mem-badge mem-badge-annotated">\u270E \u5DF2\u6279\u793A</span>';
    if (m.status === 'referred') _badges += '<span class="mem-badge mem-badge-referred">\u2192 \u5DF2\u8F6C</span>';
    if (m.status === 'court_debate') _badges += '<span class="mem-badge mem-badge-court">\u2696 \u5EF7\u8BAE</span>';
    if (m._remoteFrom) {
      _badges += '<span class="mem-badge mem-badge-remote" title="\u6B64\u6298\u7ECF\u9A7F\u7AD9\u81EA' + escHtml(m._remoteFrom) + '\u9012\u8FBE">\u9A7F\u9012\u81EA' + escHtml(m._remoteFrom) + '</span>';
      if (m._replyLetterSent) {
        var _replyArrived = m._replyDeliveryTurn && GM.turn >= m._replyDeliveryTurn;
        _badges += _replyArrived
          ? '<span class="mem-badge" style="color:var(--celadon-400);background:rgba(106,154,127,0.1);border-color:var(--celadon-400);">\u6731\u6279\u5DF2\u9001\u8FBE</span>'
          : '<span class="mem-badge" style="color:var(--ink-300);background:rgba(107,93,71,0.08);border-color:var(--ink-300);">\u6731\u6279\u56DE\u4F20\u4E2D\u2026</span>';
      }
    }

    // 类型 pill
    var _MEM_TYPE_CN = { minxin:'\u6C11\u60C5', pressure:'\u79EF\u538B', impeachment:'\u5F39\u52BE', minxin_accountability:'\u6C11\u60C5\u95EE\u8D23', report:'\u9898\u672C', intelligence:'\u5BC6\u6298', warning:'\u519B\u52A1', policy:'\u653F\u52A1', personnel:'\u4EBA\u4E8B', local:'\u5730\u65B9', accountability:'\u95EE\u8D23' };
    function _memTypeCn(v){ if(v==null||v==='')return ''; var s=String(v); if(_MEM_TYPE_CN[s])return _MEM_TYPE_CN[s]; if(/^[A-Za-z_ ]+$/.test(s))return _MEM_TYPE_CN[s.toLowerCase()]||s; return s; }
    var _typeLabel = (_memTypeCn(m.type)||'\u594F\u758F') + (m.subtype ? '\u00B7' + _memTypeCn(m.subtype) : '');
    var _typePill = '<span class="mem-type-pill">' + escHtml(_typeLabel) + '</span>';

    // 正文
    var _contentText = m.content || '';
    var _contentHtml;
    if (_contentText.length > 180) {
      var memBodyId = 'mem-body-' + key;
      _contentHtml = '<div class="mem-body collapsed wd-selectable" id="' + memBodyId + '">' + escHtml(_contentText) + '</div>'
        + '<button class="mem-toggle" onclick="var b=document.getElementById(\''+memBodyId+'\');var col=b.classList.toggle(\'collapsed\');this.textContent=col?\'\u25BC \u5C55\u5F00\u5168\u6587\':\'\u25B2 \u6536\u8D77\';">\u25BC \u5C55\u5F00\u5168\u6587</button>';
    } else {
      _contentHtml = '<div class="mem-body wd-selectable">' + escHtml(_contentText) + '</div>';
    }

    // 侨置决策按钮（特殊场景）
    var _qiaozhi = m._qiaozhiTarget
      ? '<div style="margin-top:10px;"><button class="mem-btn" style="--ab:var(--gold-400);background:linear-gradient(to bottom,var(--gold-400),var(--gold-500));color:var(--bg-1);" onclick="openQiaozhiPanel(\''+escHtml(m._qiaozhiTarget||'').replace(/'/g,'')+'\')">\u4FA8\u7F6E\u51B3\u7B56</button></div>'
      : '';

    // 朱笔批注
    var _reply = '<div class="mem-reply-wrap">'
      + '<div class="mem-reply-label">\u6731 \u7B14 \u6279 \u6CE8</div>'
      + '<textarea id="mem-reply-'+key+'" class="mem-reply-input" rows="2" placeholder="\u5FA1\u7B14\u6731\u6279\uFF0C\u53EF\u76F4\u63A5\u4E0B\u8BCF\u6216\u9644\u8BED\u2026\u2026">'+escHtml(m.reply||'')+'</textarea>'
      + '</div>';

    // 操作按钮
    var _acts = '<div class="mem-actions">'
      + '<button class="mem-btn approve" onclick="_approveMemorial('+kq+')"><span class="ic">\u2713</span> \u51C6\u3000\u594F</button>'
      + '<button class="mem-btn reject" onclick="_rejectMemorial('+kq+')"><span class="ic">\u2717</span> \u9A73\u3000\u56DE</button>'
      + '<button class="mem-btn annotate" onclick="_annotateMemorial('+kq+')"><span class="ic">\u270E</span> \u6279\u793A\u610F\u89C1</button>'
      + '<button class="mem-btn refer" onclick="_referMemorial('+kq+')"><span class="ic">\u2192</span> \u8F6C\u4EA4\u6709\u53F8</button>'
      + '<button class="mem-btn court" onclick="_courtDebateMemorial('+kq+')"><span class="ic">\u2696</span> \u53D1\u5EF7\u8BAE</button>'
      + (isHeld?'':'<button class="mem-btn hold" onclick="_holdMemorial('+kq+')"><span class="ic">\u23F8</span> \u7559\u3000\u4E2D</button>')
      + '<button class="mem-btn excerpt" onclick="_memExcerptToEdict('+kq+')" title="\u5212\u9009\u594F\u758F\u6587\u5B57\u6458\u5165\u5EFA\u8BAE\u5E93"><span class="ic">\u2398</span> \u6458\u3000\u5165</button>'
      + (isSystem?'':'<button class="mem-btn summon" onclick="_summonForMemorial('+kq+')"><span class="ic">\u2604</span> \u4F20\u53EC\u95EE\u8BAF</button>')
      + '</div>';

    return '<div class="mem-card ' + _mcCls + '"' + (isHeld?' style="opacity:0.82;"':'') + '>'
      + '<div class="mem-card-hdr">'
        + '<div class="mem-portrait">' + _portrait + '</div>'
        + '<div class="mem-from-wrap">'
          + '<div class="mem-from">' + escHtml(m.from||'\u6709\u53F8') + '</div>'
          + '<div class="mem-from-title">' + escHtml(_subTitle) + '</div>'
        + '</div>'
        + '<div class="mem-badges">' + _badges + '</div>'
        + _typePill
      + '</div>'
      + '<div class="mem-body-label">\u672C \u3000 \u594F</div>'
      + _contentHtml
      + _qiaozhi
      + _reply
      + _acts
      + '</div>';
  }

  var html = _transitHtml;
  if (gUrgent.length > 0) {
    html += '<div class="mem-group mem-g-urgent">';
    html += '<div class="mem-group-title"><span class="tag">\u6025 \u594F \u5F85 \u6279</span><span class="desc">\u52A0\u6025\u00B7\u544A\u53D8\u00B7\u8FB9\u4E8B\u6025\u62A5\uFF0C\u5B9C\u901F\u88C1\u51B3</span><span class="count">' + gUrgent.length + ' \u6298</span></div>';
    gUrgent.forEach(function(m){ html += _renderCard(m); });
    html += '</div>';
  }
  if (gPending.length > 0) {
    html += '<div class="mem-group mem-g-pending">';
    html += '<div class="mem-group-title"><span class="tag">\u767E \u5B98 \u542F \u594F</span><span class="desc">\u5F85\u6279\u00B7\u5F85\u6279\u793A\u00B7\u5F85\u8F6C\u4EA4</span><span class="count">' + gPending.length + ' \u6298</span></div>';
    gPending.forEach(function(m){ html += _renderCard(m); });
    html += '</div>';
  }
  if (gHeld.length > 0) {
    html += '<div class="mem-group mem-g-held">';
    html += '<div class="mem-group-title"><span class="tag">留 中 之 折</span><span class="desc">暂搁置·候时机·或观望事势</span><span class="count">' + gHeld.length + ' 折</span></div>';
    gHeld.forEach(function(m){ html += _renderCard(m); });
    html += '</div>';
  }
  if (gDone.length > 0) {
    html += '<div class="mem-group mem-g-done">';
    html += '<div class="mem-group-title"><span class="tag">\u5DF2 \u6279 \u6863 \u6848</span><span class="desc">\u672C\u56DE\u5408\u5DF2\u5904\u7406\u00B7\u53EF\u518D\u6B21\u4FEE\u8BA2</span><span class="count">' + gDone.length + ' \u6298</span></div>';
    gDone.forEach(function(m){ html += _renderCard(m); });
    html += '</div>';
  }

  el.innerHTML = html;
}

// 按稳定 id 解析奏疏(防 GM.memorials 被 genMemorialsAI 异步整组替换后·按钮里旧下标错位→批复失灵)。
// ref 优先当 id 匹配·回退数字下标(兼容无 id 的旧调用)。
function _memResolve(ref) {
  var list = GM.memorials || [];
  if (ref == null) return null;
  for (var i = 0; i < list.length; i++) { if (list[i] && list[i].id === ref) return list[i]; }
  var n = Number(ref);
  if (!isNaN(n) && n >= 0 && list[n]) return list[n];
  return null;
}

// Opening memorial provenance and the recipient's own acknowledgement.
// The optional mark resides on the original memorial only; it is not a
// decision and cannot be consumed by the old task-report read path.
(function(global) {
  'use strict';
  const TM = global.TM = global.TM || {};
  const tickets = new WeakMap();
  const schema = 'opening-memorial-read/2';
  const editions = new WeakMap();
  const SHA256_K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  function edition(source) {
    // Canonical paper edition, not a secret signature. Compute synchronously:
    // neither paint nor confirm may await a digest across a change of player.
    const parts=[source.title??'',source.subjectLine??'',source.content];
    if (!parts.every(v=>typeof v==='string') || parts.reduce((n,v)=>n+v.length,0)>65536 ||
        typeof global.TextEncoder!=='function') return null;
    const cached=editions.get(source);
    if (cached && parts.every((v,i)=>v===cached.parts[i])) return cached.value;
    const bytes=new global.TextEncoder().encode(JSON.stringify(parts));
    const padded=new Uint8Array(Math.ceil((bytes.length+9)/64)*64);
    const view=new DataView(padded.buffer), words=new Uint32Array(64);
    padded.set(bytes);padded[bytes.length]=128;
    // Length is bounded above; the high 32 bits of the SHA-256 length are zero.
    view.setUint32(padded.length-4,bytes.length*8);
    const h=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
    const r=(v,k)=>(v>>>k)|(v<<(32-k));
    for(let off=0;off<padded.length;off+=64) {
      for(let i=0;i<16;i++) words[i]=view.getUint32(off+i*4);
      for(let i=16;i<64;i++) {
        const a=words[i-15],b=words[i-2];
        words[i]=words[i-16]+(r(a,7)^r(a,18)^(a>>>3))+words[i-7]+(r(b,17)^r(b,19)^(b>>>10));
      }
      let [a,b,c,d,e,f,g,j]=h;
      for(let i=0;i<64;i++) {
        const t=(j+(r(e,6)^r(e,11)^r(e,25))+((e&f)^(~e&g))+SHA256_K[i]+words[i])|0;
        const u=((r(a,2)^r(a,13)^r(a,22))+((a&b)^(a&c)^(b&c)))|0;
        j=g;g=f;f=e;e=(d+t)|0;d=c;c=b;b=a;a=(t+u)|0;
      }
      [a,b,c,d,e,f,g,j].forEach((v,i)=>{h[i]+=v;});
    }
    const value='sha256:'+Array.from(h,v=>v.toString(16).padStart(8,'0')).join('');
    editions.set(source,{parts,value});
    return value;
  }
  function namedOpeningMemorial(id,acceptingHold=false,acceptingCourt=false) {
    const g = global.GM, a = TM.Referee?.Pending?.playerSeat?.(g);
    if (!a?.ruler || g.running !== true || g.busy || !g.sid || typeof id !== 'string' ||
        !/^[A-Za-z0-9_.:/-]{1,200}$/.test(id)) return null;
    const mine = a.a, org = a.f, info = g.playerInfo;
    // A legacy seat may still resolve a ruler when other rows claim player
    // control or a stored mirror describes a different ruler. Do not mint
    // or spend original-paper evidence on either contradictory view.
    if (mine.isPlayer !== true || g.chars.some(ch => ch !== mine && TM.PoliticalActions.controlled(ch,g)) ||
        info != null && info !== '' && (typeof info !== 'object' || Array.isArray(info) || [
          [info.characterId,mine.id],[info.currentPlayerCharacterId,mine.id],[info.playerCharacterId,mine.id],
          [info.characterName,mine.name],[info.factionId,org.id],[info.factionName,org.name]
        ].some(([stamp,fact]) => stamp != null && stamp !== '' && stamp !== fact))) return null;
    const one = (xs, filter) => {
      const rows = Array.isArray(xs) ? xs.filter(x => x && filter(x)) : [];
      return rows.length === 1 ? rows[0] : null;
    };
    const current = one(g.memorials, x => x.id === id);
    const scenario = one(global.P?.scenarios, sc => sc.id === g.sid);
    const source = one(scenario?.memorials, x => x.id === id);
    if (!current || !source || current._sid !== g.sid || current.turn !== 1 ||
        (current.status !== 'pending' && !(acceptingHold && current.status==='pending_review') &&
          !(acceptingCourt && current.status==='court_debate')) ||
        source.turn != null && source.turn !== 1 ||
        source.status != null && source.status !== 'pending' ||
        current.to !== mine.name || source.to !== mine.name ||
        !mine.name || /^(陛下|皇帝|天子|君上|玩家|有司)$/.test(mine.name) ||
        one(g.chars, ch => ch.name === mine.name) !== mine) return null;
    if (typeof source.from !== 'string' || !source.from.trim() || source.from.trim() === '有司') return null;
    const sender = one(g.chars, ch => ch.name === source.from);
    // The old presenter predicate also rejects legacy player names/flags.
    // Apply it directly to the exact author, without a name lookup that
    // could build an index or the old writer that marks rejected papers.
    if (!sender || sender === mine || _memIsPlayerChar(sender) || typeof sender.id !== 'string' || !sender.id ||
        one(g.chars, ch => ch.id === sender.id) !== sender || !TM.PoliticalActions.live(sender) ||
        !_memPetitionAuthorInOrganization(sender,org)) return null;
    function sameRoute(x) {
      return x.from === sender.name && !x._invalidPresenter && !x._taskReportId && !x._taskLedgerGenerated && !x._remoteFrom &&
        _memPublicPaperClass(x,true) &&
        _memExplicitPetitionIdsMatch(x,sender.id,mine.id) &&
        _memExplicitPetitionOrganizationMatches(x,org) &&
        ![x.knownTo,x.recipientIds,x.audienceIds,x.visibleTo].some(v => v != null &&
          (!Array.isArray(v) || !v.includes(mine.id)));
    }
    return sameRoute(source) && sameRoute(current) && typeof source.content === 'string' &&
      !!source.content && source.content === current.content &&
      (source.title || '') === (current.title || '') && (source.subjectLine || '') === (current.subjectLine || '')
      ? { g, mine, org, current, source, sender } : null;
  }

  const stableId = s => typeof s === 'string' && /^[A-Za-z0-9_.:/-]{1,200}$/.test(s);
  function scope(p) {
    const {g,mine,org,current,sender} = p;
    return {schema,id:current.id,actor:mine.id,organization:org.id,author:sender.id,
      sid:g.sid,campaign:g._campaignId,edition:edition(p.source)};
  }
  function canMark(p) {
    const g=p.g;
    return stableId(g._campaignId) && stableId(g._timelineId) && edition(p.source)!==null &&
      !g._endTurnBusy && !g._endTurnCommitPending && !g._loadHydrationPending &&
      (typeof global.isWorldTransactionActive !== 'function' || !global.isWorldTransactionActive()) &&
      !TM.Referee?.Rehearsal?.partition?.();
  }
  function hasLaterOpeningEvidence(m) {
    return ['_namedOpeningHold','_namedOpeningReopened','_namedOpeningHoldSuperseded']
      .some(k => Object.hasOwn(m,k));
  }
  function status(p) {
    if (!p) return null;
    // Never let a new click manufacture a missing earlier step in an old
    // partial chain, or let an orphaned reopen record create a stuck hold.
    if (!Object.hasOwn(p.current,'_namedOpeningRead')) return !hasLaterOpeningEvidence(p.current) && canMark(p) ? 'unread' : 'original';
    if (!stableId(p.g._campaignId) || !stableId(p.g._timelineId)) return 'original';
    const stamp=p.current._namedOpeningRead,expected=scope(p);
    if (expected.edition && sameDatedStamp(stamp,expected,1,p.g.turn)) return 'read';
    return 'original'; // Do not replace or rely on an ambiguous older mark.
  }
  function state(id,displayed) {
    if (TM.Referee?.Rehearsal?.partition?.()) return null;
    const p=namedOpeningMemorial(id,true);
    if (displayed!==undefined && !matchesDisplay(p,displayed)) return null;
    if (p?.current.status==='pending_review') return canReopen(p) ? 'held' : null;
    return status(p);
  }
  function canHold(p) {
    if (status(p)!=='read' || !canMark(p)) return false;
    const m=p.current;
    return !hasLaterOpeningEvidence(m) && (m.reply==null||m.reply==='') &&
      (m._commitApplied==null||m._commitApplied===false) && !m._referredTo && !m._tinyiQueuedId;
  }
  function sameDatedStamp(stamp,known,min,max) {
    return !!stamp && typeof stamp==='object' && !Array.isArray(stamp) &&
      Object.keys(stamp).length===Object.keys(known).length+1 &&
      Object.entries(known).every(([k,v])=>Object.hasOwn(stamp,k)&&stamp[k]===v) &&
      Object.hasOwn(stamp,'turn') && Number.isSafeInteger(stamp.turn) && stamp.turn>=min && stamp.turn<=max;
  }
  function witnessedHold(p) {
    const m=p.current,old=m._namedOpeningHold;
    return !m._referredTo && !m._tinyiQueuedId && !Object.hasOwn(m,'_namedOpeningHoldSuperseded') &&
      sameDatedStamp(old,{...scope(p),schema:'opening-memorial-hold/2',action:'held'},
        m._namedOpeningRead.turn,p.g.turn);
  }
  function canReopen(p) {
    if (status(p)!=='read' || !canMark(p)) return false;
    const m=p.current;
    return m.status==='pending_review' && m.reply==='再议' && m._commitApplied===false &&
      !Object.hasOwn(m,'_namedOpeningReopened') && witnessedHold(p);
  }
  function matchesDisplay(p,displayed) {
    return !!p && !!displayed && displayed.id===p.current.id && displayed.from===p.current.from &&
      displayed.body===p.current.content && displayed.title===(p.current.title||p.current.subjectLine||'');
  }
  function history(id,displayed) {
    if (TM.Referee?.Rehearsal?.partition?.()) return null;
    const p=namedOpeningMemorial(id,true);
    if (!matchesDisplay(p,displayed) || status(p)!=='read') return null;
    const m=p.current,readTurn=m._namedOpeningRead.turn;
    // An ordinary or edited hold has no personal provenance. Do not attach
    // someone else's receipts to it; show only the recoverable verified chain.
    if (m.status==='pending_review') return canReopen(p) ?
      {readTurn,holdTurn:m._namedOpeningHold.turn} : null;
    if (witnessedHold(p) && m.reply==='' && m._commitApplied===false) {
      const holdTurn=m._namedOpeningHold.turn, resumed=m._namedOpeningReopened;
      if (sameDatedStamp(resumed,{...scope(p),schema:'opening-memorial-reopen/2',action:'reopen',heldTurn:holdTurn},holdTurn,p.g.turn)) {
        return {readTurn,holdTurn,reopenTurn:resumed.turn};
      }
    }
    return {readTurn};
  }
  function available(p,kind) {
    if (kind==='read') return status(p)==='unread';
    if (kind==='held') return canHold(p);
    if (kind==='reopen') return canReopen(p);
    return false;
  }
  function offer(id,displayed,kind='read') {
    const p=namedOpeningMemorial(id,kind==='reopen');
    if (!available(p,kind) || !matchesDisplay(p,displayed)) return null;
    const token=Object.freeze({});
    const {g,source}=p;
    tickets.set(token,{p,kind,scope:scope(p),profile:global.P,turn:g.turn,line:g._timelineId,
      loadGen:global._tmLoadGen,body:source.content,title:source.title,subject:source.subjectLine,
      held:kind==='reopen'?p.current._namedOpeningHold:null,
      heldTurn:kind==='reopen'?p.current._namedOpeningHold.turn:null});
    return token;
  }
  function retire(token) { tickets.delete(token); }
  function take(token,kind) {
    const t=tickets.get(token);retire(token);
    if (!t || t.kind!==kind || t.profile!==global.P || t.loadGen!==global._tmLoadGen) return null;
    const p=namedOpeningMemorial(t.scope.id,kind==='reopen');
    if (!available(p,kind) ||
        kind==='reopen'&&(t.held!==p.current._namedOpeningHold || t.heldTurn!==p.current._namedOpeningHold.turn) ||
        t.p.g!==p.g || t.p.source!==p.source ||
        t.p.current!==p.current || t.p.mine!==p.mine || t.p.sender!==p.sender || t.p.org!==p.org ||
        t.turn!==p.g.turn || t.line!==p.g._timelineId ||
        !Object.entries(scope(p)).every(([k,v])=>t.scope[k]===v) ||
        t.body!==p.source.content || t.title!==p.source.title || t.subject!==p.source.subjectLine) return null;
    return p;
  }
  function acknowledge(token) {
    const p=take(token,'read');
    if (!p) return false;
    // Define a single data field so a frozen/legacy record cannot partly commit.
    try {
      Object.defineProperty(p.current,'_namedOpeningRead',{value: {...scope(p),turn:p.g.turn},
        configurable:true,enumerable:true,writable:true});
    } catch (_) { return false; }
    return true;
  }
  function hold(token) {
    const p=take(token,'held');
    if (!p) return false;
    const m=p.current, values={..._memorialHoldFields('再议'),_namedOpeningHold:{
      ...scope(p),schema:'opening-memorial-hold/2',turn:p.g.turn,action:'held'
    }};
    return applyFields(m,values);
  }
  function reopen(token) {
    const p=take(token,'reopen');
    if (!p) return false;
    // Restore a pending paper, not a reply, a new issue, or an execution.
    return applyFields(p.current,{status:'pending',reply:'',_commitApplied:false,_namedOpeningReopened:{
      ...scope(p),schema:'opening-memorial-reopen/2',action:'reopen',turn:p.g.turn,heldTurn:p.current._namedOpeningHold.turn
    }});
  }
  function applyFields(m,values) {
    // Require ordinary own data descriptors before committing the narrow
    // delta, so a frozen or accessor-backed original never partly changes.
    if (!Object.isExtensible(m)) return false;
    const descriptors={};
    for (const [key,value] of Object.entries(values)) {
      const existing=Object.getOwnPropertyDescriptor(m,key);
      if (existing && (!Object.hasOwn(existing,'value') || !existing.writable)) return false;
      descriptors[key]=existing ? {...existing,value} : {value,writable:true,configurable:true,enumerable:true};
    }
    try { Object.defineProperties(m,descriptors); } catch (_) { return false; }
    return Object.entries(values).every(([k,v])=>m[k]===v);
  }
  function originalCourtSource(m,queued=false){
    const p=m&&namedOpeningMemorial(m.id,false,queued);
    return p?.current===m&&canMark(p)&&
      [p.source,m].every(row=>TM.Referee?.PublicHistory?.sourceIsUnrestricted?.(row)) ? p : null;
  }
  TM.OpeningMemorialReceipt={state,offer,retire,acknowledge,hold,reopen,history,originalCourtSource};
})(typeof window!=='undefined'?window:globalThis);

/** 奏疏划选摘入建议库（同问对流程） */
function _memExcerptToEdict(idx) {
  var sel = window.getSelection();
  var text = sel ? sel.toString().trim() : '';
  if (!text) { toast('请先在奏疏中划选要摘录的文字'); return; }
  var m = _memResolve(idx);
  var from = m ? (m.from || '?') : '?';
  if (!GM._edictSuggestions) GM._edictSuggestions = [];
  GM._edictSuggestions.push({ source: '奏疏', from: from, content: text, turn: GM.turn, used: false });
  toast('已摘入诏书建议库');
  if (typeof _renderEdictSuggestions === 'function') _renderEdictSuggestions();
}

// 奏疏批复——不直接改变NPC数值，只写入记忆+记录，数值变化由AI在回合推演中根据累积情况判断
/** 批复远方NPC的奏疏→自动生成回传信件（驿递延迟） */
function _memorialSendReply(m, actionLabel) {
  if (!m || !m._remoteFrom || !m.from) return;
  if (_memMarkIllegalPresenter(m, 'reply')) return;
  var ch = findCharByName(m.from);
  if (!ch || !ch.location) return;
  var capital = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
  if (_isSameLocation(ch.location, capital)) return; // 同地无需传书
  var days = (typeof calcLetterDays === 'function') ? calcLetterDays(capital, ch.location, 'urgent') : 3;
  var dpv = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 15;
  var deliveryTurns = Math.max(1, Math.ceil(days / dpv));
  var replyContent = '【朱批回传】' + actionLabel + '。' + (m.reply ? '御批：' + m.reply : '');
  var _nowDay = (typeof getCurrentGameDay === 'function') ? getCurrentGameDay() : (GM.turn-1)*dpv;
  var letter = {
    id: (typeof uid === 'function') ? uid() : 'lt_' + Date.now(),
    from: '玩家', to: m.from,
    fromLocation: capital, toLocation: ch.location,
    content: replyContent,
    sentTurn: GM.turn,
    deliveryTurn: GM.turn + deliveryTurns,
    replyTurn: GM.turn + deliveryTurns + 1,
    _sentDay: _nowDay,
    _deliveryDay: _nowDay + days,
    _replyDay: _nowDay + days * 2 + 3,
    _travelDays: days,
    reply: '', status: 'traveling',
    urgency: 'urgent', letterType: 'formal_edict',
    _sendMode: 'multi_courier', _replyExpected: true,
    _memorialReply: true, _memorialId: m.id
  };
  if (!GM.letters) GM.letters = [];
  GM.letters.push(typeof _ltAddressOutgoing === 'function' ? _ltAddressOutgoing(letter, ch) : letter);
  m._replyLetterSent = true;
  m._replyDeliveryTurn = GM.turn + deliveryTurns;
  if (typeof toast === 'function') toast('朱批已遣加急驿递回传' + m.from + '，约' + Math.ceil(deliveryTurns * ((typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 15)) + '日后送达');
}

function _memNativeVerdictDue(m,turn){
  // Old saves could omit the applied marker. The original prep treats
  // unmarked and explicitly unapplied rulings alike.
  return !!m && !m._commitApplied && !(m.turn != null && m.turn > turn) &&
    ['approved','rejected','annotated','referred','court_debate'].includes(m.status);
}
function _memNativeVerdictPending(g,turn){
  return g===GM && Array.isArray(g.memorials) &&
    g.memorials.some(m=>_memNativeVerdictDue(m,turn) && !_memIsIllegalPresenterName(m.from));
}
// Only a freshly signed, single ordinary local rejection may accompany a
// configured turn. The live seal cannot be manufactured by a legacy save.
var _memLocalRejectionSeals = new WeakMap();
function _memUnrestrictedRejectionRow(row){
  return _memPublicPaperClass(row)&&
    [row.knownTo,row.recipientIds,row.audienceIds,row.visibleTo].every(v=>v===undefined);
}
function _memLocalRejectionAddressesMatch(row,actor,recipient){
  if(!_memExplicitPetitionIdsMatch(row,actor.id,recipient.id))return false;
  return [row.fromName,row.senderName,row.authorName,row.presenterName,row.actorName]
      .every(value=>value==null||value===actor.name)&&
    [row.to,row.recipient,row.receiver,row.target,row.toName,row.recipientName,row.receiverName,row.targetName]
      .every(value=>value==null||value===recipient.name||value===recipient.id);
}
function _memLocalRejectionSource(g,m,turn){
  if(g!==GM||!m||m.turn!==turn||m.type!=='政务'||m.subtype!=='公疏'||m._remoteFrom||
     m._taskReportId||m._taskLedgerGenerated||m._npcFundingRequest||m._namedOpeningHold||m._namedOpeningReopened||
     !_memUnrestrictedRejectionRow(m))return null;
  var papers=Array.isArray(g.memorials)?g.memorials:[];
  if(!m.id||papers.filter(x=>x?.id===m.id).length!==1||
     papers.filter(x=>x?._actionId===m._actionId).length!==1||papers.find(x=>x?.id===m.id)!==m)return null;
  var engine=typeof TM!=='undefined'?TM:null;
  var seat=engine?.Referee?.Pending?.playerSeat?.(g);
  var source=_memOriginalNpcPetition(m,turn,seat,g.chars||[],g._npcActionState?.receipts);
  if(!source||!_memPetitionAuthorInOrganization(source.actor,seat.f)||
     ![m,source.entry,source.entry.result,source.signed].every(row=>
        _memUnrestrictedRejectionRow(row)&&_memLocalRejectionAddressesMatch(row,source.actor,seat.a)&&
        _memExplicitPetitionOrganizationMatches(row,seat.f))||
     !engine?.NPC?.DailyActivities?.canDeliver?.(source.actor,seat.a,g))return null;
  return {actor:source.actor,recipient:seat.a,receipt:source.entry};
}
function _memLocalRejectionStamp(m){
  var row=Object.assign({},m);
  delete row._commitApplied;
  return JSON.stringify(row);
}
function _memCurrentLocalRejection(g,turn){
  if(g!==GM||!Array.isArray(g.memorials))return null;
  var due=g.memorials.filter(m=>_memNativeVerdictDue(m,turn)&&!_memIsIllegalPresenterName(m.from));
  var seal=due.length===1&&_memLocalRejectionSeals.get(due[0]);
  return seal&&_memLocalRejectionRetained(g,turn,seal,false)?seal:null;
}
function _memLocalRejectionRetained(g,turn,seal,applied){
  var m=seal?.paper;
  if(!m||seal.g!==g||seal.p!==P||seal.gen!==(window._tmLoadGen||0)||seal.turn!==turn||
     _memLocalRejectionSeals.get(m)!==seal||m.status!=='rejected'||m._commitApplied!==applied||
     _memLocalRejectionStamp(m)!==seal.stamp)return false;
  var live=_memLocalRejectionSource(g,m,turn);
  if(!live||live.actor!==seal.actor||live.recipient!==seal.recipient||live.receipt!==seal.receipt||
     JSON.stringify(live.receipt)!==seal.receiptStamp)return false;
  return !g.memorials.some(other=>other!==m&&_memNativeVerdictDue(other,turn)&&!_memIsIllegalPresenterName(other.from));
}
// The narrow normal day route may publish neither the signed ink nor the
// petition. It only reuses the native local verdict and compares its own save.
function _memDayLocalRejectionAllowed(g,turn,seal,applied){
  if(!_memLocalRejectionRetained(g,turn,seal,applied))return false;
  var visible=TM.Referee?.PublicHistory?.sourceIsUnrestricted,signed;
  try{signed=JSON.parse(seal.receipt.signature);}catch(_){return false;}
  return !!(visible&&[seal.paper,seal.receipt,seal.receipt.result,signed].every(row=>visible(row))&&
    Array.isArray(g.letters||[])&&!(g.letters||[]).some(l=>l?._memorialId===seal.paper.id));
}
function _memDayLocalRejectionPersistence(g,turn,seal){
  if(!g||!seal?.paper||turn!==g.turn||turn!==seal.turn||g.playerCharacterId!==seal.recipient.id||
     g._campaignId!==seal.g._campaignId||g._timelineId!==seal.g._timelineId||
     !Array.isArray(g.memorials)||!Array.isArray(g.chars)||!Array.isArray(g.letters||[]))return null;
  var papers=g.memorials.filter(m=>m?.id===seal.paper.id||m?._actionId===seal.paper._actionId),m=papers[0];
  var from=g.chars.filter(c=>c?.id===seal.actor.id),to=g.chars.filter(c=>c?.id===seal.recipient.id);
  var orig=m&&g._npcActionState?.receipts?.[JSON.stringify([m._actionId,'execute'])];
  if(papers.length!==1||from.length!==1||to.length!==1||m.status!=='rejected'||m._commitApplied!==true||
     (g.letters||[]).some(l=>l?._memorialId===m.id)||
     _memLocalRejectionStamp(m)!==seal.stamp||JSON.stringify(orig)!==seal.receiptStamp||
     !Number.isFinite(from[0].loyalty)||!Number.isFinite(from[0].stress))return null;
  var who=c=>[c.id,c.name,c.alive,c.dead,c.location,c.regionId,c.mapRegionId,c.factionId,c.faction,c.organizationId];
  return JSON.stringify([seal.stamp,seal.receiptStamp,who(from[0]),who(to[0]),from[0].loyalty,from[0].stress]);
}
function _memApplyLocalRejection(g,turn,seal){
  if(!_memLocalRejectionRetained(g,turn,seal,false))return false;
  _commitMemorialDecisions(seal);
  return _memLocalRejectionRetained(g,turn,seal,true);
}
// The live ordinary signature can accompany one day close. Its original
// docket, agenda row and recipient do not become tools or model material.
const _memOpeningCourtSeals=new WeakMap();
function _memOpeningCourtBegin(m){
  if(GM?.sid!=='sc-jianyan1-1127-shaosong'||GM.playerCharacterId!=='char_jianyan1_01'||
     m?.id!=='mem_jianyan_huangpan_wangbo_xingdong'||GM.clock?.enabled!==true)return null;
  const p=TM.OpeningMemorialReceipt?.originalCourtSource?.(m);
  if(!p||p.sender.id!=='char_jianyan1_31'||m._commitApplied===true||m._tinyiQueuedId||m._referredTo||
     (GM._pendingTinyiTopics!=null&&(!Array.isArray(GM._pendingTinyiTopics)||
       GM._pendingTinyiTopics.some(x=>x?._memId===m.id))))return null;
  return {kind:'opening-court',g:GM,p:P,paper:m,turn:GM.turn,gen:window._tmLoadGen||0,
    campaign:GM._campaignId,timeline:GM._timelineId,side:p.org.id,actor:p.mine,author:p.sender,
    source:p.source,sourceStamp:JSON.stringify(p.source)};
}
function _memOpeningCourtDeclared(g,s,a){
  if(!g||g.sid!=='sc-jianyan1-1127-shaosong'||g._campaignId!==s.campaign||g._timelineId!==s.timeline||
     g.playerCharacterId!==s.actor.id||g.turn!==s.turn||g.clock?.enabled!==true)return null;
  const one=(xs,f)=>{const q=Array.isArray(xs)?xs.filter(f):[];return q.length===1?q[0]:null;};
  const source=one(one(P.scenarios,x=>x?.id===g.sid)?.memorials,x=>x?.id===s.paper.id);
  const m=one(g.memorials,x=>x?.id===s.paper.id),q=one(g._pendingTinyiTopics,x=>x&&(x._memId===s.paper.id||x._memTinyiId===s.queueId));
  const f=one(g.facs,x=>x?.id===s.side),from=one(g.chars,x=>x&&(x.id===s.author.id||x.name===s.author.name));
  const to=one(g.chars,x=>x&&(x.id===s.actor.id||x.name===s.actor.name));
  const papers=[source,m,q], publicRow=TM.Referee?.PublicHistory?.sourceIsUnrestricted;
  if(P!==s.p||source!==s.source||JSON.stringify(source)!==s.sourceStamp||!publicRow||
     !m||!q||!f||!from||!to||!papers.every(r=>publicRow(r))||
     m.status!=='court_debate'||m._commitApplied!==a||m._tinyiQueuedId!==s.queueId||
     _memLocalRejectionStamp(m)!==s.paperStamp||JSON.stringify(q)!==s.queueStamp||
     from.id!==s.author.id||from.name!==s.author.name||to.id!==s.actor.id||to.name!==s.actor.name||
     !TM.PoliticalActions.live(from)||!TM.PoliticalActions.live(to)||
     !_memPetitionAuthorInOrganization(from,f)||!_memPetitionAuthorInOrganization(to,f)||
     !Array.isArray(g.letters||[])||(g.letters||[]).some(l=>l?._memorialId===m.id))return null;
  return {m,q,from,to,f};
}
function _memOpeningCourtFinish(s){
  if(!s||s.g!==GM||s.paper.status!=='court_debate'||s.paper._commitApplied!==false||
     !Array.isArray(GM._pendingTinyiTopics))return;
  const m=s.paper, queueId='mem_'+m.id+'_'+s.turn;
  const rows=GM._pendingTinyiTopics.filter(q=>q&&(q._memId===m.id||q._memTinyiId===queueId));
  const q=rows[0];
  if(rows.length!==1||m._tinyiQueuedId!==queueId||q._memId!==m.id||q._memTinyiId!==queueId||
     q.sourceType!=='memorial'||q.status!=='pending'||q.turn!==s.turn||q.reason!==m.reply)return;
  const seal=Object.freeze({...s,queueId,queue:q,queueStamp:JSON.stringify(q),paperStamp:_memLocalRejectionStamp(m)});
  if(_memOpeningCourtDeclared(GM,seal,false))_memOpeningCourtSeals.set(m,seal);
}
function _memOpeningCourtRetained(g,turn,seal,applied){
  const seat=TM.Referee?.Pending?.playerSeat?.(g);
  if(!seat?.ruler||seat.a!==seal.actor||seat.f.id!==seal.side||g!==seal.g||turn!==seal.turn||
     seal.gen!==(window._tmLoadGen||0)||_memOpeningCourtSeals.get(seal.paper)!==seal)return false;
  const live=_memOpeningCourtDeclared(g,seal,applied);
  return !!(live&&live.q===seal.queue&&live.m===seal.paper&&live.from===seal.author&&live.to===seal.actor&&
    !g.memorials.some(m=>m!==seal.paper&&_memNativeVerdictDue(m,turn)&&!_memIsIllegalPresenterName(m.from)));
}
function _memCurrentConfiguredVerdict(g,turn,day){
  const rejection=_memCurrentLocalRejection(g,turn);
  if(rejection||!day||g!==GM||!Array.isArray(g.memorials))return rejection;
  const due=g.memorials.filter(m=>_memNativeVerdictDue(m,turn)&&!_memIsIllegalPresenterName(m.from));
  const seal=due.length===1&&_memOpeningCourtSeals.get(due[0]);
  return seal&&_memOpeningCourtRetained(g,turn,seal,false)?seal:null;
}
function _memConfiguredVerdictRetained(g,turn,seal,applied){
  return seal?.kind==='opening-court' ? _memOpeningCourtRetained(g,turn,seal,applied) :
    _memLocalRejectionRetained(g,turn,seal,applied);
}
function _memConfiguredDayVerdictAllowed(g,turn,seal,applied){
  return seal?.kind==='opening-court' ? _memOpeningCourtRetained(g,turn,seal,applied) :
    _memDayLocalRejectionAllowed(g,turn,seal,applied);
}
function _memConfiguredDayVerdictPersistence(g,turn,seal){
  if(seal?.kind!=='opening-court')return _memDayLocalRejectionPersistence(g,turn,seal);
  if(turn!==seal.turn)return null;
  const b=_memOpeningCourtDeclared(g,seal,true);
  if(!b||!Number.isFinite(b.from.loyalty)||!Number.isFinite(b.from.stress))return null;
  const who=a=>[a.id,a.name,a.alive,a.dead,a.location,a.regionId,a.mapRegionId,a.factionId,a.faction,a.organizationId];
  return JSON.stringify([seal.paperStamp,seal.queueStamp,who(b.from),who(b.to),b.from.loyalty,b.from.stress]);
}
function _memApplyConfiguredVerdict(g,turn,seal){
  if(seal?.kind!=='opening-court')return _memApplyLocalRejection(g,turn,seal);
  if(!_memOpeningCourtRetained(g,turn,seal,false))return false;
  _commitMemorialDecisions(seal);
  return _memOpeningCourtRetained(g,turn,seal,true);
}
/** 暂存奏疏决定（允许反复修改，末回合提交才落实 NPC 记忆/回传） */
function _stageMemorialDecision(m, action, reply, extra) {
  if (_memConfiguredRefresh(GM)) return false;
  if (!m) return;
  if (_memMarkIllegalPresenter(m, 'decision')) return;
  var localRejection=false;
  if(m._npcAutonomous===true){
    _memLocalRejectionSeals.delete(m);
    localRejection=action==='rejected'&&['pending','pending_review'].includes(m.status)&&
      m._commitApplied!==true&&!GM.busy&&!GM._endTurnBusy&&!GM._endTurnCommitPending&&
      _memLocalRejectionSource(GM,m,GM.turn);
  }
  _memorialSupersedeOpeningHold(m);
  m.status = action;
  if(m._taskReportId){m._playerRead=true;var report=(GM._imperialReports||[]).find(function(r){return r.id===m._taskReportId;});if(report)report.state='read';}
  m.reply = reply || '';
  if (extra && extra._referredTo) m._referredTo = extra._referredTo;
  // 清除已提交标记——玩家回合内改变决定后，commit 时重新处理
  m._commitApplied = false;
  if (!GM._approvedMemorials) GM._approvedMemorials = [];
  GM._approvedMemorials = GM._approvedMemorials.filter(function(a) { return !(a.from === m.from && a.turn === GM.turn && a.content === (m.content || '')); });
  var entry = { from: m.from, type: m.type, content: m.content || '', turn: GM.turn, reply: m.reply, action: action };
  if (extra && extra._referredTo) entry.referredTo = extra._referredTo;
  GM._approvedMemorials.push(entry);
  if (GM._approvedMemorials.length > 30) GM._approvedMemorials.shift();
  if(localRejection)_memLocalRejectionSeals.set(m,Object.freeze({
    ...localRejection,g:GM,p:P,gen:window._tmLoadGen||0,turn:GM.turn,paper:m,
    stamp:_memLocalRejectionStamp(m),receiptStamp:JSON.stringify(localRejection.receipt)
  }));

  // Phase L·L5·RBB·BB-D1·若是 改革反对 奏疏·user 已 take action·写"已处理"标
  // 用独立 dict (`_kjpL5UserActedCooldown`)·非 _kjpL5InjectCooldown·避免跟 turn-based cooldown 冲突
  try {
    if (m.subtype === '改革反对' && m.relatedTo && m.from && typeof GM !== 'undefined') {
      if (!GM._kjpL5UserActedCooldown) GM._kjpL5UserActedCooldown = {};
      // 持久 lock·user 已批/驳/廷议·下次 L5 inject check 见 lock·skip
      GM._kjpL5UserActedCooldown[m.relatedTo + '_' + m.from] = (GM.turn || 0);
    }
  } catch(_l5dE) { try { window.TM && TM.errors && TM.errors.captureSilent(_l5dE, 'memorials:keju-l5-cooldown'); } catch (_) {} }
}

function _approveMemorial(idx) {
  var m = _memResolve(idx);
  if (!m) return;
  var reply = (_$('mem-reply-' + idx) || {}).value || '';
  if(_stageMemorialDecision(m, 'approved', reply)===false)return;
  renderMemorials();
  toast('\u51C6\u594F\uFF08\u672A\u63D0\u4EA4\uFF0C\u8FC7\u56DE\u5408\u751F\u6548\uFF09');
}

function _rejectMemorial(idx) {
  var m = _memResolve(idx);
  if (!m) return;
  var reply = (_$('mem-reply-' + idx) || {}).value || '';
  if(_stageMemorialDecision(m, 'rejected', reply)===false)return;
  renderMemorials();
  toast('\u9A73\u56DE\uFF08\u672A\u63D0\u4EA4\uFF0C\u8FC7\u56DE\u5408\u751F\u6548\uFF09');
}

// 批示意见——准其部分驳其部分，朱笔批注为核心
function _annotateMemorial(idx) {
  var m = _memResolve(idx);
  if (!m) return;
  var reply = (_$('mem-reply-' + idx) || {}).value || '';
  if (!reply) { toast('\u8BF7\u5148\u5728\u6731\u7B14\u6279\u6CE8\u4E2D\u5199\u660E\u5177\u4F53\u610F\u89C1'); return; }
  if(_stageMemorialDecision(m, 'annotated', reply)===false)return;
  renderMemorials();
  toast('\u5DF2\u6279\u793A\uFF08\u672A\u63D0\u4EA4\uFF0C\u8FC7\u56DE\u5408\u751F\u6548\uFF09');
}

// 转交有司——着该部议处
function _referMemorial(idx) {
  var m = _memResolve(idx);
  if (!m) return;
  // 弹窗选择批转对象
  var _playerLoc = (typeof _getPlayerLocation === 'function') ? _getPlayerLocation() : (GM._capital||'京城');
  var _candidates = (GM.chars||[]).filter(function(c) {
    // 阵营闸(2026-07-04)：批转对象=承旨议事的本朝臣工·外邦君主/异势力不入候选(空 location 兜底原会放行无位置的外邦人物)·转对产出喂推演·同宰辅进言/求见队列守卫·只拦明确标了异势力者
    if (typeof _tmIsForeignCourtChar === 'function' && _tmIsForeignCourtChar(c)) return false;
    return c.alive !== false && !c.isPlayer && c.name !== m.from && (!c.location || _isSameLocation(c.location, _playerLoc));
  });
  // 按品级排序
  _candidates.sort(function(a,b) {
    var ra = typeof getRankLevel === 'function' ? getRankLevel(a.officialTitle||'') : 99;
    var rb = typeof getRankLevel === 'function' ? getRankLevel(b.officialTitle||'') : 99;
    return ra - rb;
  });
  var bg = document.createElement('div');
  bg.style.cssText = 'position:fixed;inset:0;z-index:1100;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;';
  var html = '<div style="background:var(--color-surface);border:1px solid var(--gold-500);border-radius:var(--radius-lg);padding:1rem 1.5rem;max-width:400px;max-height:70vh;overflow-y:auto;">';
  html += '<div style="font-size:var(--text-sm);color:var(--color-primary);margin-bottom:var(--space-2);">批转此折给——</div>';
  _candidates.slice(0, 15).forEach(function(c) {
    html += '<div style="padding:var(--space-1) var(--space-2);background:var(--color-elevated);border:1px solid var(--color-border-subtle);border-radius:var(--radius-sm);margin-bottom:var(--space-1);cursor:pointer;font-size:var(--text-xs);" onclick="_doReferMemorial(\'' + String(idx).replace(/'/g,'') + '\',\'' + escHtml(c.name).replace(/'/g,"\\'") + '\');this.closest(\'div[style*=fixed]\').remove();">'
      + '<span style="font-weight:var(--weight-bold);">' + escHtml(c.name) + '</span>'
      + '<span style="color:var(--ink-300);margin-left:4px;">' + escHtml(c.officialTitle||c.title||'') + '</span>'
      + '</div>';
  });
  html += '<div style="text-align:center;margin-top:var(--space-2);"><button class="bt" onclick="this.closest(\'div[style*=fixed]\').remove();">取消</button></div>';
  html += '</div>';
  bg.innerHTML = html;
  document.body.appendChild(bg);
}

function _doReferMemorial(idx, referTo) {
  var m = _memResolve(idx);
  if (!m) return;
  // 新前端直接给批语：_doReferMemorial(id, 人, 批语)（web/ui）；老界面不传，照旧读朱批框
  var reply = (typeof arguments[2] === 'string' ? arguments[2] : (_$('mem-reply-' + idx) || {}).value) || '着' + referTo + '议处';
  if(_stageMemorialDecision(m, 'referred', reply, { _referredTo: referTo })===false)return false;
  renderMemorials();
  toast('已批转给' + referTo + '（未提交，过回合生效）');
}

// 发廷议——交群臣公议，触发朝议
function _courtDebateMemorial(idx) {
  var m = _memResolve(idx);
  if (!m) return;
  // 新前端直接给批语：_courtDebateMemorial(id, 批语)（web/ui）；老界面不传，照旧读朱批框
  var reply = (typeof arguments[1] === 'string' ? arguments[1] : (_$('mem-reply-' + idx) || {}).value) || '着廷议';
  let originalCourt;
  try{originalCourt=_memOpeningCourtBegin(m);}catch(_){/* Older ordinary papers remain available. */}
  if(_stageMemorialDecision(m, 'court_debate', reply)===false)return false;
  // 修：旧版写错 DOM id cy-topic-input + 裸调 startChaoyiSession 不带议题，致议题丢失、弹空白朝议。
  // 改为复用 _pendingTinyiTopics 待议队列，与 phase8-formal-drafts 发廷议同源，下次开廷议自动列入议程。
  try {
    if (!Array.isArray(GM._pendingTinyiTopics)) GM._pendingTinyiTopics = [];
    var _qid = 'mem_' + (m.id || m.from || idx) + '_' + (GM.turn || 0);
    if (m._tinyiQueuedId && m._tinyiQueuedId !== _qid) {
      GM._pendingTinyiTopics = GM._pendingTinyiTopics.filter(function(x){ return !x || x._memTinyiId !== m._tinyiQueuedId; });
    }
    if (!GM._pendingTinyiTopics.some(function(x){ return x && x._memTinyiId === _qid; })) {
      GM._pendingTinyiTopics.unshift({
        topic: '奏疏议题·' + (m.from || '臣工') + '：' + String(m.content || m.text || m.title || '').slice(0, 120),
        from: '奏疏发廷议', sourceType: 'memorial', turn: GM.turn || 1, status: 'pending', priority: 72,
        reason: reply || '着廷议', delegateCharacter: m.from || '', delegateCharacterId: m.from || '',
        linkedCharacters: m.from ? [m.from] : [], _memTinyiId: _qid, _memId: m.id || ''
      });
      if (GM._pendingTinyiTopics.length > 80) GM._pendingTinyiTopics = GM._pendingTinyiTopics.slice(0, 80);
      m._tinyiQueuedId = _qid;
    }
  } catch (_mctE) { try { window.TM && TM.errors && TM.errors.captureSilent(_mctE, 'memorials:queue-tinyi-topic'); } catch (_) {} }
  renderMemorials();
  try{_memOpeningCourtFinish(originalCourt);}catch(_){/* The native queue remains the writer. */}
  toast('已发交廷议（过回合时提交）');
}

// An ordinary verdict/hold remains ordinary: it can supersede a special
// hold, but must never resurrect a private ticket to reverse the older one.
function _memorialSupersedeOpeningHold(m) {
  if (!Object.hasOwn(m,'_namedOpeningHold')) return;
  try { m._namedOpeningHoldSuperseded = true; } catch (_) { /* Legacy writer keeps its existing behavior. */ }
}
function _memorialHoldFields(reply) {
  return {status:'pending_review',reply:reply,_commitApplied:false};
}
function _holdMemorial(idx) {
  if (_memConfiguredRefresh(GM)) return false;
  var m = _memResolve(idx);
  if (!m) return;
  // 新前端直接给批语：_holdMemorial(id, 批语)（web/ui）；老界面不传，照旧读朱批框
  var reply = (typeof arguments[1] === 'string' ? arguments[1] : (_$('mem-reply-' + idx) || {}).value) || '\u518D\u8BAE';
  _memorialSupersedeOpeningHold(m);
  Object.assign(m,_memorialHoldFields(reply));
  renderMemorials();
  toast('\u7559\u4E2D\u4E0D\u53D1\uFF08\u672A\u63D0\u4EA4\uFF09');
}

/**
 * 末回合前 commit 所有本回合奏疏决定的副作用（NPC 记忆+回传朱批）
 * 被 endTurn 在 AI 推演前调用一次
 */
function _commitMemorialDecisions() {
  if (!Array.isArray(GM.memorials)) return;
  var localSeal=arguments[0];
  if(localSeal&&!_memConfiguredVerdictRetained(GM,GM.turn,localSeal,false))return;
  (localSeal?[localSeal.paper]:GM.memorials).forEach(function(m) {
    if (!m || m._commitApplied) return;
    if (_memMarkIllegalPresenter(m, 'commit')) { m._commitApplied = true; return; }
    // 只 commit 本回合或早期被改决定的
    if (!_memNativeVerdictDue(m,GM.turn)) return;
    var status = m.status;
    // 批辛·乞休疏批红接线（先于通用批复后果·因乞休「驳=挽留」语义与通用「驳=挫面」相反·独立处理并 return）。
    //   批红语义确定性可判：status 是引擎显式字段(approved/rejected)·非解析朱批关键词。
    //   准→致仕落定+饯行忆；留→挽留忆(喜·imp6)+忠诚+3。AI 直接置 _retired 的既有路径(tm-ai-change-applier.js)不动·此为奏疏富路径增量。
    if (m.type === '乞休' && m.from && (status === 'approved' || status === 'rejected')) {
      var _retCh = (typeof findCharByName === 'function') ? findCharByName(m.from) : null;
      if (_retCh && _retCh.alive !== false && !_retCh.isPlayer) {
        if (status === 'approved') {
          if (!_retCh._retired) { _retCh._retired = true; _retCh.retired = true; _retCh._retireTurn = GM.turn || 0; }
          try { if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) NpcMemorySystem.remember(m.from, '乞休获准·陛下赐宴饯行还乡·君臣有始有终', '喜', 6); } catch(e){}
          try { if (typeof addEB === 'function') addEB('人物', m.from + ' 乞休获准·致仕还乡'); } catch(e){}
        } else {
          try { if (typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) NpcMemorySystem.remember(m.from, '乞休不准·陛下温言慰留·命续任如故', '喜', 6); } catch(e){}
          try { if (typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(_retCh, 3, '乞休获留·君恩挽留', { source: 'memorial-retire-retain' }); } catch(e){}
        }
      }
      if (typeof TM !== 'undefined' && TM.Player && typeof TM.Player.recordActionMemory === 'function') {
        TM.Player.recordActionMemory(GM, {
          type: 'memorial',
          emotion: status === 'approved' ? '平' : '敬',
          importance: 6,
          related: m.from,
          event: (status === 'approved' ? '准许' : '慰留') + m.from + '乞休之请' + (m.reply ? '（批语：' + String(m.reply).slice(0, 60) + '）' : '')
        });
      }
      try { if (typeof _memorialSendReply === 'function') _memorialSendReply(m, status === 'approved' ? '准其致仕' : '温谕慰留'); } catch(e){}
      m._commitApplied = true;
      return;
    }
    // 批复差异化后果（施于上奏者·经各自闸门）：准奏抚慰、驳回挫面、批示嘉纳、转交平淡、发廷议受瞩
    var fx = ({ approved:{loyalty:3,face:6,stress:-3,emo:'慰'}, rejected:{loyalty:-3,face:-8,stress:5,emo:'沮'}, annotated:{loyalty:1,face:2,stress:-1,emo:'敬'}, referred:{loyalty:0,face:0,stress:1,emo:'平'}, court_debate:{loyalty:1,face:0,stress:3,emo:'凛'} })[status] || { loyalty:0, face:0, stress:0, emo:'平' };
    var actionLbl = status === 'approved' ? '所奏准奏'
                  : status === 'rejected' ? '所奏驳回'
                  : status === 'annotated' ? '朱笔批注'
                  : status === 'referred' ? ('着' + (m._referredTo||'有司') + '议处')
                  : '已发交廷议';
    var memoryLbl = status === 'approved' ? '被准奏'
                  : status === 'rejected' ? '被驳回'
                  : status === 'annotated' ? ('被朱批批示：' + String(m.reply||'').slice(0, 240))
                  : status === 'referred' ? ('被批转给' + (m._referredTo||'有司') + '议处')
                  : '被发交廷议';
    if (m.from && typeof NpcMemorySystem !== 'undefined' && NpcMemorySystem.remember) {
      var _mTitle = m.title ? ('\u3014' + String(m.title).slice(0, 24) + '\u3015') : '';
      var memText = '\u6240\u4E0A\u594F\u758F' + _mTitle + '\u300C' + String(m.content || '').slice(0, 80) + '\u300D' + memoryLbl;
      if (status !== 'annotated' && m.reply) memText += '\uFF0C\u6731\u6279\uFF1A' + String(m.reply).slice(0, 240);
      // \u26052026-07-01\u00B7\u56E0\u679C\u4E32\u8054\u300C\u4E0B\u573A\u300D\u2014\u2014\u6279\u590D\u5BF9\u4E0A\u594F\u8005\u7684\u5904\u5883/\u5FC3\u5883(\u51C6/\u9A73/\u6279\u6CE8/\u8F6C\u4EA4/\u5EF7\u8BAE\u5404\u5F02)\u00B7\u8BA9\u8BB0\u5FC6\u6210\u300C\u6211\u4E0A\u594F\u3014\u9898\u3015\u300EX\u300F\u2192\u7EC8\u5F97Y\u2192\u6731\u6279Z\u2192\u6211\u5904\u5883\u5982\u4F55\u300D\u5B8C\u6574\u56E0\u679C\u5F27\u00B7\u4F9B\u63A8\u6F14\u7EED\u63A5\u4E0D\u5931\u5FC6
      memText += (status === 'approved' ? '\u2014\u2014\u6240\u8BF7\u5F97\u884C\u00B7\u5FD7\u5F97\u610F\u8212' : status === 'rejected' ? '\u2014\u2014\u6240\u8BF7\u89C1\u683C\u00B7\u5FD7\u90C1\u96BE\u7533' : status === 'annotated' ? '\u2014\u2014\u8499\u5723\u7B14\u4EB2\u88C1\u00B7\u656C\u51DB\u53D7\u4E4B' : status === 'referred' ? '\u2014\u2014\u4E8B\u4E0B\u6709\u53F8\u00B7\u60AC\u800C\u5F85\u51B3' : '\u2014\u2014\u4ED8\u8BF8\u5EF7\u8BAE\u00B7\u53EF\u5426\u672A\u535C');
      try { NpcMemorySystem.remember(m.from, memText, fx.emo, 6); } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-index-world');}catch(_){}}
      // referred 也给被转交者留一条记忆
      if (status === 'referred' && m._referredTo) {
        try { NpcMemorySystem.remember(m._referredTo, '\u7687\u5E1D\u5C06' + (m.from||'某人') + '\u7684\u594F\u758F\u6279\u8F6C\u7ED9\u81EA\u5DF1\u8BAE\u5904', '\u5E73', 6); } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-index-world');}catch(_){}}
      }
    }
    if (typeof TM !== 'undefined' && TM.Player && typeof TM.Player.recordActionMemory === 'function') {
      var _selfMemTitle = m.title ? ('〔' + String(m.title).slice(0, 24) + '〕') : '';
      var _selfMemEmo = status === 'approved' ? '喜' : status === 'rejected' ? '怒' : '平';
      TM.Player.recordActionMemory(GM, {
        type: 'memorial',
        emotion: _selfMemEmo,
        importance: 6,
        related: m.from || '',
        event: '批复' + (m.from || '臣属') + '所呈' + _selfMemTitle + '：' + actionLbl + (m.reply ? '（批语：' + String(m.reply).slice(0, 60) + '）' : '')
      });
    }
    try { if (typeof _memorialSendReply === 'function') _memorialSendReply(m, actionLbl); } catch(e){try{window.TM&&TM.errors&&TM.errors.captureSilent(e,'tm-index-world');}catch(_){}}
    // 批复差异化后果·施于上奏者（活臣·非君上·经忠诚/面子闸门）——让准/驳/批/转/廷议各有不同后果，而非「批了等于没批」
    try {
      var _fromCh = (m.from && typeof findCharByName === 'function') ? findCharByName(m.from) : null;
      if (_fromCh && _fromCh.alive !== false && !_fromCh.isPlayer) {
        if (fx.loyalty && typeof adjustCharacterLoyalty === 'function') adjustCharacterLoyalty(_fromCh, fx.loyalty, '奏疏' + actionLbl, { source: 'memorial-disposition' });
        if (fx.face && typeof FaceSystem !== 'undefined' && FaceSystem.changeFace) FaceSystem.changeFace(_fromCh, fx.face, '奏疏' + actionLbl);
        if (fx.stress) _fromCh.stress = Math.max(0, Math.min(100, (Number(_fromCh.stress) || 0) + fx.stress));
      }
    } catch(_dispoFxE) {}
    m._commitApplied = true;
  });
}

// 传召问询——从奏疏直接召唤上奏者对话（远方NPC改为遣使问询）
function _summonForMemorial(memIdx){
  var m=_memResolve(memIdx);
  if(!m||!m.from)return;
  if (_memMarkIllegalPresenter(m, 'summon')) { renderMemorials(); return; }
  var ch=findCharByName(m.from);
  if(!ch){toast('找不到此人');return;}
  var capital = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
  if (ch.location && !_isSameLocation(ch.location, capital)) {
    // 远方NPC——无法面询，提供三个选项
    var bg = document.createElement('div');
    bg.style.cssText = 'position:fixed;inset:0;z-index:1100;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;';
    bg.innerHTML = '<div style="background:var(--color-surface);border:1px solid var(--gold-500);border-radius:var(--radius-lg);padding:1.5rem 2rem;max-width:380px;text-align:center;">'
      + '<div style="font-size:var(--text-sm);color:var(--color-primary);margin-bottom:var(--space-3);">' + escHtml(m.from) + '远在' + escHtml(ch.location) + '，无法当面问询</div>'
      + '<div style="display:flex;flex-direction:column;gap:var(--space-2);">'
      + '<button class="bt bp" onclick="GM._pendingLetterTo=\'' + m.from.replace(/'/g,"\\'") + '\';switchGTab(null,\'gt-letter\');this.closest(\'div[style*=fixed]\').remove();">鸿雁传书——遣使问询</button>'
      + '<button class="bt bs" onclick="_summonRecall(\'' + m.from.replace(/'/g,"\\'") + '\');this.closest(\'div[style*=fixed]\').remove();">召回京师——当面奏对</button>'
      + '<button class="bt" onclick="this.closest(\'div[style*=fixed]\').remove();">取消</button>'
      + '</div></div>';
    document.body.appendChild(bg);
    return;
  }
  // 在京NPC——直接问对
  openWenduiModal(m.from, 'formal', '朕阅你奏疏，所奏之事须当面详禀。');
}
/** 召回远方NPC回京 */
function _summonRecall(name) {
  var ch = findCharByName(name);
  if (!ch) return;
  var capital = (typeof _ltHerePlace === 'function' ? _ltHerePlace() : (GM._capital || '京城'));
  var days = (typeof calcLetterDays === 'function') ? calcLetterDays(capital, ch.location, 'urgent') : 5;
  var dpv = (typeof _getDaysPerTurn === 'function') ? _getDaysPerTurn() : 15;
  var travelTurns = Math.max(1, Math.ceil(days * 2 / dpv)); // 来回=信使到+人赶路
  ch._travelTo = capital;
  ch._travelFrom = ch.location;
  ch._travelArrival = GM.turn + travelTurns;
  // 先派信使通知
  var _nowDay2 = (typeof getCurrentGameDay === 'function') ? getCurrentGameDay() : (GM.turn-1)*dpv;
  var letter = {
    id: (typeof uid === 'function') ? uid() : 'lt_' + Date.now(),
    from: '玩家', to: name,
    fromLocation: capital, toLocation: ch.location,
    content: '着' + name + '即刻回京面圣，所奏之事当面详禀。',
    sentTurn: GM.turn, deliveryTurn: GM.turn + Math.max(1, Math.ceil(days / dpv)),
    replyTurn: GM.turn + travelTurns,
    _sentDay: _nowDay2,
    _deliveryDay: _nowDay2 + days,
    _replyDay: _nowDay2 + travelTurns * dpv,
    _travelDays: days,
    reply: '', status: 'traveling', urgency: 'urgent', letterType: 'formal_edict',
    _sendMode: 'multi_courier', _replyExpected: true,
    _recallOrder: true
  };
  if (!GM.letters) GM.letters = [];
  GM.letters.push(typeof _ltAddressOutgoing === 'function' ? _ltAddressOutgoing(letter, ch) : letter);
  // 编年·召回启程
  // 编年史走 TM.Chronicle 写口(2026-07-04 收口)·时序 push 归一(原 unshift 混写破序)
  if (typeof TM !== 'undefined' && TM.Chronicle) TM.Chronicle.record({
    turn: GM.turn,
    date: GM._gameDate || (typeof getTSText === 'function' ? getTSText(GM.turn) : ''),
    type: '征召回京',
    title: name + ' 奉旨回京',
    content: name + ' 自' + ch.location + ' 奉旨起程回京面圣·预计 ' + Math.ceil(travelTurns * dpv) + ' 日（' + travelTurns + ' 回合）抵京。',
    category: '\u4EBA\u4E8B', tags: ['人事', '召回', '启程', name]
  });
  if (!Array.isArray(GM.qijuHistory)) GM.qijuHistory = [];
  if (typeof TM !== 'undefined' && TM.Qiju) TM.Qiju.recordEntry({
    turn: GM.turn, date: GM._gameDate || '',
    content: '【征召】' + name + ' 奉旨自' + ch.location + ' 回京·预计 ' + Math.ceil(travelTurns * dpv) + ' 日抵达。'
  });
  // 也设新字段以便 v10 pos card 显示
  ch._travelTo = capital;
  ch._travelFrom = ch.location;
  ch._travelStartTurn = GM.turn;
  ch._travelRemainingDays = days;
  ch._travelArrival = GM.turn + travelTurns;
  ch._travelReason = '奉诏召回面圣';
  toast(name + '已奉旨启程回京，约' + Math.ceil(travelTurns * dpv) + '日后抵达');
}
