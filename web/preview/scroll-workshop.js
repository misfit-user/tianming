// 著卷与专业工作台共享同一个案卷。此视图只持有导航、待审文本和短时交互状态。
(function () {
  'use strict';
  const app = window.TM_SCENARIO_EDITOR_RESET_APP, fields = window.TM?.ScrollFields, agent = window.TM?.AuthoringAgent;
  if (!app || !agent || !fields || !HTMLElement.prototype.attachShadow) return;
  const { dict, groupIds, faces, at } = fields;
  const locale=window.TM.ScrollLocale;
  const E = v => String(v ?? '').replace(/[&<>"']/g, k => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[k]);
  const icons = {
    back:"M20 12H4m7-7-7 7 7 7",
    right:"M9 5l7 7-7 7",
    trash:"M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
    copy:"M8 8h12v13H8zM4 16H3V3h12v1",
    more:"M4 12h.15M12 12h.15M20 12h.15",
    book: "M12 6C8 4 5 4 2 5v14q5-2 10 0 5-2 10 0V5q-5-1-10 1v13M5 9l4 .5M15 9.5l4-.5M5 13l4 .5M15 13.5l4-.5",
    man: "M8 8V4q4-3 8 0v4M3 6l5 1h8l5-1M8 7v3a4 4 0 008 0V7M8 14l6 7M16 14l-5 5M3 21l1-5 4-2M16 14l4 2 1 5",
    flag: "M5 22V2M6 5q3-3 8-1t7-1l-3 5 3 5q-3 2-7 0t-8 1M2 22h6",
    court: "M2 10q7-1 10-7 3 6 10 7H2zm0 0-1-2m21 2 1-2M12 2v1M5 11v7m4-7v7m6-7v7m4-7v7M4 18h16M2 21h20",
    map: "M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6 3V5M4 14l2-4 2 3m8 0 2-4 2 5",
    grain: "M12 22V9M12 9q-5-5 0-8 5 3 0 8zm0 6Q4 14 4 7q6 0 8 8zm0 0q8-1 8-8-6 0-8 8zm0 6Q4 20 3 14q7 0 9 7zm0 0q8-1 9-7-7 0-9 7z",
    shield: "M3 5l9-3 9 3v6q0 7-9 11-9-4-9-11zM12 5v14M6 9l6-2 6 2",
    cal: "M5 4h14v17H5zM8 2v4M16 2v4M5 9h14M8 13h8m-8 4h5",
    yin: "M22 12a10 10 0 11-20 0 10 10 0 1120 0zM12 2a5 5 0 100 10 5 5 0 110 10M12 7h.1m-.1 10h.1",
    plus: "M12 4v16M4 12h16",
    down: "M6 9l6 6 6-6",
    check: "M4 12l5 5 11-11",
    search: "M17 10a7 7 0 11-14 0 7 7 0 1114 0zm-2 5 6 6",
    save: "M3 3h14l4 4v14H3zm5 0v6h8V3M7 21v-8h10v8",
    out: "M3 15v5h18v-5M12 3v12M7 10l5 5 5-5",
    into: "M3 15v5h18v-5M12 15V3M7 8l5-5 5 5",
    undo: "M9 5l-6 6 6 6M3 11h11q7 0 7 8",
    redo: "M15 5l6 6-6 6M21 11H10q-7 0-7 8",
    close: "M5 5l14 14M5 19L19 5",
    ribbon: "M7 3h10v18l-5-4-5 4V3zm3 5h4m-4 4h4",
    expand: "M9 3H3v6m0-6 6 6m6-6h6v6m0-6-6 6M3 15v6h6m-6 0 6-6m12 0v6h-6m6 0-6-6",
    brush: "M9 12L18 3q4-2 3 2l-9 10M9 12l3 3c-2 6-6 6-10 6 4-3 1-8 7-9zM15 6l3 3",
    menu: "M3 5h18M3 12h18M3 19h18",
    side: "M3 4h18v16H3zM9 4v16M12 9l3 3-3 3",
    help: "M22 12A10 10 0 112 12a10 10 0 1120 0zm-13-3a3 3 0 116 0c0 3-3 3-3 5m0 3v.3",
    fan: "M12 20Q6 11 1 10q11-16 22 0-5 1-11 10zm0 0L6 6m6 14V3m0 17 6-14M9 17l6 5m0-5-6 5",
    inspect: "M8 3H5v18h14V3h-3M9 2h6v4H9zM8 13l3 3 5-6",
    pin: "M19 10q0 5-7 12-7-7-7-12a7 7 0 1114 0zm-4 0a3 3 0 11-6 0 3 3 0 116 0z",
    scroll: "M6 3a3 3 0 00-3 3v3h5m0 9V6a3 3 0 00-3-3h12a3 3 0 013 3v12a3 3 0 01-3 3H7a3 3 0 01-3-3h10a3 3 0 003 3M11 8h6m-6 4h5"
  };
  const icon = (k) => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[k] + '"/></svg>', btn = (act, label, ic = "", cl = "", attrs = "") => '<button data-act="' + act + '" class="' + cl + '" ' + attrs + ">" + (ic ? icon(ic) : "") + label + "</button>", mini = (act, t, k) => btn(act, "", k, "mini", 'title="' + t + '" aria-label="' + t + '"'), tag = (t) => '<span class="stamp">' + E(t) + "</span>";

  const params = new URLSearchParams(location.search);
  // 由单独的本机验收包标注；完整游戏和原工作台不设置此属性。
  const offline = document.documentElement.hasAttribute?.('data-tm-offline') === true;
  const scrollDoc = window.TM.ScrollDocument;
  const links = window.TM.ScrollLinks, registry=window.TM.ScrollRecords;
  if (!scrollDoc || !links || !registry || !window.TM.ScrollPicker || !window.TM.ScrollWriting || !app.setScrollView) return;
  const { adapter, prepare, commit } = scrollDoc, state = app.state;
  const host = document.createElement('div');
  host.id = 'tm-scroll-editor';
  host.hidden = true;
  const root = host.attachShadow({ mode: 'open' });
  const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
  document.body.append(host);
  root.innerHTML = '<div id="sheet">' +
    '<button class="skip" data-act="focus">跳到编辑区</button><header id="bar"></header>' +
    '<section id="r14DocketCover" aria-label="未打开案卷" hidden></section><div id="desk"><nav id="chapters" aria-label="剧本章目"></nav>'+
    '<div id="r11NavRail" aria-label="卷目已收起" hidden>'+
    '<button id="r11NavRestore" type="button" data-act="navToggle" aria-controls="chapters" aria-expanded="false" aria-label="展开卷目" title="展开卷目">'+icon('side')+'<span aria-hidden="true">卷目</span></button></div><main id="book">' +
    '<aside id="catalog" tabindex="-1" aria-label="卷内目录"></aside><section id="work" tabindex="-1" aria-label="编辑区"></section></main>' +
    '<div id="dockGrip" role="separator" aria-label="调整国师栏宽度" aria-orientation="vertical" aria-controls="adviser" tabindex="0" hidden></div>'+
    '<aside id="adviser" aria-label="国师工作台"></aside></div><nav id="mobile" hidden aria-label="历史快捷操作"></nav>' +
    '<button id="shade" aria-label="关闭侧栏" data-act="shut"></button><dialog id="modal" aria-labelledby="modalTitle"></dialog>' +
    '<div id="toast" role="status" aria-live="polite"></div><input type="file" hidden id="file" accept=".json,application/json"></div>';
  const sheet = $('#sheet'), modal = $('#modal');
  const folio=window.TM.FolioLayout, deskState=window.TM.ScrollDeskState, deskPrefs=deskState?.readPrefs()||{};
  const overviewPane=document.createElement('section');
  overviewPane.id='folioOverview';
  overviewPane.tabIndex=-1;
  overviewPane.setAttribute('aria-label','案卷总览');
  overviewPane.hidden=true;
  $('#book').prepend(overviewPane);
  // 文档工作台只有一套桌面结构。状态属于同一份卷，开关/拖动从不重建国师会话。
  const writePages=[['overview','剧本概述'],['background','时代背景'],['opening','开场叙事']];
  let folioHome=true,folioDesk=true,folioPerson='detail',folioEntryReturn=null,navTucked=!!deskPrefs.tucked,dockRequestWidth=deskPrefs.width||0;
  const navClosedGroups=new Set(deskPrefs.closed||[]),navGroupKeys=['writing','records','simulation'];
  if(dockRequestWidth)sheet.style.setProperty('--r10-user-dock',dockRequestWidth+'px');
  let deskPrefsTimer=0,deskLocationTimer=0;
  function saveDeskPrefs(delayed=false){
    clearTimeout(deskPrefsTimer);
    const save=()=>deskState?.savePrefs({tucked:navTucked,closed:[...navClosedGroups],width:dockRequestWidth});
    if(delayed)deskPrefsTimer=setTimeout(save,150);else save();
  }
  let navScrollTop=0;
  function syncSidebar(){
    sheet.dataset.sidebar=navTucked?'closed':'open';
    const tree=$('#chapters'),rail=$('#r11NavRail');
    tree.inert=navTucked;rail.hidden=!navTucked;
    const command=$('#bar [data-act="navToggle"]');
    if(command){
      command.setAttribute('aria-expanded',String(!navTucked));
      command.title=navTucked?'展开卷目':'收起卷目';
      command.setAttribute('aria-label',command.title);
      command.querySelector('.r11NavCmdLabel').textContent=navTucked?'展开卷目':'卷目';
    }
  }
  function setSidebar(closed){
    if(navTucked===closed)return;
    const prior=root.activeElement,tree=$('#chapters'),old=$('.r10NavScroll');
    if(closed&&old)navScrollTop=old.scrollTop;
    const move=prior=== $('#r11NavRestore') || prior=== $('#bar [data-act="navToggle"]') || tree.contains(prior);
    navTucked=closed;syncSidebar();saveDeskPrefs();
    if(!closed&&old)old.scrollTop=navScrollTop;
    if(move) {
      const visibleButton=closed ? $('#r11NavRestore') : tree.querySelector('.r10NavFold');
      visibleButton?.focus({preventScroll:true});
    }
  }
  function toggleNavGroup(key){
    if(!navGroupKeys.includes(key))return;
    const choice=$('#chapters [data-act="navGroup:'+key+'"]'), list=$('#r11NavGroup-'+key);
    if(!choice||!list)return;
    if(navClosedGroups.has(key))navClosedGroups.delete(key);else navClosedGroups.add(key);
    list.hidden=navClosedGroups.has(key);choice.setAttribute('aria-expanded',String(!list.hidden));saveDeskPrefs();
  }
  sheet.dataset.tmLayout='desktop';
  const rosterWidth=()=>false;
  const registerView=()=>!!group()[3];
  const faceShown=()=>false;
  function writingSpec(){
    return folio && m===0 && folioHome ? groups()[t]?.[1].find(([key])=>writePages.some(([name])=>name===key)) : null;
  }
  function displayDockWidth(w){
    if(!Number.isFinite(w))return;
    const max=Math.max(310,Math.min(520,sheet.clientWidth-790));
    dockRequestWidth=Math.round(Math.max(286,Math.min(max,w)));
    sheet.style.setProperty('--r10-user-dock',dockRequestWidth+'px');
    const grip=$('#dockGrip');
    grip.setAttribute('aria-valuemin','286');grip.setAttribute('aria-valuemax',String(max));
    grip.setAttribute('aria-valuenow',String(dockRequestWidth));saveDeskPrefs(true);
  }
  function layoutMode(){
    if(!folio)return;
    const pane=writingSpec()?'writing':registerView()?(m===1?'people':'register'):'chapter';
    sheet.dataset.folioPart=String(m);sheet.dataset.folioKind=listPath()||'chapter';sheet.dataset.folio=pane;
    sheet.dataset.folioPerson='detail';
    sheet.dataset.dock=folioDesk?'open':'closed';
    syncSidebar();agentDesk.syncFocus();
    overviewPane.hidden=true;
    host.toggleAttribute('data-folio-counsel',deskTab==='review');
    const grip=$('#dockGrip');
    grip.hidden=!folioDesk;
    if(folioDesk && !grip.hasAttribute('aria-valuenow')){
      grip.setAttribute('aria-valuemin','286');grip.setAttribute('aria-valuemax','520');
      requestAnimationFrame(()=>{if(folioDesk)grip.setAttribute('aria-valuenow',String(Math.round($('#adviser').getBoundingClientRect().width)));});
    }
  }
  function editPoint(){return $('#work');}
  function clearDesk(){
    // 旧布局离开整页国师时会关面板；新布局的卷目、地图往返与代理会话互不销毁。
    $('#toast').classList.remove('show');
  }
  function toggleDock(open,focus=true){
    folioDesk=open;folded=!open;
    if(!open){agentDesk.setFocus(false,false);agentDesk.closeReview?.();}
    sheet.classList.toggle('folded',folded);layoutMode();renderBar();
    if (open) renderAI();
    if (focus) (open?$('#adviser .flDeskTitle h2')||$('#adviser button'):$('#bar [data-act="showAI"]'))?.focus({preventScroll:true});
  }
  function wireDockGrip(){
    let drag=null,grip=$('#dockGrip');
    grip.addEventListener('pointerdown',e=>{
      if(e.button!==0||!folioDesk||modal.open)return;
      drag={id:e.pointerId,x:e.clientX,w:$('#adviser').getBoundingClientRect().width,before:dockRequestWidth};
      grip.setPointerCapture(e.pointerId);sheet.dataset.sizing='true';
      e.preventDefault();
    });
    grip.addEventListener('pointermove',e=>{if(drag&&drag.id===e.pointerId)displayDockWidth(drag.w+drag.x-e.clientX);});
    function end(e){
      if(!drag || drag.id!==e.pointerId)return;
      if(e.type==='pointercancel'){
        if(drag.before)displayDockWidth(drag.before);else{dockRequestWidth=0;sheet.style.removeProperty('--r10-user-dock');}
      }
      saveDeskPrefs();drag=null;delete sheet.dataset.sizing;
    }
    grip.addEventListener('pointerup',end);grip.addEventListener('pointercancel',end);grip.addEventListener('lostpointercapture',end);
    grip.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const w=$('#adviser').getBoundingClientRect().width;
      displayDockWidth(e.key==='Home'?286:e.key==='End'?520:w+(e.key==='ArrowLeft'?1:-1)*(e.shiftKey?42:12));
    });
  }
  wireDockGrip();
  function protagonist(opening){
    const who=opening.summary, people=Array.isArray(sc().characters)?sc().characters:[];
    if(!who || opening.issue) return null;
    const possible=people.filter(p=>p&&p.name===who.characterName&&(!who.characterId||p.id===who.characterId));
    return possible.length===1?possible[0]:null;
  }
  const style = document.createElement('style');
  style.textContent = [
    'html[data-tm-scroll] body > :not(#tm-scroll-editor):not(script):not(style):not(link){display:none!important}',
    'html[data-tm-scroll],html[data-tm-scroll] body{margin:0!important;padding:0!important;overflow:hidden!important;width:100%!important;zoom:1!important}',
    '#tm-scroll-editor:not([hidden]){display:block;position:fixed;inset:0;z-index:2147483600}',
    '#tm-scroll-editor[hidden]{display:none!important}',
    '#tm-scroll-resume{margin-inline:8px;background:#5b2516;color:#f9e4b1;border:1px solid #c6a278;padding:6px 10px;cursor:pointer;white-space:nowrap}',
    '#tm-scroll-resume:focus-visible{outline:2px solid #daaa65}'
  ].join('');
  document.head.append(style);
  const resume = document.createElement('button');
  resume.type = 'button';
  resume.id = 'tm-scroll-resume';
  resume.textContent = '书卷视图';
  resume.title = '回到书卷视图（同一案卷）';
  resume.onclick = () => activate(true);

  let active = false, booted = false, cssReady = false, failed = false;
  let atlasArrived = false;
  function openAtlasEntry() {
    if (atlasArrived || !active || !booted || !cssReady || failed || docketClosed() || params.get('tmAtlas') !== '1') return;
    atlasArrived = true;
    // 旧书签没有项目写入权限。图幅包必须有本次选择的一次性通道，仅进入核对页。
    const pack = params.get('from') === 'pack' && /^#atlas-pack=([0-9a-f]{32})$/.exec(location.hash);
    if (pack) {
      try { history.replaceState(history.state,'',location.pathname+location.search); } catch (_) {}
    }
    requestAnimationFrame(()=>{
      if (!active || failed || busy || modal.open || atlasStudio?.active()) return;
      try { mapPage('',false,pack?.[1] || ''); }
      catch (e) { toast(e.message,'error'); }
    });
  }
  let doc, m = 0, r = 0, t = 0, section = 0, query = '', folded = false;
  let pending, manual = '', textDraft = '', reviewNote = '', busy = '', auto = {}, timer;
  let modelTarget, activeModel, atlasStudio, relation, adding;
  let adviserPage=offline?'task':'full', adviserMaterials=[], adviserChosen=null, adviserCompact=false, adviserLastMutation=null;
  let fieldTelemetry=null, fieldRequestId=0;
  function syncLocalTelemetry(){
    const single=!offline&&adviserScope==='field';
    const receipt=pending?.source==='model' && !offline;
    const surface=$('#adviser .gsPrompt') || (receipt?$('#adviser .gsProposal'):null);
    const ticket=fieldTelemetry;
    const current=(single||receipt) && ticket &&
      ticket.path===(receipt?(pending?.plan?.path||pending?.path):manual) && adapter.isLeaseCurrent(ticket.lease);
    window.TM.ScrollComposerTelemetry?.attachLocal(surface,offline,current?ticket.snapshot:null,single||receipt);
  }
  const drafts = new Map(), positions = new Map(), trail=[];
  let deskBookmark=null;
  let auditSheet,checkSheet,startPair;
  const checkView=window.TM.ScrollCheck.create({btn,icon,E});
  let replacement = null, results = [], returnFocus, uploadLease, changedControl;
  let activeIo = null, saveProblem = false, listedProjects = [], shelfDraftBack = null;
  const sc = () => state.scenario;
  const val = p => at(sc(), p);
  const str = p => scalar(val(p));
  const scalar = v => ['string', 'number', 'boolean'].includes(typeof v) ? String(v) : '';
  const titleOf = v => scalar(v?.name) || scalar(v?.title) || '未命名';
  const relational = p => p==='relations' || p==='factionRelations';
  const persons = () => m===1 && section===0;
  const bucketName = () => buckets()[section]?.[1] || group()[1];
  const listTitle = () => ({relations:'人物关系',families:'家族录',items:'物品簿',parties:'党派录',classes:'阶层志',
    factionRelations:'势力关系',rigidHistoryEvents:'历史节点'})[listPath()] || (m===4&&section?'辖区志':m===7 && listPath()?.startsWith('timeline') ? '编年录' : group()[1]);
  let queryView;
  const searchTokens=fields.searchTokens, searchText=fields.searchText;
  const latestSearchView=()=>queryView ||= links.create(sc());
  let searchIdentityMaps=new WeakMap();
  const relationPeers=(x,key)=>['from','to'].map(endpoint=>{
    const rows=key==='relations'?sc().characters:sc().factions;
    const raw=scalar(x?.[endpoint]),id=scalar(x?.[endpoint+'Id']);
    if(!Array.isArray(rows))return raw||'待选';
    let index=searchIdentityMaps.get(rows);
    if(!index){
      index={ids:new Map(),names:new Set()};
      for(const item of rows){
        const id=scalar(item?.id),name=scalar(item?.name);
        if(id)index.ids.set(id,index.ids.has(id)?'':name);
        if(name)index.names.add(name);
      }
      searchIdentityMaps.set(rows,index);
    }
    // 原称不当作编号；仅解析无冲突的明确卷内编号。
    const known=id?index.ids.get(id):index.names.has(raw)?'':index.ids.get(raw);
    return known&&(!id||!raw||raw===known)?known:raw||id||'待选';
  });
  const rowTitle = (x,key=listPath()) => {
    if (key?.startsWith('timeline')) return scalar(x?.name || x?.title || x?.event) || '无题记事';
    if (!relational(key)) return titleOf(x);
    return relationPeers(x,key).join(' → ');
  };
  const glyph=(v,n=1)=>Array.from(String(v||'').trim()).slice(0,n).join('');
  const sealName = () => {
    const node=currentAdmin();
    return glyph(node?.cell?.realm.label||node?.slice?.realm.label||str('dynasty'),2) || '卷';
  };
  const shortName = s => titleOf(s).split('——')[0];
  const group = () => dict[m];
  const buckets = () => fields.buckets(sc(), m);
  const listPath = () => buckets()[section]?.[0];
  const records = () => listPath() && Array.isArray(val(listPath())) ? val(listPath()) : [];
  const base = () => m===4&&section&&adminPath ? adminPath : listPath() ? listPath() + '.' + r : '';
  const entry = () => (m===4&&section&&adminPath ? val(adminPath) : records()[r]) || {};
  const groups = () => {
    const g=fields.groups(sc(),m,base(),section);
    if(m===4&&section) {
      const a=currentAdmin();
      if(a?.cell||a?.slice) {
        for(const b of g){
          b[1]=b[1].filter(([p])=>!a.cell||p!==base()+'.factionName');
          for(const spec of b[1])if(spec[0]===base()+'.name')spec[1]=a.cell?'州县名称':'省道名称';
        }
      }
    }
    return g;
  };
  const fullName = () => listPath() ? rowTitle(entry()) : m === 0 ? shortName(sc()) : group()[0];
  const currentDocket = () => state.projectLibrary.find(x=>x.id===state.currentProjectId);
  const docketClosed = () => state.documentOrigin?.kind==='closed' && !state.currentProjectId;
  const sourceKind = () => ({
    official:'官方原卷副本', import:'导入草稿', new:'新建草稿', runtime:'游戏指定卷副本', closed:'未打开案卷'
  })[state.documentOrigin?.kind] || '本机草稿';
  const origin = () => state.currentProjectId ? '本机存卷' : sourceKind();
  const docketTitle = () => currentDocket()?.name || shortName(sc());
  const docketRevision = (item=currentDocket()) => state.currentProjectId && (!item || item.id===state.currentProjectId) ?
    state.workbenchRoot?.revision || item?.revision : item?.revision;
  const sideDraft = () => !!(agentDesk.pending() || pending && !pending.partial || drafts.size || instructions.size || adviserMaterials.length);
  const titledDraft = () => !state.currentProjectId && ['new','import'].includes(state.documentOrigin?.kind);
  const hasDraft = () => !docketClosed() && (state.dirty || titledDraft() || sideDraft() || !!changedControl || saveProblem);
  const activePath = () => $('#pathLabel')?.dataset?.source || base() || groups()[t]?.[1]?.[0]?.[0] || 'name';

  // The selection is an address in this scenario, not a copied administrative record.
  // Resolve its stable ID again after an undo/transfer, since the array index may change.
  let adminPath='',adminId='',atlasBookmark=null,atlasOrigin=null,adminMapStage=null;
  const atlasTargetKey=target=>typeof target==='string'?target:target?.id||(
    target?.scope?JSON.stringify([target.owner,target.scope]):'');
  function mapReturn(target) {
    return atlasBookmark && atlasBookmark.document===doc && atlasTargetKey(target)===atlasBookmark.key ? atlasBookmark.view : null;
  }
  // Registry and atlas are two views of the same current revision. Share one derived
  // index, not a mutable copy of the map. Even same-object edits invalidate via lease.
  let atlasRead=null;
  function atlasCatalog(lease=adapter.captureLease()){
    if(!atlasRead||!adapter.isLeaseCurrent(atlasRead.lease,true)){
      atlasRead={lease,idx:window.TM.ScrollAtlasModel.index(lease.scenario),admin:null};
    }
    return atlasRead;
  }
  function adminIndex(){
    const s=sc(),M=window.TM.ScrollAtlasModel;
    if(!M?.jurisdictions||!s)return null;
    const catalog=atlasCatalog();
    return catalog.admin||(catalog.admin=M.jurisdictions(s,catalog.idx));
  }
  const currentAdmin=()=>m===4&&section>0?adminIndex()?.byPath.get(base()):null;
  function selectAdminNode(slot,reset=false){
    if(!slot)return false;
    const roots=fields.buckets(sc(),4),root=slot.rootKey?'adminHierarchy.'+slot.rootKey+'.divisions':'adminHierarchy';
    const n=roots.findIndex(x=>x[0]===root),pos=slot.path[slot.rootKey?3:1];
    if(n<1||!Number.isInteger(pos)||!val(slot.pathKey))return false;
    if(reset)setPosition(4,pos,0,n);
    r=pos;section=n;adminPath=slot.pathKey;adminId=scalar(slot.node.id);
    state.selectedModuleId=groupIds[4];state.selectedField='adminHierarchy';state.selectedEntityIndex=pos;
    return true;
  }
  function focusAdmin(slot) {
    if(!slot||!selectAdminNode(slot,true))throw Error('这条行政登记已变化，请重新定位。');
    // 从图面或辖区目录直达登记时，手机必须落在详情，而不是隐藏详情的名单。
    if(folio){folioPerson='detail';folioEntryReturn=null;clearDesk();}
    shut();close();render();$('#work').focus({preventScroll:true});
  }
  function adminSearch(){
    const tree=adminIndex(),q=searchTokens(query);
    if(!tree)return null;
    const all=tree.slots.filter(slot=>slot.pathKey.startsWith(listPath()+'.'));
    const rows=all.filter(slot=>matches(q,searchText(recordWords(slot.node,slot.pathKey,4),
      slot.parent?.node.name,slot.cell?.id,slot.slice?.id,slot.cell?.slice?.label)));
    const counts=new Map();
    for(const slot of rows) {
      const name=titleOf(slot.node)+' / '+(slot.parent?.node.name||bucketName());
      counts.set(name,(counts.get(name)||0)+1);
    }
    $('#rowCount').textContent=rows.length+' / '+all.length;
    return rows.map(slot=>{
      const name=titleOf(slot.node),parent=slot.parent?.node.name||bucketName();
      const id=slot.cell?.id||slot.node.id||'';
      const disambiguate=counts.get(name+' / '+parent)>1;
      return btn('adminOpen:'+slot.i,'<span class="rowTxt"><b>'+E(name)+'</b><small>'+E(parent)+
        (disambiguate?' · '+E(id||'第 '+(slot.i+1)+' 条'):'')+'</small></span>',
        '',slot.pathKey===base()?'row sel':'row','data-admin-search="'+E(id)+'"'+(slot.pathKey===base()?' aria-current="true"':''));
    }).join('')||'<p class="nothing">没有匹配的辖区。可查地名、上级辖区或编号。</p>'+btn('clear','清空查找','search','inkBtn');
  }
  function adminPanel(readOnly=false){
    if(m!==4)return '';
    const j=adminIndex(),a=currentAdmin();
    if(!j)return '';
    if(!section) {
      const first=j.slots.find(o=>o.slice||o.cell);
      return first?'<div class="adminBridge adminCity">'+btn('adminOpen:'+first.i,'查看辖区与舆图','map','inkBtn')+
        '<small>'+j.idx.circuits.size+' 省道 · '+j.idx.cells.length+' 地块</small></div>':'';
    }
    if(!a)return '';
    const M=window.TM.ScrollAtlasModel,c=a.cell,s=a.slice;
    const title=c?'州县':s?'省道':'行政登记',known=c?.id||s?.id;
    const controls=[];
    const opt=(v,label,selected,disabled='')=>'<option value="'+E(v)+'"'+(selected?' selected':'')+(disabled?' disabled':'')+'>'+E(label)+'</option>';
    if(c&&!c.why&&!readOnly) {
      const available=M.circuitOptions(sc(),j.idx,c,j);
      controls.push('<label>归属势力<select id="adminOwner" data-admin-change="ownerId" aria-label="归属势力">'+
        (!j.idx.factions.has(c.owner)?opt('',c.realm.label,true,true):'')+[...j.idx.factions.values()].map(f=>opt(f.id,f.name,f.id===c.owner,f.why)).join('')+'</select></label>');
      controls.push('<label>上级省道<select id="adminCircuit" data-admin-change="circuitId" aria-label="上级省道"'+(available.why?' disabled':'')+'>'+
        opt(c.slice.id,c.slice.label,true)+available.rows.map(p=>opt(p.id,p.label+(available.rows.some(x=>x!==p&&x.label===p.label)?' · '+p.id:''),false)).join('')+'</select></label>');
      controls.push('<label>地形<select id="adminTerrain" data-admin-change="terrain" aria-label="地形">'+
        (!c.r.terrain?opt('','未设定',true,true):'')+M.terrainOptions(j.idx).map(x=>opt(x,M.terrainLabel(x),x===c.r.terrain)).join('')+'</select></label>');
      if(available.why)controls.push('<p>'+E(available.why)+'</p>');
    }
    const children=a.children.filter(k=>k.cell||k.slice),split=s&&s.cells.length!==s.circuit.members.length;
    const parent=a.parent;
    return '<section class="adminBridge" id="atlasAdmin" aria-label="辖区与舆图" data-admin-id="'+E(a.node.id||'')+'" data-region-id="'+E(c?.id||'')+'">'+
      '<div class="abHeading"><div class="abHeadingText"><small class="abKicker">舆图绑定 · '+title+'</small>'+
      '<b>地图关联</b><small>'+E(c?.realm.label||s?.realm.label||bucketName())+'</small></div>'+
      (known?'<div class="abActions">'+btn('mapHere',mapReturn(j.link(a))?'返回舆图原位':'在舆图上定位','pin','inkBtn abMap')+
        btn('adminCounsel','交办给国师','fan','inkBtn abCounsel','title="带入当前辖区，预填核对登记；不会自动发送或改动"')+'</div>':'')+'</div>'+
      (parent?'<div class="abAncestor"><span>上一级</span>'+btn('adminOpen:'+parent.i,E(titleOf(parent.node)),'back','abParent')+'</div>':'')+
      (readOnly&&c?studioReadFacts([['归属势力',c.realm.label],['上级省道',c.slice.label],
        ['地形',c.r.terrain?M.terrainLabel(c.r.terrain):'未设定']]):'')+
      (controls.length?'<div class="abFields">'+controls.join('')+'</div><small>更改会先弹出核对；确认应用后，舆图也会更新。</small>':'')+
      (s?'<p>辖下 '+s.cells.length+' 州县'+(split?'。本省道跨势力，更名影响同编号的 '+s.circuit.members.length+' 个州县。':'。省道名称与舆图同步。')+'</p>':'')+
      ((known||a.node.id)?'<details class="abIdentity"><summary>查看辖区编号</summary><code>'+E(known||a.node.id)+'</code></details>':'')+
      (c?.why?'<p>'+E(c.why)+'</p>':'')+
      (!known?'<p>这条记录没有唯一的地块或省道绑定，不会按名称推断。</p>':'')+
      (children.length?'<h3 class="abChildrenTitle">下辖州县 <small>'+children.length+' 处</small></h3><div class="abChildren" aria-label="下辖地区">'+children.map(o=>btn('adminOpen:'+o.i,E(titleOf(o.node)),'right','','data-admin-child="'+E(o.cell?.id||o.node.id)+'" title="'+E(o.node.id)+'"')).join('')+'</div>':'')+'</section>';
  }
  function writeAdmin(command){
    const lease=adapter.captureLease();
    const result=app.applyMapPatch(null,{scrollAtlas:{...command,lease}});
    if(!result?.ok)throw Error('未能更新这处登记，原卷未变。');
    return result;
  }
  function changeAdminControl(control) {
    if(!flush())return;
    const a=currentAdmin(),c=a?.cell,key=control.dataset.adminChange;
    if(!c||!['ownerId','circuitId','terrain'].includes(key)||!control.isConnected)return;
    const next=control.value,to=control.selectedOptions[0]?.textContent;
    const from=key==='circuitId'?c.slice.id:key==='ownerId'?c.owner:c.r.terrain||'';
    control.value=from;
    if(!next||next===from||!to)return;
    const was=control.selectedOptions[0]?.textContent||'未设定';
    const label={ownerId:'归属势力',circuitId:'上级省道',terrain:'地形'}[key];
    const scope=key==='ownerId'?'归属和对应行政登记随地块转移，不改地名或地理省道。':
      key==='circuitId'?'同步改上级省道与行政绑定，不改归属或边界。':'同步修改地图地形与关联登记，不改边界。';
    const command=key==='circuitId'?{kind:'jurisdiction',id:c.id,circuitId:next}:
      {kind:'cell',id:c.id,values:{[key]:next}};
    dialog('核对辖区改动','<div class="abReview"><p><b>'+E(c.label)+'</b> · '+E(c.id)+'</p>'+
      '<p>'+E(label)+'：<del>'+E(was)+'</del> → <ins>'+E(to)+'</ins></p>'+
      '<p>'+E(scope)+' 目前尚未写入。</p></div><div class="actions">'+
      btn('close','不改','','inkBtn')+btn('applyAdminMap','应用并同步','check','vermilion')+'</div>');
    adminMapStage={lease:adapter.captureLease(),command,focus:control.id};
    $('#modal .actions [data-act="close"]')?.focus();
  }
  function applyAdminMap() {
    const stage=adminMapStage;
    if(!stage)return;
    try {
      scrollDoc.requireCurrent(stage.lease);
      if(currentAdmin()?.cell?.id!==stage.command.id)throw Error('当前辖区已变化，请重新核对。');
      const result=writeAdmin(stage.command);
      close();$('#'+stage.focus)?.focus({preventScroll:true});
      toast(result.detail+' · 已同步到舆图，可撤销。');
    } catch(err){
      const notice=$('#modal .message');
      notice.dataset.tone='error';notice.textContent=err.message;
    }
  }
  function boundAdminName(path,value) {
    if(m!==4||!section||!path.endsWith('.name'))return null;
    const slot=adminIndex()?.byPath.get(path.slice(0,-5));
    if(!slot)return null;
    if(slot.conflict)throw Error('对应的地块或省道编号有冲突，不能安全改名。');
    if(!slot.cell&&!slot.slice){
      if(slot.node.mapAccounting?.logicalRegionId)throw Error('该条目的地块登记不唯一，请先核对编号。');
      return null;
    }
    if(value!==value.trim())throw Error('地名前后不能有空格。');
    return slot.cell?{kind:'cell',id:slot.cell.id,values:{name:value}}:{kind:'circuit',id:slot.slice.id,name:value};
  }

  const enroll=window.TM.ScrollEnroll.form({$,btn,icon,E,sc});
  const additions=new WeakMap();
  const picker = window.TM.ScrollPicker.create({$, $$, btn, icon, E, face, dialog, sc, confirm:commitChoice,
    inspect:inspectBinding,focused:()=>root.activeElement});
  const writer = window.TM.ScrollWriting.create({$,btn,E,dialog,close,val,save,toast,
    restore(path,edited,origin,range) {
      if (origin) {
        if (!adapter.isLeaseCurrent(origin.lease) || writingSpec()?.[0]!==path) return;
        if (edited || !adapter.isLeaseCurrent(origin.lease,true)) render({...origin.view,path});
        const field=$('#work .r10Text');
        if (!field || field.dataset.path!==path) return;
        const writing=window.TM.ScrollWriting, area=deskScrollBox();
        field.focus({preventScroll:true});
        writing.setCaret(field,edited?range:origin.range);
        requestAnimationFrame(()=>{
          if (modal.open || root.activeElement!==field || !adapter.isLeaseCurrent(origin.lease)) return;
          if (edited) writing.revealCaret(field,area);
          else {
            field.scrollTop=origin.inputScroll;
            area.scrollTop=origin.view.scroll;
          }
        });
        return;
      }
      if (edited) render({...captureView(),path});
      else nodeFor(path)?.focus({preventScroll:true});
      nodeFor(path)?.scrollIntoView?.({block:'nearest'});
    }});
  const reader = window.TM.ScrollWriting.reader({$,btn,E,dialog,field:val,
    write(path,label) {
      locate({m:0,section:0,r:0,t:0,path});
      if (!nodeFor(path)?.matches?.('textarea')) return;
      writer.open(path,label,fullName());
    }});
  let viewTable, earlyStatus;
  function toast(text, tone) {
    if (!active) return;
    if (!booted) { if (tone === 'warn' || tone === 'error') earlyStatus = {text,tone}; return; }
    if (atlasStudio?.active() && !modal.open) {
      if (tone==='warn'||tone==='error'||/^已入库/.test(String(text||''))) atlasStudio.notify?.(String(text||''),tone==='error');
      return;
    }
    const n = $('#toast');
    n.dataset.inline='false';
    if (modal.open) {
      const note = $('#modal .message');
      if (note) {
        note.textContent=text;note.dataset.tone=tone||'';
        if (tone==='error' && modal.classList.contains('editForm')) modal.querySelector('.inside').scrollTop=0;
        return;
      }
    }
    const message=String(text || "");
    n.title=message;
    n.textContent=/^已(?:撤销|重做)：/.test(message) ?
      message.replace("手工编辑 · ","").replace(/ · [a-zA-Z][\w]*(?:\.[\w-]+)+$/,"") : message;
    n.dataset.tone = tone || '';
    n.classList.add('show');
    // 反馈固定占用卷首的说明行，不遮字段、校验提示与手机的操作栏。
    if (!tone || tone==='good' || tone==='ok' || tone==='success') {
      n.dataset.tone='';
      placeReceipt();
    }
    clearTimeout(timer);
    timer = setTimeout(() => n.classList.remove('show'), tone === 'error' ? 6500 : 3000);
  }
  function placeReceipt() {
    const n=$('#toast'), title=$('#work .hero'), note=$('#work .hero p');
    if (!n || n.dataset.tone || !n.classList.contains?.('show') || !n.style) return;
    const box=title?.getBoundingClientRect?.(), line=note?.getBoundingClientRect?.();
    const present=!!(box && line && box.width && box.height);
    n.dataset.inline=present?'true':'false';
    if (present) {
      n.style.setProperty('--receipt-left',Math.round(box.left+9)+'px');
      n.style.setProperty('--receipt-width',Math.max(80,Math.round(box.width-62))+'px');
      n.style.setProperty('--receipt-top',Math.round(line.height ? Math.min(box.bottom-35,line.top-3) : box.top+10)+'px');
    }
  }
  function summary() {
    if (busy) return busy;
    if (docketClosed()) return auto.mode==='error' ? '合卷状态未记住' : '未打开案卷';
    if (saveProblem) return saveProblem==='verify' ? '保存回执待核对' : '未确认入库';
    if (changedControl) return changedControl.getAttribute?.('aria-invalid') ? '有待纠正的输入' : '编辑中 · 未入库';
    if (auto.mode === 'error') return state.currentProjectId && !state.dirty ? '已入库 · 恢复点未更新' : '未入库 · 恢复点写入失败';
    if (state.dirty || titledDraft()) return auto.mode==='saved' ? '已存恢复点 · 未入库' :
      auto.mode==='saving' ? '正在写恢复点 · 未入库' : '未入库';
    if (auto.mode === 'separate') return '已入库 · 请从库中打开';
    if (state.currentProjectId) return '已入库'+(docketRevision()?' · 修订 '+docketRevision():'');
    return sourceKind()+' · 未入库';
  }
  function indicate(v) {
    auto = { ...v };
    const s = $('.saveState');
    if (s) { s.textContent = summary(); s.title = v.message || '查看草稿与案卷库状态'; }
    syncShelfCurrent();
    indicatePassiveState();
    const compact = $('.stateCompact');
    if (compact) compact.textContent=summary();
    const stamp=$('#folioOverview .flSaveStamp');if(stamp)stamp.textContent=summary();
    if (v.mode === 'separate') toast(v.message,'warn');
    if (v.mode === 'error') toast(v.message || '自动保存失败，请导出 JSON。', 'error');
  }
  function setPosition(i, index = 0, tab = 0, bucket = 0) {
    if (m!==i || index!==r || bucket!==section) {
      // 自动校阅仅属于当前人物，不把别人的结局建议带到下一项；人手拟稿另外保存。
      if (pending?.partial) pending=null;
      reviewNote='';
    }
    adminPath=adminId='';
    bookEditor=null;m = i; r = index; t = tab; section = bucket; query = ''; manual = '';
    const p = base() || groups()[t]?.[1]?.[0]?.[0] || group()[3] || 'name';
    state.selectedModuleId = groupIds[m];
    state.selectedField = p.split('.')[0];
    state.selectedEntityIndex = r;
  }
  const deskScrollBox=()=>$('#work .r10Writer')||$('#work .fieldsWrap');
  function recordDeskPlace(){
    if(!deskState||!active||!booted||failed||doc!==adapter.captureLease().document||atlasStudio?.active())return;
    const owner=app.getAuthoringSessionScope?.();
    if(!owner?.key)return;
    deskState.remember(owner.key,{module:groupIds[m],bucket:listPath()||'',tab:t,row:r,
      id:deskState.identity(entry()),admin:adminId||'',revision:owner.revision,
      list:$('#rows')?.scrollTop||0,scroll:deskScrollBox()?.scrollTop||0,tabScroll:$('.tabs')?.scrollLeft||0});
  }
  function recoverDeskPlace(){
    if(!deskState)return null;
    const owner=app.getAuthoringSessionScope?.(), saved=deskState.recall(owner?.key);
    const chapter=saved ? groupIds.indexOf(saved.module) : -1;
    if(chapter<0)return null;
    const bucket=fields.buckets(sc(),chapter).findIndex(row=>(row[0]||'')===saved.bucket);
    // Paths may change alongside a revised scenario; never select an old numeric entity offset as a guess.
    if(bucket<0)return null;
    setPosition(chapter,0,0,bucket);
    const rows=records(), match=deskState.recordIndex(rows,saved,owner.revision);
    if(m===4&&section&&saved.admin)selectAdminNode(adminIndex()?.unique(saved.admin));
    else if(match>=0)r=match;
    if(groups()[saved.tab])t=saved.tab;
    state.selectedEntityIndex=r;state.selectedField=(base()||groups()[t]?.[1]?.[0]?.[0]||'name').split('.')[0];
    const exact=!listPath()||match>=0||adminId&&adminId===saved.admin;
    return {list:exact?saved.list:0,scroll:exact?saved.scroll:0,tab:saved.tabScroll};
  }
  function refresh() {
    if (!active) return;
    queryView=null;searchIdentityMaps=new WeakMap();
    const next = adapter.captureLease().document;
    const restore = next === doc ? captureView() : null;
    let reopened=null;
    if (next !== doc) {
      const takingSession=app.isAuthoringSessionOpening?.()===true;
      folioHome=true;folioPerson='list';folioEntryReturn=null;clearDesk();
      if(!takingSession && agentDesk.focused())agentDesk.setFocus(false,false);
      agentDesk.documentChanged();
      positions.clear(); trail.length=0; auditSheet=null;deskBookmark=null;
      atlasBookmark=atlasOrigin=adminMapStage=atlasRead=null;
      registry.invalidate();
      deskTab='review';
      adviserScope=offline?'local':'agent';
      deskSerial++;
      doc = next;
      pending = replacement = changedControl = null;
      saveProblem = false; exportIntent=null;
      drafts.clear(); instructions.clear(); askPlans.clear(); taskLog.length=0; adviserReceipt=''; textDraft = reviewNote = '';
      // 正式工坊直接停靠已有国师会话与附件/权限；离线包仍从本机交办／演练进入，不开放模型发送。
      if(takingSession){folioDesk=true;folded=false;}
      adviserPage=offline&&!takingSession?'task':'full';adviserMaterials=[];adviserChosen=null;adviserLastMutation=null;fieldTelemetry=null;
      // 新卷从总览起笔，不再写死某位人物或预塞一份改文。
      setPosition(state.documentOrigin?.kind==='import' && Array.isArray(sc().characters) && sc().characters.length ? 1 : 0,0);
      reopened=recoverDeskPlace();
    }
    if (!buckets()[section]) section = 0;
    r = Math.max(0, Math.min(r, records().length - 1));
    if (!groups()[t]) t = 0;
    render(restore||reopened);
    if (!restore && !docketClosed()) recoverOfflineCounsel();
  }
  async function recoverOfflineCounsel(){
    // 离线包起始仍不开放模型；只有此案卷有真实本机存续指针，才展示恢复的演练会话。
    if(!offline||!rehearsal||!window.TM.AuthoringWorkSessions?.active)return;
    const lease=adapter.captureLease(), scope=app.getAuthoringSessionScope?.();
    if(!scope?.durable)return;
    try{
      const activeThread=await window.TM.AuthoringWorkSessions.active(scope.key);
      if(!activeThread?.id||!active||busy||modal.open||pending||!folioDesk||deskTab!=='review'||
           !adapter.isLeaseCurrent(lease)||app.getAuthoringSessionScope?.().key!==scope.key||adviserPage!=='task'||
           ($('#instructions')?.value||'').trim())return;
      adviserPage='full';
      renderAI();
    }catch(_){
      // 会话存储不可读时，原有手工工坊、测试模式和保存导出仍可用。
    }
  }
  // 专业表单仅有顶层字段和行号，无法表示诸如军务 / 初始军队 / 第 2 行的上下文。
  // 只交给正式适配器白名单路径，不传正文、材料、搜索词或待审稿；换卷时按本卷重新求值。
  function selection() {
    if (!active || failed || atlasStudio?.active() || adapter.captureLease().document!==doc) return {};
    const collection=listPath()||'',record=base();
    const target=$('#pathLabel')?.dataset.source||'';
    const field=target && groups().some(([,rows])=>rows.some(([path])=>target===path))?target:'';
    const selected=record && val(record) && typeof val(record)==='object'?record:'';
    return {module:group()[0],collection,record:selected,field:collection&&!selected?'':field};
  }
  function authoringSwitchStatus(){
    if(!active||!booted||atlasStudio?.active()||docketClosed())return '请先打开案卷并回到剧本编辑台。';
    if(busy||modal.open||writer.active())return '请先关闭正在编辑的窗口，或等当前操作结束。';
    if(changedControl||drafts.size||instructions.size||adviserMaterials.length||pending&&!pending.partial)
      return '正文或交办入口还有未处理的编辑。请先应用、保存或放弃，再切换案卷。';
    return '';
  }
  const view = { refresh, indicator: indicate, status: toast, canPatch: fields.canPatch, selection, authoringSwitchStatus };
  function activate(fromOld) {
    if (failed || active) return;
    active = true;
    host.setAttribute('data-view','scroll');
    app.setScrollView(view);
    if (fromOld && doc === adapter.captureLease().document) {
      const j = groupIds.indexOf(state.selectedModuleId);
      if (j >= 0) {
        const idx = [0, state._folioSel, state._facFolioSel, 0, 0, 0, state._genSel?.troops, state._genSel?.events][j];
        setPosition(j, Number(idx ?? state.selectedEntityIndex) || 0, j === m ? t : 0, j === m ? section : 0);
      }
    }
    if (cssReady) show();
    if (fromOld) { refresh(); sheet.dataset.ready='true'; }
  }
  function show() {
    if (!active || !cssReady) return;
    host.hidden = false;
    document.documentElement.setAttribute('data-tm-scroll', '');
    revealSelection();
    openAtlasEntry();
    if (!$('#bar').childElementCount) $('#bar').textContent = '正在开卷，查找本机草稿…';
  }
  function classic(path = activePath(), guoshi = false) {
    if (window.TM.ScrollSources && !window.TM_OFFICIAL_SCENARIOS) {
      return run('正在装入专业表单与原卷对照…',async()=> {
        await window.TM.ScrollSources.all();
        classic(path,guoshi);
      });
    }
    close(); shut(); trail.length=0;
    agentDesk.release();
    if (adviserPage==='full') adviserPage='task';
    active = false;
    registry.invalidate();deskSerial++;
    app.setScrollView(null);
    document.documentElement.removeAttribute('data-tm-scroll');
    host.hidden = true;
    host.removeAttribute('data-view');
    document.dispatchEvent(new Event('tm-scroll-professional'));
    app.revealPath(path);
    if (guoshi && !offline) {
      const ui=window.TM_AuthoringAgentUI;
      ui?.open();
      const text=instructions.get(taskKey());
      if (text && !ui?._ui?.running && !ui?._ui?.els?.req?.value)
        ui?.ask?.(text,{run:false,status:'已带入案侧要求，尚未发送。'});
      if (guoshi==='settings') ui?.sheet?.('settings');
    }
    else resume.focus({ preventScroll: true });
  }
  function fallback(error) {
    console.error('[著卷] 已保留原工作台', error);
    failed = true;
    resume.remove();
    if (active) classic('name');
  }
  const sheetLink = document.createElement('link');
  sheetLink.rel = 'stylesheet';
  sheetLink.href = 'scroll-workshop.css?v=workshop-r18-desktop-review';
  let layoutLayers=0;
  const readyLayout=()=>{if(++layoutLayers===3){cssReady=true;show();}};
  sheetLink.onload=readyLayout;
  sheetLink.onerror = () => fallback('书卷样式未加载');
  root.append(sheetLink);
  const adviserStyle=document.createElement('link');
  adviserStyle.rel='stylesheet';
  adviserStyle.href='scroll-adviser.css?v=workshop-r11';
  root.append(adviserStyle);
  const diffStyle=document.createElement('link');
  diffStyle.rel='stylesheet';diffStyle.href='scroll-agent-diff.css?v=workshop-r14-review';
  root.append(diffStyle);
  const telemetryStyle=document.createElement('link');
  telemetryStyle.rel='stylesheet';
  telemetryStyle.href='scroll-composer-telemetry.css?v=workshop-r11';
  root.append(telemetryStyle);
  const atlasStyle=document.createElement('link');
  atlasStyle.rel='stylesheet';
  atlasStyle.href='scroll-atlas.css?v=workshop-atlas-review-location';
  root.append(atlasStyle);
  // 青缃：材质与插图独立于编辑和地图；装饰样式缺失仍保留书卷交互。
  const folioStyle=document.createElement('link');
  folioStyle.rel='stylesheet';
  folioStyle.href='scroll-folio.css?v=20261215-r7';
  root.append(folioStyle);
  const folioCSS=document.createElement('link');
  folioCSS.rel='stylesheet';folioCSS.href='folio-shell.css?v=20261215-r7';
  root.append(folioCSS);
  const supportCss=document.createElement('link');
  supportCss.rel='stylesheet';supportCss.href='scroll-support.css?v=workshop-r16';
  root.append(supportCss);
  const bookStyle=document.createElement('link');
  bookStyle.rel='stylesheet';bookStyle.href='scroll-book-triptych.css?v=book-triptych-1';root.append(bookStyle);
  const dutyCss=document.createElement('link');dutyCss.rel='stylesheet';dutyCss.href='scroll-duty-picker.css?v=workshop-r21-office';root.append(dutyCss);
  const shanhai=document.createElement('link');
  shanhai.rel='stylesheet';shanhai.href='shanhai.css?v=workshop-r9';root.append(shanhai);
  const journal=document.createElement('link');
  journal.rel='stylesheet';journal.href='journal.css?v=workshop-r11';
  journal.onload=readyLayout;journal.onerror=()=>fallback('墨案工作台样式未加载');root.append(journal);
  const focusCSS=document.createElement('link');
  focusCSS.rel='stylesheet';focusCSS.href='scroll-counsel-focus.css?v=workshop-r13';root.append(focusCSS);
  const inkCSS=document.createElement('link');
  inkCSS.rel='stylesheet';inkCSS.href='scroll-desk-ink.css?v=workshop-r16';root.append(inkCSS);
  const docketCSS=document.createElement('link');
  docketCSS.rel='stylesheet';docketCSS.href='scroll-dockets.css?v=workshop-r16';root.append(docketCSS);
  const finishCSS=document.createElement('link');
  finishCSS.rel='stylesheet';finishCSS.href='scroll-r17-finish.css?v=treasury-ledger-1';
  finishCSS.onload=readyLayout;finishCSS.onerror=readyLayout; // Optional finish: keep the fully functional R16a surfaces on failure.
  root.append(finishCSS);
  const checkExportCSS=document.createElement('link');
  checkExportCSS.rel='stylesheet';checkExportCSS.href='scroll-check-export.css?v=workshop-export-repair-1';
  root.append(checkExportCSS);
  const eventCSS=document.createElement('link');
  eventCSS.rel='stylesheet';eventCSS.href='scroll-event-desk.css?v=event-desk-1';
  root.append(eventCSS);
  const atlasWideCSS=document.createElement('link');atlasWideCSS.rel='stylesheet';atlasWideCSS.href='scroll-r7-atlas-layout.css?v=workshop-r19';root.append(atlasWideCSS);
  const studioCSS=document.createElement('link');
  studioCSS.rel='stylesheet';studioCSS.href='scroll-complete-studio.css?v=workshop-register-reading';root.append(studioCSS);
  if(document.head?.append){const agentStyle=studioCSS.cloneNode?.();
    if(agentStyle){host.setAttribute('data-studio-complete','');document.head.append(agentStyle);}
  }
  if (params.get('tmWorkshop') === 'scroll') activate(false);
  document.addEventListener('DOMContentLoaded', () => {
    if (failed) return;
    const ribbon = document.querySelector('.top-ribbon');
    if (ribbon) {
      const actions = ribbon.querySelector('.top-actions');
      if (actions) actions.before(resume); else ribbon.append(resume);
    }
    if (location.protocol !== 'file:') import('../ui/kit/ornaments.js').then(o => o.installOrnaments()).catch(() => {});
    if (document.body.dataset.scenarioEditorResetApp === 'ready') onReady();
    else {
      const obs = new MutationObserver(() => {
        if (document.body.dataset.scenarioEditorResetApp === 'ready') { obs.disconnect(); onReady(); }
      });
      obs.observe(document.body, { attributes: true, attributeFilter: ['data-scenario-editor-reset-app'] });
    }
  });
  async function onReady() {
    // Wait a bounded interval for the tiny UI bookmark, not for a user event or a backend.
    await deskState?.start();
    const savedUI=deskState?.readPrefs();
    if(savedUI){
      navTucked=savedUI.tucked;navClosedGroups.clear();for(const key of savedUI.closed)navClosedGroups.add(key);
      dockRequestWidth=savedUI.width;
      if(dockRequestWidth)sheet.style.setProperty('--r10-user-dock',dockRequestWidth+'px');
      else sheet.style.removeProperty('--r10-user-dock');
    }
    booted = true;
    if (!active) return;
    if (!doc) refresh();
    else render(recoverDeskPlace());
    sheet.dataset.ready = 'true';
    openAtlasEntry();
    if (offline && window.parent !== window) {
      // 仅向随包的宽窄预览器通知就绪，不携带剧本内容、编号或用户数据。
      window.parent.postMessage('tm-scroll-ready-v2',location.protocol==='file:'?'*':location.origin);
    }
    if (earlyStatus) { toast(earlyStatus.text,earlyStatus.tone); earlyStatus=null; }
    if (auto.mode === 'error') toast(auto.message || '草稿无法保存，请用导出。', 'error');
  }

  function renderBar() {
    const title=docketClosed()?'案卷库':docketTitle(), status=summary();
    const draft=docketClosed()?null:sc();
    const map=draft?.map?.regions?.length?draft.map:draft?.mapData;
    const mapDoor=map&&window.TM.ScrollAtlasRelief?.frame(map)?
      btn('map','<span class="atDoorArt" aria-hidden="true"></span>舆图','','r10Mode atDoor','aria-label="舆图：直接进入本卷地图" title="点击地图进入"'):
      btn('map','舆图','map','r10Mode');
    const library=docketClosed()?'':'<span class="deskLibrary">案卷库</span>';
    const selected=library+'<b>'+E(title)+'</b>'+icon('down')+'<small class="stateCompact">'+E(status)+'</small>';
    const mode=(act,name,ic,current)=>btn(act,name,ic,'r10Mode'+(current?' current':''),current?'aria-current="page"':'');
    $('#bar').innerHTML='<div class="r10Titlebar"><div class="brand"><span class="seal" aria-hidden="true">天命</span><h1>剧本工坊</h1></div>'+
      btn('switch',selected,'','switch','aria-haspopup="dialog" aria-label="打开案卷库：切换、新建或导入"')+
      '<span class="stateOrigin">'+E(docketClosed()?'':origin()+' · '+dateOf(sc()))+'</span>'+
      '<span class="docketPending" hidden>案侧待处理</span>'+btn('status',E(status),'','saveState','aria-live="polite" title="查看案卷状态"'+(docketClosed()?' hidden':''))+'</div>'+
      '<div class="r10Commandbar" role="toolbar" aria-label="编辑操作"><div class="r10CmdSet">'+
      btn('new:desk','新建','plus','cmd','aria-label="新建剧本" aria-haspopup="dialog"')+
      btn('import:desk','导入','into','cmd','aria-label="导入剧本文件" title="导入 JSON 文件，核对后打开"')+'<i></i>'+
      btn('save','保存','save','cmd','title="保存到本机案卷库 · Ctrl/⌘+S" aria-keyshortcuts="Control+s Meta+s"')+'<i></i>'+
      btn('undo','','undo','cmd iconOnly','aria-label="撤销" title="撤销" '+(!state.undoStack.length?'disabled':''))+
      btn('redo','','redo','cmd iconOnly','aria-label="重做" title="重做" '+(!state.redoStack.length?'disabled':''))+'<i></i>'+
      btn('navToggle','<span class="r11NavCmdLabel"></span>','side','cmd','aria-controls="chapters"')+
      btn('find','检索','search','cmd','title="查找字段 · Ctrl+K"')+
      '</div><div class="r10CmdSet modes">'+
      mode('ch:0','写作','brush',!!writingSpec())+mode('folioEdit:0','卷设','book',!writingSpec()&&m===0)+
      mapDoor+mode('preview','试读','scroll',false)+
      btn('check','校验','inspect','cmd')+btn('export','导出','out','cmd')+'<i></i>'+
      btn('showAI','国师','fan','cmd r10Guoshi','aria-label="打开国师工作台" aria-expanded="'+folioDesk+'"')+'</div></div>';
    syncSidebar();
    indicatePassiveState();
  }
  function indicatePassiveState() {
    const waiting=!docketClosed() && sideDraft();
    const mark=$('#bar .docketPending');if(mark)mark.hidden=!waiting;
    sheet.dataset.status=saveProblem || auto.mode==='error' ? 'error' : busy ? 'busy' :
      docketClosed() ? 'clean' : changedControl || state.dirty || titledDraft() ? 'changed' :
      waiting ? 'pending' : state.currentProjectId ? 'saved' : 'clean';
  }
  function syncDocketPending(){
    if (!active || !booted) return;
    indicatePassiveState();syncShelfCurrent();
  }
  document.addEventListener('tm-aa-worksession-state',syncDocketPending);
  host.addEventListener('input',e=>{if(agentDesk.inside(e))syncDocketPending();});
  function docketSlip() {
    const source=state.documentOrigin, kind=source?.kind || '';
    const styled=state.currentProjectId?'stored':kind;
    const seal={stored:'藏',official:'官',runtime:'传',new:'新',import:'录'}[styled]||'卷';
    const label=state.currentProjectId&&kind==='runtime'?'存卷 · 游戏副本':
      !state.currentProjectId&&kind==='official'?'官方底稿副本':
      !state.currentProjectId&&kind==='runtime'?'游戏传入副本':origin();
    // 只认由游戏传来的正式场景编号和内置清单，不猜剧本的同名、朝代或文本。
    // 切换仍走原 open 命令；未发委托、正文草稿、读取失败和取消都由原流程保护。
    const key=kind==='runtime' && source.key===sc().id && window.TM.ScrollSources?.officialKey?.(source.key);
    const index=key ? app.officialScenarios.findIndex(book=>book.id===key) : -1;
    const available=index>=0;
    const title=docketTitle();
    return '<section class="r43DocketSlip" aria-label="案卷题签">'+
      btn('switch','<i class="r43Seal" aria-hidden="true">'+seal+'</i><span>'+E(title)+'</span><small>当前 · '+E(label)+'</small>',
        '','r10CurrentBook r43SlipFace','aria-haspopup="dialog" title="'+E('《'+title+'》 · 切换、新建或导入')+'"')+
      (available ? '<div class="r43SlipOrigin"><small>另开一份</small>'+
        btn('open:'+index,'打开官方底稿','right','r43OriginAction','title="'+E('从原始全卷另开《'+app.officialScenarios[index].title.replace('（官方）','')+'》，不会覆盖当前副本')+'"')+'</div>' : '')+
      '</section>';
  }
  // 案签仅指当前打开的卷和其中一个位置，不存入剧本、恢复点或国师材料。
  function bookmarkTarget() {
    const view={...captureView(),path:null,action:null};
    const written=writingSpec();
    if(written){
      const [field]=written, label=writePages.find(([key])=>key===field)?.[1];
      return label ? {document:doc,field,m:0,view,label} : null;
    }
    const path=listPath(), row=records()[r];
    if((path!=='characters' && path!=='factions' && !/^events(?:\.|$)/.test(path||'')) ||
       !row || typeof row!=='object' || Array.isArray(row) || !$('#work :is(.hero,.studioBook .sbMast)')) return null;
    const id=deskState?.identity(row)||'';
    // 有编号，用唯一编号；无编号只认仍是同一个对象的条目，不按姓名或旧序号猜。
    const label=glyph(rowTitle(row,path),75), tabName=groups()[t]?.[0];
    const mark={document:doc,m,path,id,ref:id?null:row,view,label,tabName};
    return bookmarkRow(records(),mark)>=0 ? mark : null;
  }
  function bookmarkRow(rows,mark) {
    if(!Array.isArray(rows))return -1;
    let pos=-1;
    for(let i=0;i<rows.length;i++){
      const match=mark.id ? deskState.identity(rows[i])===mark.id : rows[i]===mark.ref;
      if(!match)continue;
      if(pos>=0)return -1;
      pos=i;
    }
    return pos;
  }
  function bookmarkActions() {
    if(!deskBookmark || deskBookmark.document!==doc)
      return btn('bookmarkHere','夹签','ribbon','r44Pin','title="给当前正文篇或档案夹一张临时案签"');
    const cue='回到案签：'+deskBookmark.label;
    return btn('bookmarkBack','回签','ribbon','r44Pin marked','aria-label="'+E(cue)+'" title="'+E(cue)+'"')+
      mini('bookmarkMenu','管理案签','down');
  }
  function rememberHere() {
    const mark=bookmarkTarget();
    if(!mark) return toast('可在概述、背景、开场，或人物、势力、事件档案上夹签。条目的编号有重复时，请先核对。','warn');
    if(modal.open)close();
    deskBookmark=mark;renderNav();
    $('#chapters [data-act="bookmarkBack"]')?.focus({preventScroll:true});
    toast('案签已夹在「'+mark.label+'」。点「回签」即可回来。');
  }
  function bookmarkMenu() {
    if(!deskBookmark || deskBookmark.document!==doc)return;
    const mark=deskBookmark;
    dialog('本卷案签','<div class="r44PinSheet"><i aria-hidden="true">签</i><div><small>案签所在</small><h3>'+E(mark.label)+'</h3>'+
      '<p>只记编辑位置，不保存稿件。另开或重开案卷后自动取下。</p></div></div>'+
      '<div class="actions">'+btn('close','取消','','inkBtn')+btn('bookmarkClear','取下案签','','inkBtn')+
      btn('bookmarkHere','改夹在当前页','ribbon','inkBtn')+btn('bookmarkBack','回到案签','back','vermilion')+'</div>','r44PinDialog');
  }
  function clearBookmark() {
    close();deskBookmark=null;renderNav();
    $('#chapters [data-act="bookmarkHere"]')?.focus({preventScroll:true});
    toast('已取下案签，案卷未改。');
  }
  function returnBookmark() {
    const mark=deskBookmark;
    if(!mark || mark.document!==doc)return;
    let row=0, bucket=0, tab=-1;
    if(mark.field) tab=fields.groups(sc(),0,'',0).findIndex(([,items])=>items.some(([p])=>p===mark.field));
    else {
      bucket=fields.buckets(sc(),mark.m).findIndex(item=>item[0]===mark.path);
      row=bookmarkRow(val(mark.path),mark);
      if(bucket>=0 && row>=0) {
        const groupsHere=fields.groups(sc(),mark.m,mark.path+'.'+row,bucket);
        tab=Math.max(0,groupsHere.findIndex(([title])=>title===mark.tabName));
      }
    }
    if(tab<0)return toast('案签所指的篇目或条目已不存在，或编号已不唯一。未跳转，可改夹在当前页。','warn');
    if(m!==mark.m)positions.set(m,captureView());
    close();shut();clearDesk();
    folioEntryReturn=null;
    if(mark.field)folioHome=true;
    else folioPerson='detail';
    setPosition(mark.m,row,tab,bucket);
    query=mark.view.query||'';
    render(mark.view);
    const field=mark.field && $('#work .r10Text'), panel=deskScrollBox();
    (field || editPoint()).focus({preventScroll:true});
    // 长稿先按真实内容撑开，再还原书签处的滚动位置。
    requestAnimationFrame(()=>{
      if(doc===mark.document && !modal.open && panel && deskScrollBox()===panel) panel.scrollTop=mark.view.scroll||0;
    });
    toast('已回到案签 · '+mark.label);
  }
  function renderNav() {
    const text=writingSpec()?.[0];
    const prior=$('.r10NavScroll');if(prior&&!navTucked)navScrollTop=prior.scrollTop;
    const navGroup=(key,label,icons,content)=>{
      const folded=navClosedGroups.has(key), id='r11NavGroup-'+key;
      return '<section class="r10NavGroup" aria-label="'+E(label)+'"><h2>'+
        btn('navGroup:'+key,'<span>'+E(label)+'</span>'+icon('down'),icons,'r11NavGroupButton',
          'aria-controls="'+id+'" aria-expanded="'+(!folded)+'"')+'</h2>'+
        '<div id="'+id+'"'+(folded?' hidden':'')+'>'+content+'</div></section>';
    };
    const mark=deskBookmark?.document===doc?deskBookmark:null;
    const markAct=mark ? (mark.field?'writePage:'+writePages.findIndex(([key])=>key===mark.field):'ch:'+mark.m) : '';
    const nav=(act,label,ic,on)=>btn(act,'<span>'+E(label)+'</span>'+
      (act===markAct?'<i class="r44RibbonMark" aria-hidden="true" title="'+E('案签：'+mark.label)+'">签</i>':''),
      ic,'r10NavRow'+(on?' chosen':''),on?'aria-current="page"':'');
    const medallion={人物:'人',势力:'野',朝廷制度:'官',行政区划:'地',经济人口:'财',军务:'军',事件:'史',推演规则:'则'};
    const face=(i)=>btn('ch:'+i,'<span class="stRound" aria-hidden="true">'+medallion[dict[i][0]]+'</span><span class="stIndexLabel">'+E(dict[i][0])+'</span>'+
      (markAct==='ch:'+i?'<i class="r44RibbonMark" aria-hidden="true" title="'+E('案签：'+mark.label)+'">签</i>':''),'',
      'stIndexLeaf'+(m===i?' on chosen':''),m===i?'aria-current="page"':'');
    $('#chapters').innerHTML='<div class="r10NavTop">'+icon('book')+'<strong>本卷目录</strong>'+
      btn('navToggle','','side','r10NavFold','aria-controls="chapters" aria-expanded="true" aria-label="收起卷目" title="收起卷目"')+'</div>'+
      '<div class="r10NavScroll">'+docketSlip()+
      navGroup('writing','剧本文字','scroll',writePages.map(([key,label],i)=>nav('writePage:'+i,label,'scroll',key===text)).join('')+
        nav('folioEdit:0','卷首资料','book',m===0&&!text))+
      navGroup('records','人物与朝野','book',[1,2,3,4].map(face).join(''))+
      navGroup('simulation','财军与纪事','cal',[5,6,7,8].map(face).join(''))+'</div>'+
      '<div class="r10NavFooter">'+btn('map','编辑舆图','map','r10NavRow')+
      '<div class="r44NavFootRow">'+btn('tools','更多工具','menu','r10NavRow')+
      '<div class="r44PinRail" aria-label="本卷案签">'+bookmarkActions()+'</div></div></div>';
    if(!navTucked) $('.r10NavScroll').scrollTop=navScrollTop;
  }
  // 六幅画只属于天启卷中的六个原始角色，其他同名条目用字章。
  const faceKeys=['char_mp3yvbcaxn5gf','char_mp3yvbcal6op0','char_mp3yvbca4b5xh',
    'char_mp3yvbcaj0azv','char_mp3yvbcap2bp5','char_mp3yvbca6nrfb'];
  const faceId = x => sc().dynasty === '明' && Object.hasOwn(faces,x?.name) && x.id===faceKeys[faces[x.name]] ? faces[x.name] : -1;
  function face(x) {
    const i = faceId(x);
    return i < 0 ? '<span class="medal word">' + E(glyph(titleOf(x))) + '</span>' :
      '<span aria-hidden="true" class="medal face p' + i + '"></span>';
  }
  function rowNote(x,p=listPath(),chapter=m,where=base()) {
    const en=(key,v)=>locale.enumLabel(p+'.'+key,v)||scalar(v);
    const name=(key)=>links.recordNames(latestSearchView(),where,[key])[0];
    if (relational(p)) return [en('type',x.type),scalar(x.value)].filter(Boolean).join(' · ');
    if (p==='items') return [x.owner || x.holder || x.currentOwner || x.ownerName || x.keeper,en('rarity',x.rarity)||en('type',x.type)].map(scalar).filter(Boolean).join(' · ');
    if (p?.startsWith('timeline')) return [x.year != null ? scalar(x.year)+' 年' : x.date,en('status',x.status) || en('category',x.category) || x.description].map(scalar).filter(Boolean).join(' · ');
    if (p==='families') return scalar(x.currentHead || x.ancestralSeat || x.tier);
    if (chapter===6) return [name('commander')||scalar(x.commanderName||x.commander),
      scalar(x.garrisonName||x.locationName)||(!locale.machineKey(x.garrison||x.location)&&scalar(x.garrison||x.location))||name(x.garrison!=null?'garrison':'location')||scalar(x.garrison||x.location)].filter(Boolean).join(' · ');
    if (p==='classes') return scalar(x.faction || en('status',x.status) || x.description);
    switch(chapter) {
      case 1:return scalar(x.title||x.officialTitle||x.location);
      case 2:return name('leader')||scalar(x.leader);
      case 3:return scalar(x.faction||x.desc);
      case 4:return p==='cities'?en('type',x.type)||scalar(x.faction||x.region):
        name('governor')||scalar(x.governor)||en('terrain',x.terrain)||scalar(x.level);
      case 7:return en('category',x.category)||en('type',x.type)||scalar(x.trigger);
      default:return '';
    }
  }
  const matches=(tokens,words)=>tokens.every(word=>words.includes(word));
  function recordWords(x,path,chapter) {
    const linksByChapter={
      1:()=>path.startsWith('characters.')?['faction','party','officeId','departmentId']:
        path.startsWith('families.')?['currentHead']:relational(path.split('.')[0])?['from','to']:[],
      2:()=>path.startsWith('factionRelations.')?['from','to']:['leader','faction'],
      3:()=>['holder','faction'],
      4:()=>path.startsWith('cities.')?['faction','regionId','mapRegionId']:['governor','commander','factionName'],
      6:()=>['commander','garrison','location','faction','payingFactionId','ownerFactionId'],
      7:()=>['characterId','factionId','cityId','regionId','nextEventId']
    };
    const refs=(linksByChapter[chapter]?.()||[]).filter(key=>x[key]!=null&&x[key]!==''||
      x[key+'Id']!=null&&x[key+'Id']!==''||(['leader','commander'].includes(key)&&x[key+'CharacterId']!=null)||
      (['location','garrison'].includes(key)&&x.mapLocationBinding));
    const ref=refs.length?links.recordNames(latestSearchView(),path,refs):[];
    return searchText(x.name,x.title,x.id,x.zi,x.haoName,x.faction,x.factionName,x.title,x.officialTitle,x.commanderTitle,x.location,x.region,
      x.garrison,x.garrisonName,x.locationName,x.commander,x.commanderName,x.leader,x.leaderTitle,x.leaderId,x.leaderCharacterId,
      x.commanderId,x.commanderCharacterId,x.factionId,x.ownerFactionId,x.payingFactionId,x.officeId,x.departmentId,x.party,x.type,
      x.armyType,x.rank,x.holder,x.holderId,x.regionId,x.mapRegionId,x.governor,x.governorId,x.ancestralSeat,x.currentHead,
      x.capital,x.capitalName,x.from,x.to,x.fromId,x.toId,x.owner,x.event,x.year,x.date,x.category,x.status,
      ...(Array.isArray(x.aliases)?x.aliases:[]),
      ...['type','category','status','armyType','regionType','divisionType','terrain'].map(key=>locale.enumLabel(path+'.'+key,x[key])),
      ref);
  }
  function fieldMetrics(items) {
    const count=items.reduce((sum,row)=>sum+(row[4]?1:0),0);
    return count ? count+' 组 · '+items.length+' 格' : items.length+' 项';
  }
  function listRows() {
    if (!group()[3]) return groups().map(([title,items],i)=>btn('tab:'+i,
      '<span class="rowTxt"><b>'+E(title)+'</b><small>'+fieldMetrics(items)+'</small></span>'+(t===i?icon('right'):''),
      (m===0?['book','cal','yin','scroll','brush','man'][i]:null) || ['book','cal','scroll','yin'][i%4],
      'subRow '+(t===i?'sel':''),'aria-current="'+(t===i?'page':'false')+'"')).join('');
    const key = listPath();
    if(m===4&&section&&query.trim()) {
      const rows=adminSearch();if(rows!==null)return rows;
    }
    const seed=relationSeed(key);
    const folioRows=folio&&registerView();
    const all = records().map((x,i)=>({x,i})).filter(({x})=>x&&typeof x==='object'&&!Array.isArray(x));
    const tokens=searchTokens(query);
    const rows=!tokens.length?all:all.filter(({x,i})=>matches(tokens,searchText(rowTitle(x,key),recordWords(x,key+'.'+i,m))));
    // 过滤后仍标注全簿重名。编号只用于核对，目录定位沿用原卷下标。
    const labels=new Set(),namesakes=new Set();
    for (const {x} of all) { const name=rowTitle(x,key);if (labels.has(name)) namesakes.add(name);labels.add(name); }
    $('#rowCount').textContent = tokens.length ? rows.length+' / '+all.length : rows.length;
    return rows.map(({x, i}) => '<button class="row ' + (i === r ? 'sel' : '') + '" data-act="pick:' + i + '" ' +
      (i === r ? 'aria-current="true"' : '') + '>' +
      (folioRows ? '<small aria-hidden="true" class="flSeq">'+String(i+1).padStart(2,'0')+'</small>' : '') + (persons() ? face(x) : '') +
      '<span class="rowTxt"><b>' + E(rowTitle(x,key)) + '</b><small>' + E(rowNote(x,key,m,key+'.'+i) || '第 '+(i+1)+' 条') + '</small>' +
      (namesakes.has(rowTitle(x,key))?'<small class="identity" title="'+E(x.id)+'">第 '+(i+1)+' 条'+
        (scalar(x.id)?' · '+E(x.id):'')+'</small>':'')+'</span>' +
      (folioRows&&persons()?'<span class="flFaction" title="'+E(scalar(x.faction))+'">'+E(scalar(x.faction)||'—')+'</span>':'')+
      (i === r ? '<i class="diamond"></i>' : '') + '</button>').join('') ||
      '<p class="nothing">' + (query ? '没有匹配的条目。' : records().length ? '这一组需要使用专业表单。' : '还没有收录条目。') + '</p>' +
      (query ? btn('clear','清空查找','search','inkBtn') : records().length ?
        btn('classic','专业编辑','scroll','inkBtn') : seed&&seed.count<2 ?
          btn('relationSeed','补录'+seed.label,'plus','inkBtn') : btn('add','新建第一条','plus','inkBtn'));
  }
  function rosterStepperActive() {
    return folio && registerView() && ['characters','factions','officeTree'].includes(listPath()) && records().length>1;
  }
  function rosterStepper() {
    return '<nav class="r45RosterStep" aria-label="名册翻阅">'+
      btn('rosterStep:-1','','back','r45StepButton','aria-label="上一条" title="上一条" disabled')+
      '<div class="r45StepCount" role="status"><i aria-hidden="true"></i><b aria-hidden="true"></b><span class="srOnly"></span></div>'+
      btn('rosterStep:1','','right','r45StepButton','aria-label="下一条" title="下一条" disabled')+'</nav>';
  }
  // 和当前目录使用同一批可选行，不复制查询条件，也不按同名或原卷顺序猜。
  function rosterSteps() {
    const order=$$('#rows button.row[data-act^="pick:"]').map(el=>Number(el.dataset.act.slice(5)));
    const at=order.indexOf(r);
    return {at,total:order.length,previous:at>0?order[at-1]:undefined,
      next:at+1<order.length?order[at+1]:undefined,filtered:!!query.trim()};
  }
  function refreshRosterStepper() {
    const el=$('#work .r45RosterStep');
    if(!el || !rosterStepperActive())return;
    const z=rosterSteps(), where=z.filtered?'筛选结果':'本组名册';
    const labels=[['-1',z.previous,'上一条'],['1',z.next,z.at<0?'第一条匹配':'下一条']];
    for(const [dir,index,label] of labels){
      const control=el.querySelector('[data-act="rosterStep:'+dir+'"]');
      control.disabled=index===undefined;
      control.title=control.disabled?label+'不可用':label+' · '+rowTitle(records()[index]);
      control.setAttribute('aria-label',control.disabled?label:label+'：'+rowTitle(records()[index]));
    }
    const count=el.querySelector('.r45StepCount');
    count.querySelector('i').textContent=z.filtered?'筛':'';
    count.querySelector('b').textContent=(z.at<0?(z.total?'—':'0'):z.at+1)+' / '+z.total;
    count.querySelector('span').textContent=z.at<0
      ? (z.total?'当前档案不在'+where+'中，共 '+z.total+' 条':'没有匹配条目')
      : where+'第 '+(z.at+1)+' 条，共 '+z.total+' 条';
    count.title=count.querySelector('span').textContent;
  }
  function plainRosterField(control) {
    return control?.isConnected && control.getClientRects().length>0 &&
      control.matches('textarea:not([readonly]):not([disabled]), input:not([readonly]):not([disabled]):is([type=text],[type=number],:not([type]))');
  }
  function pickRosterRecord(i) {
    const view=captureView();
    if (folio && registerView()) {
      if(faceShown())folioEntryReturn={top:view.list,section,q:query};
      folioPerson='detail';
    }
    shut();setPosition(m,i,t,section);query=view.query;
    render({...view,scroll:0,action:null,path:null});editPoint().focus({preventScroll:true});
  }
  function stepRoster(dir) {
    if(modal.open || atlasStudio?.active() || !rosterStepperActive() || ![-1,1].includes(dir))return;
    const z=rosterSteps(), index=dir<0?z.previous:z.next;
    if(index===undefined || !records()[index])return;
    const prefix=base()+'.', p=$('#pathLabel')?.dataset.source, former=p&&nodeFor(p);
    // 只沿用本条自己的同名直接文字/数值格。嵌套属官、关系、下拉与隐藏字段不猜对应格。
    const key=p?.startsWith(prefix) && plainRosterField(former) ? p.slice(prefix.length) : '';
    pickRosterRecord(index);revealSelection();
    const destination=base()+'.'+key;
    if(/^[A-Za-z][A-Za-z0-9_]*$/.test(key)&&studioBookKind()){
      studioBookLocate(destination);renderWork();
    }
    const current=/^[A-Za-z][A-Za-z0-9_]*$/.test(key) && nodeFor(destination);
    if(plainRosterField(current)&&former.localName===current.localName&&former.type===current.type){
      current.focus({preventScroll:true});current.scrollIntoView({block:'nearest',inline:'nearest'});
    } else {
      const button=$('#work [data-act="rosterStep:'+dir+'"]:not([disabled])') ||
        $('#work .r45StepButton:not([disabled])');
      (button||editPoint()).focus({preventScroll:true});
    }
  }
  function renderList() {
    const paths = buckets();
    const personList=folio&&registerView();
    $('#catalog').tabIndex=personList?-1:0;
    const folioIndexTitle=personList && m===4?'区划索引':personList && m===7?'编年索引':'卷内名册';
    const quick=personList&&paths.length>=2&&paths.length<=4&&m!==4;
    $('#catalog').innerHTML = (personList?'<div class="flLoc">'+folioIndexTitle+' <span>/</span> '+E(shortName(sc()))+'</div>':'')+
      '<div class="listHeading"><h2>' + E(listTitle()) + '</h2>' +
      (group()[3] ? '<small id="rowCount" role="status"></small>' + (personList?btn('add',persons()?'新增人物':'新增条目','plus','inkBtn flListAdd'):mini('add', '新增条目', 'plus')) : '') + '</div>' +
      (quick?'<div class="svPicks" aria-label="分册">'+paths.map(([,name],ix)=>btn('subbook:'+ix,E(name),'','','aria-pressed="'+(ix===section)+'"')).join('')+'</div>':'')+
      (paths.length > 1 ? '<select id="bucket" '+(quick?'class="svMirror" ':'')+'aria-label="选择分组">' +
        paths.map(([, n], i) => '<option value="' + i + '" ' + (i === section ? 'selected' : '') + '>' + E(n) + '</option>').join('') + '</select>' : '') +
      (group()[3] ? '<label class="finder">' + icon('search') +
        '<input id="search" type="search" autocomplete="off" placeholder="' + (persons() ? '姓名、表字、职衔、势力' : relational(listPath()) ? '双方、编号、关系' :
          m===6?'军名、统帅、驻地':m===2?'名称、首领、编号':m===7?'名称、纪年、类别':m===4&&section?'地名、上级辖区、编号':'名称或编号') +
        '" aria-label="查找条目" aria-controls="rows" title="仅有一条匹配时，按回车打开" value="' + E(query) + '"></label>' : '') +
      (personList?'<div class="flRosterColumns'+(persons()?' flPersonCols':'')+'" aria-hidden="true"><span>序</span><span>'+
        E(persons()?'姓名与身份':listTitle())+'</span>'+(persons()?'<span>所属势力</span>':'')+'</div>':'')+
      '<div id="rows" aria-label="'+E(listTitle())+'条目"></div><nav id="gsIndex" aria-label="跳到国师改动" hidden></nav><div class="catalogEnd">' + (m === 4 ? btn('map', '编辑舆图', 'map','inkBtn') :
        btn('switch', '新建 / 导入', 'book', 'inkBtn')) + '</div>';
    $('#rows').innerHTML = listRows();
    refreshRosterStepper();
    if (!personList || !folioEntryReturn) revealSelection();
  }
  function revealSelection() {
    // 只滚动条目栏与页签本身。末行可能只露出几像素；窄屏抽屉收起时还没有尺寸。
    const rows=$('#rows'), item=$('#rows .sel');
    if (item && rows?.clientHeight) {
      const y=item.offsetTop, end=y+item.offsetHeight;
      if (y<rows.scrollTop || end>rows.scrollTop+rows.clientHeight)
        rows.scrollTop=Math.max(0,y-(rows.clientHeight-item.offsetHeight)/2);
    }
    revealTab();
  }
  function revealTab() {
    const tabs=$('.tabs'), tab=$('.tabs .focused');
    if (tab && tabs?.clientWidth && tabs.scrollWidth>tabs.clientWidth) {
      const box=tabs.getBoundingClientRect(), hit=tab.getBoundingClientRect();
      if (hit.left<box.left+10 || hit.right>box.right-10)
        tabs.scrollLeft+=(hit.left+hit.right-box.left-box.right)/2;
    }
  }
  // 正文仍由带 data-path 的原始输入框读写。拖动时只同步一次临时值，抬手才提交。
  const amounts = new Intl.NumberFormat('zh-CN',{maximumSignificantDigits:15});
  function scaleExtras(p,label,type,id) {
    if (!Array.isArray(type)) return '';
    const [low,high]=type;
    const ratio=high===1 && low===0 && /^economyConfig\.(taxRate|tributeRatio)$/.test(p);
    if (ratio || low===0 && high>=1e12)
      return '<small class="numberReadout" data-unit="'+(ratio?'ratio':'count')+'" hidden></small>';
    if (high!==100 || ![0,-100].includes(low)) return '';
    const bar='<input class="valueBar" type="range" data-for="'+id+'" min="'+low+'" max="100" step="any"'+
      ' aria-label="调节'+E(label)+'" title="拖动取整数，也可以直接输入数值" disabled>';
    return '<div class="scaleInk" data-start="'+(low<0?'50':'0')+'">'+bar+'</div>';
  }
  function refreshScale(x) {
    if (!x || x.type!=='number') return;
    const wrap=x.closest('.field');
    const rail=wrap?.querySelector('.valueBar');
    const readout=wrap?.querySelector('.numberReadout');
    if (!rail && !readout) return;
    const valid=x.validity.valid && x.value!=='' && Number.isFinite(x.valueAsNumber);
    const n=x.valueAsNumber;
    if (readout) {
      const ratio=readout.dataset.unit==='ratio';
      readout.hidden=!valid || !ratio && n<10000;
      readout.textContent=readout.hidden ? '' : ratio ? amounts.format(n*100)+'%' :
        amounts.format(n>=1e8?n/1e8:n/1e4)+(n>=1e8?' 亿':' 万');
      return;
    }
    const track=rail.parentElement;
    rail.disabled=!valid;
    track.classList.toggle('empty',!valid);
    if (valid) {
      rail.value=String(n);
      rail.setAttribute('aria-valuetext',x.value);
      const start=Number(track.dataset.start), end=(n-Number(rail.min))/(100-Number(rail.min))*100;
      track.style.setProperty('--from',Math.min(start,end)+'%');
      track.style.setProperty('--to',Math.max(start,end)+'%');
      track.classList.toggle('negative',n<0);
    } else rail.removeAttribute('aria-valuetext');
  }
  function tune(rail,commit) {
    const x=$('#'+rail.dataset.for);
    if (!x || x.disabled || rail.disabled) return;
    if (!commit) {
      x.value=String(Math.round(rail.valueAsNumber));
      x.dispatchEvent(new Event('input',{bubbles:true}));
      refreshScale(x);
    } else if (changedControl===x) flush(x);
  }
  // 职官志、列传、度支册共用读卷/修卷入口；字段、校验、修改记录仍走原工作台。
  let bookEditor=null,bookResource=0;
  // 参照正式新 UI 的朝野册、军籍、方志、史馆等叶面。只读原卷字段，
  // 不读取正式游戏的实时状态，也不把未登记的数值、人物或事件状态推算出来。
  const studioBookChapters={
    factions:'realm',parties:'party',classes:'class',factionRelations:'diplomacy',
    relations:'relation',families:'family',items:'item',
    'military.initialTroops':'army',cities:'place',timeline:'history',rigidHistoryEvents:'history'
  };
  const studioChapterLabels={
    realm:'朝野册 · 势力',party:'朝野册 · 党派',class:'朝野册 · 阶层',diplomacy:'朝野册 · 邦交',
    relation:'人物图志 · 关系',family:'人物图志 · 家族',item:'物品簿',
    army:'军籍 · 剧本编制',place:'方志 · 剧本地理',history:'史馆 · 剧本纪事',
    district:'方志 · 辖区登记',front:'卷首 · 剧本资料',rules:'推演则例 · 剧本设定',government:'职官志 · 选官制度',tax:'度支册 · 经济与赋税'
  };
  function studioReadName(kind){
    if(kind==='front')return groups()[t]?.[0]||'卷首资料';
    if(kind==='government'||kind==='tax'||kind==='rules')return groups()[t]?.[0]||studioChapterLabels[kind];
    if(kind==='army'&&t===2)return '全卷军制';
    return rowTitle(entry());
  }
  function studioHistoryActions(){
    return window.TM.ScrollHandoff?.inspect(sc(),base())?.canIdentify?
      '<div class="stHistoryTools">'+btn('eventCounsel','请国师看本条','fan','evCounsel sbQuiet','aria-haspopup="dialog"')+'</div>':'';
  }
  // 原位编辑只给正文里高频、不会重命名/联动绑定的独立标量。
  // 关系只直改本方向的原值；关系人、反向和其他条件仍留在原表。
  function studioInlineSpec(path,items){
    if(!path)return null;
    const allowed=(m===0&&t===1&&/^gameSettings\.(?:startYear|startMonth|startDay|eraName|daysPerTurn)$/.test(path))||
      (m===1&&t===0&&listPath()==='characters'&&[base()+'.zi',base()+'.age'].includes(path))||
      (m===5&&t===1&&/^populationConfig\.initial\.(?:nationalHouseholds|nationalMouths|nationalDing|hiddenPopulation)$/.test(path))||
      (m===5&&t===2&&/^economyConfig\.(?:baseIncome|taxRate)$/.test(path))||
      ([1,2].includes(m)&&t===0&&['relations','factionRelations'].includes(listPath())&&path===base()+'.value')||
      (m===6&&listPath()==='military.initialTroops'&&(t===0?['soldiers','payArrearsMonths'].some(name=>path===base()+'.'+name):t===1&&
        ['morale','training','loyalty','control'].some(name=>path===base()+'.'+name)));
    if(!allowed)return null;
    items=items||groups()[t]?.[1]||[];
    const index=items.findIndex(row=>row[0]===path), item=items[index];
    if(!item)return null;
    const raw=val(path),type=item[2],parts=path.split('.');
    if((raw!==undefined&&typeof raw!=='number'&&typeof raw!=='string')||
       fields.rawNumber(raw,type)||viewTable?.describe(path)||fields.options(path,raw)||
       parts.slice(0,-1).some((_,i)=>{
         const parent=val(parts.slice(0,i+1).join('.'));return parent!==undefined&&(!parent||typeof parent!=='object');
       }))return null;
    const label=fiscalFieldLabels[path]||item[1];
    return {index,row:[path,label,...item.slice(2)]};
  }
  function studioFactInput(path){
    const spec=studioInlineSpec(path);
    return spec?fieldHTML(spec.row,1,spec.index):'';
  }
  function studioSourceSections(items,{skip=new Set(),sectionTitle='',stats=false}={}){
    const entries=[{name:sectionTitle,facts:[],prose:[]}];
    let cur=entries[0];
    for(const [path,label,type,,heading] of items){
      if(heading){cur={name:heading,facts:[],prose:[]};entries.push(cur);}
      if(skip.has(path))continue;
      const raw=val(path);
      if((raw===undefined||raw===null||raw==='')&&!studioInlineSpec(path,items)&&!studioAssignment(path))continue;
      if(type==='a'&&typeof raw==='string')cur.prose.push([label,raw]);
      else if(Array.isArray(raw)&&raw.length&&raw.length<=8&&raw.every(v=>typeof v==='string')){
        cur.facts.push([label,raw.join('、')]);
      }else{
        const found=folioFieldReadout(path);
        cur.facts.push([label,found.value+(found.note?' · '+found.note:''),path]);
      }
    }
    const material=entries.filter(x=>x.facts.length||x.prose.length);
    return material.map(x=>'<section class="sbChapter'+(stats?' stNumbers':'')+'">'+
      (x.name?'<h3>'+E(x.name)+'</h3>':'')+(x.facts.length?studioReadFacts(x.facts,stats?k=>studioGaugeFields.has(k):undefined):'')+
      x.prose.map(([label,raw])=>'<div class="stPassage"><h4>'+E(label)+'</h4>'+studioNote(raw)+'</div>').join('')+
      '</section>').join('')||'<p class="sbEmpty">本卷未填写这页资料。</p>';
  }
  function studioReadSource(kind,items){
    const title=studioReadName(kind),x=entry(),leaf=groups()[t]?.[0]||'资料';
    const destinations=kind==='place'?(boundPlace()?btn('mapHere','在舆图定位','pin','sbQuiet'):btn('map','打开舆图','map','sbQuiet')):'';
    const top=studioBookTitle(studioChapterLabels[kind],title,
      kind==='army'&&t===0?scalar(x.faction):kind==='place'?scalar(x.region||x.faction):kind==='front'?dateOf(sc()):'',
      '<div class="sbTools">'+fieldIndexButton()+btn('studyEdit',items.some(([p])=>studioInlineSpec(p,items))?'更多字段':'编辑'+E(leaf),'brush','sbAction')+'</div>');
    const prose=studioSourceSections(kind==='tax'?items.map(([p,l,...rest])=>[p,fiscalFieldLabels[p]||l,...rest]):items,{skip:new Set([base()+'.name']),sectionTitle:
      kind==='army'&&t===0?'开局编制':kind==='army'&&t===1?'军心与训练':kind==='history'&&t===0?'纪事正文':'',
      stats:kind==='army'&&t===1});
    const movement=kind==='relation'||kind==='diplomacy'?'<p class="sbColophon">这是从起点指向对象的开局关系值；修改本条不会改动反向关系。</p>':
      kind==='history'?'<p class="sbColophon">此处只编写原卷纪事与触发条件，不执行事件。</p>':
      kind==='army'?'<p class="sbColophon">此处是开局剧本军籍；不发布军令，也不自动改动人物职衔。</p>':'';
    const extra=kind==='history'?studioHistoryActions():(kind==='realm'?dossierStrip():kind==='district'||kind==='place'?adminPanel(true):'');
    return '<article class="studioBook stSourceLeaf st-'+kind+'"'+(kind==='front'?' data-inline-date':'')+'>'+top+
      (destinations?'<div class="stHistoryTools">'+destinations+'</div>':'')+prose+extra+movement+'</article>';
  }

  function studioBookKind(){
    const record=records()[r], present=record&&typeof record==='object'&&!Array.isArray(record);
    if(m===3 && listPath()==='officeTree' && present && [0,1,3].includes(t))return 'office';
    if(m===1 && listPath()==='characters' && present)return 'person';
    if(m===5)return t<2?'fiscal':'tax';
    if(m===3&&t===2&&present)return 'government';
    if(present){
      const chapter=studioBookChapters[listPath()];
      if(chapter)return chapter;
      if(m===7)return 'history';
    }
    if(m===4&&section&&currentAdmin())return 'district';
    if(m===0&&!writingSpec())return 'front';
    if(m===8)return 'rules';
    return '';
  }
  const studioOfficePath=p=>p?.match(/^(officeTree\.\d+(?:\.subs\.\d+)*\.positions\.\d+)\./)?.[1]||'';
  function studioBookEditor(){
    if(!studioBookKind() ||bookEditor?.doc!==doc||bookEditor?.m!==m||bookEditor?.t!==t||bookEditor?.r!==r)return null;
    return bookEditor;
  }
  const studioBookKeeps=(leaf,path)=>leaf.keys?.includes(path) || !!leaf.scope && path.startsWith(leaf.scope+'.');
  const stockPaths=['Money','Grain','Cloth'].map(k=>'guoku.initial'+k);
  const treasuryContext='guoku.historicalContext';
  const fiscalFieldLabels={
    'economyConfig.baseIncome':'地区收入计算基数',
    'economyConfig.taxRate':'税率（填小数）',
    'populationConfig.initial.nationalHouseholds':'户数（户）',
    'populationConfig.initial.nationalMouths':'口数（人）',
    'populationConfig.initial.nationalDing':'丁口（丁）',
    'populationConfig.initial.hiddenPopulation':'隐匿数（原卷口径）'
  };
  function studioFiscalFieldName(path,otherwise){
    const index=stockPaths.indexOf(path);
    return index>=0?'开局库存（'+['钱','粮','布'][index]+'）':fiscalFieldLabels[path]||otherwise;
  }
  // 正式度支册的全国户、口、丁，以府州底账汇总为准时不读取这里来覆盖总数。
  const censusBasisNote='有分州户籍底账时，正式游戏按各地合计户、口、丁。这三个全国底数不改写各地账册。';
  const censusHiddenNote='隐匿数可在新局初始化时补入底账；与户、口、丁不是同一项，沿用原卷计量。';
  const fiscalFieldHints={
    'economyConfig.baseIncome':'计算地区收入时使用的起始数，还会按人口等条件调整；不是已入库的钱。',
    'economyConfig.taxRate':'例如 0.1 表示一成。',
    'populationConfig.initial.hiddenPopulation':censusHiddenNote
  };
  function studioAssignment(path, table=viewTable){
    if(!path)return null;
    const key=listPath(), subject=base();
    const holder=key==='officeTree'&&[0,1,3].includes(t)&&
      /^officeTree\.\d+(?:\.subs\.\d+)*\.positions\.\d+\.holder$/.test(path)&&path.startsWith(subject+'.');
    const main=t===0&&((key==='factions'&&path===subject+'.leader')||
      (key==='military.initialTroops'&&path===subject+'.commander'));
    if(!holder&&!main)return null;
    const link=(table||links.create(sc())).describe(path);
    if(!link||link.lock||link.multi||link.suggest||link.kind!=='person'||!link.table.rows.length)return null;
    if(holder&&(link.owner.vacantByRule===true||link.owner.actualHolders?.length))return null;
    const label=holder?'任职者':key==='factions'?'首领':'统帅';
    return {link,label};
  }
  function studioAssignmentButton(spec, action, altLabel){
    const {link,label}=spec, look=links.lookup(link);
    const evidence=look?.empty&&link.key==='holder'?links.officeEvidence(sc(),link.owner):null;
    const text=look?.warning ? studioDatum(scalar(link.raw)||look.value,'待核对') : studioDatum(look?.row?.title,evidence?.label||'从人物簿选择');
    const called=altLabel||label;
    return btn(action,'<span>'+E(text)+'</span>'+icon('down'),'','studioAssignmentPick',
      'data-ref-path="'+E(link.path)+'" aria-haspopup="dialog" aria-label="'+E(called+'：'+text+'，从人物簿选'+label)+'"')+
      (look?.warning?'<small class="sbWarning">'+E(look.warning)+'</small>':evidence?'<small>'+E(evidence.note)+'</small>':'');
  }
  function studioBookLocate(path){
    if(!path||!studioBookKind()||!groups()[t]?.[1]?.some(([p])=>p===path))return;
    if(m===5&&t===0){
      const index=stockPaths.indexOf(path);
      if(index>=0){bookResource=index;bookEditor=null;}
      else if(path===treasuryContext)bookEditor={doc,m,r,t,scope:'',keys:[treasuryContext],from:'studyContext'};
      return;
    }
    if(studioInlineSpec(path)||studioAssignment(path,null)){bookEditor=null;return;}
    const scope=studioOfficePath(path);
    const open=studioBookEditor();
    if(open?.scope===scope&&(!open.keys||open.keys.includes(path)))return;
    bookEditor={doc,m,r,t,scope};
  }
  function studioBookTitle(label,title,note,action='',portrait=''){
    const heading='<small>'+E(label)+'</small><h2 tabindex="-1">'+E(title)+'</h2>'+(note?'<p>'+E(note)+'</p>':'');
    return '<header class="sbMast">'+(portrait?'<div><div class="sbPersonHeading"><span class="sbHeadingPortrait">'+
      portrait+'</span><div>'+heading+'</div></div></div>':'<div>'+heading+'</div>')+action+'</header>';
  }
  function studioNote(value){
    return typeof value==='string'&&value.trim()?'<p class="sbProse">'+E(value)+'</p>':'';
  }
  const studioDatum=(value,blank='未填写')=>scalar(value)||blank;
  const studioGaugeFields=new Set(['士气','训练','忠诚','掌控']);
  function studioReadFacts(facts, gauge){
    const withGauge=typeof gauge==='function';
    return '<dl class="sbFacts'+(withGauge?' sbMeasureFacts':'')+'">'+facts.map(([key,value,path])=>{
      // 只有该分栏已明确标定为 0–100 且原卷确有合法值才画刻度；零不是缺失。
      const raw=scalar(value), n=withGauge&&gauge(key)&&/^\d{1,3}$/.test(raw)?Number(raw):NaN;
      const assignment=studioAssignment(path);
      if(assignment){
        const slot=groups()[t][1].findIndex(([p])=>p===path);
        if(slot>=0)return '<div class="sbAssignmentFact"><dt>'+E(key)+'</dt><dd>'+
          studioAssignmentButton(assignment,'studyAssignee:'+slot)+'</dd></div>';
      }
      const form=path&&studioFactInput(path);
      const measured=Number.isFinite(n)&&n<=100;
      const measure=(measured||form&&withGauge&&gauge(key))?'<meter class="sbMeter" aria-hidden="true" min="0" max="100" value="'+(measured?n:0)+'"'+(measured?'':' hidden')+'></meter>':'';
      return form?'<div class="sbInlineFact"><dt class="srOnly">'+E(key)+'</dt><dd>'+form+measure+'</dd></div>':
        '<div><dt>'+E(key)+'</dt><dd>'+E(studioDatum(value))+measure+'</dd></div>';
    }).join('')+'</dl>';
  }
  function studioPostRows(index){
    const slots=groups()[index]?.[1]||[];
    return slots.flatMap(([p,l,kind,w,heading],i)=>{
      const scope=heading && studioOfficePath(p);
      return scope && val(scope) ? [{scope,i,record:val(scope)}]:[];
    });
  }
  function studioReadOffice(){
    const tableIndex=t===3?3:1, positions=studioPostRows(tableIndex), root=entry();
    const title=studioBookTitle('职官志 · 剧本资料',rowTitle(root),scalar(root.faction),
      '<div class="sbTools">'+fieldIndexButton()+btn('postNew','增设官职','plus','sbAction')+'</div>');
    const summary=t===0?'<div class="sbIntro">'+studioNote(root.desc||root.description)+
       btn('studyEdit','编辑官署资料','brush','sbQuiet')+'</div>':'';
    const lands=new Map();
    for(const row of positions){
      const branch=row.scope.split('.positions.')[0];
      if(!lands.has(branch))lands.set(branch,[]);
      lands.get(branch).push(row);
    }
    const label=path=>{
      const parts=path.split('.');
      return parts.map((part,i)=>part==='subs'?scalar(val(parts.slice(0,i+2).join('.'))?.name):'').filter(Boolean).join(' / ') || scalar(root.name);
    };
    const sections=[...lands].map(([path,items])=>'<tbody><tr class="sbGroup"><th colspan="4" scope="rowgroup">'+E(label(path))+'</th></tr>'+
      items.map(({record,scope,i})=>{
        const link=viewTable.describe(scope+'.holder');
        const found=link && !link.lock && links.lookup(link);
        const holder=found?.warning?studioDatum(scalar(record.holder)||record.holderId,'待核对'):found?.row?.title||studioDatum(scalar(record.holder)||record.holderId,'未登记');
        const more=Array.isArray(record.additionalHolders)?record.additionalHolders.filter(v=>v!=null&&v!=='').length:0;
        const caption=studioDatum(record.name,'未命名官职'), count=studioDatum(record.establishedCount,'未记');
        const assignment=studioAssignment(scope+'.holder');
        const evidence=links.officeEvidence(sc(),record);
        return '<tr><td><span class="sbRank">'+E(studioDatum(record.rank,'未记'))+'</span></td><th scope="row"><span class="sbOfficeRole"><span class="sbOfficeTitle">'+E(caption)+'</span>'+
          btn('studyPost:'+i,'','brush','sbRowAction','aria-label="'+E('编辑 '+label(path)+' '+caption)+'" title="编辑官职"')+
          '</span></th><td class="sbNumber">'+E(count)+'</td>'+
          '<td>'+(assignment?studioAssignmentButton(assignment,'studyHolder:'+i,caption+'的开局任职者'):
            '<span>'+E(evidence?.label||holder)+'</span>'+(evidence?'<small>'+E(evidence.note)+'</small>':'')+
            (found?.warning&&!evidence?.canonical?'<small class="sbWarning">'+E(found.warning)+'</small>':''))+
          (more&&!evidence?.canonical?'<small>另记 '+more+' 人</small>':'')+'</td></tr>';
      }).join('')+'</tbody>').join('');
    return '<article class="studioBook studioOffice">'+title+summary+
      (positions.length?'<table class="sbOfficeTable"><caption><span tabindex="-1">开局官职册</span><small>'+positions.length+' 职</small></caption>'+
        '<colgroup><col class="sbOfficeRank"><col class="sbOfficeName"><col class="sbOfficeCount"><col class="sbOfficeHolder"></colgroup>'+
        '<thead><tr><th scope="col">品级</th><th scope="col">官名</th><th scope="col">员额</th><th scope="col">开局任职者</th></tr></thead>'+sections+'</table>':
        '<p class="sbEmpty">本署尚未设职，可从上方增设。</p>')+
      '<p class="sbColophon">只列剧本登记。改稿不执行任命，也不自动改写人物职衔。</p></article>';
  }
  function studioReadPerson(items){
    const x=entry(),desc=items.find(([,label])=>label==='人物小传')?.[0];
    const page=groups()[t][0];
    if(t!==0){
      const entries=[];
      let section={name:page,fields:[]};entries.push(section);
      for(const [path,label,type,w,heading] of items) {
        if(heading){section={name:heading,fields:[]};entries.push(section);}
        const raw=val(path);
        if((raw==null||raw==='')&&t!==2)continue;
        if(type==='a'&&typeof raw==='string')section.fields.push({label,prose:raw});
        else{
          const report=folioFieldReadout(path);
          const value=report.value+(report.note?' · '+report.note:'');
          section.fields.push({label,value});
        }
      }
      return '<article class="studioBook studioPerson">'+studioBookTitle('人物图志 · '+page,rowTitle(x),scalar(x.officialTitle||x.title),
        '<div class="sbTools">'+fieldIndexButton()+btn('studyEdit','编辑'+E(page),'brush','sbAction')+'</div>')+
        (t===1?dossierStrip():'')+entries.filter(x=>x.fields.length).map(x=>{
          const facts=x.fields.filter(v=>!v.prose).map(v=>[v.label,v.value]);
          return '<section class="sbChapter"><h3>'+E(x.name)+'</h3>'+(facts.length?studioReadFacts(facts,t===2?()=>true:undefined):'')+
            x.fields.filter(v=>v.prose).map(v=>'<h4>'+E(v.label)+'</h4>'+studioNote(v.prose)).join('')+'</section>';
        }).join('')+(entries.every(x=>!x.fields.length)?'<p class="sbEmpty">原卷未登记此页资料。</p>':'')+'</article>';
    }
    return '<article class="studioBook studioPerson studioPersonIdentity">'+studioBookTitle('人物图志 · 列传',rowTitle(x),scalar(x.officialTitle||x.title),
      '<div class="sbTools">'+fieldIndexButton()+btn('studyEdit','更多身份履历','brush','sbAction')+'</div>',face(x))+
      '<div class="sbIdentity">'+studioReadFacts([['表字',x.zi,base()+'.zi'],['籍贯',x.birthplace],['任地 / 居所',x.location],['年龄',x.age,base()+'.age']])+'</div>'+
      '<section class="sbChapter"><h3>人物小传</h3>'+(studioNote(desc&&val(desc))||'<p class="sbEmpty">本卷尚未写小传。</p>')+'</section>'+
      dossierStrip()+'</article>';
  }
  function studioFiscalAmount(path){
    const raw=val(path), digits=scalar(raw);
    return /^-?(?:0|[1-9]\d+)$/.test(digits)?digits.replace(/\B(?=(\d{3})+(?!\d))/g,','):studioDatum(raw,'未登记');
  }
  function refreshStudioStock(path){
    if(!stockPaths.includes(path))return;
    for(const el of $$('#work [data-stock-amount]'))if(el.dataset.stockAmount===path)el.textContent=studioFiscalAmount(path);
  }
  function studioReadFiscal(items){
    const stock=t===0, label=stock?'帑廪':'户口';
    const keys=['Money','Grain','Cloth'];
    const resource=keys[bookResource]||keys[0];
    const key=stockPaths[bookResource]||stockPaths[0];
    const resources=items.filter(([path])=>/^guoku\.initial(?:Money|Grain|Cloth)$/.test(path));
    const caption=(path)=>items.find(([p])=>p===path)?.[1]?.replace(/^存/,'')||'';
    const index=items.findIndex(([path])=>path===key);
    const money=studioFiscalAmount;
    const inline=index<0?'':fieldHTML([key,studioFiscalFieldName(key),...items[index].slice(2)],1,index);
    const units=val('economyConfig.unit'),unit=stock&&typeof units==='object'&&units?scalar(units[resource.toLowerCase()]):'';
    const retained=stock?str('guoku.historicalContext'):str('populationConfig.initial.note');
    const values=stock?'<nav aria-label="帑廪物项" class="sbResources">'+resources.map(([path],i)=>
      btn('studyResource:'+i,'<span class="sbResourceMark" data-kind="'+['money','grain','cloth'][i]+'" aria-hidden="true"></span><span>'+E(caption(path))+'</span>','','sbResource',
        'aria-pressed="'+(i===bookResource)+'"')).join('')+'</nav>'+
      '<section class="sbChapter sbLedger"><div class="sbLedgerHead"><h3>'+E(caption(key)||'物项')+(unit?' <small>'+E(unit)+'</small>':'')+'</h3></div>'+
      '<div class="sbStockLine"><div class="sbStockValue">'+inline+
      '<span aria-hidden="true" class="sbStockDisplay" data-stock-amount="'+E(key)+'">'+E(money(key))+'</span></div></div></section>':
      '<section class="sbChapter sbLedger"><h3>全国户籍底数</h3>'+
        studioReadFacts(items.filter(([p])=>/^populationConfig\.initial\.national(?:Households|Mouths|Ding)$/.test(p)).map(([p,l])=>[fiscalFieldLabels[p]||l,money(p),p]))+
        '<p class="sbColophon">'+E(censusBasisNote)+'</p></section>'+
        '<section class="sbChapter sbContext"><h3>隐匿底数</h3>'+
        studioReadFacts(items.filter(([p])=>p==='populationConfig.initial.hiddenPopulation').map(([p,l])=>[fiscalFieldLabels[p]||l,money(p),p]))+
        '<p class="sbColophon">'+E(censusHiddenNote)+'</p></section>';
    return '<article class="studioBook studioFiscal">'+studioBookTitle('度支册 · 剧本资料',label,
      stock?'开局国库':'编户与人口',stock?btn('stockChanges','核对库存改动','inspect','sbQuiet'):btn('studyEdit','户口说明与表单','brush','sbAction'))+
      '<div class="'+(stock?'sbAccounts':'sbPopulation')+'">'+values+'</div>'+
      (stock?'<section class="sbChapter sbContext"><div class="sbLedgerHead"><h3>度支说明</h3>'+
        btn('studyContext',retained?'编辑说明':'填写说明','brush','sbQuiet')+'</div>'+studioNote(retained)+'</section>':
        retained?'<section class="sbChapter sbContext"><h3>人口说明</h3>'+studioNote(retained)+'</section>':'')+
      '<p class="sbColophon">'+(stock?'开局库存是本卷给国库设置的起始存量，不是本期收入。':'这里是剧本底稿，不是局中的各省奏报。')+'</p></article>';
  }
  function studioBookRead(kind,items){
    return kind==='office'?studioReadOffice():kind==='person'?studioReadPerson(items):kind==='fiscal'?studioReadFiscal(items):studioReadSource(kind,items);
  }
  function studioBookEditHead(kind,leaf){
    const title=kind==='office'?studioDatum(leaf.scope?val(leaf.scope)?.name:entry().name,'官署资料'):
      kind==='person'?rowTitle(entry()):kind==='fiscal'?(t===0?'帑廪 · 度支说明':'户口 · 编户与人口'):
      studioReadName(kind);
    return '<div class="studioBook studioEditHead">'+studioBookTitle('修卷 · 剧本资料',title,
      leaf.scope?'只改此官职。按 Esc 可还原正在填写的一格。':'按 Esc 可还原正在填写的一格；已记录的修订可撤销。',
      '<div class="sbTools">'+fieldIndexButton()+btn('studyBack',kind==='office'&&leaf.scope?'返回官职册':'返回读卷','back','sbAction')+'</div>')+'</div>';
  }
  function studioBookAction(cmd,i){
    const kind=studioBookKind();
    if(!kind||modal.open||atlasStudio?.active())return;
    if(cmd==='studyHolder'||cmd==='studyAssignee'){
      if(studioBookEditor())return;
      const row=cmd==='studyHolder'&&kind==='office'&&studioPostRows(t===3?3:1).find(x=>x.i===i);
      const path=cmd==='studyHolder'?(row?row.scope+'.holder':''):groups()[t]?.[1]?.[i]?.[0];
      const spec=studioAssignment(path,links.create(sc()));
      if(spec) picker.open(spec.link,spec.label);
      return;
    }
    if(cmd==='studyResource'){
      if(kind!=='fiscal'||t!==0||![0,1,2].includes(i))return;
      bookResource=i;renderWork();$('#work [data-act="studyResource:'+i+'"]')?.focus({preventScroll:true});
      return;
    }
    if(cmd==='studyBack'){
      const editor=studioBookEditor(),old=editor?.scope;
      bookEditor=null;renderWork();
      const row=old&&studioPostRows(t===3?3:1).find(a=>a.scope===old);
      const target=row?$('#work [data-act="studyPost:'+row.i+'"]'):
        $('#work [data-act="'+(editor?.from||'studyEdit')+'"]');
      (target||$('#work .sbMast h2'))?.focus();return;
    }
    if(cmd==='studyPost'){
      const index=t===3?3:1, row=studioPostRows(index).find(a=>a.i===i);
      if(kind==='office'&&row)return officeView(row.scope,index);
      return;
    }
    if(cmd==='studyContext'&&kind==='fiscal'&&t===0){
      studioBookLocate(treasuryContext);
      renderWork();nodeFor(treasuryContext)?.focus();return;
    }
    if(cmd==='studyEdit'&&!(kind==='fiscal'&&t===0)){
      bookEditor={doc,m,r,t,scope:''};
      renderWork();$('#work .sbMast h2')?.focus();
    }
  }

  const offices=window.TM.ScrollOffice;
  let officeTicket;
  function officePath(index) {
    if (m!==3 || ![1,3].includes(t)) return '';
    const item=groups()[t][1][index];
    if (!item?.[4]) return '';
    return item[0].slice(0,item[0].lastIndexOf('.'));
  }
  function seatNotice(row,index) {
    const status=offices.explain(row);
    return '<small class="seatCount'+(status.warning?' seatWarning':'')+'">'+E(status.label)+'</small>'+
      (status.fix===0?btn('postFill:'+index,'空缺改为 0','','postFill','title="只改本职的空缺数，不更改任职者"'):'');
  }
  function sectionHead(heading,path,index) {
    if (!heading) return '';
    if (m===8 && t===2) return variableHead(heading,path,index);
    const usual='<h4 class="fieldGroup w3">'+E(heading)+'</h4>';
    if (m!==3 || ![1,3].includes(t)) return usual;
    const pos=path.slice(0,path.lastIndexOf('.')), row=val(pos);
    if (!row) return usual;
    const caption=studioBookEditor()?.scope===pos?(t===1?'开局任职与职责':'编制与职权'):heading;
    return '<div class="fieldGroup w3 postHeading"><div class="postTitle"><h4>'+E(caption)+'</h4>'+
      btn('postTurn:'+index,t===1?'编制职权':'任职名单','right','postTurn')+
      btn('postDelete:'+index,'','trash','postDelete','title="撤去空职" aria-label="撤去空职 '+E(heading)+'"')+'</div>'+
      '<div class="seatLine" data-seat="'+index+'">'+seatNotice(row,index)+'</div></div>';
  }
  function officeToolbar() {
    if (m!==3 || ![0,1,3].includes(t) || !records()[r]) return '';
    const depts=offices.departments(base());
    if (!depts.length) return '';
    const size=depts.reduce((n,d)=>n+(d.node.positions?.length||0),0);
    const direct=Array.isArray(records()[r].positions)?records()[r].positions.length:0;
    const totals=size!==direct?'<small>本署</small><b>'+direct+'</b> 职；<small>含下属</small><b>'+size+'</b> 职':
      '<small>'+E(depts.length>1?'本署及下属':'本署')+'</small><b>'+size+'</b> 职';
    return '<div class="officeTools officeRegisterTools" role="group" aria-label="官署簿头">'+
      '<span class="officeRegisterCount">'+totals+'</span><div class="officeRegisterActions">'+
      (t===0 && size ? btn('tab:1','查看属官','right','postTurn'):'')+
      btn('postNew','增设官职','plus','inkBtn')+'</div></div>';
  }
  function officeView(pos,index) {
    close();shut();
    t=index;
    const key=pos+(index===1?'.name':'.establishedCount');
    studioBookLocate(key);renderWork();
    const slot=groups()[index][1].findIndex(item=>item[0]===key);
    revealSelection();
    if (slot>=0) jumpTo(slot);
    else $('#work').focus();
  }
  function officeAct(cmd,index) {
    if (m!==3 || !records()[r]) return;
    if (cmd==='postNew') {
      officeTicket=offices.ticket(base());
      const items=officeTicket.options;
      dialog('增设官职','<label class="field">隶属官署<select id="postDept"'+(items.length===1?' disabled':'')+'>'+
        items.map((dept,i)=>'<option value="'+i+'">'+E(dept.label)+'</option>').join('')+'</select></label>'+
        '<label class="field">官名<input id="postName" autocomplete="off" autofocus placeholder="填写官名"></label>'+
        '<label class="field">品秩<input id="postRank" autocomplete="off" placeholder="可稍后补充"></label>'+
        '<div id="newPostLink">'+enroll.begin(items[0].path+'.positions',offices.blank(items[0]))+'</div>'+
        '<p class="note">设一席，不选任职者则留空。选择后只登记此职，不改人物职衔或身份。</p>'+
        '<div class="actions">'+btn('close','取消','','inkBtn')+btn('postCreate','增设官职','plus','vermilion')+'</div>','enrollDialog');
      return;
    }
    if (cmd==='postCreate' && officeTicket?.options) {
      let extras;
      const assign=(path,entity)=>extras=enroll.finish(path,entity);
      const pos=offices.add(officeTicket,Number($('#postDept').value),$('#postName').value,$('#postRank').value,assign);
      if (extras?.length && state.undoStack[0]) additions.set(state.undoStack[0],extras.map(e=>e.path));
      const holder=links.lookup(links.create(sc()).describe(pos+'.holder')).row;
      officeView(pos,1);toast(holder?'已设「'+val(pos).name+'」 · 任职者 '+holder.title+'。':'已设空职，可选择任职者。');return;
    }
    if (cmd==='postRemove' && officeTicket?.path) {
      offices.remove(officeTicket);
      close();render();toast('已撤去空职，可撤销。');return;
    }
    const pos=officePath(index);
    if (!pos) throw Error('未找到这一官职。');
    if (cmd==='postTurn') return officeView(pos,t===1?3:1);
    if (cmd==='postFill') {
      const row=val(pos);
      if (offices.explain(row).fix!==0) throw Error('任职与空缺已变化，请重新核对。');
      commit(prepare(pos+'.vacancyCount',typeof row.vacancyCount==='string' ? '0' : 0),'核定空缺 · '+row.name);
      render({...captureView(),path:pos+(t===1?'.holder':'.vacancyCount')});
      toast('此职空缺已改为 0，可撤销。');return;
    }
    if (cmd==='postDelete') {
      officeTicket=offices.removal(pos);
      const ticket=officeTicket, blocked=ticket.reason;
      dialog(blocked?'请先核对官职':'撤去空职？','<h3>'+E(ticket.label)+'</h3>'+
        '<p>'+E(blocked || '将移除该职位的编制、职权和职责，不会删除官署或人物。可在本次编辑中撤销。')+
        '</p><div class="actions">'+btn('close',blocked?'返回核对':'取消','','inkBtn')+
        (blocked?'':btn('postRemove','撤去空职','trash','vermilion'))+'</div>');
    }
  }

  const heraldry=window.TM.ScrollLegend;
  let flagTicket;
  const isFaction=()=>m===2 && section===0 && t===0 && listPath()==='factions' && !!records()[r];
  function flagLine() {
    if (!isFaction()) return '';
    const mark=heraldry.inspect(sc(),r,'name'), raw=entry().color;
    const colour=heraldry.solid(raw)?raw:mark.colour;
    const tint=heraldry.solid(colour)?'<i class="flagChip" aria-hidden="true" style="--flag:'+colour+'"></i>':icon('flag');
    return btn('flagEdit',tint+E(heraldry.solid(raw)?'势力用色':mark.linked?'舆图登记':'用色与舆图')+
      icon('right'),'','flagEdit','aria-label="核对势力用色与舆图登记"');
  }
  function inspectColour() {
    if (!isFaction()) return;
    const mark=heraldry.inspect(sc(),r,'name'), colour=heraldry.inspect(sc(),r,'color'), raw=entry().color;
    const selected=heraldry.solid(raw);
    flagTicket={lease:adapter.captureLease(),index:r,original:raw};
    const legend=mark.linked ? (mark.starter ?
      '这份模板用势力名标记地块。改名时同步更新匹配的模板键和归属文字，不会转移领地。' :
      '改名只更新按编号核对、且文字与原名相同的图例和地块显示名。编号、地块归属与边界不变。') :
      '没有能按编号核实的舆图登记。改动只写入势力档案和明确的卷内关联。';
    const palette=['#9d3827','#cc8338','#c9a84c','#8f8e3b','#516339','#30705e','#32616d','#3c5784',
      '#6a4c93','#914c5d','#724730','#51463e'];
    const names=['朱砂','赭黄','赤金','草绿','松烟','石绿','碧青','花青','黛紫','绛红','栗褐','墨灰'];
    const body=selected ?
      '<label class="flagPreview"><input type="color" id="flagHue" aria-label="自选颜色" value="'+raw+'">'+
        '<b>'+E(entry().name)+'</b><span>自选颜色</span></label>'+
      '<div id="flagColours" aria-label="常用色">'+palette.map((shade,i)=>
        btn('flagPick:'+i,'','','flagOption','style="--flag:'+shade+'" data-shade="'+shade+
          '" title="'+names[i]+' '+shade+'" aria-label="'+names[i]+' '+shade+'"')).join('')+'</div>'+
      '<label class="field">色号<input id="flagNumber" aria-label="色号" autocomplete="off" spellcheck="false" maxlength="7" value="'+raw+'"></label>'+
      '<p id="flagPlan">'+(colour.linked?'将随势力主色同步 '+colour.legends+' 处图例、'+colour.regions+
        ' 条地块记录。自定义异色和边线保留。':'仅更改原卷的势力主色。')+'</p>' :
      '<h3>'+E(entry().name)+'</h3><p>势力档案中'+(raw==null?'未设置独立色号':'使用特殊色值：'+E(scalar(raw)))+
        (mark.colour ? '；舆图主色 '+E(mark.colour):'')+'。本页不会新增字段或覆盖原格式。</p>';
    dialog('用色与舆图',body+'<div class="legendRule">'+E(legend)+
      (mark.unmatched?' 有 '+mark.unmatched+' 处登记需在专业编辑中核对。':'')+'</div>'+
      '<div class="actions">'+btn('close','返回','','inkBtn')+(selected?btn('flagApply','写入主色','check','vermilion'):'')+
      '</div>','flagDialog');
    if (selected) flagPreview(raw);
  }
  function flagPreview(value) {
    const input=$('#flagNumber'), ok=heraldry.solid(value);
    if (!input) return;
    if (input.value!==value) input.value=value;
    $('#modal [data-act="flagApply"]').disabled=!ok || value.toLowerCase()===flagTicket.original.toLowerCase();
    $('#modal .message').textContent=ok ? '' : '色号为 # 加六位数字或 A 至 F 字母，例如 #9D3827。';
    if (ok) {
      input.removeAttribute('aria-invalid');
      $('#flagHue').value=value;
      $('.flagPreview').style.setProperty('--flag',value);
    } else input.setAttribute('aria-invalid','true');
    for (const button of $$('#flagColours [data-shade]'))
      button.setAttribute('aria-pressed',String(ok && button.dataset.shade===value.toLowerCase()));
  }
  function writeColour() {
    const input=$('#flagNumber');
    if (!input || !flagTicket || !isFaction() || flagTicket.index!==r) throw Error('所选势力已改变。');
    const to=input.value, from=flagTicket.original;
    if (!heraldry.solid(from) || !heraldry.solid(to)) return flagPreview(to);
    scrollDoc.requireCurrent(flagTicket.lease);
    if (from.toLowerCase()===to.toLowerCase()) return close();
    const path=base()+'.color';
    scrollDoc.commitFields([{path,from,to}],'调整主色 · '+entry().name,flagTicket.lease);
    close();render({...captureView(),action:'flagEdit',path:null});
    toast('主色已更新，可撤销。');
  }

  const rules=window.TM.ScrollRules;
  let ruleTicket;
  const freeRules=()=>{
    const list=m===8 && t<2 ? sc()[['globalRules','rules'][t]] : null;
    return Array.isArray(list) && list.every(x=>typeof x==='string') ? list : null;
  };
  function ruleToolbar() {
    if (m!==8) return '';
    const lines=freeRules();
    const addVar=t===2 && rules.variableLists(sc()).length;
    if (!lines && !addVar) return '';
    return '<div class="officeTools"><span>'+(addVar?'区间、初值可一并调整':lines.length+' 条 · 按原顺序记录')+'</span>'+
      (addVar ? btn('ruleNewValue','新增变量','plus','inkBtn') : btn('ruleNew','新增规则','plus','inkBtn'))+'</div>';
  }
  function ruleHeader(path,index) {
    const list=freeRules();
    if (!list || !/^(?:rules|globalRules)\.\d+$/.test(path)) return '';
    const number=index+1;
    return '<div class="ruleOrder">'+
      btn('ruleUp:'+index,'上移','','','aria-label="上移第 '+number+' 条"'+(index===0?' disabled':''))+
      btn('ruleDown:'+index,'下移','','','aria-label="下移第 '+number+' 条"'+(number===list.length?' disabled':''))+
      btn('ruleDelete:'+index,'删除','','','aria-label="删除第 '+number+' 条"')+'</div>';
  }
  function variableHead(heading,path,index) {
    const parent=path.slice(0,path.lastIndexOf('.')), item=val(parent);
    const limits=fields.boundsOf(item);
    const rangeText=limits?.single?fields.rangeText([limits.min,limits.max]):limits?'范围 '+limits.min+' 至 '+limits.max:'';
    const adjustable=limits?.keys && rules.variableLists(sc()).some(([k])=>parent.slice(0,parent.lastIndexOf('.'))===k);
    return '<div class="fieldGroup w3 variableTitle"><h4>'+E(heading)+'</h4>'+
      (limits?'<small>'+E(rangeText)+'</small>':'')+
      (adjustable?btn('ruleLimits:'+index,'调整区间','right','postTurn'):'')+'</div>';
  }
  function ruleDestination(path) {
    close();shut();render();
    const slot=groups()[t][1].findIndex(([p])=>p===path);
    if (slot!==-1) jumpTo(slot);
    else $('#work [data-act="ruleNew"]')?.focus();
  }
  function commitRules(op,body) {
    const i=rules.editRule(ruleTicket,op,body);
    ruleDestination(ruleTicket.key+'.'+i);
    toast(op==='remove'?'已删除规则，可撤销。':op==='insert'?'已加入规则。':'顺序已调整，可撤销。');
  }
  function valueWindow(ticket) {
    const add=!ticket.path;
    const fieldsArray=add ? [0,50,100] : [ticket.info.min,ticket.row[ticket.info.main],ticket.info.max];
    const lists=ticket.lists;
    const prefix=add ? '<label class="field">变量名<input id="variableName" autofocus autocomplete="off" placeholder="例如 河工进度"></label>'+
      (lists.length>1?'<label class="field">变量表<select id="variableList">'+
        lists.map((row,i)=>'<option value="'+i+'">'+E(row[1])+'</option>').join('')+'</select></label>':'') :
      '<h3>'+E(ticket.row.name||'未命名变量')+'</h3>';
    const extras=add ? '<div class="variableNote"><label class="field">类别<input id="variableType" placeholder="自定义"></label>'+
      '<label class="field">单位<input id="variableUnit" placeholder="可留空"></label></div>' : '';
    dialog(add?'新增变量':'调整变量区间',prefix+
      '<div class="interval">'+fieldsArray.map((value,i)=>'<label class="field">'+['最小值','初始值','最大值'][i]+
        '<input type="number" step="any" required id="limit'+i+'" value="'+E(value)+'"></label>').join('')+'</div>'+
      extras+'<p>'+ (add?'按原表格式创建，不自动写入公式或绑定势力。':'三项一并写回，不会重新计算其他变量。')+'</p>'+
      '<div class="actions">'+btn('close','取消','','inkBtn')+btn('ruleTypeApply',add?'新增变量':'写入区间','check','vermilion')+'</div>','ruleDialog');
  }
  function ruleAct(cmd,index) {
    if (m!==8) return;
    if (cmd==='ruleNew') {
      ruleTicket=rules.ruleTarget(t);
      dialog('新增规则','<label class="field">规则正文<textarea id="newRule" autofocus rows="6" placeholder="写下这条规则…"></textarea></label>'+
        '<p>加入当前规则的末尾。之后可逐条调整顺序。</p><div class="actions">'+
        btn('close','取消','','inkBtn')+btn('ruleInsert','加入规则','plus','vermilion')+'</div>','ruleDialog');
    } else if (cmd==='ruleInsert' && ruleTicket?.list) {
      commitRules('insert',$('#newRule').value);
    } else if (cmd==='ruleDelete') {
      ruleTicket=rules.ruleTarget(t,index);
      dialog('删除第 '+(index+1)+' 条规则？','<p>'+E(ruleTicket.list[index].slice(0,380))+
        (ruleTicket.list[index].length>380?'…':'')+'</p><p>其余规则保留原来的相对顺序。可以撤销。</p><div class="actions">'+
        btn('close','取消','','inkBtn')+btn('ruleRemove','删除规则','trash','vermilion')+'</div>','ruleDialog');
    } else if (cmd==='ruleRemove' && ruleTicket?.list) commitRules('remove');
    else if (cmd==='ruleUp' || cmd==='ruleDown') {
      ruleTicket=rules.ruleTarget(t,index);
      commitRules(cmd==='ruleUp'?'up':'down');
    } else if (cmd==='ruleNewValue' || cmd==='ruleLimits') {
      const field=cmd==='ruleLimits'?groups()[t][1][index][0]:'';
      ruleTicket=rules.target(field?field.slice(0,field.lastIndexOf('.')):undefined);
      valueWindow(ruleTicket);
    } else if (cmd==='ruleTypeApply' && ruleTicket?.lists) {
      const input=[0,1,2].map(i=>$('#limit'+i).valueAsNumber);
      if (ruleTicket.path) {
        const changed=rules.adjust(ruleTicket,input);
        ruleDestination(ruleTicket.path+'.'+ruleTicket.info.main);
        toast(changed?'区间与初值已核定，可撤销。':'区间与原卷相同，未改动。');return;
      }
      const path=rules.create(ruleTicket,Number($('#variableList')?.value??0),$('#variableName').value,input,
        $('#variableType').value,$('#variableUnit').value);
      ruleDestination(path+'.name');toast('已加入变量，可继续填写说明。');
    }
  }

  function fieldHTML([p, l, type, w, heading], count, index) {
    const raw = val(p), v = E(scalar(raw)), cls = 'w' + w;
    const a = p.split('.'), blocked = agent.isBlocked(p) || !fields.canPatch(a[0]) ||
      a.slice(0,-1).some((_,i) => {
        const parent = val(a.slice(0,i+1).join('.'));
        return parent !== undefined && (!parent || typeof parent !== 'object');
      });
    const link = !blocked && viewTable.describe(p);
    const head=sectionHead(heading,p,index);
    const id = 'entry-'+index;
    const mark = '<span>' + E(l) + (p.endsWith('.name') || p === 'name' ? '<i class="required"> *</i>' : '') + '</span>';
    const officeRecord=link?.key==='holder'&&p.startsWith('officeTree.')?links.officeEvidence(sc(),link.owner):null;
    const line = head + '<div class="field ' + cls + (type === 'a' ? ' prose' : '') + '" title="' + E(l) + '">';
    if (officeRecord&&(officeRecord.canonical||link.owner.vacantByRule===true))
      return line+mark+'<div class="lockedLink">'+E(officeRecord.label)+'</div><small class="lockNote">'+E(officeRecord.note)+'</small>'+
        btn('special:'+index,'打开专业表单','scroll','inkBtn','data-special-path="'+E(p)+'"')+'</div>';
    if (link?.lock) return line+mark+'<div class="lockedLink">'+E(links.lookup(link).row?.title || link.raw || link.derived || '待核对')+'</div>'+
        '<small class="lockNote">'+E(link.lock)+'</small></div>';
    if (link && !link.suggest) return line + mark + picker.field(link,l,index) + '</div>';
    if (blocked || type==='power' && raw!==undefined && typeof raw!=='boolean' || raw !== undefined && typeof raw !== 'string' && typeof raw !== 'number' &&
        !(['bool','power'].includes(type) && typeof raw === 'boolean')) {
      return line + mark + (raw===null?'<small class="fieldHint">未填写（原卷空值）</small>':'') + btn('special:' + index, '打开专业表单', 'scroll', 'inkBtn','data-special-path="'+E(p)+'"') + '</div>';
    }
    const fieldHelp=m===5?fiscalFieldHints[p]:'';
    const att = ' data-path="' + E(p) + '" aria-label="' + E(l) + '" id="'+id+'" aria-describedby="err-'+index+(fieldHelp?' help-'+index:'')+'" ';
    const options = type==='power' ? [...(raw===undefined ? [['','未设']] : []),['true','授予'],['false','不授予']] : fields.options(p,raw);
    const suggestions = !options && type==='s' ? fields.suggestions(sc(),p) : [];
    const languageChoice=!link&&!options&&type==='s'?locale.choices(p,raw,suggestions):null;
    const list = suggestions.length ? '<datalist id="presets-'+index+'">'+suggestions.map(s=>'<option value="'+E(s)+'"'+(locale.enumLabel(p,s)?' label="'+E(locale.enumLabel(p,s))+'"':'')+'></option>').join('')+'</datalist>' : '';
    const legacy=fields.rawNumber(raw,type);
    const num = !legacy && (Array.isArray(type) || typeof raw==='number'), step = fields.integer(p) ? '1' : 'any';
    const range=fields.rangeText(type);
    const personType=/^characters\.\d+\.type$/.test(p) && typeof entry().isHistorical==='boolean';
    const hint = legacy ? '原卷按文字记载。如需替换，请填数值。' : link?.place && link.suggest && (link.owner.mapLocationBinding || link.owner.regionId || link.owner.mapRegionId) ?
      '点选地块同步绑定；手填只改原文。' : '';
    const attrs = num ? 'type="number" step="'+step+'" required ' +
      (range ? 'title="'+E(range)+'" ':'')+
      (Array.isArray(type) && type[0]>=0 ? 'inputmode="'+(step==='1'?'numeric':'decimal')+'" ' : '') +
      (Array.isArray(type) ? 'min="'+type[0]+'" max="'+type[1]+'"' : '') :
      'type="text"'+ (list ? ' list="presets-'+index+'"' : '');
    const preserved=typeof raw==='string' && !!raw && options?.some(([k,n])=>k===raw && n===raw+'（原值）');
    const html = type === 'bool' ?
      '<label class="flag"><input '+att+' type="checkbox" role="switch" '+(raw?'checked':'')+'><span>'+E(l)+'</span><small></small></label>' :
      options ? '<select ' + att + '>' + options.map(([k,n]) =>
        '<option ' + (k === scalar(raw) ? 'selected' : '') + (preserved && k===raw ? ' data-preserved' : '')+
          ' value="' + E(k) + '">' + E(locale.enumLabel(p,k) || (preserved&&k===raw&&locale.machineKey(raw)?'沿用原有类别':n)) + '</option>').join('') + '</select>' +
          (preserved&&locale.machineKey(raw)&&!locale.enumLabel(p,raw)?'<details class="fieldHint preservedChoice"><summary>查看原值</summary>'+E(raw)+'</details>':'')+
          (personType?'<small id="historyMatch" hidden role="status">类别与「史实人物」开关不符，请核对。两者分别保存。</small>':'') :
      type === 'a' ? '<textarea ' + att + ' placeholder="未填写" rows="' + (m===8 && t<2 && freeRules() ? 4 : count <= 2 ? 9 : 4) + '">' + v + '</textarea>' :
      '<input ' + att + attrs + ' placeholder="'+(list?'选择或填写':'未填写')+'" value="' + v + '">' + list;
    const prose=type==='a' && (raw===undefined || typeof raw==='string');
    const expand=prose ? '<small data-count="'+index+'">'+window.TM.ScrollWriting.tally(scalar(raw))+'</small>'+
      btn('write:'+index,'展笺','brush','writeLaunch','aria-label="展开撰写'+E(l)+'" title="大幅撰写 · 对照原稿"') : '';
    // 称谓、旧地名等允许史料原文；新填或能唯一识别的记录先选名册，不把自由文本强改成编号。
    if (link?.suggest && link.table.rows.length && type==='s' && !options && !num &&
        !link.storedId && !links.lookup(link).warning && !link.legacy) {
      const rawAction=btn('literal:'+index,'手填','','linkSuggest literalEntry',
        'aria-label="改用手填'+E(l)+'" title="保留史料称谓或其他原文"');
      return line+'<div class="fieldCaption"><label for="primary-'+index+'">'+mark+'</label>'+rawAction+'</div>'+
        picker.field(link,l,index,true)+'<div class="literalValue" hidden>'+html+
        (hint?'<small class="fieldHint">'+E(hint)+'</small>':'')+'</div>'+
        '<div id="err-'+index+'" class="fieldError" hidden><span role="alert"></span>'+
        btn('restore:'+index,'还原此格','undo','')+'</div></div>';
    }
    const label = type === 'bool' ? '' : '<div class="fieldCaption"><label for="'+id+(languageChoice?'-display':'')+'">'+mark+'</label>'+
      (link ? picker.field(link,l,index) : '') + (isFaction() && p===base()+'.name' ? flagLine() : '') + expand+'</div>';
    const sameYear=p==='startYear' && (raw==null || raw==='') ?
      btn('useYear','沿用开局年 '+E(str('gameSettings.startYear')),'','sameYear','id="useYear"'+(copyableYear()?'':' hidden')):'';
    const extra=(num ? scaleExtras(p,l,type,id) : '')+sameYear;
    return line+label+(m===8 && t<2 ? ruleHeader(p,index):'')+locale.choiceHTML({id,label:l,choices:languageChoice,content:html,E,p})+extra+(fieldHelp?'<small class="fieldHint" id="help-'+index+'">'+E(fieldHelp)+'</small>':'')+(hint ? '<small class="fieldHint">'+E(hint)+'</small>' : '')+
      '<div id="err-'+index+'" class="fieldError" hidden><span role="alert"></span>'+
      btn('restore:'+index,'还原此格','undo','')+'</div></div>';
  }
  function copyableYear() {
    const year=val('gameSettings.startYear');
    if (val('startYear')!=null && val('startYear')!=='') return false;
    return /^-?\d+$/.test(scalar(year)) && Math.abs(Number(year))<=9999;
  }
  function useYear() {
    if (m || !copyableYear()) return;
    const input=nodeFor('startYear');
    if (!input || input.value) return;
    input.value=str('gameSettings.startYear');
    if (!flush(input)) return;
    input.focus();toast('已填入顶层年份，可撤销。');
  }
  function relationSeed(path=listPath()) {
    if(!relational(path))return null;
    const people=path==='relations', target=people?'characters':'factions';
    const label=people?'人物':'势力', unit=people?'位':'方', book=people?'人物簿':'势力谱';
    return {path,target,label,unit,book,chapter:people?1:2,count:recordsOf(target)};
  }
  // 朱笔只点记名册已有的两侧，不画连线，避免把「可登记」画成关系已建立。
  function relationMotif(kind,count) {
    const card='<path d="M3 4h16v20H3zM6 8h1m3 0h6M6 14h10M6 18h8"/>';
    const flag='<path d="M4 25V4m2 2h13l-3.5 5L19 16H6m3-7h4m-4 4h3"/>';
    const motif=kind==='relations'?card:flag;
    const side=(shift,filled)=>'<g transform="translate('+shift+' 0)" class="'+
      (filled?'relationSignPresent':'relationSignMissing')+'">'+motif+'</g>';
    return '<svg class="relationSign" viewBox="0 0 56 28" aria-hidden="true" focusable="false">'+
      '<path class="relationSignGap" d="M26 14h4"/>'+side(0,count>0)+side(34,count>1)+'</svg>';
  }
  function blankRelation(seed) {
    const {label,book,chapter,count,unit,path}=seed, missing=2-count;
    return '<section class="blank relationLeaf" aria-labelledby="relationLeafTitle"><div class="blankInner">'+
      '<div class="relationLeafHead">'+relationMotif(path,count)+'<span>'+E(listTitle())+'</span></div>'+
      '<h2 id="relationLeafTitle">'+(missing>0?'先备齐关系双方':'可以登记第一条关系')+'</h2>'+
      '<p>'+(missing>0?'先补录'+missing+unit+label+'，再选关系的起点和对象。补录不会建立关系。':
        '从'+book+'选两个不同的条目，再填写关系性质。')+'</p>'+
      '<div class="relationLeafLedger" aria-label="名册进度"><span>已录 '+count+unit+label+'</span>'+
      (missing>0?'<span>还缺 '+missing+unit+'</span>':'<span>可登记</span>')+'</div>'+
      '<div class="actions">'+(missing>0?btn('relationSeed','补录'+label,'plus','vermilion'):
        btn('add','新增关系','plus','vermilion'))+btn('register:'+chapter,'查看'+book,'right','inkBtn')+'</div></div></section>';
  }
  function blankPage() {
    const info={
      characters:['写下第一位人物','先记姓名，再补履历与归属。有了人物，便能从名册中指定首领、统帅与开局人选。','新增人物'],
      relations:['从两个人开始','先把双方录入人物簿，再选定关系方向和性质。','新增关系'],
      factionRelations:['设定双方往来','先在势力谱中录入双方。这里记录的是一方指向另一方的关系。','新增关系'],
      families:['立一家之谱','写下家族名，再从人物中选定家主。','新增家族'],
      items:['收录第一件物品','先写物品名，再补充持有者、来历与效用。','新增物品'],
      factions:['写下第一支势力','填写势力名，直接从人物簿选首领。名册里还没有的人，点「补录人物」一起加入。','新增势力'],
      parties:['新建一个党派','先记党派名，再选择领袖与成员。名册会与人物归属一起核对。','新增党派'],
      classes:['记录一个阶层','先写名称，再填写现状和影响。不同剧本可以沿用自己的分类。','新增阶层'],
      officeTree:['从一个官署开始','填写官署名与职掌。在属官页增设职位，核定编制与职权。','新增官署'],
      cities:['收录一处城邑','先记名称，再补充当地情况与归属。城邑记录和地图地块彼此独立。','新增城邑'],
      military:['编立第一支军队','输入军名后即可选择统帅、所属势力与驻地，登记兵额。未定的项目可稍后再补。','新增军队'],
      events:['落笔第一桩事','先写事件名，再补充起因、相关人物与势力。','新增事件'],
      adminHierarchy:['写下一处辖区','使用原卷的区划层次；新增记录不会自动划分地图。','新增辖区']
    };
    const path=listPath(), key=path?.split('.')[0], title=bucketName();
    const [heading,body,action]=info[key] || ['尚未收录'+title,'请在专业编辑中核对本组结构。','专业编辑'];
    const special=!path || records().length>0 && !records()[r] || !info[key];
    const seed=relationSeed(path);
    if(!special&&seed)return blankRelation(seed);
    return '<div class="blank"><div class="blankInner"><div class="blankBadge">'+icon(group()[2])+'</div>'+
      '<small>'+E(listTitle())+'</small><h2>'+E(special?'本组需核对原结构':heading)+'</h2>'+
      '<p>'+E(special?'没有找到可直接编辑的记录。原卷内容仍保留，请在专业编辑中查看。':body)+'</p>'+
      '<div class="actions">'+(special?btn('classic','查看原结构','book','inkBtn'):
        btn('add',E(action),'plus','vermilion'))+(m===4?btn('map','打开舆图','map','inkBtn'):'')+'</div></div></div>';
  }
  // 稳定引用由同一数据解析器解析。快览既不猜归属，也不复制条目。
  function dossierEdges(){
    const key=listPath(), p=base();
    const keys=key==='characters'?[['所属势力','faction']]:key==='factions'?[['首领','leader']]:
      key==='military.initialTroops'?[['归属势力','faction'],['统帅','commander']]:
      key==='cities'?[['所属势力','faction']]:p.startsWith('adminHierarchy')?[['属势力','factionName'],['长官','governor']]:[];
    return keys.map(([label,field])=>{
      const link=p&&viewTable.describe(p+'.'+field);
      const found=link&&!link.lock&&!link.multi?links.lookup(link):null;
      const target=found?.warning?null:links.destination(sc(),link,found?.row);
      return {label,link,found,target};
    });
  }
  function dossierStrip(){
    const refs=dossierEdges(), isPerson=listPath()==='characters', isFaction=listPath()==='factions';
    if(!refs.length&&!isPerson&&!isFaction)return '';
    const posts=isPerson?links.appointments(sc(),entry(),viewTable):[];
    const appointment=posts[0];
    const name=appointment?appointment.department+' / '+appointment.name:'';
    return '<div class="jrReferences" aria-label="此条目的跨章关系">'+refs.map(({label,link,found,target},i)=>{
      const name=found?.warning?scalar(found.raw??link.raw??found.value):found?.row?.title;
      const warning=!!found?.warning && !!name;
      return '<div class="jrReference r18Relation"><span class="jrRefKey">'+E(label)+'</span><div class="r18RelationValue">'+
        (target?btn('refPeek:'+i,'<span>'+E(name)+'</span>','right','jrRefName','aria-haspopup="dialog" aria-label="查看'+E(label+'：'+name)+'" title="在此快览，不离开档案"'):
        '<b class="jrRefValue">'+E(name||'未关联')+'</b>')+
        (warning?'<small class="r18RefIssue" title="'+E(found.warning)+'">待核对</small>':'')+
        (link&&!link.lock?btn('refChoose:'+i,warning?'核对':name?'改选':'从名册选择','','jrRefEdit','aria-label="'+E((warning?'核对':name?'改选':'从名册选择')+label)+'" aria-haspopup="dialog"'):'')+'</div></div>';
    }).join('')+(isPerson?'<div class="jrReference r18Relation"><span class="jrRefKey" title="来自典制官署的任职登记，不等于人物档案中的文献称谓">官署任职</span>'+
      '<div class="r18RelationValue">'+(appointment?btn('refPost:0','<span>'+E(name)+'</span>','right','jrRefName','title="'+E('到官署查看任职者 · '+name)+'"'):'<b class="jrRefValue r18Unbound">无已核对记录</b>')+
      (posts.length>1?btn('refPosts','另有 '+(posts.length-1)+' 职','','jrRefEdit','aria-haspopup="dialog"'):'')+'</div></div>':'')+
      (isPerson||isFaction?btn('allRefs','引用记录','pin','jrRefMore','title="查看哪些条目引用了当前档案"'):'')+'</div>';
  }
  function dossierPosts(index) {
    const rows=persons()?links.appointments(sc(),entry(),viewTable):[];
    if(!rows.length)return toast('未找到可唯一核对的官署任职。','warn');
    if(index===undefined) {
      return dialog('开局任职登记 · '+fullName(),
        '<p class="note">只列卷内官署中能以编号或唯一姓名核对的任职记录。人物职衔原文不等于实际任职。</p>'+
        '<div>'+rows.map((post,i)=>btn('refPost:'+i,'<b>'+E(post.name)+'</b><small>'+
          E([post.department,post.label,post.officeId].filter(Boolean).join(' · '))+
          '</small>','','finderRow')).join('')+'</div>');
    }
    if(!rows[index])return toast('本职已变化，请重新核对。','warn');
    inspectBinding(rows[index],null,null,index===0&&!modal.open?'refPost:0':'refPosts');
  }
  function dossierPeek(i){
    const edge=dossierEdges()[i];
    if(!edge?.target)return toast('这条关联已变动，请重新核对。','warn');
    const {link,found}=edge,x=found.row.source, isFaction=link.kind==='faction',peer=isFaction?'首领':'所属势力';
    const key=edge.target.path.slice(0,-5), peerPath=key+(isFaction?'.leader':'.faction');
    const other=viewTable.describe(peerPath);
    const resolved=other&&!other.lock?links.lookup(other):null;
    const peerName=resolved?.warning?scalar(resolved.raw??other.raw??resolved.value):resolved?.row?.title;
    const group=isFaction?'势力':'人物档案';
    const lines=[['由此打开',E(fullName())+' 的 '+E(edge.label)], [peer,E(peerName||'未填写')],
      ...(isFaction?[['治所',E(x.capital||x.capitalCity||x.location||'未填写')]]:
       [['职衔',E(x.officialTitle||x.title||'未填写')],['任地 / 居所',E(x.location||'未填写')]])];
    dialog('关联快览','<div class="jrPeekHead"><small>'+group+'</small><h3>'+E(found.row.title)+'</h3></div>'+
      '<dl class="jrPeekDetails">'+lines.map(([label,text],n)=>'<div><dt>'+label+'</dt><dd>'+text+
      (n===1&&other&&!other.lock?btn('refPeer:'+i,'在此改选'+peer,'','jrRefEdit','aria-haspopup="dialog"'):'')+'</dd></div>').join('')+
      '</dl><p class="jrPeekNote">查看或更改此处关联，不离开'+E(bucketName())+'。要编辑其余字段，可打开关联条目。</p>'+
      '<div class="actions">'+btn('close','返回当前档案','','inkBtn')+btn('refGo:'+i,'打开'+group,'right','inkBtn')+'</div>','dossierPeek');
  }
  function dossierAction(cmd,i){
    const x=dossierEdges()[i];
    if(!x?.link)return toast('没有可选的卷内引用。','warn');
    if(cmd==='refPeek')return dossierPeek(i);
    if(cmd==='refChoose')return !x.link.lock&&picker.open(x.link,x.label);
    if(!x.target)return toast('引用已变动，请重新核对。','warn');
    if(cmd==='refGo')return inspectBinding(x.target,x.link.path,null,'refPeek:'+i);
    const faction=x.link.kind==='faction', key=x.target.path.slice(0,-5);
    const peer=viewTable.describe(key+(faction?'.leader':'.faction'));
    if(!peer||peer.lock)return toast('此处关联不能无损改选，请用标准档案核对。','warn');
    return picker.open(peer,x.found.row.title+'的'+(faction?'首领':'所属势力'));
  }
  function recordStatus(x){
    const onlyType=persons()?(x.isHistorical===true?'史实人物':x.isHistorical===false?'虚构人物':'人物档案'):listPath()?bucketName():group()[0];
    const sub=persons()?[x.officialTitle||x.title,x.lifeStage].map(scalar).filter(Boolean).join(' · '):listPath()?rowNote(x):str('era');
    return {onlyType,sub};
  }
  function hero() {
    const x=entry(), portrait=persons()?faceId(x):-1,{onlyType,sub}=recordStatus(x);
    const indexed=!!folioIndexPath();
    return '<div class="hero jrRecord '+(portrait>=0?'pictured':'')+(indexed?' inkRecordHead':'')+'">'+
      (portrait>=0?'<div class="heroFace face p'+portrait+'"></div>':'')+
      '<div class="heroTxt"><span class="jrOverline">'+E(onlyType)+'</span><div class="heroHead"><h2>'+E(fullName())+
      '</h2></div><p '+(!sub||sub===fullName()?'hidden ':'')+'title="'+E(sub)+'">'+E(sub)+'</p></div>'+
      (indexed?fieldIndexButton():mini('find','查找字段 · Ctrl+K','search'))+'</div>'+dossierStrip();
  }
  // 长名单不要求记住行号。逐项跳转只改变视图，不写入选择或改动数据顺序。
  function groupTools(items) {
    if (items.filter(row=>row[4]).length < 2) return "";
    return '<div class="groupTools"><label class="finder">'+icon('search')+
      '<input id="groupSearch" aria-label="查找本页条目" placeholder="名称或编号" type="search" autocomplete="off" aria-controls="groupJump"></label>'+
      '<select id="groupJump" aria-label="定位本页条目"></select></div>';
  }
  function groupOptions(items) {
    const box=$('#groupJump');
    if (!box) return;
    const q=searchTokens($('#groupSearch').value);
    const list=[];
    for (const [index,[path,label,,,title]] of items.entries()) {
      if (!title) continue;
      const row=val(path.slice(0,path.lastIndexOf('.'))) || {};
      const ident=[row.name,row.title,row.relation,row.holder || row.governor,scalar(val(path)).slice(0,25)].map(scalar).filter(Boolean);
      const heading=[...new Set(ident)].join(' · ') || label;
      const haystack=searchText(heading,title,recordWords(row,path.slice(0,path.lastIndexOf('.')),m));
      if (matches(q,haystack)) list.push([index,heading+'  ·  '+title]);
    }
    box.disabled=!list.length;
    box.innerHTML='<option value="">'+(list.length ? '定位条目 · '+list.length+' 项' : '没有匹配项')+'</option>'+
      list.map(([index,heading])=>'<option value="'+index+'">'+E(heading)+'</option>').join('');
  }
  function jumpTo(index) {
    if (!flush() || index==="") return;
    const path=groups()[t][1][Number(index)]?.[0], field=path && nodeFor(path);
    if (!field) return;
    const heading=field.closest('.field')?.previousElementSibling;
    field.focus({preventScroll:true});
    (heading?.classList.contains('fieldGroup') ? heading : field).scrollIntoView({block:'start'});
  }
  function openingStatus() {
    if (typeof val('openingText')!=='string' || typeof val('opening')!=='string') return '';
    const differ=val('openingText')!==val('opening');
    return '<div class="openingStatus '+(differ?'distinct':'')+'"><b>'+(differ?'两份开场文字不同':'两份开场一致')+
      '</b><span>普通编辑只改当前一格。点「展笺」可对照并同步，原稿不会自动覆盖。</span></div>';
  }
  // 手指可横滑；只在分栏确实放不下时出现页码和直达目录，避免窄屏只露半个标题。
  function tabStrip(g,title) {
    if (m===8&&g.length>1) return '<div class="tabs single">'+
      btn('tabIndex',E(title),'down','focused','aria-haspopup="dialog" aria-label="当前'+E(title)+'，选择规则分栏"')+'</div>';
    if (!group()[3] && m!==5 && !(m===0&&!writingSpec())) return '<div class="tabs single">'+btn('showList',E(title),'down','focused')+'</div>';
    const wide=g.some(([name])=>name.length>4);
    const eventNames=eventDeskActive()?['事件正文','触发与结果','涉及人物与势力']:m===5?['帑廪','户口','经济与赋税']:null;
    return '<div class="tabStrip'+(wide?' longTitles':'')+'"><div class="tabs" role="group" aria-label="条目分栏">'+g.map(([n],i)=>
      btn('tab:'+i,E(eventNames?.[i]||n),'',i===t?'focused':'','aria-pressed="'+(t===i)+'"')).join('')+
      '</div>'+btn('tabIndex',(t+1)+' / '+g.length,'down','tabIndex',
        'aria-haspopup="dialog" aria-label="全部分栏，当前第 '+(t+1)+' 栏，共 '+g.length+' 栏" title="查看全部分栏"')+'</div>';
  }
  function focusSectionTab(index) {
    const visible=n=>!!(n?.getClientRects().length&&!n.disabled&&!n.closest('[hidden],[inert]'));
    const current=$('#work .tabs [data-act="tab:'+index+'"]');
    const menu=$('#work .tabs [data-act="tabIndex"]') || $('#work .tabStrip [data-act="tabIndex"]');
    const compact=$('#work .tabs.single [data-act="showList"]');
    // Rules and compact tabs may expose only a menu. Closing its dialog
    // focuses a button from the old render, so explicitly find the new one.
    const target=[current,menu,compact].find(visible)||editPoint();
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'nearest',inline:'nearest'});
    return target;
  }
  function measureTabs() {
    const strip=$('.tabStrip'), tabs=$('.tabStrip .tabs');
    if (!strip?.clientWidth || !tabs) return;
    // 始终按未折叠的宽度量，旋转临界处不受上一次间距影响。
    const x=tabs.scrollLeft;
    strip.classList.remove('condensed');
    if (tabs.scrollWidth>strip.clientWidth+1) {
      strip.classList.add('condensed');
      tabs.scrollLeft=x;
    }
    revealTab();
    shadeTabs(tabs);
  }
  function shadeTabs(tabs) {
    const end=tabs.scrollWidth-tabs.clientWidth;
    tabs.classList.toggle('moreLeft',tabs.scrollLeft>2);
    tabs.classList.toggle('moreRight',tabs.scrollLeft<end-2);
  }
  function tabMenu() {
    const g=groups();
    dialog('全部分栏','<div class="tabBook"><p>'+E(fullName())+'</p>'+g.map(([name,rows],i)=>
      btn('goTab:'+i,'<small>'+String(i+1).padStart(2,'0')+'</small><span>'+E(name)+'</span>'+
        (i===t?icon('check'):'<em>'+E(rows.slice(0,2).map(x=>x[1]).join(' · '))+'</em>'),'',i===t?'picked':'',
        i===t?'autofocus aria-current="page"':'')).join('')+'</div>','tabMenu');
  }
  const tabObserver=typeof ResizeObserver==='function' ? new ResizeObserver(measureTabs) : null;
  function folioPartCue(title) {
    const x=entry(), note={
      families:'家主、成员和人物登记可分别校对。',items:'所有者可以从本卷选择。复制条目不会转移物品。',
      parties:'政见和议程与人员归属分开登记。',classes:'阶层有自己的成员、利益和代表。',
      officeTree:'先看官署，再看官职的权限和任职者。',cities:'城邑原文和舆图的地块绑定分别存放。',
      factions:'成员、首领与开局玩家不必是同一人。','military.initialTroops':'军队归属、统帅及驻地是不同登记。'
    };
    const mapKey=listPath()||'';
    const hint=note[mapKey]||(
      m===0?'查看或修订当前开局底稿。':
      m===5?'人数、粮饷和比例依原卷取值。':
      m===7?'触发与后续结果分栏查看。':
      m===8?'仍按本卷的开关、规则和变量组保存。':'');
    if (persons() || !hint) return '';
    const facts=[
      mapKey==='factions'&&scalar(x.leader)?['首领',scalar(x.leader)]:null,
      mapKey==='officeTree'&&Array.isArray(x.positions)?['本署官职',x.positions.length+' 项']:null,
      mapKey==='military.initialTroops'&&typeof x.soldiers==='number'?['登记兵额',amounts.format(x.soldiers)+' 人']:null
    ].filter(Boolean);
    return '<div class="flPartCue" aria-label="本页提示"><small>'+E(title)+'</small><p>'+E(hint)+'</p>'+
      (facts.length?'<dl>'+facts.map(([a,b])=>'<div><dt>'+E(a)+'</dt><dd>'+E(b)+'</dd></div>').join('')+'</dl>':'')+'</div>';
  }
  // 把已有字段按用途分段。顺序、字段值、校验路径与提交入口保持不变。
  const folioCuts={
    '0:0':[['name','卷首识别'],['role','开局身份'],['overview','给玩家的剧本说明']],
    '0:1':[['gameSettings.startYear','历法与纪年'],['gameSettings.daysPerTurn','时间推进'],['startYear','原卷兼容纪年']],
    '1:0':[['name','姓名与身份'],['birthplace','籍贯与行迹'],['bio|desc|description','小传']],
    '1:1':[['officialTitle','现有职衔与家世'],['alive','在世与史实标记']],
    '2:0':[['name','势力登记'],['desc|stateDescription|description','对形势的叙述']],
    '3:2':[['name','制度名称'],['selectionSystem','选才与调用']],
    '4:1':[['walls','城防'],['region','地名与地图绑定']],
    '5:0':[['guoku.initialMoney','开局库存'],['guoku.description|guoku.note','补充说明']],
    '5:1':[['populationConfig.initial.nationalHouseholds','编户与计口'],['populationConfig.initial.note','人口说明']],
    '5:2':[['economyConfig.unit|economyConfig.currency|economyConfig.unit.money','收支与计价'],['economyConfig.taxRate','赋税与上缴'],['economyConfig.tradeSystem|economyConfig.description','贸易与经济记述']],
    '6:0':[['name','部伍与主将'],['commanderTitle|payingFactionId|ownerFactionId|loyaltyAttribution','实际隶属与军纪'],['description|desc|activity','部伍记述']],
    '6:1':[['morale','军心与训练'],['quality|equipmentCondition','部伍与装备']],
    '7:0':[['name','题名与分类'],['description|desc','史事正文']],
    '7:1':[['triggerTurn|triggered|historical|isOpeningEvent|trigger','何时触发'],['effect','触发后发生什么']]
  };
  function folioFields(items,renderField) {
    const key=listPath()||'';
    const main=[m===0, key==='characters',key==='factions',key==='officeTree',key==='cities',m===5,key==='military.initialTroops',key.startsWith('events')][m];
    const defs=main && folioCuts[m+':'+t];
    if(!defs || items.length<4 || items.some(x=>x[4]))return items.map(renderField).join('');
    const cut=new Map();
    for(const [keys,label] of defs) {
      const names=keys.split('|');
      const stem=base();
      const i=items.findIndex(([p])=>{
        const local=p.startsWith('@')?p.slice(1):p;
        return names.includes(local) || !!stem && names.includes(local.slice(stem.length+1)) || names.includes(local.split('.').at(-1));
      });
      if(i>=0&&!cut.has(i))cut.set(i,label);
    }
    if(cut.size<2)return items.map(renderField).join('');
    let first=true;return items.map((row,i)=>{
      const title=cut.get(i);
      const head=title?'<div class="flLeafBand'+(first?' flLeafFirst':'')+'"><h3>'+E(title)+'</h3><span></span></div>':'';
      if(title)first=false;
      return head+renderField(row,i);
    }).join('');
  }
  function setWriterHeight(el){
    if(!el?.isConnected)return;
    const wrap=$('.r10Writer'), old=wrap?.scrollTop||0;
    el.style.height='1px';
    el.style.height=Math.min(2500,Math.max(224,el.scrollHeight+3))+'px';
    if(wrap&&Math.abs(old-wrap.scrollTop)>2)wrap.scrollTop=old;
  }
  // 在真实首篇只提示一件可完成的事；已保存的新卷也沿用原始来源，不从地图风格猜。
  function firstManuscriptStep(spec=writingSpec()) {
    if (spec?.[0]!=='overview'||state.documentOrigin?.kind!=='new') return null;
    const book=sc();
    if (Object.hasOwn(book,'nativeStart')||!Array.isArray(book.factions)||!Array.isArray(book.characters)) return null;
    if (!book.factions.length) return {chapter:2,title:'先写世界，也可以登记势力',detail:'可以留在这里写开场；需要时直接登记第一支势力。',action:'登记势力'};
    if (!book.characters.length) return {chapter:1,title:'名册里还没有人物',detail:'可以录入一位会登场的人物，无需现在指定由谁开局。',action:'登记人物'};
    const opening=startSummary(book);
    if (opening.legacy&&opening.issue&&fields.groups(book,0,'',0).some(([title])=>title==='开局身份'))
      return {chapter:0,title:'试跑前核对旧式开局配置',detail:'这份底稿沿用旧式开局入口。写剧本时可先留空；用该入口试跑前再核对。',action:'核对开局'};
    return null;
  }
  function firstManuscriptLine(spec) {
    const step=firstManuscriptStep(spec);
    return step?'<section class="r24StartLine" aria-labelledby="r24StartTitle"><div><small>新卷起笔</small>'+
      '<h3 id="r24StartTitle">'+step.title+'</h3><p>'+step.detail+'</p></div>'+
      btn('starterFromManuscript',step.action,'right','inkBtn r24StartGo')+'</section>':'';
  }
  function starterFromManuscript() {
    const step=firstManuscriptStep(),editor=$('#work textarea[data-path="overview"]');
    if (!step || !editor || modal.open) return;
    const previous={...captureView(),doc,m,chapter:'剧本概述',label:'剧本概述',startManuscript:true,
      path:'overview',action:null,caret:[editor.selectionStart,editor.selectionEnd]};
    trail.push(previous);
    if(trail.length>8)trail.shift();
    const opened=guide(step.chapter);
    if (adding&&modal.classList.contains('enrollDialog')) adding.fromFirstManuscript=previous;
    return opened;
  }
  function expandManuscript() {
    const spec=writingSpec(), field=$('#work .r10Text');
    if (!spec || !field || modal.open || field.dataset.path!==spec[0]) return;
    const lease=adapter.captureLease(), view=captureView();
    writer.open(spec[0],spec[1],titleOf(sc()),{
      lease,view,range:window.TM.ScrollWriting.caret(field),inputScroll:field.scrollTop
    });
  }
  function renderManuscript(spec){
    const [p,label]=spec, raw=str(p);
    sheet.dataset.studioLeaf='manuscript';
    const saveChord=/Mac|iPhone|iPad/.test(window.navigator?.platform||'')?'⌘ S':'Ctrl + S';
    const prompt={
      overview:'写下时代、地点和开局局势。',
      background:'写下此时的天下大势，以及各方的处境。',
      opening:'写下玩家进入第一回合时看到的情景。'
    }[p];
    const folioMark={overview:'一',background:'二',opening:'三'}[p];
    const counsel=window.TM.ScrollHandoff?.inspect(sc(),p);
    sheet.dataset.part='0';sheet.dataset.genre='manuscript';sheet.dataset.leaf=String(t);
    viewTable=links.create(sc());startPair=null;tabObserver?.disconnect();
    // 仍是原有字段控件，编辑、键盘撤销、存盘与导出只操作当前案卷。
    $('#work').innerHTML='<div class="r10Crumbs"><span title="'+E(titleOf(sc()))+'">'+E(shortName(sc()))+'</span>'+icon('right')+
      '<span>剧本文字</span>'+icon('right')+'<strong>'+E(label)+'</strong>'+
      '<span class="r10Tally">正文 <b data-count="0">'+E(window.TM.ScrollWriting.tally(raw))+'</b></span></div>'+
      '<div class="fieldsWrap r10Writer"><article class="r10Paper" aria-label="'+E(label)+'正文">'+
      '<header class="r10PaperHead"><span class="leafMark" aria-hidden="true">第'+folioMark+'篇</span><p>'+E(str('era')||str('dynasty')||'剧本手稿')+'</p><h1>'+E(label)+'</h1><i></i></header>'+
      '<div class="r18WriteTools" role="group" aria-label="本篇操作">'+
        btn('editManuscript','编辑正文','brush','r18WriteFocus','aria-controls="entry-0"')+
        btn('expandManuscript','展开撰写','expand','r18WriteExpand','aria-haspopup="dialog" title="在大幅文稿中续写、对照原稿"')+
        '<span id="r18WriteHint">点击正文即可修改<span class="leafShortcut"> · '+saveChord+' 保存</span></span>'+
        (counsel?btn('manuscriptCounsel','请国师看本篇','fan','r18WriteCounsel','aria-haspopup="dialog"'):'')+'</div>'+
      firstManuscriptLine(spec)+
      '<div class="r10ProseField field"><label for="entry-0" class="srOnly">'+E(label)+'</label>'+
      '<textarea id="entry-0" class="r10Text" rows="9" data-path="'+E(p)+'" aria-label="'+E(label)+'" '+
      'aria-describedby="r18WriteHint r10EditHelp r10FieldError" spellcheck="false" placeholder="'+E(prompt)+'">'+E(raw)+'</textarea>'+
      '<div id="r10FieldError" class="fieldError" role="alert" hidden></div></div>'+
      '<footer class="r10PaperFoot" id="r10EditHelp"><span>修改可撤销，保存后入库。</span>'+btn('folioEdit:'+t,'更多字段设置','inspect','r10Inline')+
      (protagonist(startSummary(sc()))?btn('openProtagonist','核对开局配置','man','r10Inline'):'')+'</footer></article></div>'+
      '<div class="foot r10PaperStatus"><span id="pathLabel" data-source="'+E(p)+'">'+E(label)+'</span>'+btn('review','修订记录','brush','r10Inline')+
      btn('showAI','国师','fan','r10Inline')+'</div>';
    const el=$('#work .r10Text');el._source=raw;el._original=raw;
    requestAnimationFrame(()=>setWriterHeight(el));
  }
  // 事件仍指向单一原始条目；界面重排字段，不投影、不创建平行副本。
  function eventDeskActive() {
    return m===7 && /^events(?:\.|$)/.test(listPath()||'') && records()[r] &&
      typeof records()[r]==='object' && !Array.isArray(records()[r]);
  }
  function eventSummary(x) {
    const read=(key)=>scalar(x[key]).trim();
    const pick=key=>locale.enumLabel(base()+'.'+key,x[key])||read(key);
    const shorten=v=>v.length>94?v.slice(0,93)+'…':v;
    const category=pick('category'),type=pick('type');
    const timing=Number.isSafeInteger(x.triggerTurn)&&x.triggerTurn>=0?'第 '+x.triggerTurn+' 回合':'';
    const condition=read('trigger');
    const reference=(...keys)=>{
      const names=new Map();
      for(const key of keys){
        const link=viewTable?.describe(base()+'.'+key);
        if(link?.multi){
          for(const row of links.listEntries(link)){
            const text=scalar(row.row?.title)||scalar(row.raw);
            if(text&&!locale.machineKey(text))names.set(text,!!row.warning || !!names.get(text));
          }
        }else{
          const raw=read(key);
          if(raw&&!locale.machineKey(raw))names.set(raw,!!names.get(raw));
        }
      }
      const show=[...names.keys()].slice(0,3);
      return show.join('、')+(names.size>3?' 等 '+names.size+' 项':'')+(show.some(name=>names.get(name))?' · 有待核对':'');
    };
    return {type:[...new Set([category,type].filter(Boolean))].join(' · '),importance:pick('importance'),
      cue:[timing,condition&&'条件原文：'+shorten(condition)].filter(Boolean).join(' · ')||'未登记回合或条件',result:shorten(read('effect'))||'未写结果',
      people:shorten(reference('linkedChars','actors'))||'未登记可显示的姓名',
      factions:shorten(reference('linkedFactions'))||'未登记可显示的势力'};
  }
  function eventFacts() {
    const z=eventSummary(entry());
    const described=[
      ['cue','登记的时间与条件',z.cue],['result','后续结果',z.result],
      ['people','涉及人物',z.people],['factions','涉及势力',z.factions]
    ];
    return described.map(([key,label,text])=>'<div class="evFact"><dt>'+label+'</dt><dd data-event-fact="'+key+'">'+E(text)+'</dd></div>').join('');
  }
  function eventHero() {
    const z=eventSummary(entry()), isStart=entry().isOpeningEvent===true;
    const permits=window.TM.ScrollHandoff?.inspect(sc(),base())?.canIdentify;
    return '<header class="hero jrRecord evHero"><div class="heroTxt"><span class="evRubric">事件案头</span>'+
      '<div class="heroHead"><h2>'+E(fullName())+'</h2></div>'+
      '<div class="evMeta"><span data-event-fact="type">'+E(z.type||'类别未填')+'</span>'+
      '<span data-event-fact="importance"'+(!z.importance?' hidden':'')+'>重要程度 · '+E(z.importance)+'</span>'+
      '<span data-event-fact="start"'+(!isStart?' hidden':'')+'>开局事件</span></div></div>'+
      '<div class="inkEventActions">'+fieldIndexButton()+
      (permits?btn('eventCounsel','核对本条','fan','evCounsel','aria-haspopup="dialog" title="只读核对本条事件及卷内引用，不自动发送"'):'')+
      '</div></header>';
  }
  const eventFieldNames=Object.freeze({description:'正文',desc:'正文',trigger:'触发条件原文',effect:'结果原文'});
  function eventFields(items,note) {
    const stem=base()+'.';
    const selected=keys=>items.flatMap((row,i)=>keys.includes(row[0].slice(stem.length))?[i]:[]);
    const groupItems=(indices,labels={})=>indices.map(i=>{
      const spec=items[i], after=labels[spec[0].slice(stem.length)];
      return fieldHTML(after?[spec[0],after,...spec.slice(2)]:spec,indices.length,i);
    }).join('');
    const fieldsBlock=(list,labels)=>'<div class="fields evGrid">'+groupItems(list,labels)+'</div>';
    const disclosure=(label,list,help)=>list.length?'<details class="evDetails"><summary>'+label+'</summary>'+(help?'<p class="note">'+E(help)+'</p>':'')+fieldsBlock(list)+'</details>':'';
    const labels=eventFieldNames;
    const heading=(label,help)=>'<header class="evPaperHead"><h3>'+label+'</h3>'+(help?'<p>'+help+'</p>':'')+'</header>';
    const article=content=>'<article class="evPaper">'+content+'</article>';
    const other=list=>items.map((_,i)=>i).filter(i=>!list.includes(i));
    if(t===0) {
      const story=selected(['name','description','desc']);
      return '<div class="evSpread">'+article(heading('写下发生了什么','先写题名和正文；回合、条件与人物可随后填写。离开字段记入草稿，可撤销。')+
          fieldsBlock(story,labels)+disclosure('编辑载入类型、题材与轻重',other(story),note))+
        '<aside class="evMargin" aria-label="这件事的线索"><h3>这件事的线索</h3><dl>'+eventFacts()+'</dl>'+
        '<div class="evMarginLinks">'+btn('tab:1','改触发与结果','right','evTextButton')+
        btn('tab:2','改涉及人物与势力','right','evTextButton')+'</div></aside></div>';
    }
    if(t===1) {
      const cause=selected(['trigger','effect']), timing=selected(['triggerTurn']).filter(i=>!cause.includes(i)), voice=selected(['narrative','aiHint']);
      const active=[...cause,...timing,...voice];
      return article(heading('触发与结果','条件和结果按卷内原文修改。这里不会运行事件或验证条件。')+
        fieldsBlock([...timing,...cause],labels)+(voice.length?'<section class="evSecondary">'+heading('叙事与推演提示','')+fieldsBlock(voice)+'</section>':'')+
        disclosure('查看史实、触发状态及开局标记',other(active)));
    }
    const refs=selected(['linkedChars','linkedFactions','actors']);
    return article(heading('涉及人物与势力','从当前案卷选取。变更先核对名单，确认后才写入；仅去掉关联，不会删掉人物或势力。')+
      fieldsBlock(refs)+disclosure('地区、后续事件及其他精确引用',other(refs)));
  }
  function refreshEventMeta() {
    if(!eventDeskActive())return;
    const values=eventSummary(entry());
    Object.assign(values,{type:values.type||'类别未填',importance:values.importance?'重要程度 · '+values.importance:'',
      start:entry().isOpeningEvent===true?'开局事件':''});
    for(const n of $$('#work [data-event-fact]')){
      const value=values[n.dataset.eventFact]||'';
      n.textContent=value;n.hidden=!value;
    }
  }
  // 字段检索、审校定位和返回焦点保持可达，即使用户尚未展开低频设置。
  function revealEventField(node){
    const details=node?.closest('#work details.evDetails');
    if(details)details.open=true;
    return node;
  }
  function renderWork() {
    const write=writingSpec();
    if(write)return renderManuscript(write);
    sheet.dataset.part=String(m);
    // 只接受原有章目；不把剧本内部标识拼接到图片地址。
    sheet.dataset.genre=(listPath() || '').split('.')[0];
    viewTable = links.create(sc());
    const g = groups();
    if (!g[t]) t = 0;
    sheet.dataset.leaf=String(t);
    const [title, items, note] = g[t];
    const card=studioBookKind(), leaf=studioBookEditor(), readBook=card&&!leaf;
    const pageBody=readBook?studioBookRead(card,items):null;
    sheet.dataset.studioLeaf=readBook?'reading':'editing';

    const pair=m===0 && title==='开局身份' && checkView.pair(sc(),viewTable);
    startPair=pair&&!readBook?{refs:pair.refs,lease:adapter.captureLease()}:null;
    const openingChoice=(item,index)=>{
      if (pair && item[0]==='playerInfo.characterName') return pair.html;
      if (pair && item[0]==='playerInfo.factionName') return '';
      if(m===5) item=[item[0],studioFiscalFieldName(item[0],item[1]),...item.slice(2)];
      if(leaf?.scope&&t===1&&item[0]===leaf.scope+'.holder') item=[item[0],'开局任职者',...item.slice(2)];
      return fieldHTML(item,items.length,index);
    };
    const blank = group()[3] && (!records()[r] || typeof records()[r] !== 'object');
    const eventDesk=!!eventDeskActive();
    const officerTools=officeToolbar();
    const cues = folio&&!officerTools?folioPartCue(title):'';
    const eventBody=eventDesk&&!readBook?(leaf?studioBookEditHead(card,leaf)+studioHistoryActions():eventHero())+tabStrip(g,title)+'<div class="fieldsWrap evPage">'+eventFields(items,note)+'</div>':null;
    const bookBody=readBook?tabStrip(g,title)+'<div class="fieldsWrap sbScroll">'+pageBody+'</div>':null;
    const content = blank ? blankPage() : bookBody || eventBody || (leaf?studioBookEditHead(card,leaf):hero()) +
      tabStrip(g,title) + cues +
      '<div class="fieldsWrap">' + checkView.guide(sc(),m,t,section,startSummary) + adminPanel() + (leaf?'':officerTools) + ruleToolbar() + (leaf?.scope?'':groupTools(items)) + (m===0&&t===4?'<div id="openingStatus">'+openingStatus()+'</div>':'') + (note || m===5&&t===1 ? '<div class="note">' + E(m===5&&t===1?censusBasisNote:note) + '</div>' : '') +
        '<div class="fields' + (persons() && (t===0 || t===2) ? ' personGrid':'') +
        (persons() && t===0 ? ' flIdentityFields':persons() && t===2 ? ' ratingRows':'') + '">' + (items.length ? ((leaf?.scope||leaf?.keys)?items.map((row,i)=>studioBookKeeps(leaf,row[0])?openingChoice(row,i):'').join(''):folioFields(items,openingChoice)) :
          (m===8 && (freeRules() || t===2 && rules.variableLists(sc()).length) ?
          '<div class="emptyOffice w3"><b>'+(t===2?'尚无变量':'尚未列出规则')+'</b><p>'+
           (t===2?'为本卷设置带初始值和变化区间的指标。':'每条规则各自成段，新增后可排序、展笺或删除。')+'</p></div>' :
           m===3 && [1,3].includes(t) && offices.departments(base()).length ?
          '<div class="emptyOffice w3"><b>本署尚未设职</b><p>点上方「增设官职」写下第一份职掌，再从人物簿选任职者。</p></div>' :
          '<p class="w3">尚无条目。可用专业编辑添加。</p>')) + '</div>' +
        (m===4&&section?'':boundPlace() ? btn('mapHere','在舆图定位','pin','inkBtn') : m === 4 ? btn('map','编辑舆图','map','inkBtn') : '') + '</div>';
    const previous=trail.at(-1);
    const returnButton=previous ? btn('returnEntry',previous.startManuscript?'回到概述':previous.exportStart?'回到导出':previous.check?'回到校验':previous.audit?'返回核对':previous.changes?'返回改动':previous.references?'返回关联':'回到'+E(previous.chapter),'undo','returnEntry',
      'aria-label="返回'+E(previous.label)+'" title="返回'+E(previous.label)+'"') : btn('audit','字段对照','scroll');
    const fileLink=folio&&registerView()?'<div class="flFileTrail">'+(previous?btn('returnEntry','返回'+E(previous.label),'back','jrTrailBack'):
      btn('folioList','回到'+E(listTitle()),'back','flRosterBack'))+
      '<span>'+E(group()[0])+' <i>/</i> '+E(listTitle())+' <i>/</i> '+E(records().length?'第 '+(r+1)+' 条':'空簿')+'</span>'+
      (inRegister()?'<div class="svFileActions">'+(eventDesk?'':(folioIndexPath() && window.TM.ScrollHandoff?.inspect(sc(),base())?.canIdentify?
        btn('handoffRecord','交办本条','fan','flFileTool inkRecordCounsel','aria-haspopup="dialog" title="带整条档案给国师，先不发送"'):''))+btn('recordMenu','条目操作','side','flFileTool')+'</div>':'')+'</div>':
      folio&&m===0&&!folioHome?'<div class="flFileTrail">'+(previous?.startManuscript?
        btn('returnEntry','回到概述','back','jrTrailBack'):previous?.exportStart?
        btn('returnEntry','回到导出','back','jrTrailBack'):previous?.check?
        btn('returnEntry','重新校验','back','jrTrailBack'):btn('folioHome','回卷首','back','flRosterBack'))+'<span>剧本总览 <i>/</i> '+E(title)+'</span></div>':'';
    const stepper=rosterStepperActive();
    $('#work').innerHTML = fileLink + content + '<div class="foot'+(stepper?' r45HasStepper':'')+'">' + returnButton +
      (inRegister() ? btn('recordMenu','条目操作','side') : btn('preview','试读','book')) +
      '<span id="pathLabel" aria-hidden="true" data-source="'+E(base() || items[0]?.[0] || group()[3] || 'name')+'">' +
        E(blank?'':listPath() ? (r+1)+' / '+records().length : title) + '</span>' +(stepper?rosterStepper():'')+
      (!inRegister()&&window.TM.ScrollHandoff?.inspect(sc(),base() || items[0]?.[0] || group()[3] || 'name')?btn('handoffHere','交办此处','fan','flFileTool'):'') +
      btn('classic','专业编辑','book') + btn('review','修订记录','brush') + '</div>';
    refreshRosterStepper();
    tabObserver?.disconnect();
    const strip=$('.tabStrip');
    if (strip) {
      tabObserver?.observe(strip);
      const tabs=$('.tabStrip .tabs');
      tabs?.addEventListener('scroll',()=>shadeTabs(tabs),{passive:true});
      measureTabs();
    }
    // 两列窄屏连续单格遇到通栏时，用剩余空白显示长姓名，不打乱键盘次序。
    let orphan=null;
    for (const cell of $$('#work .fields:not(.personGrid) > *')) {
      if (cell.classList.contains('w1')) orphan=orphan?null:cell;
      else {orphan?.classList.add('narrowFill');orphan=null;}
    }
    orphan?.classList.add('narrowFill');
    groupOptions(items);
    identityHint();
    for (const el of $$('[data-path]')) {
      if (el.type === 'checkbox') el.checked = val(el.dataset.path) === true;
      else el.value = str(el.dataset.path);
      el._original = readControl(el);
      el._source = str(el.dataset.path);
      locale.reset(el);
      refreshScale(el);
    }
  }
  function identityHint() {
    const node=$('#historyMatch');
    if (!node) return;
    const {type,isHistorical}=entry();
    node.hidden=!(typeof isHistorical==='boolean' && ['fictional','historical'].includes(type) &&
      (type==='historical')!==isHistorical);
  }
  function captureView() {
    const node = root.activeElement;
    return {r,t,section,query,adminId, groupQuery:$('#groupSearch')?.value, list:$('#rows')?.scrollTop || 0, scroll:deskScrollBox()?.scrollTop || 0,
      tab:$('.tabs')?.scrollLeft || 0, path:node?.dataset?.path || node?.dataset?.refPath || node?.dataset?.choiceFor, action:node?.dataset?.act};
  }
  function nodeFor(p) {
    return $$('[data-path], [data-ref-path], [data-special-path]').find(x=>
      x.dataset.path === p || x.dataset.refPath === p || x.dataset.specialPath === p);
  }
  function restoreView(v) {
    if (!v) return;
    if (v.groupQuery && $('#groupSearch')) {
      $('#groupSearch').value = v.groupQuery;
      groupOptions(groups()[t][1]);
    }
    if ($('#rows')) $('#rows').scrollTop = v.list;
    const scroll=deskScrollBox();
    if(scroll)scroll.scrollTop=v.scroll||0;
    if ($('.tabs')) $('.tabs').scrollLeft = v.tab||0;
    const target = v.path ? nodeFor(v.path) : v.action && $$('[data-act]').find(n=>n.dataset.act === v.action && n.offsetWidth);
    if (!modal.open && target) revealEventField(target.closest('.scrollChoiceRaw[hidden]')?.previousElementSibling||target).focus({preventScroll:true});
  }
  function render(v) {
    const cover=$('#r14DocketCover'), closed=docketClosed();
    sheet.dataset.docket=closed?'closed':'open';
    cover.hidden=!closed;
    $('#desk').inert=closed;
    if (closed) {
      agentDesk.hide();
      for(const id of ['#chapters','#catalog','#work','#adviser']) $(id).replaceChildren();
      cover.innerHTML='<div class="r14CoverPaper">'+icon('book')+'<small>天命 · 剧本工坊</small><h2>手边未打开案卷</h2>'+
        '<p>已入库的修订仍在这台设备的浏览器里。可继续选卷、从模板新建，或核对一份 JSON 后导入。</p>'+
        '<div class="r14CoverActions">'+btn('switch','打开案卷库','book','jrPrimaryBtn')+
        btn('new','新建剧本','plus','jrSecondaryBtn')+btn('import','导入 JSON','into','jrSecondaryBtn')+'</div></div>';
      renderBar();return;
    }
    if(m===4&&section){
      const j=adminIndex();
      if(adminId&&!selectAdminNode(j?.unique(adminId)))adminPath=adminId='';
      const a=currentAdmin();
      if(a?.node.id)adminId=scalar(a.node.id);
      if(!groups()[t])t=0;
    }
    cover.replaceChildren();
    layoutMode();
    studioBookLocate(v?.path);
    renderBar(); renderNav(); renderList(); renderWork(); renderAI();
    sheet.classList.toggle('folded', folded);
    restoreView(v);
    if (!v && !(folioEntryReturn&&faceShown())) revealSelection();
    placeReceipt();recordDeskPlace();
  }
  function commitChoice(edits,label,lease,path,reviewed=false,extra=null,trigger=null) {
    scrollDoc.requireCurrent(lease);
    if (!reviewed && edits.length && path.startsWith('playerInfo.')) return reviewIdentity(edits,label,lease,path);
    if (edits.length === 1 && !edits[0].path.includes('.')) commit(prepare(path,edits[0].to),label);
    else if (extra && !edits.length) commit(prepare(extra.path,extra.item,true),'补录'+extra.item.name);
    else scrollDoc.commitFields(edits,label,lease,extra);
    if (extra && state.undoStack[0]) additions.set(state.undoStack[0],extra.path);
    const view = captureView();
    close();
    const fromReading=/^study(?:Assignee|Holder):\d+$/.test(trigger||'');
    render({...view,path:fromReading?null:path,action:fromReading?trigger:view.action});
    const localTrigger=/^refChoose:\d+$/.test(trigger||'')?$('#work [data-act="'+trigger+'"]'):null;
    if(localTrigger)localTrigger.focus({preventScroll:true});
    else {
      const field=nodeFor(path);field?.scrollIntoView({block:'nearest'});
      if(fromReading)field?.focus({preventScroll:true});
    }
    const namedRef=/(?:的首领|的所属势力)$/.test(label)&&scalar(val(path));
    toast(extra?'已补录「'+extra.item.name+'」并关联'+label+'，可一并撤销。':edits.length ?
      (namedRef?label+'已改为「'+namedRef+'」，可撤销。':'已更新'+label+'，可撤销。') : '选择与原卷相同，未修改。');
  }
  function changeChapter(i) {
    if (m !== i) positions.set(m,captureView());
    const saved = folio && i===0 ? null : positions.get(i);
    shut();clearDesk();
    if(i===0)folioHome=true;
    if(dict[i]?.[3]){folioPerson='list';folioEntryReturn=null;}
    const defaultSection=i===4&&fields.buckets(sc(),4).length>1&&adminIndex()?.cells.size?1:0;
    setPosition(i,saved?.r || 0,saved?.t || 0,saved?.section??defaultSection);
    if(i===4&&saved?.adminId)adminId=saved.adminId;
    if (!buckets()[section]) section = 0;
    r = Math.max(0, Math.min(r,records().length-1));
    if (!groups()[t]) t=0;
    query = saved?.query || '';
    render(saved && {...saved,path:null,action:null});
    editPoint().focus({preventScroll:true});
  }
  function syncSummary() {
    queryView=null;searchIdentityMaps=new WeakMap();
    for (const undo of ['undo','redo']) $('#bar [data-act=' + undo + ']').disabled = !state[undo + 'Stack'].length;
    indicatePassiveState();
    $('.saveState').textContent = summary();
    $('.stateCompact').textContent = summary();
    identityHint();
    const year=$('#useYear');
    if (year) {year.hidden=!copyableYear();year.textContent='沿用开局年 '+str('gameSettings.startYear');}
    $('.switch b').textContent = docketTitle();
    if ($('.stateOrigin')) $('.stateOrigin').textContent=origin()+' · '+dateOf(sc());
    if ($('#openingStatus')) $('#openingStatus').innerHTML=openingStatus();
    for (const amount of $$('#work [data-count]')) {
      const field=$('#entry-'+amount.dataset.count);
      if (field) amount.textContent=window.TM.ScrollWriting.tally(field.value);
    }
    if (m===3 && [1,3].includes(t)) {
      const items=groups()[t][1];
      for (const target of $$('[data-seat]')) {
        const index=+target.dataset.seat, path=items[index]?.[0];
        if (path) {
          const html=seatNotice(val(path.slice(0,path.lastIndexOf('.'))),index);
          if (target.innerHTML!==html) target.innerHTML=html;
        }
      }
    }
    refreshEventMeta();
    const old = $('#work .hero');
    // 不能在普通输入框失焦时替换正在被按下的“查找”按钮。
    if (old && old.querySelector('h2')) {
      old.querySelector('h2').textContent = fullName();
      const {onlyType,sub}=recordStatus(entry()), note=old.querySelector('p');
      if(note){note.title=sub;note.textContent=sub;note.hidden=!sub||sub===fullName();}
      const rubric=old.querySelector('.jrOverline');
      if(rubric)rubric.textContent=onlyType;
      const side=$('#work .jrReferences');
      if(side){
        viewTable=links.create(sc());
        const html=dossierStrip();
        if(html&&side.outerHTML!==html)side.outerHTML=html;
      }
      const portrait=persons() ? faceId(entry()) : -1;
      const last=old.querySelector('.heroFace');
      if (last && !last.classList.contains('p'+portrait)) last.remove();
      old.classList.toggle('pictured',portrait>=0);
      if (portrait>=0 && !old.querySelector('.heroFace'))
        old.insertAdjacentHTML('afterbegin','<div class="heroFace face p'+portrait+'"></div>');
    }
    const chosen = $('#rows .row.sel');
    if (chosen) {
      chosen.querySelector('b').textContent = rowTitle(entry());
      chosen.querySelector('.rowTxt>small').textContent=rowNote(entry()) || '第 '+(r+1)+' 条';
      const unit=chosen.querySelector('.flFaction');
      if(unit)unit.title=unit.textContent=scalar(entry().faction)||'—';
      if (persons()) {
        const f=chosen.querySelector('.medal');
        if (f) f.outerHTML=face(entry());
      }
    }
  }


  const readControl = x => x.type === 'checkbox' ? x.checked : x.value;
  function clearIssue(x) {
    x.removeAttribute('aria-invalid');
    const err = x.closest('.field')?.querySelector('.fieldError');
    if (err) err.hidden = true;
  }
  function restoreFieldValue(control) {
    if (control.type === 'checkbox') control.checked = control._original;
    else control.value = control._original;
    if (control.matches('.r10Text')) setWriterHeight(control);
    locale.reset(control);
    refreshScale(control);
  }
  function restoreField(control) {
    if (!control) return;
    restoreFieldValue(control);
    changedControl = null;
    clearIssue(control);
    syncSummary();
    control.focus();
  }
  function flush(control = changedControl) {
    if (!control || !control.dataset.path) return true;
    const p = control.dataset.path;
    const input = readControl(control);
    if (input === control._original && !control.validity.badInput) {
      if (changedControl === control) changedControl = null;
      clearIssue(control); return true;
    }
    try {
      const spec = groups()[t][1].find(([key]) => key === p);
      if (!spec || str(p) !== control._source) throw Error('此格已变化，请重新打开。');
      if ((p === 'name' || p.endsWith('.name')) && !String(input).trim()) throw Error('名称不能为空。');
      if (!control.checkValidity()) {
        if (control.validity.stepMismatch) throw Error('请填写整数。');
        if (control.validity.valueMissing || control.validity.badInput) throw Error('请填写有效数值，空白不等于零。');
        const range=fields.rangeText(spec[2]);
        throw Error(range ? '数值范围：'+range+'。' : '请填写有效数值。');
      }
      const value = fields.checkedValue(val(p),input,spec[2],p);
      offices.check(p,value);
      rules.checkName(p,value);
      const geographical=boundAdminName(p,value);
      if(geographical) {
        changedControl=null;
        const result=writeAdmin(geographical);
        toast(result.detail+' · 已同步到舆图，可撤销。');return true;
      }
      const linked = links.rename(sc(),p,value);
      if (linked) {
        const legend=isFaction() && p===base()+'.name' ? heraldry.inspect(sc(),r,'name') : null;
        scrollDoc.commitFields(linked.edits,'改名 · '+spec[1],adapter.captureLease());
        if (legend?.linked && (legend.legends || legend.regions))
          toast('已改名，联动 '+(linked.edits.length-1)+' 处关联、'+legend.legends+' 处图例和 '+legend.regions+' 条地块记录。可一并撤销。');
        else
        if (linked.edits.length > 1 || linked.skipped) toast('名称已改，同步 '+(linked.edits.length-1)+' 处明确关联。' +
          (linked.skipped ? '另有 '+linked.skipped+' 处需核对。':'')+'可一并撤销。');
      } else if (value !== val(p)) commit(prepare(p,value), spec[1]);
      changedControl = null;
      control._original = input;
      control._source = str(p);
      locale.reset(control);
      if ($('#groupJump')) groupOptions(groups()[t][1]);
      clearIssue(control);
      refreshStudioStock(p);
      const meter=control.closest('.sbInlineFact')?.querySelector('.sbMeter');
      if(meter){
        const n=val(p);
        meter.hidden=!Number.isInteger(n)||n<0||n>100;
        if(!meter.hidden)meter.value=n;
      }
      const bookDate=$('#work .st-front[data-inline-date] .sbMast p');
      if(bookDate&&p.startsWith('gameSettings.'))bookDate.textContent=dateOf(sc());
      syncSummary();
      if (pending && !adapter.isLeaseCurrent(pending.plan.lease,true)) renderAI();
      else if (deskTab==='record') queueDesk();
      return true;
    } catch (err) {
      changedControl = control;
      control.setAttribute('aria-invalid','true');
      const note = control.closest('.field')?.querySelector('.fieldError');
      if (note) {
        note.hidden = false;
        note.querySelector('span').textContent = locale.validation(err.message);
      } else toast(err.message + ' 按 Esc 可还原此格。','error');
      requestAnimationFrame(() => {
        if (changedControl === control && control.isConnected !== false) {
          control.focus({preventScroll:true});
          (note || control).scrollIntoView({block:'nearest'});
        }
      });
      return false;
    }
  }
  function candidates() {
    if (group()[3] && !records()[r]) return [];
    return groups().flatMap(([title, items]) => {
      let section='';
      return items.flatMap(item=>{
        const [p,label,kind,,heading]=item;
        if (heading) section=heading;
        // 引文是校勘对象，不作为自动拟写素材。长表采用行标题，避免同名「记述」串行。
        if (kind!=='a' || p.includes('.historicalSources.') ||
          (val(p)!==undefined && typeof val(p)!=='string') || agent.isBlocked(p)) return [];
        const option=[...item,title];
        if (section) option[1]=section+' · '+label;
        return [option];
      });
    });
  }
  // 案侧常驻的是条目关系与卷内状态。拟文单独一页，关合侧栏也保留编辑中的文字。
  let deskTab='record', deskRows=[], reverseRows=[], recordTicket=null, openingTicket=null;
  let deskSerial=0, queuedDesk;
  const structure=new WeakMap();
  const inRegister = () => !(m===4&&section&&currentAdmin()?.parent) && !!listPath() && !!registry.sectionAt(sc(),listPath()) && !!records()[r] && typeof records()[r]==='object' && !Array.isArray(records()[r]);
  const labelCount=(n,label)=>Number(n||0).toLocaleString('zh-CN')+' '+label;
  const byClock=(value,day=false)=>{
    if (!value) return '';
    const date=new Date(value);
    return Number.isFinite(date.getTime()) ? (day ? date.toLocaleDateString('zh-CN')+' ' : '')+
      date.toLocaleTimeString('zh-CN',{hour12:false,hour:'2-digit',minute:'2-digit'}) : '';
  };
  function startSummary(book,withWorld=false) {
    try {
      const result=window.TM.StartContracts.inspect(book,{capabilities:window.TM.NativeWorld?.capabilities});
      const shared=withWorld&&result.mode==='native'?window.TM.NativeWorld?.inspect(book)?.[0]?.message:'';
      const choices=(result.profiles || []).filter(item=>item.enabled!==false && item.valid!==false && item.summary);
      const summary=choices.length===1 ? choices[0].summary : null;
      return {summary,total:choices.length,legacy:result.mode==='legacy',
        issue:shared || result.errors?.[0]?.message || (!choices.length ?
          (result.mode==='native'?'尚无通过资料核对的开局方案。':'没有能唯一识别的开局人选。') : '')};
    } catch (_) { return {issue:'原卷的开局结构较特殊，请在专业表单核对。'}; }
  }
  function openingName(book,result=startSummary(book)) {
    const {summary,total,legacy,issue}=result;
    if (issue) return book.map?.source==='scenario-editor-reset-starter' && !Object.hasOwn(book,'nativeStart') && !book.playerInfo?.characterName && !book.playerInfo?.characterId ? '尚未指定开局人选' : locale.validation(issue);
    return summary ? [summary.characterName,summary.factionName].filter(Boolean).join(' · ') :
      total ? total+' 个开局方案' : legacy ? '开局人选待核对' : '尚未指定';
  }
  function yearLabel(year, withEra=false) {
    if (Number.isInteger(year) && year<0) return '公元前 '+Math.abs(year)+' 年';
    if (year===0) return '0 年';
    return year ? (withEra?'公元 ':'')+year+' 年' : '';
  }
  function dateOf(book) {
    const gs=book.gameSettings || {}, year=gs.startYear ?? book.startYear;
    return [yearLabel(year), gs.startMonth ? gs.startMonth+' 月' : '',
      gs.startDay ? gs.startDay+' 日' : ''].filter(Boolean).join(' ') || '纪年未定';
  }
  function deskHeader() {
    if(folio && folioDesk && deskTab==='review') return folio.deskHeader({E,btn,demo:offline,title:activeCounselTitle(),native:adviserPage==='full',focusable:!offline||!!rehearsal,
      exitLabel:m===0&&folioHome?'回卷首':registerView()&&faceShown()?'回名册':'回编辑'});
    const tab=(act,label,k,on)=>btn(act,label,k,on?'deskActive':'','aria-pressed="'+on+'"');
    const active=agentDesk.active();
    const cue=pending && !pending.partial?'待核对':active==='执行中'?'执行中':active==='有待审稿'?'待核对':'';
    return '<div class="deskHead">'+tab('showAI','国师'+(cue?' · '+cue:''),'fan',deskTab==='review')+
      tab('showDesk',inRegister()?'条目':'卷览','inspect',deskTab==='record')+
      mini('fold','收起案侧','side')+'</div>';
  }
  function deskSection(label,total) {
    return '<h3 class="deskLegend">'+E(label)+(Number.isFinite(total)?'<small>'+total+'</small>':'')+'</h3>';
  }
  function deskLine(act,label,subject,warning=false) {
    return btn(act,'<small>'+E(label)+'</small><b>'+E(subject)+'</b>'+icon('right'),'','deskLine'+(warning?' warned':''),
      'title="'+E(label+' · '+subject)+'"');
  }
  function deskCounts() {
    return '<div class="deskCounts">'+[['characters','人物',1],['factions','势力',2],['officeTree','官署',3],['military.initialTroops','军队',6]]
      .map(([k,label,id])=>btn('chapter:'+id,'<b>'+recordsOf(k).toLocaleString('zh-CN')+'</b><small>'+label+'</small>','','')).join('')+'</div>';
  }
  function deskOverview() {
    const summary=openingName(sc());
    const head='<div class="deskBook"><div>'+tag(sealName())+
      '<h3>'+E(shortName(sc()))+'</h3></div><p>'+E(dateOf(sc()))+'</p></div>';
    const empty=!!group()[3] && !inRegister();
    const next=empty ? deskSection('新卷起笔')+
      deskLine('register:1','人物',recordsOf('characters')?'查看人物簿':'先录入人物')+
      deskLine('register:2','势力',recordsOf('factions')?'查看势力谱':'设立势力')+
      deskLine('openIdentity','开局','核对开局身份') :
      m===0 ? deskSection('开局资料')+deskLine('preview','人选',summary)+
      deskLine('openIdentity','设置',str('playerInfo.playerRole') || str('role') || '查看开局身份') :
      deskSection('本章分目',groups().length)+groups().map(([title,rows],i)=>
        deskLine('deskJump:'+i,i===t?'当前':String(i+1).padStart(2,'0'),title+' · '+fieldMetrics(rows))).join('');
    return head+deskCounts()+next+deskSection('卷内工具')+
      deskLine('map','舆图',recordsOf('map.regions')||recordsOf('mapData.regions') ?
        labelCount(recordsOf('map.regions')||recordsOf('mapData.regions'),'地块'):'查看地图绑定')+
      deskLine('changes','校样','查看本次改动')+deskLine('auditRefs','核对','全卷关联');
  }
  function relatedChoices() {
    if (!inRegister()) return [];
    // 只在发起条目能明确充当目标角色时，给出可更换的单项预选。绝不从势力推断首领兼任统帅。
    const rows=listPath()==='factions'?
      [['characters','faction','人物'],['military.initialTroops','faction','军队'],['officeTree','faction','官署']]:
      listPath()==='characters'?
      [['military.initialTroops','commander','统军'],['items','owner','物品'],['events','linkedChars','事件']]:[];
    return rows.filter(([path])=>Array.isArray(val(path)));
  }
  function relatedButtons() {
    const rows=relatedChoices();
    return rows.length?'<div class="relatedAdd" aria-label="关联新建"><small>关联新建</small>'+
      rows.map(([path,key,name],i)=>btn('related:'+i,E(name),'plus','','title="新增'+
        E(enroll.caption(path))+'，带入'+E(fullName())+'，可改选"')).join('')+'</div>':'';
  }
  function deskTools(ticket) {
    const model=registry.model(ticket);
    return '<div class="entryTools">'+
      (model ? btn('duplicate','复制为新条','copy','outline') : btn('add','新增条目','plus','outline'))+
      btn('remove','删除…','trash','quietDanger')+'</div>';
  }
  function renderDesk() {
    const serial=++deskSerial, record=inRegister(), prior=$('#adviser .deskScroll');
    const target=record?base():'chapter:'+m;
    const before=prior?.dataset?.owner===target ? prior.scrollTop : 0;
    const ticket=record ? registry.target(listPath(),r) : null;
    deskRows=record ? registry.outgoing(sc(),m,r,section) : [];
    reverseRows=[];
    $('#adviser').innerHTML=deskHeader()+'<div class="deskScroll" data-owner="'+E(target)+'">'+(record ?
      '<div class="deskEntry"><small>'+E(bucketName())+' · 第 '+(r+1)+' / '+records().length+' 条</small>'+
      '<h3 id="deskName">'+E(fullName())+'</h3></div>'+deskTools(ticket)+relatedButtons()+
      deskSection('本条关联',deskRows.length)+(deskRows.slice(0,4).map((x,i)=>deskLine('outgoing:'+i,x.label,x.title,x.warning)).join('') ||
        '<p class="deskEmpty">没有已选的跨表对象。</p>')+
      (deskRows.length>4 ? btn('moreLinks','另有 '+(deskRows.length-4)+' 项，查看全部','down','deskMore'):'')+
      '<div id="deskReferences">'+deskSection('何处引用')+'<p class="deskEmpty">正在核对卷内条目…</p></div>'+
      (scalar(ticket.row.id) ? '<details class="deskId"><summary>条目编号</summary><code>'+E(ticket.row.id)+'</code></details>' : '') :
      deskOverview())+'</div><div class="deskFoot">'+
      btn('preview','试读开篇','book','outline')+btn('status','存卷详情','save','outline')+'</div>';
    const scroll=$('#adviser .deskScroll');
    if (scroll) scroll.scrollTop=before;
    if (!ticket) return;
    // 避免每次打字都扫描整卷。抽屉收起时只呈现眼前的正文，打开时再读反向目录。
    if (folded) return;
    setTimeout(()=>{
      if (serial!==deskSerial || deskTab!=='record' || !active || !adapter.isLeaseCurrent(ticket.lease,true)) return;
      const box=$('#deskReferences');
      if (!box) return;
      try {
        reverseRows=registry.incoming(sc(),ticket.path,ticket.r);
        box.innerHTML=deskSection('何处引用',reverseRows.length)+(reverseRows.slice(0,4).map((item,i)=>
          deskLine('incoming:'+i,item.label,item.title,!!item.warning)).join('') ||
          '<p class="deskEmpty">尚无其他条目在可编辑字段中引用本条。</p>')+
          (reverseRows.length>4 ? btn('allRefs','查看全部引用','down','deskMore') : '');
      } catch (_) { box.innerHTML=deskSection('何处引用')+'<p class="deskEmpty">有特殊字段，请用专业编辑核对。</p>'; }
    },80);
  }
  function queueDesk() {
    clearTimeout(queuedDesk);
    queuedDesk=setTimeout(()=>{
      if (active && deskTab==='record' && !busy && !changedControl && !modal.open && !$('#adviser').contains?.(root.activeElement))
        renderDesk();
    },175);
  }
  function openDesk(tab) {
    shut();deskTab=tab;
    if (tab==='review' && pending && adviserPage==='task') adviserPage='review';
    toggleDock(true,false);
    const first=tab==='review' && !pending && $('#instructions');
    (first||$('#flCounselTitle')||$('#adviser .deskActive'))?.focus({preventScroll:true});
  }
  // 同一势力常被数百条目引用。只展开当前一页，不缓存整卷或把筛选序号当作真实下标。
  let inspector=null;
  function moreLinks(reverse,previous={}) {
    if (!inRegister()) return;
    const current=registry.target(listPath(),r);
    const source=reverse ? registry.incoming(sc(),current.path,r,true) : registry.outgoing(sc(),m,r,section);
    const rows=source.map((row,i)=>{
      const target=reverse ? row : row.dest || row.focus, chapter=target.m;
      const path=(target.base || (target.path||'').replace(/\.name$/,''));
      const owner=path && /\.\d+$/.test(path) ? val(path) : null;
      const sub=[owner?.faction, owner?.title, owner?.id].map(scalar).filter(Boolean);
      const level=dict[chapter]?.[0] || '其他';
      const detail=[...new Set([level,...sub,row.warning?'待核对':''])].filter(v=>v && v!==row.title && v!==fullName()).join(' · ');
      const words=[row.label,row.title,detail,row.path,owner?.zi,owner?.haoName].map(scalar).join(' ').toLowerCase();
      return {i,row,chapter,words,detail};
    });
    const chapters=[...new Set(rows.map(row=>row.chapter))].sort((a,b)=>a-b);
    const choices=chapters.length>1 ? '<select id="refChapter" aria-label="按章目筛选"><option value="">全部章目</option>'+
      chapters.map(ch=>'<option value="'+ch+'">'+E(dict[ch]?.[0])+'</option>').join('')+'</select>' : '';
    const head=reverse?'何处引用':'本条关联';
    const body='<div class="refSource"><b>'+E(fullName())+'</b><small id="refCount" role="status"></small></div>'+
      (rows.length ? '<div class="linkTools"><label class="finder">'+icon('search')+
        '<input autofocus id="refFind" type="search" placeholder="查名称或编号" aria-label="查找条目、编号与字段" aria-controls="referenceRows"></label>'+
        choices+'</div><div id="referenceRows"></div>' :
        '<div class="linkBlank">'+(reverse?'未发现当前可编辑字段对本条的引用。':'还没有选定跨表对象。')+'</div>')+
      '<div class="actions">'+btn('close','回到条目','undo','inkBtn')+'</div>';
    dialog(head,body,'refDialog'+(rows.length?'':' empty'));
    inspector={current,rows,reverse,limit:Math.max(40,Number(previous.limit)||40)};
    if (!rows.length) return;
    if ($('#refChapter') && chapters.some(ch=>String(ch)===previous.chapter)) $('#refChapter').value=previous.chapter;
    $('#refFind').value=previous.query || '';
    showReferences('open');
    if (previous.path) {
      const target=rows.find(({row})=>row.path===previous.path);
      const button=target && $('#referenceRows [data-act="inspectRef:'+target.i+'"]');
      $('#referenceRows').scrollTop=previous.top || 0;
      if (button) { button.focus({preventScroll:true}); button.scrollIntoView({block:'nearest'}); }
    }
  }
  function showReferences(mode) {
    if (!inspector || !$('#refFind')) return;
    const query=$('#refFind').value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const chapter=$('#refChapter')?.value;
    const selected=inspector.rows.filter(x=>(!chapter||String(x.chapter)===chapter) && query.every(word=>x.words.includes(word)));
    const list=$('#referenceRows');
    if (mode==='more') inspector.limit+=40;
    else if (!mode) inspector.limit=40;
    const last=Math.min(selected.length,inspector.limit);
    $('#refCount').textContent=selected.length+' / '+inspector.rows.length+' 项';
    list.innerHTML=selected.slice(0,last).map(({row,i,detail})=>btn('inspectRef:'+i,
      '<b>'+E(row.title)+'</b><em>'+E(row.label)+'</em>'+icon('right')+
        (detail?'<small>'+E(detail)+'</small>':''),
      '','finderRow'+(row.warning?' uncertain':''))).join('')+
      (last<selected.length ? btn('refMore','继续查看 · 余 '+(selected.length-last)+' 项','down','linkMore'):'') ||
      '<div class="linkBlank">没有匹配的条目。'+btn('refReset','清除筛选','','inkBtn')+'</div>';
    if (mode==='more') $$('#referenceRows .finderRow')[inspector.limit-40]?.focus();
    else list.scrollTop=0;
  }
  function inspectReference(i) {
    if (!inspector) return;
    const {current,rows,reverse,limit}=inspector;
    scrollDoc.requireCurrent(current.lease);
    const row=rows[i]?.row;
    if (!row || current.path!==listPath() || current.r!==r || current.row!==entry()) throw Error('条目已变化，请重新核对。');
    const previous={reverse,limit,path:row.path,query:$('#refFind').value,chapter:$('#refChapter')?.value,top:$('#referenceRows').scrollTop};
    inspectBinding(reverse ? row : row.dest || row.focus,reverse ? base()+'.name' : row.path,previous);
  }
  function jumpLink(reverse,i) {
    const row=(reverse ? reverseRows : deskRows)[i];
    if (!row) throw Error('条目已变化，请重新查看。');
    if (reverse || row.dest) inspectBinding(reverse ? row : row.dest,reverse ? base()+'.name' : row.path);
    else locate(row.focus);
  }
  function recordMenu() {
    if (!inRegister()) return previewPage();
    const ticket=registry.target(listPath(),r);
    reverseRows=registry.incoming(sc(),ticket.path,r);
    deskRows=registry.outgoing(sc(),m,r,section);
    dialog('条目操作','<div class="registerName"><small>'+E(bucketName())+' · 第 '+(r+1)+' 条</small><h3>'+E(ticket.title)+'</h3></div>'+
      '<div class="actions">'+btn('add','新增同类','plus','inkBtn')+
      (registry.model(ticket)?btn('duplicate','复制为新条','copy','inkBtn'):'')+btn('remove','删除…','trash','inkBtn danger')+'</div>'+
      relatedButtons()+'<div class="entryLinks">'+btn('moreLinks','本条关联 · '+deskRows.length,'side','inkBtn')+
      btn('allRefs','何处引用 · '+reverseRows.length,'pin','inkBtn')+'</div>'+
      (scalar(ticket.row.id)?'<p class="note mono">编号：'+E(ticket.row.id)+'</p>':'')+
      '<p class="note">删除前会再检查开局、地图和其他编号。不会连带移除别的条目。</p>');
  }
  function copyEntry() {
    const ticket=registry.target(listPath(),r), spec=registry.model(ticket);
    if (!spec) return toast('这类条目请从新增入口填写。','warn');
    const prefix=ticket.title.slice(0,78)+' · 副本', existing=new Set(records().map(x=>x?.name));
    let name=prefix, n=2;
    while (existing.has(name)) name=prefix+' '+n++;
    recordTicket=ticket;
    dialog('复制为新条目','<p>以「'+E(ticket.title)+'」为底稿，另起一个编号。</p>'+
      '<label class="field">新名称<input id="duplicateName" value="'+E(name)+'" autofocus maxlength="90" required></label>'+
      '<p class="note">'+(spec.values.length ? '带入：'+E(spec.values.map(x=>x.label).join('、'))+'。' : '使用本类条目的初始值。')+'</p>'+
      (spec.prose.length ? '<label class="copyProse"><input id="copyProse" type="checkbox">同时复制'+E(spec.prose.map(x=>x.label).join('、'))+'</label>' : '')+
      '<p>只带入上面列出的内容。人物归属、任职、名册、下属条目与扩展数据不复制，原条目不变。</p>'+
      '<div class="actions">'+btn('close','取消','','inkBtn')+btn('copyConfirm','创建副本','copy','vermilion')+'</div>');
    $('#duplicateName')?.select?.();
  }
  function focusRecord(ticket,index) {
    positions.delete(ticket.m);trail.length=0;
    const match=fields.buckets(sc(),ticket.m).findIndex(([key])=>key===ticket.path);
    const slot=match>=0 ? match : 0;
    const length=match>=0 ? (val(ticket.path)?.length || 0) : 0;
    close(); shut();
    if(dict[ticket.m]?.[3])folioPerson='detail';
    setPosition(ticket.m,Math.max(0,Math.min(index,length-1)),0,slot);
    studioBookLocate(base()+'.name');render();
    (nodeFor(base()+'.name') || $('#work')).focus({preventScroll:true});
  }
  function trackRecord(path,before,after) {
    const ticket=registry.sectionAt(sc(),path) || {m,path,section};
    const mutation=state.undoStack[0];
    if (mutation) structure.set(mutation,{...ticket,before,after});
  }
  function finishCopy() {
    if (!recordTicket) return;
    const ticket=recordTicket;
    const item=registry.duplicate(ticket,$('#duplicateName').value,$('#copyProse')?.checked);
    const next=val(ticket.path).length-1;
    trackRecord(ticket.path,ticket.r,next);
    focusRecord(ticket,next);
    toast('已创建「'+item.name+'」，可继续补齐关联。');
  }
  function draftAtRisk(path,index) {
    const paths=[...drafts.keys(),...instructions.keys()];
    if (pending && !pending.partial) paths.push(pending.plan.path);
    return paths.find(key=>key.startsWith(path+'.') && Number(key.slice(path.length+1).split('.')[0])>=index);
  }
  function protectDraft(path,index) {
    const conflict=draftAtRisk(path,index);
    if (!conflict) return true;
    const ticket=registry.sectionAt(sc(),path);
    const focus={...ticket,r:Number(conflict.slice(path.length+1).split('.')[0]),t:0,path:conflict};
    dialog('此操作会移动待审文字','<p>请先处理「'+E(rowTitle(val(path)?.[focus.r],path))+'」的国师待审稿或自拟文字。可采纳、退回或清空输入后再试。</p>'+
      '<div class="actions">'+btn('close','返回','','inkBtn')+btn('goDraft','查看拟稿','fan','vermilion')+'</div>');
    draftFocus=focus;
    return false;
  }
  let draftFocus;
  function findDraft() {
    if (!draftFocus) return;
    const focus=draftFocus;
    locate(focus);manual=focus.path;
    openDesk('review');
    if (drafts.has(focus.path)) {
      adviserTab('task',false);openLiteral();
    } else if (pending?.plan.path===focus.path) adviserTab('review');
    else if (instructions.has(focus.path)) {adviserTab('task',false);$('#instructions')?.focus();}
  }
  function removeEntry() {
    const ticket=registry.target(listPath(),r);
    if (!protectDraft(ticket.path,r)) return;
    if (ticket.root==='rigidHistoryEvents' || ticket.root==='timeline') {
      return dialog('保留原卷节点','<p>此类节点可能由情节条件、分支或次序引用。请在专业编辑中核对。</p>'+
        '<div class="actions">'+btn('close','取消','','inkBtn')+btn('classic','检查原结构','book','vermilion')+'</div>');
    }
    const report=registry.examine(ticket);
    recordTicket=ticket;
    reverseRows=report.refs;
    const title='「'+E(ticket.title)+'」';
    if (report.blocked) {
      dialog('暂不能删除','<p>'+title+'仍被引用，或有不能自动判断的资料。请先逐项更正，再回来删除。</p>'+
        (reverseRows.length ? '<h3>可定位的引用 · '+reverseRows.length+'</h3>'+
          reverseRows.slice(0,30).map((hit,i)=>btn('incoming:'+i,'<b>'+E(hit.title)+'</b><small>'+E(dict[hit.m][0]+' · '+hit.label)+
            (hit.warning?' · '+E(hit.warning):'')+'</small>','','finderRow')).join('') : '')+
        (reverseRows.length>30 ? btn('allRefs','展开全部引用','down','inkBtn'):'')+
        (report.caution.length ? '<h3>另需核对</h3>'+report.caution.map(x=>'<div class="checkLine"><b>'+E(x.label)+' · '+E(x.title)+'</b><small>'+E(locale.path(x.path,sc()))+'</small></div>').join(''):'')+
        (report.extra ? '<p>另有 '+report.extra+' 处。请核对专业表单。</p>':'')+
        '<div class="actions">'+btn('close','保留条目','','vermilion')+'</div>');
      return;
    }
    dialog('确认删除此条？','<div class="deleteTitle">'+title+'</div><p>仅移除这条'+E(ticket.label)+'。未发现其他可识别的引用，史料原文和自定义规则仍需自行核对。</p>'+
      '<p class="note">在当前编辑中可撤销。换卷或重载后不能再撤销。</p>'+
      '<div class="actions">'+btn('close','保留条目','','inkBtn','autofocus')+
      btn('removeConfirm','确认删除','trash','vermilion')+'</div>');
  }
  function finishRemoval() {
    if (!recordTicket) return;
    const ticket=recordTicket;
    if (!protectDraft(ticket.path,ticket.r)) return;
    registry.remove(ticket);
    const next=Math.min(ticket.r,val(ticket.path).length-1);
    trackRecord(ticket.path,ticket.r,next);
    focusRecord(ticket,next);
    toast('已删除「'+ticket.title+'」，可撤销。');
  }
  function restoreRevision(cmd) {
    const undo=cmd==='undo', modification=(undo ? state.undoStack : state.redoStack)[0];
    const added=additions.get(modification);
    if (undo && added) for (const path of [].concat(added)) {
      if (!protectDraft(path,Math.max(0,recordsOf(path)-1))) return;
    }
    const item=structure.get(modification);
    if (item) {
      const from=val(item.path)?.length, to=at(undo ? modification.before : modification.after,item.path)?.length || 0;
      if (from>to && !protectDraft(item.path,Math.min(item.before,item.after,to))) return;
    }
    reviewNote='';
    if (undo) app.undoEdit(); else app.redoEdit();
    if (item) {
      focusRecord(item,undo ? item.before : item.after);
      toast((undo?'已撤销':'已重做')+' · '+locale.revision(modification.label || modification.detail || bucketName()+'调整'));
    } else if (modal.open) revisions();
  }
  function reviewIdentity(edits,label,lease,path) {
    scrollDoc.requireCurrent(lease);
    const before=sc(), after={...before,characters:[...(before.characters || [])],playerInfo:{...before.playerInfo}};
    for (const edit of edits) {
      const [group,key,detail]=edit.path.split('.');
      if (group==='playerInfo') after.playerInfo[key]=edit.to;
      else if (group==='characters' && detail==='isPlayer') after.characters[key]={...after.characters[key],isPlayer:edit.to};
      else throw Error('开局选项包含不应修改的字段。');
    }
    const result=startSummary(after);
    const actor=after.characters.find(c=>c?.id && c.id===after.playerInfo.characterId);
    const apart=actor?.factionId && after.playerInfo.factionId && actor.factionId!==after.playerInfo.factionId;
    openingTicket={edits,label,lease,path};
    picker.clear();
    dialog('核对开局身份','<div class="compare"><section><small>原开局</small><h3>'+E(openingName(before))+'</h3></section>'+
      '<section><small>改选后</small><h3>'+E(openingName(after))+'</h3></section></div>'+
      (edits.some(x=>x.path.endsWith('.isPlayer')) ? '<p>同时移交人物簿中的唯一主角标记。</p>' : '')+
      edits.filter(x=>x.path.endsWith('Name') && x.from).map(x=>'<p>原称「'+E(x.from)+'」改为「'+E(x.to)+'」。</p>').join('')+
      (apart ? '<p>所选势力与「'+E(actor.name)+'」的归属不同。开局采用所选势力，人物档案归属不变。</p>' : '')+
      '<p class="note">不移交官职、君主头衔或军权。势力与身份称谓仍须单独核对。'+
      (result.issue ? '仍有开局信息待补，可继续编辑。':'')+'</p>'+
      '<div class="actions">'+btn('close','取消','','inkBtn')+btn('confirmIdentity','确认改选','check','vermilion')+'</div>');
  }
  function confirmIdentity() {
    if (!openingTicket) return;
    const {edits,label,lease,path}=openingTicket;
    openingTicket=null;
    commitChoice(edits,label,lease,path,true);
  }
  function openIdentity() {
    const i=fields.groups(sc(),0,'',0).findIndex(([label])=>label==='开局身份');
    if (i<0) return previewPage();
    locate({m:0,r:0,t:i,section:0,editBook:true});
  }
  function previewPage() {
    const data=sc(), result=startSummary(data,true);
    reader.open('<div class="readCover"><small>'+E(dateOf(data))+'</small><h3>'+E(titleOf(data))+'</h3></div>'+
      '<div class="readData"><div><small>'+E(result.legacy?'单主角入口':'开局方案')+'</small><b>'+E(openingName(data,result))+'</b></div>'+
      (result.legacy && fields.groups(data,0,'',0).some(([name])=>name==='开局身份') ?
        btn('openIdentity','核对身份','man','inkBtn') : '')+'</div>');
  }
  let difference=null;
  function stockChangeRows(rows) {
    return rows.filter(row=>stockPaths.includes(row.path)||row.path==='guoku');
  }
  function changesPage(previous={}) {
    const stock=previous.scope==='stock';
    const roots=app.buildScenarioDiff();
    const report=window.TM.ScrollChanges.collect(state.original,state.historyCheckpoint || sc(),stock?roots.filter(r=>r.key==='guoku'):roots);
    const rows=stock?stockChangeRows(report.rows):report.rows, chapters=[...new Set(rows.map(r=>r.m))].sort((a,b)=>a-b);
    const base=state.currentProjectId?'相对已保存的修订 '+E(state.workbenchRoot?.revision || ''):'相对开卷时的底稿';
    const options=chapters.length>1 ? '<select id="changeSection" aria-label="按章目筛选"><option value="">全部章目</option>'+
      chapters.map(m=>'<option value="'+m+'">'+E(dict[m]?.[0] || '其他资料')+'</option>').join('')+'</select>' : '';
    dialog(stock?'开局库存改动':'本次改动','<p class="changeLead">'+base+
      (stock?'，仅核对钱、粮、布三项。':roots.length?'，涉及 '+roots.length+' 组资料。':'，正文没有变化。')+
      (!stock&&roots.some(x=>['map','mapData'].includes(x.key))?' 地图不展开坐标。':'')+
      (report.truncated?' 改动较多，仅展示部分条目。':'')+'</p>'+
      (rows.length?'<div class="linkTools"><label class="finder">'+icon('search')+
        '<input type="search" id="changeFind" placeholder="查改动" aria-label="检索本次改动" aria-controls="changeRows" value="'+
        E(previous.query||'')+'"></label>'+options+'</div><div id="changeCount" aria-live="polite"></div>'+
        '<div id="changeRows" role="list" aria-label="相对底稿的变动"></div>' :
        '<div class="changeEmpty">'+icon('check')+'<p>'+(stock?(report.truncated?'尚未列出库存条目，不能确认全部未改。':'相对底稿，钱、粮、布没有可单列的库存改动。'):'新增、移除或改写正文后，可在这里逐项查看。<br>拟稿要先采纳，才会计入改动。')+'</p></div>')+
      '<div class="actions">'+(stock?btn('changes','查看全卷改动','inspect','inkBtn'):'')+btn('review','修订记录','undo','inkBtn')+btn('close','回到编辑','','vermilion')+'</div>','changeDialog');
    if (!rows.length) return;
    difference={rows,lease:adapter.captureLease(),limit:previous.limit||40,scope:stock?'stock':''};
    if (options && chapters.some(m=>String(m)===previous.section)) $('#changeSection').value=previous.section;
    showChanges('resume');
    $('#changeRows').scrollTop=previous.top||0;
    if (previous.path) {
      const k=rows.findIndex(row=>row.path===previous.path&&row.hit);
      $('#changeRows [data-act="changeGo:'+k+'"]')?.focus({preventScroll:true});
    } else if (!window.matchMedia?.('(pointer: coarse)').matches) $('#changeFind').focus();
  }
  function showChanges(mode) {
    const list=difference;
    if (!list || !$('#changeRows')) return;
    if (mode==='more') list.limit+=40;
    else if (mode!=='resume') list.limit=40;
    const terms=$('#changeFind').value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const section=$('#changeSection')?.value || '';
    const names={add:'新增',delete:'移除',edit:'修改',summary:'整组'};
    const matches=list.rows.map((row,i)=>({row,i})).filter(({row})=>
      (!section||section===String(row.m))&&terms.every(term=>
        [row.path,row.title,row.table,row.label,names[row.kind],row.prior,row.next,dict[row.m]?.[0]].join(' ').toLowerCase().includes(term)));
    $('#changeCount').textContent=matches.length+' / '+list.rows.length+' 项 · 带箭头的改动可回到原处';
    const was=$('#changeRows').scrollTop;
    $('#changeRows').innerHTML=matches.slice(0,list.limit).map(({row,i})=>{
      const {kind,table,title,label,detail,hit}=row;
      const name=list.scope==='stock'?(row.path==='guoku'?'整组国库资料（不能逐项核对）':studioFiscalFieldName(row.path,label)):[title,label].filter((v,n,all)=>n===all.indexOf(v)).join(' · ');
      const region=dict[row.m]?.[0] || '其他';
      const origin=table!==region && title!==table ? region+' / '+table : region;
      const heading='<span class="changeHead"><small class="changeKind '+kind+'">'+names[kind]+'</small>'+
        '<b>'+E(name)+'</b><small>'+E(origin)+'</small>'+(hit?icon('right'):'')+'</span>';
      const changes=(kind==='add'?'':'<span class="changeLine"><small>原</small><span>'+E(row.prior)+'</span></span>')+
        (kind==='delete'?'':'<span class="changeLine now"><small>现</small><span>'+E(row.next)+'</span></span>')+
        (detail?'<small class="changeDetail">'+E(detail)+'</small>':'');
      return '<div role="listitem">'+(hit?btn('changeGo:'+i,heading+changes,'','changeRow finderRow','title="回到 '+E(name)+'"'):
        '<div class="changeRow">'+heading+changes+'</div>')+'</div>';
    }).join('')+(matches.length>list.limit?btn('changeMore','再看 '+Math.min(40,matches.length-list.limit)+' 项','down','linkMore'):'') ||
      '<div class="linkBlank">没有符合条件的改动。'+btn('changeReset','清除筛选','','inkBtn')+'</div>';
    $('#changeRows').scrollTop=mode==='more'?was:0;
    if (mode==='more') $$('#changeRows [role=listitem]')[list.limit-40]?.scrollIntoView({block:'start'});
  }
  function inspectChange(i) {
    if (!difference) return;
    scrollDoc.requireCurrent(difference.lease);
    const row=difference.rows[i];
    if (!row?.hit) return;
    trail.push({doc,m,label:'改动清单',changes:{path:row.path,query:$('#changeFind').value,
      section:$('#changeSection')?.value,top:$('#changeRows').scrollTop,limit:difference.limit,scope:difference.scope}});
    if (trail.length>8) trail.shift();
    locate(row.hit);
  }
  const canArchive=()=>/^https?:$/.test(location.protocol) && window.TM.ProjectAssets?.archiveIndex &&
    !window.TM.fileExport?.isNative?.() && !window.tianming;
  function recoveryPage() {
    const clean=!hasDraft() && !saveProblem && !['saving','error'].includes(auto.mode);
    const instructions=clean?'这里只下载已入库的剧本。先选卷、核对实际修订，再下载原生 JSON。':
      '备份页不含这里未入库的正文、待审稿和输入。先在这里保存或导出，再离开。';
    dialog('轻量备份','<div class="supportLead"><small class="supportKicker">工坊 · 备份通道</small><h3>'+
      (clean?'下载已入库的存卷':'先留住当前稿')+'</h3><p>'+instructions+'</p></div>'+
      '<div class="supportBlock"><h3><i>览</i> 离开前须知</h3>'+
      (clean?'<p>前往备份页会离开工坊，撤销记录不随之保留。内存紧张时，可先关闭工坊，再单独打开这个地址。</p>':
        '<p>导出当前稿仅包含已确认的正文。未采纳的拟文和案侧输入不会写入文件。</p>')+
      (clean?'<details><summary>查看本机备份页地址</summary><code class="archiveAddress">'+E(new URL('../scroll-backup.html',location.href).href)+'</code></details>':'')+'</div>'+
      '<div class="actions">'+btn('close','返回编辑','','inkBtn')+
      (clean?btn('goArchive','前往备份页','out','vermilion'):btn('export','导出当前稿','out','vermilion'))+'</div>','supportTransfer');
  }
  function statusPage() {
    const item=currentDocket();
    const receipt=item ? item.name+' · 修订 '+(docketRevision(item) || '待核对') :
      state.currentProjectId ? '本机案卷'+(docketRevision()?' · 修订 '+docketRevision():'') : '尚未入库';
    const hasEdits=state.dirty || !!changedControl || titledDraft();
    const autoDetail=auto.mode==='saved' ? (!hasEdits && state.currentProjectId ? '下次打开工坊时，会尝试回到这份已入库的案卷。' :
      '浏览器已写入临时恢复点；它不等于入库，也不是独立备份。') :
      auto.mode==='saving' ? '正在写入临时恢复点。' : auto.mode==='error' || auto.mode==='separate' ?
        auto.message : '本次还没有新的临时恢复点。';
    dialog('案卷状态','<div class="supportLead"><small class="supportKicker">'+E(origin())+' · '+E(summary())+
      '</small><h3>'+E(docketTitle())+'</h3>'+
      (docketTitle()!==titleOf(sc())?'<p>剧本名：'+E(titleOf(sc()))+'</p>':'')+'</div>'+
      '<ul class="supportTimeline"><li class="statusRow"><h3>本机案卷库</h3><small>'+E(byClock(item?.updatedAt,true))+
      '</small><p>'+E(receipt)+(hasEdits?'。目前的编辑尚未入库。':'。')+
      (state.currentProjectId && state.documentOrigin ? ' 底稿：'+E(sourceKind())+
      (state.documentOrigin.kind==='official' && officialTitle(state.documentOrigin.key)?' · '+E(officialTitle(state.documentOrigin.key)):'')+'。':'')+'</p></li>'+
      '<li class="statusRow"><h3>自动恢复点</h3><small>'+E(auto.mode==='saved'?byClock(auto.at):'')+
      '</small><p>'+E(autoDetail)+' 这个入口只保留最近一份恢复点。</p></li>'+
      '<li class="statusRow"><h3>导出 JSON</h3><p>工具栏导出的是当前打开的正文，不一定等于库中的修订。导出不会新增或改写存卷。</p>'+
      (canArchive()?btn('archive','下载库中的已存修订','out','archiveLink'):'')+'</li></ul>'+
      (sideDraft() ? '<p class="issue">尚有待审稿、未发送的要求或临时材料；保存案卷不等于采纳这些内容。</p>' : '')+
      '<div class="actions">'+btn('switch','案卷库','book','inkBtn')+
      (state.currentProjectId && (hasEdits || saveProblem)?btn('reloadDocket','重开库中版本','back','inkBtn'):'')+
      btn('closeDocket','合卷','close','inkBtn')+btn('saveCopy','另存','copy','inkBtn')+
      btn('export','导出','out','inkBtn')+btn(saveProblem==='verify'?'verifySave':'save',saveProblem==='verify'?'核对保存':'保存','save','vermilion')+
      '</div>','supportTransfer docketStatus');
  }
  // 要求和正文分开保存。它们只留在这一卷、这一个页面；换人、换卷不能串稿。
  const instructions=new Map(), askPlans=new Set(), taskLog=[];
  // 正式工程没有此包内示范。仅离线包装器可显式提供预录响应，绝不据此判定在线模型可用。
  const rehearsal=offline && window.TM.ScrollRehearsal?.isDemo?window.TM.ScrollRehearsal:null;
  const canRehearse=()=>!!rehearsal && !pending && rehearsal.empty(sc()) && !agentDesk.pending();
  function activeCounselTitle(){
    const project=state.currentProjectId&&state.projectLibrary.find(x=>x.id===state.currentProjectId);
    return project?.name||shortName(sc());
  }
  const agentDesk=window.TM.ScrollAgentDock.create({host,root,sheet,btn,icon,E,offline,counselTitle:activeCounselTitle,
    onSent(key,text){
      if (instructions.get(key)===text) {instructions.delete(key);askPlans.delete(key);}
      logTask('整卷委托','已交给完整国师，详见会话。',text);
    },onReveal:revealAgent,
  });
  let handoffTicket=null;
  function openCheckCluster(){
    const pair=checkSheet?.cluster,lease=checkSheet?.lease;
    if(!pair||!lease||!adapter.isLeaseCurrent(lease,true))return toast('原卷有变化，请重新校验。','warn');
    const items=[pair.primary,pair.related],canDraft=!offline&&typeof window.TM.AuthoringAgent?.checkWorkbookExactField==='function';
    const row=(item,i)=>'<label class="r18ScopeRow"><input type="checkbox" name="r18CheckScope" value="'+i+'"'+(i?(offline?' disabled':''):' checked disabled')+
      '><span><b>'+E(item.label)+'</b><small>卷内现有编号指向：'+E(item.to)+'</small></span></label>';
    dialog('交办国师 · 核对两章','<div class="r18BatchIntro"><small>来自校验 · '+E(activeCounselTitle())+'</small><h3>两处显示名和编号不一致</h3>'+
      '<p>这里选主项和相关项。不补新人物，不重排开局；正文只有在你审改确认后才会更动。</p></div>'+
      '<fieldset class="r18Scope" id="r18CheckScope"><legend>要一起核对什么</legend>'+items.map(row).join('')+'</fieldset>'+
      '<fieldset class="handoffModes"><legend>国师要做到哪一步</legend>'+
      '<label><input type="radio" name="handoffMode" value="review" checked><span><b>只读核查</b><small>说明哪一格为何不符，不拟改动。</small></span></label>'+
      (canDraft?'<label><input type="radio" name="handoffMode" value="orchestrate"><span><b>拟好改法，等我审</b><small>只拟补选中的关联显示名，编号不动。</small></span></label>':'')+'</fieldset>'+
      '<p class="handoffHelp">'+(offline?'本机预览仅演练主项定位；另一项可从校验列表打开。不调用模型。':'只先填入要求，发送仍由你确认。')+'</p>'+
      '<div class="actions">'+btn('check','返回校验','','inkBtn')+btn('stageHandoff','带到输入框','fan','vermilion')+'</div>','handoffDialog r18Batch');
    handoffTicket={pair,lease};
  }
  function composeCheckCluster(pair,selected,mode){
    const rows=[pair.primary,...(selected?[pair.related]:[])];
    const roots=[...new Set(rows.map(r=>r.root))],scopeNames=selected?'人物、势力':'人物';
    const label=selected?pair.primary.owner.name+'与'+pair.related.owner.name+'的两处关联':pair.primary.label;
    const edit=mode==='orchestrate';
    const own=o=>({path:o.path,idKey:o.idKey,id:o.id});
    const specs=rows.map(r=>({path:r.path,record:own(r.owner),reference:own(r.linked),companion:r.companion,expected:r.to}));
    return {label,text:'【工坊交办】'+label+'\n'+(edit?'逐项核对已登记的关联编号，同意时只把勾选的显示名对齐到卷内实值。各项分别拟稿，等待我逐项审改。':'只读核查勾选的卷内条目和关联编号，解释如何手工核对，不产生任何拟稿。'),
      mode,roots:edit?roots:[],scopeNames:edit?scopeNames:'只读',exactFields:edit?specs:null,
      binding:{path:rows[0].path,field:rows[0].label,record:{...own(rows[0].owner),disambiguated:true},allowedDraftRoots:edit?roots:[]},
      context:'【工坊发起处 · 本次勾选的卷内关联】'+JSON.stringify({path:rows[0].path,field:rows[0].label,record:{...own(rows[0].owner),disambiguated:true},allowedDraftRoots:edit?roots:[],selected:specs})+'。按实际编号核对，不增删条目，不改开局。'};
  }
  function openHandoff(path,source={},lease=null) {
    if(!active||busy||!flush())return;
    if(lease&&!adapter.isLeaseCurrent(lease,true))return toast('原卷有变化，请先重新校验。未带入。','warn');
    const brief=window.TM.ScrollHandoff?.prepare(sc(),path,offline?{...source,canPropose:false}:source);
    if(!brief)return toast('没有可明确定位的字段，请先打开要核对的条目。','warn');
    handoffTicket={brief,lease:adapter.captureLease()};
    const writing=brief.intent==='manuscript';
    dialog('交办国师','<p class="handoffPlace"><small>发起处 · '+E(activeCounselTitle())+'</small><b>'+E(brief.label)+'</b></p>'+
      (brief.description?'<p class="handoffIssue">'+E(brief.description)+'</p>':'')+
      '<fieldset class="handoffModes"><legend>想让国师做什么</legend>'+
      '<label><input type="radio" name="handoffMode" value="review" checked><span><b>'+(writing?'只读审阅本篇':'只读核查')+'</b><small>'+(writing?'指出哪里不清楚、如何调整，不改正文。':'解释疑点和修法，不改正文。')+'</small></span></label>'+
      (brief.editable?'<label><input type="radio" name="handoffMode" value="orchestrate"><span><b>'+(writing?'只给本篇拟稿':'拟补关联')+'</b><small>'+(writing?'只拟本篇文字，审改后才写入。':'只在 '+E(brief.scopeNames)+' 内拟改，逐项审后才写入。')+'</small></span></label>':'')+
      '</fieldset><p class="handoffHelp">'+(offline?'这条交办可以做本机只读定位核对，不调用模型，不改正文。':'这里先准备输入，核对模型和范围后由你按发送。不会自动发送或写入。')+'</p>'+
      '<div class="actions">'+btn('close','取消','','inkBtn')+btn('stageHandoff','带到输入框','fan','vermilion')+'</div>','handoffDialog');
  }
  function openValidationHandoff(row,lease) {
    if(!row)return;
    const path=row.hit?.path||row.field||row.path;
    const hint=row.counsel||{};
    return openHandoff(path,{label:[row.title,row.label].filter(Boolean).join(' · ') || hint.label,
      description:hint.description||row.detail||row.messages?.join('；'),
      targetRoots:hint.targetRoots,canPropose:hint.canPropose===true},lease);
  }
  function stageHandoff() {
    const ticket=handoffTicket,mode=$('#modal input[name="handoffMode"]:checked')?.value;
    if(!ticket||!mode)return;
    scrollDoc.requireCurrent(ticket.lease);
    if(ticket.pair&&mode==='orchestrate'&&typeof window.TM.AuthoringAgent?.checkWorkbookExactField!=='function')return toast('本地版本无法锁定选中的字段。没有带入。','warn');
    const brief=ticket.pair?composeCheckCluster(ticket.pair,!!$('#r18CheckScope input[value="1"]:checked'),mode):
      window.TM.ScrollHandoff.compose(ticket.brief,mode);
    if(!brief)return;
    const before=window.TM_AuthoringAgentUI?._ui;
    if(!before||before.running||before._sessionSwitch||before.els?.req?.value?.trim()||agentDesk.pending()||pending)
      return toast('先处理已有输入或待审稿。没有覆盖，也未发送。','warn');
    close();shut();deskTab='review';folded=false;sheet.classList.remove('folded');
    if(folio){folioDesk=true;layoutMode();}
    adviserPage='full';renderAI();
    if(!agentDesk.mounted()||!window.TM_AuthoringAgentUI?.stageEditorBrief?.({...brief,lease:ticket.lease}))
      toast('未能带入。请保留共审并先处理现有内容。','warn');
  }
  function revealAgent(path) {
    if (!active || busy || modal.open || !flush()) return false;
    const parts=String(path).split(/[.\[\]]+/).filter(Boolean);
    if (!parts.length || !parts.every(fields.safePart)) return false;
    const full=parts.join('.');
    for (const i of [1,2,3,4,6,7]) {
      const paths=fields.buckets(sc(),i);
      const j=paths.findIndex(([base])=>base && (full===base||full.startsWith(base+'.')));
      if (j<0) continue;
      const base=paths[j][0],index=parts[base.split('.').length];
      if (index!==undefined && !/^\d+$/.test(index)) return false;
      const row=Number(index||0);
      if (!val(base)?.[row]) return false;
      locate({m:i,section:j,r:row,t:0,path:full});
      return true;
    }
    for (const i of [0,5,8]) {
      const groups=fields.groups(sc(),i,'',0);
      if (!groups.some(([,items])=>items.some(([p])=>p===full))) continue;
      locate({m:i,section:0,r:0,t:0,path:full});return true;
    }
    return false;
  }
  function openAgent(settings,confirm=false,sample=false,plan=false) {
    const text=instructions.get(taskKey())||'';
    if (offline) {
      if (rehearsal && settings==='ledger' && agentDesk.mounted()) return agentDesk.present(deskHeader(),settings);
      if (!rehearsal || !sample || settings || !confirm) return;
      if (!canRehearse() || rehearsal.exercise!==text || text!==$('#instructions')?.value || adviserRoute!=='exercise' ||
          !adviserDisclosure || !adapter.isLeaseCurrent(adviserDisclosure.lease,true))
        return taskHint('这份示范需要一部空白剧本。已保留你的输入。');
    } else if (confirm) {
      const endpoint=modelConnection()?.endpoint;
      if (!endpoint || endpoint.address!==adviserEndpoint?.address || endpoint.model!==adviserEndpoint?.model ||
          adviserRoute!=='whole' || plan!==askPlans.has(taskKey()) || !agentDesk.fresh() || !adviserDisclosure || pending ||
          !adapter.isLeaseCurrent(adviserDisclosure.lease,true) || !text.trim() || text!==$('#instructions')?.value)
        return taskHint('委托、会话或连接有变化，请核对后再发。');
    }
    // 问策只在明确的“确认问策”下发出，不将尚未批准的计划默默带到普通改稿输入框。
    const source=settings?null:{text:!plan&&askPlans.has(taskKey())?'':text,key:taskKey(),plan,confirm,lease:adapter.captureLease()};
    if (modal.open) close();
    if (sheet.dataset.open && sheet.dataset.open!=='ai') shut();
    deskTab='review';folded=false;sheet.classList.remove('folded');
    if(folio) {shut();folioDesk=true;layoutMode();}
    else if (innerWidth<=1140 && sheet.dataset.open!=='ai') showPanel('ai');
    adviserPage='full';
    if (!agentDesk.present(deskHeader(),settings,source)) {
      adviserPage='task';
      if (offline) return taskHint('未能打开示范，原卷未改动。');
      return classic(activePath(),settings==='settings'?'settings':true);
    }
  }
  let adviserScope=offline?'local':'agent';
  let adviserDisclosure=null,adviserRoute=null,adviserReceipt='',adviserEndpoint=null,adviserExample=null;
  const taskKey=()=>manual || base() || 'chapter:'+m+':'+section;
  function keepTask(text) {
    if (text.trim()) instructions.set(taskKey(),text);
    else instructions.delete(taskKey());
  }
  function logTask(caption,summary,text='') {
    taskLog.unshift({caption,summary,text});
    if (taskLog.length>12) taskLog.pop();
  }
  function modelConnection() {
    if (offline) return null;
    try {
      const cfg=agent.loadEditorApiConfig(),url=new URL(cfg.url);
      if (!cfg.key || !['https:','http:'].includes(url.protocol) || url.username || url.password) return null;
      return {cfg,endpoint:{origin:url.origin,address:url.href,model:String(cfg.model||'默认模型')}};
    } catch (_) { return null; }
  }
  function taskLinkExample() {
    const label=({factions:'首领',parties:'领袖',classes:'代表','military.initialTroops':'统帅'})[listPath()];
    if (!label || !records()[r]) return null;
    const person=sc().characters?.find?.(p=>typeof p?.name==='string' && p.name && p.name.length<24)?.name;
    return person?{label,person}:null;
  }
  function updateTaskBar(force=false) {
    const area=$('#gsRun'), box=$('#instructions');
    if (!area || !box) return;
    const label=$('#target')?.selectedOptions[0]?.textContent;
    // 自由交办始终经过原国师，不能用关键词将整卷任务截成一格拟文。
    // 只有明确选择“本机”或“只拟当前段落”时才启用受限的原有路径。
    const task=adviserScope==='agent'?{kind:box.value.trim()?'whole':'idle'}:
      rehearsal && box.value===rehearsal.exercise?{kind:'exercise'}:window.TM.ScrollAdviser.parseTask(box.value,label);
    const trial=$('#adviser .gsTrial');
    if (trial) trial.hidden=task.kind!=='idle';
    const prompt=$('#adviser .gsPrompt>.gsLabel');
    if (offline && prompt) prompt.textContent=task.kind==='exercise'?'国师委托 · 预录示范':'本机改文或选人';
    // 长委托先展示完整要求；仅长于可用高度时才让输入框内滚动。
    if (box.clientWidth) {
      box.style.height='auto';
      const rows=Math.min(box.scrollHeight,Math.max(90,innerHeight*.28));
      if (box.scrollHeight>box.clientHeight) box.style.height=rows+'px';
    }
    const examples=$('#adviser .gsExamples');
    const plan=adviserScope==='agent' && askPlans.has(taskKey());
    if (examples) {
      examples.hidden=task.kind!=='idle';
      const toggle=examples.querySelector('[data-act="adviserPreset:plan"]');
      if (toggle) {
        toggle.textContent=plan?'改用共审':'先拟计划';
        toggle.setAttribute('aria-pressed',String(plan));
        toggle.hidden=!plan && (!agentDesk.fresh() || !!pending);
      }
    }
    const hint=plan?'只拟计划':adviserScope==='agent' || task.kind==='exercise'?'整卷交办':task.kind==='whole'?'整卷 · 多条目':task.kind==='batch'?'开卷文字':
      task.kind==='bind'?[task.subject,task.field].filter(Boolean).join(' · '):task.kind==='atlas'?'舆图':'';
    const scope=$('#gsTaskScope');
    if (scope) {scope.hidden=!hint;scope.textContent=hint;}
    if ($('#target')) $('#target').hidden=!!hint;
    if (!force && task.kind===adviserRoute) return;
    adviserRoute=task.kind;
    if (!offline) adviserEndpoint=modelConnection()?.endpoint;
    adviserDisclosure={lease:adapter.captureLease(),path:manual,from:manual?str(manual):'',name:fullName(),model:adviserEndpoint?.model};
    area.innerHTML=window.TM.ScrollAdviser.runStrip({E,btn,kind:task.kind,plan,endpoint:adviserEndpoint,offline,scope:adviserScope,
      from:manual?str(manual):'',hasText:!!manual,common:!pending && !offline && agentDesk.fresh()});
  }
  function taskHint(text) {
    reviewNote=text;renderAI();
    const pane=$('#adviser .gsScroll');
    if (pane) pane.scrollTop=0;
    $('#instructions')?.focus({preventScroll:true});
  }
  function taskPreset(kind) {
    const box=$('#instructions');
    if (!box) return;
    if (kind==='plan' && !offline && adviserScope==='agent') {
      const key=taskKey();
      if (askPlans.has(key)) askPlans.delete(key);
      else if (agentDesk.fresh() && !pending) askPlans.add(key);
      else return taskHint('请先处理上一项委托；也可在「会话与权限」里选问策。');
      updateTaskBar(true);box.focus();return;
    }
    const samples={check:'核对「'+fullName()+'」涉及的人物、势力和军队，列出失配的关联与修正建议，先不要改动。',
      link:adviserExample?'任命'+adviserExample.person+'为'+adviserExample.label:'',
      batch:'剧本概述改为：\n时代背景改为：',replace:'改为：',append:'追加：',polish:'不增补史实，保留原意和专名，把这段文字写得更简练。'};
    const prefix=samples[kind];
    if (!prefix) return;
    if (box.value.trim()) {
      if (!['replace','append'].includes(kind)) return toast('已保留输入，请先清空再用示例。');
      box.value=prefix+box.value.replace(/^(?:改为|追加)[：:]\s*/u,'');
    } else box.value=prefix;
    keepTask(box.value);updateTaskBar();box.focus();
    const at=kind==='batch'?box.value.indexOf('\n'):box.value.length;
    box.setSelectionRange(at,at);
  }
  function batchProposal(task) {
    if (m!==0) return taskHint('要改开卷文字，请先切到「剧本总览」。');
    const seen=new Set(),items=[];
    for (const line of task.lines) {
      if (!line.value) return taskHint('请写明「'+line.label+'」的改后正文。');
      if (seen.has(line.path)) return taskHint('同一段只能改一次，请合并「'+line.label+'」的要求。');
      seen.add(line.path);
      const from=val(line.path);
      if (typeof from!=='string') return taskHint('本卷没有可改的「'+line.label+'」。');
      const to=line.append && from.trim()?from.trimEnd()+'\n\n'+line.value:line.value;
      if (to.length>window.TM.ScrollAdviser.MAX_TEXT) return taskHint('「'+line.label+'」太长，请分段处理。');
      if (to!==from) items.push({label:line.label,path:line.path,from,to,selected:true});
    }
    if (!items.length) return taskHint('内容未变，不必修改。');
    const path=items[0].path;
    publishAdviserCandidate({items,path,m,r,t,section,name:fullName(),label:'开卷文字',
      source:'batch',plan:{path,lease:adapter.captureLease()}});
  }
  function bindingProposal(task) {
    if (!task.value) return taskHint('请补全'+task.field+'的名称。');
    const wanted=({'势力':'所属势力','都城':'首都'})[task.field]||task.field;
    if (task.subject && !['当前','本条','当前条目','这个势力','本势力','本军','这支军队'].includes(task.subject)) {
      const [chapter,path]=({'首领':[2,'factions'],'统帅':[6,'military.initialTroops'],'领袖':[2,'parties'],'代表':[2,'classes']})[wanted]||[];
      const rows=path&&val(path);
      const hits=Array.isArray(rows)?rows.map((x,i)=>x?.name===task.subject?i:-1).filter(i=>i>=0):[];
      if (hits.length!==1) return taskHint('「'+task.subject+'」没有唯一匹配的条目，请从章目核对。');
      const target=fields.buckets(sc(),chapter).findIndex(([p])=>p===path);
      if (target<0) return taskHint('未找到本卷中的对应章目。');
      // 输入当前条目的任务不因定位至目标而被抹掉，退回时仍可继续编辑。
      task.dest={m:chapter,section:target,r:hits[0],t:0,owner:path+'.'+hits[0]};
    }
    const dest=task.dest||{m,section,r,t,owner:base()};
    const groupRows=task.dest?fields.groups(sc(),dest.m,dest.owner,dest.section):groups();
    const rows=groupRows.flatMap(([,items])=>items).filter(([p,label])=>dest.owner && p.startsWith(dest.owner+'.') &&
      (label===wanted || wanted==='首都' && ['都城','都城（原文）','国都'].includes(label)));
    if (rows.length!==1) return taskHint('这一条中没有唯一的「'+task.field+'」，请打开对应条目选择。');
    const [path,label]=rows[0],link=links.create(sc()).describe(path);
    if (!link || link.multi || link.legacy || link.roster) return taskHint('这项关联请在正文中选择。');
    const matches=link.table.byName.get(task.value)||[];
    if (matches.length!==1) return taskHint(matches.length?'卷内有多条同名记录，请在正文中核对后选择。':
      '未在'+link.label+'中找到「'+task.value+'」，请先补录。');
    const person=matches[0], reason=links.unavailable(link,person);
    if (reason) return taskHint(reason);
    const old=links.lookup(link),edits=links.changes(sc(),link,person);
    if (!edits.length) return taskHint('已是该项选择，无需改动。');
    if (old.warning) return taskHint('原值未能唯一匹配，请在正文中核对后选择。');
    if (!edits.every(e=>e.path.startsWith(dest.owner+'.'))) return taskHint('关联涉及其他条目，请在正文中确认。');
    const lease=adapter.captureLease();
    const originKey=taskKey(),instruction=instructions.get(originKey)||'';
    if (dest.m!==m||dest.section!==section||dest.r!==r) {
      positions.set(m,captureView());setPosition(dest.m,dest.r,dest.t,dest.section);render();
    }
    publishAdviserCandidate({name:fullName(),label,path,m,r,t,section,from:old.row?.title||'',to:person.title,
      plan:{path,lease},source:'binding',edits,originKey,originInstruction:instruction});
  }
  function runTask() {
    const box=$('#instructions');
    if (!box || pending) return;
    const label=$('#target')?.selectedOptions[0]?.textContent;
    const task=window.TM.ScrollAdviser.parseTask(box.value,label);
    if (task.kind==='tidy' || task.kind==='material') return requestLocal(task.kind==='material');
    if (task.kind==='batch') return batchProposal(task);
    if (task.kind==='invalidBatch') return taskHint('请每行指明一段，例如「剧本概述改为：新正文」。');
    if (task.kind==='bind') return bindingProposal(task);
    if (task.kind==='mismatch') return taskHint('当前指向「'+(label||'本条')+'」，请切到「'+task.field+'」再交办。');
    if (!['replace','append'].includes(task.kind)) return taskHint(offline?
      '离线包不能自由改写。用「改为：新正文」「追加：文字」，也可在势力或军队中交办「任命某人为首领／统帅」。':
      '请先说明具体改动。');
    const target=newAdviserTarget();
    if (!target) return taskHint('当前没有可写的文字，请先选择有正文的条目。');
    if (!task.value) return taskHint('请在冒号后写上要放入正文的内容。');
    const to=task.kind==='append' && target.from.trim()?target.from.trimEnd()+'\n\n'+task.value:task.value;
    if (to===target.from) return taskHint('与原文相同，无需改动。');
    if (to.length>window.TM.ScrollAdviser.MAX_TEXT) return taskHint('正文将超过 16,000 字，请分段处理。');
    publishAdviserCandidate({...target,plan:prepare(target.path,to),to,source:'command'});
  }

  function renderAI() {
    syncDocketPending();
    if (adviserPage==='full' && (!offline || rehearsal) && deskTab==='review' && agentDesk.present(deskHeader())) return;
    agentDesk.hide();
    if (deskTab==='record') { renderDesk();return; }
    deskSerial++;
    const opts=candidates(), current=activePath();
    const selected=opts.find(([p])=>p===manual)?.[0] || opts.find(([p])=>p===current)?.[0] || opts[0]?.[0];
    chooseDraft(selected);
    const q=pending, prior=$('#adviser .gsScroll');
    const top=prior?.dataset.page===adviserPage ? prior.scrollTop : 0;
    const elsewhere=q && (q.m!==m || q.r!==r || q.section!==section);
    const stale=q && !adapter.isLeaseCurrent(q.plan.lease,true);
    adviserEndpoint=modelConnection()?.endpoint;
    adviserExample=taskLinkExample();
    const advanced=!!prior?.querySelector('.gsAdvanced[open]') && prior.dataset.page===adviserPage;
    $('#adviser').innerHTML=deskHeader()+window.TM.ScrollAdviser.render({
      endpoint:adviserEndpoint,scope:adviserScope,folio:folioDesk,exercise:{available:canRehearse(),offer:!!rehearsal&&!pending&&!agentDesk.pending()&&m===0},native:agentDesk.active(),linkExample:adviserExample,history:taskLog,advanced,receipt:adviserReceipt,
      instruction:instructions.get(taskKey())||'',dirty:state.dirty,
      E,btn,icon,offline,q,stale,elsewhere,overview:m===0,page:adviserPage,note:reviewNote,name:fullName(),
      options:opts,selected,textDraft,materials:adviserMaterials,chosen:adviserChosen,compact:adviserCompact,
      undoLast:!!adviserLastMutation && state.undoStack[0]===adviserLastMutation
    });
    updateTaskBar(true);
    syncLocalTelemetry();
    $('#adviser .gsScroll').scrollTop=top;
    if(folio && folioDesk) $('#adviser .gsScroll').insertAdjacentHTML('beforebegin',folio.localHeader({E,btn,icon,
      demo:offline,name:shortName(sc())}));
  }
  function adviserTab(page,focus=true) {
    if (!['task','review','materials'].includes(page)) return;
    if(agentDesk.focused())agentDesk.setFocus(false,false);
    adviserPage=page;renderAI();
    if (focus) (page==='task'?$('#instructions'):page==='materials'?$('[data-act="adviserAdd"]'):$('.gsProposal'))?.focus({preventScroll:true});
  }
  function newAdviserTarget() {
    const path=$('#target')?.value, opt=candidates().find(([p])=>p===path);
    return opt && {path,label:opt[1],name:fullName(),from:str(path),lease:adapter.captureLease(),m,r,t,section};
  }
  function publishAdviserCandidate(candidate) {
    const fromTask=['command','binding','model','batch'].includes(candidate.source);
    pending={...candidate,taskKey:candidate.originKey||taskKey(),instruction:fromTask?candidate.originInstruction??instructions.get(taskKey()):''};
    adviserCompact=false;reviewNote='';
    if (modal.open) close();
    adviserTab('review',false);
    $('#adviser .gsScroll').scrollTop=0;
    $('.gsProposal')?.focus({preventScroll:true});
  }
  function propose() {
    const target=newAdviserTarget();
    if (!target || !textDraft.trim() || textDraft===target.from) return toast('请拟写不同于原文的内容。','error');
    if (textDraft.length>window.TM.ScrollAdviser.MAX_TEXT) return toast('拟稿超过 16,000 字，请分段编辑。','error');
    const candidate={...target,plan:prepare(target.path,textDraft),to:textDraft,source:'manual',
      reason:'自拟全文替换。请核对前后差异，采纳前不会改动正文。'};
    drafts.delete(target.path);chooseDraft(target.path);
    publishAdviserCandidate(candidate);
  }
  function chooseDraft(p) {
    manual=p || '';
    textDraft=drafts.get(manual) || '';
  }
  function addAdviserMaterial() {
    const {MAX_MATERIALS,MAX_MATERIAL_LENGTH}=window.TM.ScrollAdviser;
    if (adviserMaterials.length>=MAX_MATERIALS) return;
    dialog('添加文字材料','<p class="note">仅存于当前案卷的临时材料案匣。不会随正文保存，也不会交给模型。</p>'+
      '<label class="field">材料名或出处<input id="adviserMaterialName" maxlength="100" autofocus></label>'+
      '<label class="field">摘录或自备稿<textarea id="adviserMaterialText" maxlength="'+MAX_MATERIAL_LENGTH+
      '" rows="6" placeholder="在此粘贴文字…"></textarea></label>'+
      '<div class="actions">'+btn('close','取消','','inkBtn')+
      btn('adviserSaveMaterial','加入并选用','plus','vermilion')+'</div>');
  }
  function saveAdviserMaterial() {
    const name=$('#adviserMaterialName')?.value.trim(),text=$('#adviserMaterialText')?.value.trim();
    const {MAX_MATERIALS,MAX_MATERIAL_LENGTH}=window.TM.ScrollAdviser;
    if (!name || !text || name.length>100 || text.length>MAX_MATERIAL_LENGTH || adviserMaterials.length>=MAX_MATERIALS)
      return toast('请填写材料名及正文。名称最多 100 字，正文最多 '+MAX_MATERIAL_LENGTH+' 字。','error');
    adviserChosen={name,text};adviserMaterials.push(adviserChosen);
    close();adviserTab('materials');
  }
  function sourceAdviserMaterial(i,remove) {
    const item=adviserMaterials[i];
    if (!item) return;
    if (adviserChosen===item) adviserChosen=null; else if (!remove) adviserChosen=item;
    if (remove) adviserMaterials.splice(i,1);
    adviserTab('materials',false);
    (remove ? $('[data-act="adviserTab:materials"]') : $('[data-act="adviserChoose:'+i+'"]'))?.focus({preventScroll:true});
  }
  function adviserOption(i) {
    if (!pending?.options?.[i]) return;
    pending.index=i;pending.to=pending.options[i].to;
    renderAI();
    $('[data-act="adviserOption:'+i+'"]')?.focus({preventScroll:true});
  }
  function requestLocal(useMaterial) {
    const target=newAdviserTarget();
    if (!target) return toast('请先选择可拟改的文字字段。','error');
    if (target.from.length>window.TM.ScrollAdviser.MAX_TEXT)
      return toast('当前字段超过 16,000 字，请在正文分段编辑。','error');
    const material=useMaterial?adviserChosen:null;
    if (useMaterial && !material) return toast('请先在材料案匣中选用一份材料。','error');
    modelTarget={...target,material,method:'local'};
    if (!pending) return sendLocal();
    dialog('替换待审稿？','<p>生成新稿后才替换现有待审稿。停止或没有可用候选时，保留原待审稿。</p>'+
      '<div class="actions">'+btn('close','保留旧稿','','inkBtn')+btn('adviserSendLocal','生成新稿','fan','vermilion')+'</div>');
  }
  async function sendLocal() {
    const target=modelTarget;
    if (!target || target.method!=='local') return;
    scrollDoc.requireCurrent(target.lease);
    const controller=new AbortController();
    activeModel=controller;
    try {
      await run('正在准备本机案稿…',async ({onProgress})=>{
        try {
          const options=await window.TM.ScrollAdviser.localReview(target,controller.signal,onProgress);
          if (controller.signal.aborted) return;
          scrollDoc.requireCurrent(target.lease);
          if (modelTarget!==target || !active) return;
          if (!options.length) {
            if (modal.open) close(); else modelTarget=null;
            reviewNote=target.material?'材料与正文相同，或组合超出字数上限，没有产生新稿。':
              '原文无需整理。此处只检查空白，不会自动改写叙事。';
            renderAI();
            if (!pending) $('[data-act="adviserTab:task"]')?.focus({preventScroll:true});
            return toast(reviewNote);
          }
          publishAdviserCandidate({...target,material:target.material?.name,plan:{path:target.path,lease:target.lease},
            options,index:0,to:options[0].to,source:target.material?'material':'local',
            reason:target.material ? '用作者选定的文字组稿，未做史实校勘。仅供比对，采纳前不会改动正文。' :
              '只整理空白与换行，不重写事实。采纳前不会改动正文。'});
          if (modelTarget===target) modelTarget=null;
        } catch (err) {
          if (controller.signal.aborted) {
            if (modal.open) close(); else modelTarget=null;
            reviewNote='已停止本机拟稿。正文与原待审稿均未改动。';
            renderAI();
            $('[data-act="adviserTab:'+adviserPage+'"]')?.focus({preventScroll:true});
            toast(reviewNote);
          } else toast('原卷已变化，未保留旧候选。','error');
        }
      });
    } finally { if (activeModel===controller) activeModel=null; }
  }
  async function sendModel() {
    if (offline || pending) return;
    const current=newAdviserTarget(), instruction=$('#instructions')?.value.trim();
    const connection=modelConnection();
    if (!current || !connection || !adviserEndpoint || connection.endpoint.address!==adviserEndpoint.address ||
        connection.endpoint.model!==adviserEndpoint.model || adviserRoute!=='request')
      return taskHint('模型或指向已变化，请核对后再发送。');
    if (!adviserDisclosure || current.path!==adviserDisclosure.path || current.from!==adviserDisclosure.from ||
        current.name!==adviserDisclosure.name || !adapter.isLeaseCurrent(adviserDisclosure.lease,true))
      return taskHint('原稿刚刚有改动，已刷新待发送内容。请核对后再发。');
    if (!instruction || instruction.length>1500) return taskHint('请填写 1 至 1,500 字的拟文要求。');
    if (current.from.length>12000) return taskHint('原文超过 12,000 字，请到高级里的完整国师分段处理。');
    const target=modelTarget={...current,cfg:connection.cfg,method:'model'};
    scrollDoc.requireCurrent(target.lease);
    const controller=new AbortController();
    activeModel=controller;
    const track=fieldTelemetry={id:++fieldRequestId,path:target.path,lease:target.lease,snapshot:{
      requestId:null,sessionId:null,phase:'waiting',tps:null,cache:null,context:null
    }};
    const tracked=ev=>{
      if(fieldTelemetry!==track||activeModel!==controller||controller.signal.aborted||
         !adapter.isLeaseCurrent(track.lease,true))return;
      const view=track.snapshot,key='field:'+track.id+':'+ev.attempt;
      if(ev.type==='request'){
        view.requestId=key;view.phase='waiting';view.tps=view.cache=view.context=null;
      }else if(view.requestId===key&&ev.type==='output'){
        view.phase='streaming';view.tps=agent.requestTelemetry?.(ev)?.tps||null;
      }else if(view.requestId===key&&ev.type==='response'){
        const reading=agent.requestTelemetry?.(ev);
        view.phase='settled';view.tps=reading?.tps||null;view.cache=reading?.cache||null;
        view.context=reading?.cache?.promptTokens!=null?{usedTokens:reading.cache.promptTokens,limitTokens:null,source:'provider-request'}:null;
      }else if(view.requestId===key&&ev.type==='request-error'){
        view.phase='settled';view.tps=view.cache=view.context=null;
      }
      syncLocalTelemetry();
    };
    syncLocalTelemetry();
    try {
      await run('正在准备模型请求…',async ({onProgress})=>{
        try {
          onProgress('已发送，等待国师拟文…');
          const q=await window.TM.ScrollAdviser.abortable(()=>scrollDoc.proposeModel({...target,signal:controller.signal},instruction,{
            caller:(messages,tools,options)=>agent.callWithTools(messages,tools,{...options,observeOutput:true,onTelemetry:tracked})
          }),controller.signal);
          if (controller.signal.aborted || modelTarget!==target || !active) return;
          scrollDoc.requireCurrent(target.lease);
          publishAdviserCandidate({...q,m:target.m,r:target.r,t:target.t,section:target.section,source:'model'});
        } catch (_) {
          // 不把第三方错误正文、请求头或 URL 回显到编辑器。
          const note=controller.signal.aborted?'已停止，正文未改。已发出的请求可能仍计费。':
            !adapter.isLeaseCurrent(target.lease,true)?'原卷已变化，已丢弃过时的答复。':
            '未收到可采用的拟文，正文未改。核对设置或网络后可重新发送。';
          if (active && modelTarget===target) {
            logTask(target.label,note,instruction);
            taskHint(note);
          }
        }
      });
    } finally {
      if(fieldTelemetry===track && track.snapshot.phase!=='settled'){
        track.snapshot.phase='settled';track.snapshot.tps=track.snapshot.cache=track.snapshot.context=null;
        syncLocalTelemetry();
      }
      if (activeModel===controller) activeModel=null;
      if (modelTarget===target) modelTarget=null;
    }
  }
  function resolve(yes) {
    const q=pending;
    if (!q) return;
    const text=q.instruction || '';
    if (yes) {
      scrollDoc.requireCurrent(q.plan.lease);
      if (q.m!==m || q.r!==r || q.section!==section) return locate(q);
      if (q.source==='batch') {
        const items=q.items.filter(item=>item.selected);
        scrollDoc.commitNarrative(items,q.plan.lease);
        q.plan.path=items[0].path;
        q.label=items.map(item=>item.label).join('、');
      } else if (q.source==='binding') scrollDoc.commitFields(q.edits,'国师 · '+q.label,q.plan.lease,null,true);
      else {
        if (q.from!==str(q.plan.path)) return toast('原文已变化，请重新拟稿。','error');
        const plan=q.plan.draft ? q.plan : prepare(q.plan.path,q.to);
        commit(plan,q.label,true);
      }
      adviserLastMutation=state.undoStack[0];
      adviserReceipt=q.name+' · '+q.label;
      if (text && instructions.get(q.taskKey)===text) instructions.delete(q.taskKey);
    } else if (q.source==='manual') drafts.set(q.plan.path,q.to);
    pending=null;adviserPage='task';
    const note=yes?'已采纳':'已退回，原文未改。';
    logTask(q.name+' · '+q.label,note,text);
    reviewNote=yes?'':note;
    if (yes) {
      const tab=groups().findIndex(([,items])=>items.some(([k])=>k===q.plan.path));
      if (tab>=0) t=tab;
      render({...captureView(),t,path:q.plan.path,action:null});
      nodeFor(q.plan.path)?.scrollIntoView({block:'nearest'});
      $('#adviser .gsScroll').scrollTop=0;
      $('[data-act="adviserSave"]')?.focus({preventScroll:true});
    } else {
      renderAI();
      if (q.source==='manual') openLiteral(); else $('#instructions')?.focus({preventScroll:true});
    }
  }
  function openLiteral() {
    for (const el of $$('#adviser .gsAdvanced,#adviser .gsLiteral')) el.open=true;
    $('#compose')?.focus();
  }

  function workFieldControl(path) {
    if(!path)return null;
    const candidates=$$('#work [data-path],#work [data-ref-path],#work [data-special-path]').filter(n=>
      [n.dataset.path,n.dataset.refPath,n.dataset.specialPath].includes(path));
    const visible=n=>!!(n?.getClientRects().length && !n.disabled && n.type!=='hidden' && !n.closest('[hidden],[inert]'));
    // Resolve the one field, not its first match in document order. Hidden
    // literal controls and disabled rows are not keyboard destinations.
    candidates.forEach(revealEventField);
    return candidates.find(n=>n.dataset.path===path&&visible(n))||
      candidates.map(n=>n.closest('.scrollChoiceRaw[hidden]')?.previousElementSibling).find(visible)||
      candidates.find(visible)||null;
  }

  function locate(hit) {
    close(); shut();clearDesk();
    if(hit.m===0)folioHome=false;
    if(dict[hit.m]?.[3])folioPerson='detail';
    setPosition(hit.m,hit.r,hit.t,hit.section);
    const p = hit.path || hit.plan?.path;
    if (p) t = Math.max(0,groups().findIndex(([,rows]) => rows.some(([k]) => p === k)));
    studioBookLocate(p || (hit.editBook?groups()[t]?.[1]?.[0]?.[0]:''));render();
    const field=workFieldControl(p), node=field||editPoint();
    node.focus({preventScroll:true}); node.scrollIntoView({block:'nearest',inline:'nearest'});
    return field;
  }

  function showPanel(name) {
    if (name==='ai') return openDesk('review');
    if(name==='nav'){setSidebar(false);$('#chapters .chosen')?.focus({preventScroll:true});return;}
    if(name==='list'){revealSelection();$('#catalog input[type=search]')?.focus();return;}

  }
  function shut() {
    if (!sheet.dataset.open) return;
    delete sheet.dataset.open;
    overviewPane.inert=false;
    for (const id of ['#bar','#chapters','#catalog','#work','#adviser','#mobile']) {
      $(id).inert = false;
      $(id).removeAttribute('role'); $(id).removeAttribute('aria-modal');
    }
    returnFocus?.focus(); returnFocus = null;
  }
  function dismiss() {
    if (modal.classList.contains('docketReplace') && replacement) {
      const {back}=replacement;replacement=null;
      return back();
    }
    if (modal.classList.contains('docketImport') && importTicket?.from) return switcher(importTicket.from);
    if (modal.matches('.docketNewDesk,.docketCopyDesk') && shelfDraftBack) return switcher(shelfDraftBack);
    if (modal.classList.contains('r22FormatFix')) return returnFromFormatFix();
    if (modal.classList.contains('enrollDialog') && adding?.seedFrom) {
      close();return $('#work [data-act="relationSeed"]')?.focus({preventScroll:true});
    }
    if (modal.classList.contains('enrollDialog') && adding?.fromFirstManuscript && adding.fromFirstManuscript===trail.at(-1)) {
      close();return returnEntry();
    }
    if (writer.active()) return writer.leave();
    if (relation && modal.classList.contains('linkDialog')) {
      const end=relation.end;
      picker.clear();
      relationForm();
      $('#modal [data-act="endpoint:'+end+'"]')?.focus();
    } else close();
  }
  let exportTask = null, importTicket = null;
  let exportIntent=null, formatTicket=null, exportViewLease=null;
  const exportReturn=()=>exportIntent?.document===adapter.captureLease().document?exportIntent:null;
  function rememberExport() {
    return exportIntent={asCopy:$('#exportVersion')?.value==='copy',document:adapter.captureLease().document};
  }
  function checkFromExport(){rememberExport();check();}
  function guideCopyOpening(step) {
    if (!modal.classList.contains('r18Export') || $('#exportVersion')?.value!=='copy' ||
        !app.validateImportedScenario(sc()).ok) return;
    const current=window.TM.ScrollCheck.copyReadiness(sc());
    if (current.action!==step)return exportPage(true);
    const back=rememberExport();
    if (step==='check'||(step==='identity'&&
        !fields.groups(sc(),0,'',0).some(([title])=>title==='开局身份'))) return check();
    trail.push({doc,label:'导出',exportStart:back});
    if (trail.length>8) trail.shift();
    if (step==='identity')return openIdentity();
    return guide(step==='factions'?2:1);
  }
  function finishExportCheck(){
    const intent=exportReturn();
    if(!intent)return toast('这次导出的案卷已变化，请重新打开导出。','warn');
    exportPage(intent.asCopy);
  }
  function saveFromExport(){
    const asCopy=$('#exportVersion')?.value==='copy';
    exportTask=null;
    return save(false,()=>exportPage(asCopy));
  }
  function close() {
    findDesk=null;
    inspector=difference=null;reader.clear();writer.clear();officeTicket=flagTicket=ruleTicket=null;
    exportTask = exportViewLease = null;
    auditSheet=checkSheet=formatTicket=null;adminMapStage=null;handoffTicket=null;
    picker.clear(); enroll.clear();
    if (modal.open) modal.close();
    replacement = modelTarget = relation = adding = null;
    recordTicket=openingTicket=draftFocus=importTicket=shelfDraftBack=null;
    modal.replaceChildren();
  }
  function dialog(title, body, cl = '') {
    inspector=difference=null;reader.clear();
    exportTask = importTicket = null;
    $('#toast').classList.remove('show');
    modal.className = cl;
    modal.innerHTML = '<div class="modalTitle"><h2 id="modalTitle">' + E(title) + '</h2>' + mini('close','关闭','close') +
      '</div><div class="inside"><div class="message" aria-live="polite"></div>' + body + '</div>';
    // 录入与校验同处一层，窄屏提交按钮不随内容卷走。
    if (modal.querySelector('.inside .field') && modal.querySelector('.inside > .actions') && !/flagDialog|writeDialog|linkDialog/.test(cl))
      modal.classList.add('editForm');
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
    (modal.querySelector('[autofocus]') || modal.querySelector('button'))?.focus();
  }
  const shelfFold = text => String(text??'').normalize('NFKC').toLowerCase();
  const shelfToken = text => shelfFold(text).replace(/[\p{P}\p{Z}]+/gu,'');
  function shelfView() {
    if (!modal.classList.contains('r14Shelf') || !$('#shelfFind')) return null;
    return {query:$('#shelfFind').value,scope:$('#shelfControls input:checked')?.value||'all'};
  }
  const officialTitle = id => app.officialScenarios.find(row=>row.id===id)?.title.replace('（官方）','') || '';
  const shelfStats = stats => [['characters','人物'],['factions','势力'],['events','事件']]
    .filter(([key])=>Number.isSafeInteger(stats?.[key]) && stats[key]>=0)
    .map(([key,label])=>labelCount(stats[key],label)).join(' · ');
  function shelfSource(item) {
    const file=String(item.source||'').split(/[/\\]/).at(-1);
    const known=app.officialScenarios.find(row=>row.filename===file);
    // 旧索引仅留来源标签。导入文件也可能同名；显示索引中的文件名，不以它断定出处。
    return known ? {label:'索引底稿：'+officialTitle(known.id), searchable:known.id+' '+known.era+' '+known.detail} : {label:'',searchable:''};
  }
  function filterShelf() {
    const box=$('#shelfFind');
    if (!box) return;
    const parts=shelfFold(box.value).trim().split(/\s+/).map(shelfToken).filter(Boolean);
    const scope=$('#shelfControls input:checked')?.value||'all';
    let shown=0, openable=0;
    modal.dataset.shelfScope=scope;
    for (const [kind,list,group,total] of [
      ['local','#shelfList','#localShelfGroup','#shelfTotal'],['official','#shelfOfficial','#officialShelfGroup','#shelfOfficialTotal']]) {
      let matched=0;
      const rows=$$(list+' button');
      for (const row of rows) {
        row.hidden=!parts.every(word=>row.dataset.shelfKey.includes(word));
        if (!row.hidden) matched++;
      }
      const included=scope==='all'||scope===kind;
      $(group).hidden=!included || (!!parts.length && !matched);
      $(total).textContent=parts.length ? matched+' / '+rows.length : rows.length;
      $(list).scrollTop=0;
      if (included) {
        shown+=matched;
        openable+=rows.filter(row=>!row.hidden&&!row.disabled).length;
      }
    }
    const active=!!parts.length||scope!=='all';
    $('#shelfResults').textContent=(active?'找到 ':'共 ')+shown+' 份'+(parts.length&&shown===1&&openable===1?' · 回车打开':'');
    $('#shelfNone').hidden=!parts.length||!!shown;
    $('#shelfClear').hidden=!active;
  }
  function shelfKey(e,x,key) {
    const search=$('#shelfFind');
    if (!search) return false;
    const list=$$('#modal :is(.shelfRow,.shelfOrigin):not([hidden]):not(:disabled)')
      .filter(row=>!row.closest('section[hidden]')),index=list.indexOf(x);
    if (x===search && key==='escape' && search.value) {
      e.preventDefault();e.stopImmediatePropagation();search.value='';filterShelf();return true;
    }
    if (x===search && (key==='enter' || key==='arrowdown')) {
      e.preventDefault();
      if ((e.repeat || e.keyCode===229) && key==='enter') return true;
      // IME commits are handled by the outer guard; a single visible result can be opened deliberately.
      const only=list[0], oneVisible=list.length===1 && $$('#shelfList button:not([hidden]),#shelfOfficial button:not([hidden])')
        .filter(row=>!row.closest('section[hidden]')).length===1;
      if (key==='enter' && search.value.trim() && oneVisible && !e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey) only.click();
      else only?.focus();
      return true;
    }
    if (index<0 || !['arrowdown','arrowup','home','end'].includes(key)) return false;
    e.preventDefault();
    const i=key==='home'?0:key==='end'?list.length-1:index+(key==='arrowup'?-1:1);
    (list[i] || (i<0?search:null))?.focus();
    return true;
  }
  function shelfStateLabel() {
    const stateText=summary().replaceAll('官方原卷副本','从官方底稿打开').replaceAll('未入库','尚未保存')
      .replaceAll('已入库','已保存到本机案卷').replaceAll('保存回执待核对','上次保存待核对');
    return stateText+(sideDraft()?' · 有拟稿或委托待处理':'');
  }
  function syncShelfCurrent() {
    const status=$('#r14ShelfStatus');
    if(status && !docketClosed())status.textContent=shelfStateLabel();
  }
  function switcher(view={}) {
    shelfDraftBack=null;
    const books = window.TM_OFFICIAL_SCENARIOS || {};
    const closed=docketClosed();
    // 库的恢复可能改变排序。按钮只引用本次呈现的项目 ID，不按最新列表重算。
    const shelf=state.projectLibrary.slice().sort((a,b)=>(Date.parse(b.updatedAt)||0)-(Date.parse(a.updatedAt)||0));
    listedProjects=shelf.map(x=>x.id);
    const titleCounts=new Map();
    for (const item of shelf) titleCounts.set(shelfFold(item.name),(titleCounts.get(shelfFold(item.name))||0)+1);
    const local=shelf.map((x,i)=>{
      const current=state.currentProjectId===x.id, sameName=titleCounts.get(shelfFold(x.name))>1, src=shelfSource(x);
      const revision=x.revision?'修订 '+x.revision:'修订待核对';
      const title=x.name!==x.scenarioName && x.scenarioName ? '剧本：'+x.scenarioName : '';
      const data=[x.name,x.scenarioName,x.id,revision,src.label,src.searchable,byClock(x.updatedAt,true)];
      return btn('project:'+i,icon('scroll')+'<span><b>'+E(x.name)+'</b>'+
        '<small>'+E([revision,byClock(x.updatedAt,true),shelfStats(x.stats)].filter(Boolean).join(' · '))+'</small>'+
        ([title,src.label,sameName?'同名 · 末尾 '+String(x.id).slice(-6):''].some(Boolean)?
          '<small class="shelfProvenance">'+E([title,src.label,sameName?'同名 · 末尾 '+String(x.id).slice(-6):''].filter(Boolean).join(' · '))+'</small>':'')+
        '</span><em>'+(current?'正在编辑':'打开草稿')+'</em>'+icon(current?'check':'right'),'',
        'shelfRow'+(current?' selected':''),'data-shelf-key="'+E(shelfToken(data.join(' ')))+'"'+(current?' aria-current="true"':''));
    }).join('');
    const volumes=app.officialScenarios.map(({id,dynasty,title,detail,era},i)=>{
      const available=books[id] || window.TM.ScrollSources?.has(id);
      const selected=state.documentOrigin?.kind==='official' && state.documentOrigin.key===id && !state.currentProjectId;
      const [period,hook]=detail.split(' · ');
      return btn('open:'+i,icon('book')+'<span><b>'+E(officialTitle(id))+'</b><small>'+
        (available?[period,hook].filter(Boolean).map(E).join(' · '):'未找到原卷文件')+
        '</small></span><em>'+E(selected?(state.dirty||sideDraft()||saveProblem?'重开底稿':'正在编辑'):'以此开稿')+'</em>'+
        icon(selected&&!state.dirty?'check':'right'),'','shelfOrigin'+(selected?' selected':''),
        'data-shelf-key="'+E(shelfToken([title,dynasty,detail,era,id].join(' ')))+'" '+(available?(selected?'aria-current="true"':''):'disabled'));
    }).join('');
    const finder='<div id="shelfControls"><label class="finder shelfFind">'+icon('search')+
      '<input id="shelfFind" autofocus aria-label="搜索案卷库" aria-controls="shelfList shelfOfficial" type="search" autocomplete="off" placeholder="搜索剧本名、朝代或年代" value="'+
      E(view.query||'')+'"></label><div class="shelfFilterLine"><fieldset class="shelfScopes"><legend class="shelfScopeLegend">搜索范围</legend>'+
      [['all','全部'],['local','本机案卷'],['official','官方底稿']].map(([id,label])=>
        '<label><input name="shelfScope" type="radio" value="'+id+'"'+((view.scope||'all')===id?' checked':'')+'><span>'+label+'</span></label>').join('')+
      '</fieldset><div class="shelfFilterState"><p id="shelfResults" role="status"></p>'+
        btn('shelfReset','清除','','','id="shelfClear" hidden')+'</div></div></div>';
    const byShelf=local?'':'<div class="shelfHelp">还没有本机案卷。编辑后点顶部「保存」，就能在这里找到。'+
      btn('shelfBrowseOfficial','浏览官方底稿','right','shelfBrowse')+'</div>';
    const localGroup='<section class="jrShelfGroup r14ShelfGroup" id="localShelfGroup" aria-labelledby="localShelfTitle">'+
      '<h3 id="localShelfTitle">本机案卷 <small id="shelfTotal">'+listedProjects.length+'</small></h3>'+
      (local?'<p>保存在当前浏览器，可继续编辑。</p>':'')+byShelf+'<div class="localShelf" id="shelfList">'+local+'</div></section>';
    const officialGroup='<section class="jrShelfGroup r14ShelfGroup" id="officialShelfGroup" aria-labelledby="officialShelfTitle">'+
      '<h3 id="officialShelfTitle">官方底稿 <small id="shelfOfficialTotal">'+app.officialScenarios.length+'</small></h3>'+
      '<p>打开的是独立草稿，修改不会覆盖底稿。</p><div class="jrShelfRows" id="shelfOfficial">'+volumes+'</div></section>';
    dialog('案卷库','<div class="docketShelfLayout"><aside class="docketShelfDesk" aria-label="当前工作">'+
      '<div class="jrShelfCurrent"><small>当前工作</small><strong>'+E(closed?'未打开剧本':docketTitle())+'</strong><span id="r14ShelfStatus">'+
      E(closed?'从右侧开卷，或新建自己的剧本。':shelfStateLabel())+'</span>'+
      (!closed && state.currentProjectId && docketTitle()!==titleOf(sc())?'<span>原剧本名：'+E(titleOf(sc()))+'</span>':'')+'</div>'+
      (!closed?'<div class="docketShelfContinue">'+btn('resumeDocket','继续编辑','right','jrSecondaryBtn')+'</div>'+
        '<div class="docketShelfUtilities" aria-label="当前剧本操作">'+btn('saveCopy','另存一份','copy')+
        btn('export','导出文件','out')+btn('closeDocket','关闭本卷','close')+'</div>':'')+
      '<div class="shelfEnd">'+(!closed?btn('status','查看保存状态','help'):'')+
        (canArchive()&&local?btn('archive','备份已保存的版本','out'):'')+(!closed?btn('tools','更多工具','menu'):'')+'</div></aside>'+
      '<div class="docketShelfBooks"><div class="docketShelfHeader"><div><h3>打开一份剧本</h3><p>接着写本机案卷，或从官方底稿开稿。</p></div>'+
      '<div class="shelfActions">'+btn('new','新建剧本','plus','jrPrimaryBtn')+
      btn('import','导入文件','into','jrSecondaryBtn','title="打开本机的 .json 剧本文件"')+'</div></div>'+finder+
      '<div class="docketShelfList" aria-label="搜索结果">'+
      '<div id="shelfNone" hidden><p>没有匹配的案卷。</p><small>可以换个关键词，或在上方切换搜索范围。</small></div>'+
      (local ? localGroup+officialGroup : officialGroup+localGroup)+'</div></div></div>','shelfDialog jrShelf r14Shelf docketDeskV2');
    filterShelf();
  }

  function tools() {
    dialog('工坊与返回', '<p>' + E(titleOf(sc())) + ' · ' + E(summary()) + '</p>' +
      '<div class="actions">' + btn('classic','专业编辑','book','inkBtn') +
      btn('auditRefs','核对关联','search','inkBtn') + '</div>' +
      '<div class="actions">' + btn('switch','选卷 / 导入','into','inkBtn') + btn('saveCopy','另存为新案卷','save','inkBtn') + '</div>' +
      '<div class="actions">' + btn('map','编辑舆图','map','inkBtn') + btn('check','校验与预检','inspect','inkBtn') + '</div>' +
      (offline ? '<p class="note">这是离线工坊，不会写回正式游戏。导出 JSON 后可在完整工程中导入。专业编辑与本页共用案卷，请勿填写密钥。</p>' :
        '<div class="actions">' + btn('agent','完整国师','fan','inkBtn') + btn('home','返回游戏首页','book','vermilion') + '</div>' +
        '<p class="note">首页不会写入剧本。若要交回游戏，请先保存，再到专业编辑使用“写回正式页”。' +
        '专业编辑保留完整九章、关系图、批量导入、史料和国师设置。两种视图共用同一案卷。</p>') +
      '<details><summary>快捷键与说明</summary><p>Alt + 1 至 9 换章，Ctrl + K 查找，Ctrl + S 保存，Ctrl + Z 撤销，Ctrl + Y 重做。' +
      '输入框内保留系统撤销，Esc 取消本格或关闭弹窗。插画仅作艺术示意。自拟改文只在本机比对。' +
      (offline ? '' : '国师拟文须确认发送，采纳后才写入。') + '</p></details>');
  }
  function replace(action, target='另一份案卷', verb='打开', targetSource='') {
    if (agentDesk.busy()) return toast('国师正在处理委托、会话或附件，请先停止或等待完成。','warn');
    if (!hasDraft()) return action();
    const current=docketTitle(), contents=[...modal.childNodes], classes=modal.className, wasOpen=modal.open;
    const ticket=importTicket, focus=root.activeElement, top=modal.querySelector('.inside')?.scrollTop;
    const back=()=>{
      if (!wasOpen) {close();focus?.focus({preventScroll:true});return;}
      modal.className=classes;modal.replaceChildren(...contents);importTicket=ticket;
      modal.querySelector('.inside').scrollTop=top||0;
      (focus?.isConnected?focus:modal.querySelector('button'))?.focus({preventScroll:true});
    };
    const edits=state.dirty || changedControl || titledDraft() || saveProblem;
    const note=edits?'当前正文尚未确认入库。自动恢复点会随换卷更新，不能代替独立存卷。':
      '当前正文已入库；案侧还有未处理的内容。';
    replacement = {action,back};
    const currentKind=!state.currentProjectId && state.documentOrigin?.kind==='runtime'?'游戏传入副本':origin();
    const marginSeal='<svg aria-hidden="true" focusable="false" viewBox="0 0 32 32" class="replaceSeal">'+
      '<path d="M4 5h24v22H4zM7 8h18v16H7zM16 9v14m-6-10h4m4 0h4m-12 4h4m4 0h4m-12 3h3m6 0h3" fill="none" '+
      'stroke="currentColor" stroke-width="1.1" stroke-linecap="square"/></svg>';
    const sourceRow=(label,kind,name,marked=false)=>'<div class="replaceSourceRow"><dt>'+E(label)+'</dt><dd>'+
      (kind?'<small>'+E(kind)+'</small>':'')+'<b>'+E(name)+'</b></dd>'+(marked?marginSeal:'')+'</div>';
    const path=sourceRow('当前所编辑',currentKind,current)+
      (verb==='合卷'?sourceRow('合卷后','','返回案卷库'):sourceRow(verb==='新建'?'将新建':verb==='导入'?'将导入':verb==='返回'?'将返回':'将打开',targetSource,target,!!targetSource));
    dialog('离开当前案卷前','<dl class="replaceSources">'+path+'</dl><p class="replaceNote">'+E(note)+'</p>'+
      (sideDraft()?'<aside class="replaceAside"><h3>案侧内容不会随卷提交</h3><p>未采纳的拟稿、未发送的要求和临时材料不会写入剧本，也不会带到下一卷。</p></aside>':'')+
      '<div class="actions">'+btn('close','取消 · 保持当前','','inkBtn')+
      btn('discard',edits?'不存正文，继续':verb+'，不带案侧内容','','inkBtn')+
      (edits?btn('saveNext','保存正文并继续','save','vermilion'):'')+'</div>','supportTransfer docketReplace');
  }
  // 只允许撤销尚未提交的操作。根事务提交后必须等权威库回读，不得把已写入的结果显示为取消。
  function stopIo() {
    if (!activeIo || activeIo.locked || activeIo.controller.signal.aborted) return;
    activeIo.progress('正在停止，等待确认…',true);
    activeIo.controller.abort();
  }
  function operationError(error, kind, copy) {
    if (error.code==='project-cancelled') {
      if (kind==='open' && replacement) {const {back}=replacement;replacement=null;back();}
      toast(kind==='save' ? '已停止保存，修改仍在，可重试。' :
        kind==='import' ? '已取消读取，当前卷未换。' : '已取消打开，当前卷未换。');
      return;
    }
    const back=btn('close','返回编辑','','inkBtn');
    const backup=btn('export','导出备份','out','inkBtn');
    const fork=btn('saveCopy','另存为新案卷','save','vermilion');
    const preserve=(title,receipt,next,actions,detail='')=>dialog(title,
      '<div class="supportLead supportHold" role="status"><small class="supportKicker">工坊 · 操作回执</small><h3>'+E(receipt)+'</h3></div>'+
      '<section class="supportBlock"><h3><i>续</i> 现在可以怎么做</h3><p>'+E(next)+'</p>'+
      (detail?'<details><summary>展开报错详情</summary><p class="supportDetail">'+E(detail)+'</p></details>':'')+
      '</section><div class="actions">'+actions+'</div>','supportTransfer supportProblem');
    if (kind==='save' || kind==='verify') {
      saveProblem = error.code==='project-unverified' || kind==='verify' ? 'verify' : 'failed';
      if (error.code==='project-conflict') {
        preserve('本机案卷已变化','本次未覆盖库中的新版本',
          '当前修改仍在。可先另存为独立案卷，再打开库中的新版本核对。',back+backup+btn('reloadDocket','重开库中版本','back','inkBtn')+fork);
      } else if (error.code==='project-unverified' || kind==='verify') {
        preserve('保存结果待核对','收到入库回执，尚未核实正文',
          '重新核对只读库中案卷，不会再次写入。当前编辑仍保留。',back+backup+btn('verifySave','重新核对','check','vermilion'));
      } else {
        const quota=error.name==='QuotaExceededError';
        preserve('未能确认保存',quota?'本机剩余空间不足':'本次尚未确认入库',
          '当前编辑仍在，建议先导出备份。排除问题后可重试。',
          back+backup+btn(copy?'saveCopy':'save','重试保存','save','vermilion'),quota?'':locale.validation(error.message||'本地库暂时不可用。'));
      }
      return;
    }
    const known = ['import','open','export'].includes(kind);
    const title = kind==='import' ? '未能导入' : kind==='open' ? '未能打开' : kind==='export' ? '未能导出' : '操作未完成';
    const retry = kind==='import' ? btn('import','重新选文件','into','vermilion') :
      kind==='open' ? btn('switch','返回选卷','book','vermilion') :
      kind==='export' ? btn('export','重新导出','out','vermilion') : '';
    const next=kind==='import'?'确认选中的是完整的剧本文件，再重新选择。':
      kind==='open'?'可返回卷库，重新选择案卷。':
      kind==='export'?'请先核对本卷，再重试下载。':'请核对当前卷。可先导出备份。';
    preserve(title,known?'当前编辑仍保留':'本次操作没有正常完成',next,back+retry,locale.validation(error.message||String(error)));
  }
  async function run(label, action, options = {}) {
    if (busy) return;
    busy = label; sheet.setAttribute('aria-busy','true'); indicate(auto);
    const veil = document.createElement('div'), previous=root.activeElement;
    veil.className = 'busy'; veil.setAttribute('role','status');
    const message=document.createElement('span'); message.textContent=label; veil.append(message);
    const controller=options.cancel && typeof AbortController==='function' ? new AbortController() : null;
    if (activeModel || controller) {
      veil.insertAdjacentHTML('beforeend',activeModel ? btn('stopModel','停止拟文','close','outline') :
        btn('stopIo',options.cancel,'close','outline'));
      if (modal.open) modal.scrollTop=0;
    }
    // 等待国师时只替换交办栏，不用全屏遮罩挡住作者正在核对的正文。
    const inline=!!activeModel && !modal.open && $('#gsRun');
    const lock=inline?['#bar','#chapters','#catalog','#work','#mobile','.deskHead','.gsTarget','.gsAdvanced',
      '.gsSaved','.gsExamples','#instructions'].map($).filter(el=>el&&!el.inert):[];
    if (inline) {
      lock.forEach(el=>el.inert=true);
      veil.className='gsBusy';
      inline.replaceChildren(veil);
      veil.scrollIntoView({block:'nearest'});
    } else (modal.open ? modal : sheet).append(veil);
    const stop=veil.querySelector('button'), model=activeModel;
    const progress=(text,locked=false)=>{
      if (controller ? activeIo?.controller!==controller : !model || activeModel!==model) return;
      busy=text;message.textContent=text;indicate(auto);
      if (controller) activeIo.locked=locked;
      if (stop) stop.disabled=locked;
    };
    if (controller) activeIo={controller,progress,locked:false};
    if (controller || activeModel) stop?.focus({preventScroll:true});
    try {
      await new Promise(next => requestAnimationFrame(() => requestAnimationFrame(next)));
      if (controller?.signal.aborted) throw Object.assign(Error('已取消。'),{code:'project-cancelled'});
      return await action({signal:controller?.signal,onProgress:progress});
    } catch (err) {
      operationError(err,options.kind,options.copy);
    } finally {
      // 入库进入不可撤销阶段后，浏览器会让已禁用的停止按钮失焦。
      // 只把同一页、同一控件的保存焦点还回去，不抢弹窗、国师或另一卷的焦点。
      const releasedSave=options.kind==='save' && stop?.disabled && !root.activeElement &&
        document.activeElement===document.body && previous?.matches?.('#work .r10Text, #bar [data-act="save"]');
      const focusBack=(root.activeElement===stop || releasedSave) && previous?.isConnected;
      lock.forEach(el=>el.inert=false);
      if (inline && inline.isConnected) updateTaskBar(true);
      busy = ''; activeIo=null; veil.remove(); sheet.removeAttribute('aria-busy'); indicate(auto);
      if (focusBack && !modal.open) previous.focus({preventScroll:true});
    }
  }
  function newCopy() {
    shelfDraftBack=shelfView();
    const base=docketTitle(), names=new Set(state.projectLibrary.map(x=>shelfFold(x.name)));
    const suggest = i => {
      const suffix=' · 副本'+(i>1?' '+i:'');
      return base.slice(0,120-suffix.length)+suffix;
    };
    let n=1;
    while(names.has(shelfFold(suggest(n))))n++;
    dialog('另存为新案卷','<div class="supportLead"><small class="supportKicker">工坊 · 另立存卷</small>'+
      '<h3>从「'+E(base)+'」另存一份</h3><p>保存为另一份本机案卷，不覆盖原案卷，也不改变剧本本身的名称或编号。</p></div>'+
      '<div class="supportBlock"><label class="field">新案卷名<input autofocus id="copyName" maxlength="120" aria-describedby="copyTargetNote" value="'+
      E(suggest(n))+'"></label><p id="copyTargetNote" role="status"></p></div>'+
      '<div class="actions">'+btn('close',shelfDraftBack?'返回案卷库':'取消','','inkBtn')+
      btn('confirmCopy','另存一份','save','vermilion')+'</div>','supportTransfer docketCopyDesk');
    updateCopyTarget();
    $('#copyName')?.select?.();
  }
  function updateCopyTarget() {
    const name=shelfFold($('#copyName')?.value.trim());
    const matches=name ? state.projectLibrary.filter(row=>shelfFold(row.name)===name).length : 0;
    $('#copyTargetNote').textContent=matches?
      '库中已有 '+matches+' 份同名案卷。继续将另建独立编号，不会覆盖；改个名字更容易找到。':
      '只保存在本机案卷库。要交给别人或让剧本在游戏里独立并存，请另导出 JSON，并选择游戏副本。';
  }
  // 从国师原处保存也要重读实时正文。之前完整稿校验通过，不能替后续选择或手动变更背书。
  // 只复核，不写提案。普通存卷仍可保留未完成的创作，不能把保存草稿称为开局验收成功。
  function saveReviewed() {
    if (!agentDesk.canSave()) return agentDesk.note('有未处理的委托或已换卷，未保存。');
    const draft=sc(),lease=adapter.captureLease();
    const report=window.TM.AuthoringAgent?.preflight?.(draft);
    const roster=report?.results?.['roster-refs'];
    if (!roster || !Array.isArray(report?.blockers)) return agentDesk.note('未能复核关联，尚未保存。可先从顶部保存草稿。','check');
    if (!roster.ok) return agentDesk.note('尚未保存。'+(roster.violations?.[0]||'名册存在关联冲突。')+'可从顶部单独存草稿。','auditRefs');
    const errors=app.validateScenario().filter(issue=>issue.level==='error');
    const incomplete=errors.length || report.blockers.length;
    scrollDoc.requireCurrent(lease);
    return save(false,()=>{
      if (incomplete) agentDesk.note('草稿已保存 · 名册已复核，仍有开局必填项待补。','check');
      else agentDesk.note('已保存到案卷库 · 名册关联已复核。');
    });
  }
  async function save(copy, next, verify = false) {
    if (docketClosed()) return;
    const existing = currentDocket();
    if (!copy && !next && !verify && !saveProblem && !state.dirty && state.currentProjectId && state.workbenchRoot?.revision) {
      close();
      toast('已是入库版本 · 修订 '+state.workbenchRoot.revision,'');
      return;
    }
    const title = copy ? $('#copyName')?.value.trim() :
      existing?.name && existing.name!==existing.scenarioName ? existing.name : titleOf(sc());
    if (copy && !title) return toast('请填写案卷名。','error');
    const position={m,...captureView()};
    await run(verify?'正在核对上次保存…':'正在整理案卷…',async io => {
      const lease = adapter.captureLease();
      const snap = await (verify ? app.verifyLastScrollSave() : app.saveProjectSnapshot(title,{...io,newCopy:copy,scrollReceipt:true}));
      if (!snap || state.currentProjectId !== snap.id)
        throw Error('保存期间案卷已变化，请核对后重试。');
      if (!snap.workbenchRoot && window.TM.ProjectAssets) throw Error('没有收到案卷保存回执。');
      close(); saveProblem=false;
      if (!adapter.isLeaseCurrent(lease,true)) {
        refresh();setPosition(position.m,position.r,position.t,position.section);query=position.query;render(position);
      } else syncSummary();
      if (auto.mode==='separate') toast(auto.message || '已入库，请从选卷打开本卷。','warn');
      else if (auto.mode==='error') toast('已入库，但上次打开记录未写入。请从选卷打开本卷。','warn');
      else if (sideDraft()) toast('已保存已确认的正文。案侧未处理内容不在本次存卷中。');
      else toast('已入库 · 修订 '+snap.workbenchRoot.revision+' · '+snap.name);
      return true;
    }, {kind:verify?'verify':'save',copy,cancel:verify?'':'停止保存'}).then(ok => { if (ok && next) return next(); });
  }
  function returnDocket() {
    close();$('#work').focus({preventScroll:true});
  }
  function load(action, target, kind='开卷') {
    shut();
    return run('正在'+kind+' · '+target+'…', async io => {
      const result = await action(io);
      if (result === null) throw Error('没有找到此卷，请重新打开案卷库。');
      close();refresh();
      const start=kind==='新建' && $('#work .r10Text');
      (start || $('#work')).focus({preventScroll:true});
      toast(kind==='导入'?'已导入为独立草稿，尚未入库。':kind==='新建'?'已创建草稿，尚未入库。':
        '已打开「'+docketTitle()+'」 · '+origin()+'。');
    },{kind:'open',cancel:kind==='新建'?'取消创建':kind==='导入'?'取消导入':'取消打开'});
  }
  function returnCover() {
    return replace(()=>run('正在合卷…',async ()=>{
      close();shut();await app.closeScrollDocument();
      refresh();$('#r14DocketCover [data-act="switch"]')?.focus({preventScroll:true});
      if (auto.mode==='error') toast('本页已合卷，但未记住此状态；重开浏览器可能恢复上次案卷。','warn');
    }),docketTitle(),'合卷');
  }
  // 只读现有模板。预览时不构造草稿、不生成编号，也不触碰上一份案卷或国师上下文。
  function starterChoice() {
    const id=$('#starter')?.value;
    return app.starterTemplates.find(item=>item.id===id);
  }
  function starterYear() {
    const raw=$('#newYear').value.trim().replace(/[０-９]/g,c=>String(c.charCodeAt(0)-0xff10)).replace(/^[−－]/,'-');
    if (!raw) return undefined;
    return /^-?\d+$/.test(raw) && Math.abs(Number(raw))<=9999 ? Number(raw) : null;
  }
  function starterCaption(template=starterChoice()) {
    if (!template) return;
    const title=$('#starterTitle'), period=$('#starterPeriod');
    const dynasty=$('#newDyn').value.trim() || template.dynasty;
    const entered=starterYear(), year=entered===undefined ? template.startYear||1 : entered;
    const date=year===null?'年份待核对':yearLabel(year,true);
    title.textContent=$('#newName').value.trim() || (template.id==='blank'?'空白剧本':template.title);
    title.title=title.textContent;
    period.textContent=[dynasty,date].filter(Boolean).join(' · ');
    period.title=period.textContent;
  }
  function starterNote() {
    const template=starterChoice();
    if (!template) return;
    const leaf=$('#starterPreview'), note=$('#starterNote');
    if (leaf.dataset.template===template.id) return;
    leaf.dataset.template=template.id;
    $('#newDyn').placeholder=template.dynasty || '可稍后填写';
    $('#newYear').placeholder='默认 '+(template.startYear||1)+' 年';
    starterCaption(template);
    if (template.id==='blank') {
      note.innerHTML='<h4>从一张白纸起笔</h4><p>人物、势力与开场都由你来定。可以先写一段概述，再逐步补齐。</p>'+
        '<dl><dt>名册</dt><dd>势力与人物可随写作补录。旧式开局配置等试跑前再核对。</dd>'+
        '<dt>舆图</dt><dd>绘制地块，指定各地归属。</dd>'+
        '<dt>国师</dt><dd>点「请国师看本篇」拟好委托，确认后再发送。</dd></dl>';
      return;
    }
    const shape=window.TM?.ScrollAtlasShape;
    const rows=[['characters','人物'],['factions','势力'],['events','事件'],['regions','地块']];
    const inventory=rows.map(([key,label])=>{
      const items=template[key]||[];
      const undrawn=key==='regions'&&shape && items.some(item=>!shape.polygons(item).length);
      return '<dt>'+label+' <span>'+items.length+'</span></dt><dd>'+
        E(items.map(item=>item.name).filter(Boolean).join('、') || '未预设')+
        (undrawn?'<small>边界待绘</small>':'')+'</dd>';
    }).join('');
    note.innerHTML='<h4>开场叙事</h4><p>'+E(template.opening)+'</p><dl>'+inventory+'</dl>';
  }
  function newBook() {
    shelfDraftBack=shelfView();
    const templates=app.starterTemplates;
    const choices=templates.map(item=>{
      const title=item.id==='blank'?'空白剧本':item.title;
      const role=[item.playerCharacter,item.playerFaction].filter(Boolean).join(' · ');
      return '<option value="'+E(item.id)+'"'+(item.id==='blank'?' selected':'')+'>'+E(title)+'　　'+E(role||'可先写概述')+'</option>';
    }).join('');
    dialog('新建剧本','<div class="docketNewForm"><div class="starterFields">'+
      '<label class="field">剧本名<input id="newName" aria-describedby="draftCreateFoot" autofocus maxlength="100" required placeholder="输入剧本名"></label>'+
      '<label class="field">选择底稿<select id="starter" size="'+Math.max(2,Math.min(5,templates.length))+'" aria-describedby="starterNote">'+
      choices+'</select></label>'+
      '<div class="newPeriod"><label class="field">朝代（选填）<input id="newDyn" maxlength="24"></label>'+
      '<label class="field">开局年份（选填）<input id="newYear" type="text" maxlength="12" aria-describedby="yearHint yearIssue"></label></div>'+
      '<small id="yearHint">公元前用负数，例如 −221。</small>'+
      '<div id="yearIssue" hidden role="alert">请填写 −9999 至 9999 的整数。</div></div>'+
      '<section id="starterPreview" aria-label="新卷预览"><header><small>开卷预览</small>'+
      '<h3 id="starterTitle"></h3><span id="starterPeriod"></span></header>'+
      '<div id="starterNote" aria-live="polite" aria-atomic="true"></div></section></div>'+
      '<div class="actions docketNewFoot"><p id="draftCreateFoot">创建的是独立草稿。点「保存」后，才会存入本机案卷库。</p>'+
      btn('close',shelfDraftBack?'返回案卷库':'取消','','inkBtn')+btn('create','创建草稿','plus','vermilion')+
      '</div>','newDialog supportTransfer docketNewDesk');
    starterNote();
  }
  function createBook() {
    const name = $('#newName').value.trim(), dynasty = $('#newDyn').value.trim();
    if (!name) { $('#newName').focus();return toast('请填写剧本名。','error'); }
    const template=starterChoice()?.id;
    if (!template) { $('#starter').focus();return toast('请选择一份底稿。','error'); }
    const year=$('#newYear'), entered=starterYear();
    if (entered===null) {
      $('#yearIssue').hidden=false;year.setAttribute('aria-invalid','true');year.focus();return;
    }
    $('#yearIssue').hidden=true;year.removeAttribute('aria-invalid');
    replace(() => load(() => {
      const copy = app.buildStarterScenario(template);
      // 只处理尚未打开的空白副本。写作提示属于输入框，不是正文、字数或国师材料。
      // 重开、导入、官方卷和有内容的模板绝不按文字匹配清理。
      if (template==='blank') {
        copy.overview=copy.background=copy.opening=copy.openingText='';
      }
      copy.name = name;
      if (dynasty) copy.dynasty = dynasty;
      // 仅在新建且作者明确填写时同步两个年份；旧卷、导入卷以及模板留空时绝不改写。
      if (entered!==undefined) {
        copy.startYear=entered;
        if (copy.gameSettings && typeof copy.gameSettings!=='object' || Array.isArray(copy.gameSettings))
          throw Error('此模板的历法格式不同，请在专业表单核对年份。');
        (copy.gameSettings ||= {}).startYear=entered;
      }
      app.openScrollDocument(copy,{kind:'new',label:name});
    },name,'新建'),name,'新建','独立新草稿');
  }
  let goalConsent=null;
  function goalDialog(){
    const api=window.TM_AuthoringAgentUI, ui=api?._ui;
    if(ui?._goal){adviserPage='full';openDesk('review');return;}
    if(!api?.beginGoal||!window.TM.ScrollGoal)return toast('目标组件尚未就绪。','warn');
    if(agentDesk.busy()||agentDesk.pending()||pending||ui?.draft||ui?._workbenchTask||ui?.els?.req?.value.trim())
      return toast('请先完成或放弃现有委托、草稿和待发送内容。','warn');
    if(api.permMode()!=='review'||ui.planMode||ui.autonomy==='auto')
      return toast('目标采用共审。请先切换为共审，未自动更改权限。','warn');
    const endpoint=modelConnection()?.endpoint;
    goalConsent={endpoint,lease:adapter.captureLease()};
    dialog('国师 · 设立目标',window.TM.ScrollGoal.form({E,btn,demo:!!rehearsal,endpoint}),'goalDialog');
    if(rehearsal){
      const sync=()=>{try{$('.goalRequest').textContent=window.TM.ScrollGoal.read(modal,true,sc()).request;}catch(err){$('.goalRequest').textContent=err.message;}};
      for(const input of $$('.goalFields input'))input.addEventListener('input',sync);
      sync();
    }
  }
  function startGoal(){
    const consent=goalConsent;
    if(!modal.open||!consent||!adapter.isLeaseCurrent(consent.lease,true)||!modal.classList.contains('goalDialog'))return;
    let spec;
    try{spec=window.TM.ScrollGoal.read(modal,!!rehearsal,sc());}catch(e){$('#modal .message').textContent=e.message;return;}
    const endpoint=consent.endpoint,sameEndpoint=()=>{
      if(offline)return !!rehearsal;
      const check=modelConnection()?.endpoint;
      return !!check&&check.address===endpoint?.address&&check.model===endpoint?.model;
    };
    if(!sameEndpoint()){$('#modal .message').textContent='模型连接已变，请重新核对。';return;}
    const api=window.TM_AuthoringAgentUI;
    if(!rehearsal&&!agentDesk.fresh()){$('#modal .message').textContent='请在国师中另开空白共审会话，未发送。';return;}
    goalConsent=null;close();shut();
    function begin(){
      adviserPage='full';openDesk('review');
      if(rehearsal&&!api._ui.running&&!api._ui.draft&&!api._ui._sessionSwitch)api.newConversation();
      $('#toast').classList.remove('show');
      if(!agentDesk.mounted()||!agentDesk.fresh()||!api.beginGoal(spec,sameEndpoint))return toast('请核对会话和共审权限。计划尚未发出。','warn');
    }
    if(!rehearsal)return begin();
    return replace(async()=>{
      let created;
      await load(()=>{
        const copy=app.buildStarterScenario('blank');
        copy.name=spec.realm+'初立';copy.dynasty=spec.realm.replace(/国$/,'')||spec.realm;
        app.openScrollDocument(copy,{kind:'new',label:copy.name});
        created=adapter.captureLease();
      });
      if(!active||!created||!adapter.isLeaseCurrent(created,true)||!canRehearse())return;
      begin();
    });
  }
  function startTrial() {
    if (!rehearsal || agentDesk.pending() || pending || m!==0) return;
    if (canRehearse()) return go('rehearse');
    // 离线包的试玩入口。不在官方原卷、导入卷或用户旧稿里植入演示数据；换卷仍走原保存确认。
    return replace(async()=>{
      let created;
      await load(()=>{
        const copy=app.buildStarterScenario('blank');
        copy.name='青州初定';copy.dynasty='齐';
        app.openScrollDocument(copy,{kind:'new',label:copy.name});
        created=adapter.captureLease();
      });
      if (!active || !created || !adapter.isLeaseCurrent(created,true) || !canRehearse()) return;
      openDesk('review');go('rehearse');
    });
  }
  function newRelation() {
    const path=listPath();
    if (!relational(path)) return;
    const seed=relationSeed(path);
    if(seed.count<2){
      if($('#work .relationLeaf'))return $('#work [data-act="relationSeed"]')?.focus();
      return dialog('还需要关系双方','<p>请先在'+seed.book+'中录入两个不同的条目。</p>'+
        '<div class="actions">'+btn('close','返回','','inkBtn')+btn('register:'+seed.chapter,'前往'+seed.book,'right','vermilion')+'</div>');
    }
    const draft=links.relationDraft(sc(),path,app.buildEntityTemplate(path));
    relation={draft,path,lease:adapter.captureLease(),type:''};
    relationForm();
  }
  function relationForm() {
    const {draft,path,type}=relation;
    const end = (key,label) => {
      const link=draft.describe(key), row=links.lookup(link).row;
      return '<div class="field"><span>'+label+'</span>'+
        btn('endpoint:'+key,'<span>'+E(row ? row.title : '选择'+link.label)+'</span>'+icon('down'),'','linkPick')+'</div>';
    };
    const hint=draft.describe('from');
    dialog('新增'+(path==='relations'?'人物关系':'势力关系'),end('from','关系起点')+end('to','关系对象')+
      '<label class="field">关系性质<input id="relationKind" maxlength="90" value="'+E(type)+'" placeholder="填写原卷使用的称谓或类别"></label>'+
      '<p class="note">选择两个不同的条目。'+(hint.ids.length?'名称与编号一并保存。':hint.storedId?'按编号保存。':'沿用名称保存。')+
      '确认前不写入案卷。</p><div class="actions">'+btn('close','取消','','inkBtn')+
      btn('addRelation','加入本卷','plus','vermilion')+'</div>');
  }
  function chooseEndpoint(end) {
    if (!relation || !['from','to'].includes(end)) return;
    scrollDoc.requireCurrent(relation.lease);
    relation.type=$('#relationKind').value;
    relation.end=end;
    const draft=relation.draft;
    picker.open(draft.describe(end),end==='from'?'关系起点':'关系对象',row=>{
      scrollDoc.requireCurrent(relation.lease);
      draft.set(end,row);picker.clear();relationForm();
    });
  }
  function addRelation() {
    if (!relation) return;
    scrollDoc.requireCurrent(relation.lease);
    const item=relation.draft.finish(), kind=$('#relationKind').value.trim();
    if (!kind) throw Error('请填写关系性质。');
    item.type=kind;
    commit(prepare(relation.path,item,true),'新增'+bucketName());
    trackRecord(relation.path,r,records().length-1);
    if(registerView())folioPerson='detail';
    close();shut();setPosition(m,records().length-1,0,section);render();
    toast('已加入关系，可继续填写缘由与关系值。');
  }
  function beginRelationSeed() {
    const seed=relationSeed();
    if(!seed||seed.count>=2||!$('#work .relationLeaf')||modal.open)return;
    return beginItem(seed.target,null,seed.path);
  }
  function beginItem(path,related,seedFrom=null) {
    const destination=registry.sectionAt(sc(),path);
    if (!destination || !fields.canPatch(destination.root)) return classic(path);
    const label=destination.m===4 && destination.section?'辖区名':
      destination.section && [1,2].includes(destination.m)?destination.label+'名':dict[destination.m][4];
    const defaults=related?{[related.key]:related.row}:{};
    adding={lease:adapter.captureLease(),path,related,destination,seedFrom};
    dialog('新增'+enroll.caption(path),(seedFrom?'<p class="enrollOrigin">加入名册后留在关系页，不会自动建立关系。</p>':
        related?'<p id="enrollOrigin" class="enrollOrigin"></p>':'')+
      '<label class="field">'+E(label)+'<input autofocus id="itemName" maxlength="90" required></label>'+
      '<div id="duplicateItem" role="status"></div>'+enroll.begin(path,null,defaults)+
      '<div class="actions">'+btn('close','取消','','inkBtn')+btn('createItem','加入本卷','plus','vermilion')+'</div>','enrollDialog');
    if (related) {
      const values=enroll.prefill();
      $('#enrollOrigin').textContent=values.length?'已带入'+values.join('、')+'，可改选。':'未能唯一匹配原条目，请核对后选择。';
    }
  }
  function beginRelated(i) {
    const option=relatedChoices()[i];
    if (!option) throw Error('原条目已变化，请重新打开。');
    const [path,key]=option;
    const view={doc,m,label:fullName(),chapter:group()[0].slice(0,2),id:entry().id,
      sourcePath:listPath(),...captureView(),path:base()+'.name',action:null};
    beginItem(path,{key,row:entry(),view});
  }
  function createItem(duplicate=false) {
    if (!adding) return;
    scrollDoc.requireCurrent(adding.lease);
    const name = $('#itemName').value.trim();
    if (!name) { $('#itemName').focus(); return toast('请填写名称。','error'); }
    const {path,related,destination,seedFrom}=adding;
    const seed=seedFrom&&relationSeed();
    if (seedFrom ? seed?.path!==seedFrom||seed.target!==path||seed.count>=2 :
        related ? entry()!==related.row || listPath()!==related.view.sourcePath : path!==listPath())
      throw Error('条目位置已改变，请重新打开。');
    if (!path || !fields.canPatch(path.split('.')[0])) return classic();
    const rows=val(path);
    if (Array.isArray(rows) && rows.some(x=>x?.name===name) && (!duplicate || adding.duplicate!==name)) {
      adding.duplicate=name;
      $('#duplicateItem').innerHTML='<p class="issue">已有同名条目。只存名称的关联将无法唯一匹配，建议补充区别。</p>'+
        btn('createDuplicate','仍以同名加入','','inkBtn');
      $('#itemName').focus();return;
    }
    const entity=registry.draft(sc(),path,name);
    const extras=enroll.finish(path,entity);
    scrollDoc.requireCurrent(adding.lease);
    const createdRows=extras.filter(e=>e.path), registered=extras.find(e=>e.kind==='affiliation');
    const detail=(createdRows.length?' · 补录'+createdRows.map(e=>e.item.name).join('、'):'')+
      (registered?' · 登记'+registered.person.name+'的归属':'');
    commit(prepare(path,entity,true),'新增'+name+detail,false,extras);
    if (createdRows.length && state.undoStack[0]) additions.set(state.undoStack[0],createdRows.map(e=>e.path));
    const created=val(path).length-1;
    trackRecord(path,related||seedFrom?Math.max(0,created-1):r,created);
    if(seedFrom){
      close();render(captureView());
      $('#work .relationLeaf .actions .vermilion')?.focus({preventScroll:true});
      return toast('已录入「'+name+'」。尚未建立关系。');
    }
    if (related) {
      trail.push(related.view);
      if (trail.length>8) trail.shift();
      positions.set(m,related.view);deskTab='record';
    }
    if(dict[destination.m]?.[3])folioPerson='detail';
    close();shut();setPosition(destination.m,created,0,destination.section);studioBookLocate(base()+'.name');render();
    const kind = {factions:['leader','首领'],parties:['leader','领袖'],'military.initialTroops':['commander','统帅']}[path];
    const chosen=kind && links.lookup(links.create(sc()).describe(base()+'.'+kind[0])).row;
    const target=kind && !chosen && nodeFor(base()+'.'+kind[0]);
    if (chosen) {
      toast('已加入「'+name+'」 · '+kind[1]+' '+chosen.title+(extras.length?'，可一并撤销。':'。'));
    } else if (target) {
      target.focus();target.scrollIntoView({block:'nearest'});
      toast('已加入「'+name+'」，可从人物簿选择'+kind[1]+'。');
    } else { nodeFor(base()+'.name')?.focus(); toast('已加入「'+name+'」，可继续补充资料。'); }
  }
  async function importFile(file) {
    const request=uploadLease;
    uploadLease=null;
    if (!file || !request) return;
    await run('正在读取并核对文件…', io => scrollDoc.readFile(file,request.lease,io),{kind:'import',cancel:'取消读取'})
      .then(open => {
        if (!open) return;
        const {title,characters,factions}=open.summary;
        const size=file.size>=1048576?(file.size/1048576).toFixed(1)+' MiB':Math.max(1,Math.ceil(file.size/1024))+' KiB';
        const current=docketClosed()?'当前没有打开的案卷。':
          '当前仍是「'+docketTitle()+'」'+(hasDraft()?'，有未入库正文或案侧内容，继续时会再让你决定如何处理。':'，确认前不会换卷。');
        dialog('核对导入','<div class="supportLead"><small class="supportKicker">只读预览 · JSON 已通过格式核对</small>'+
          '<h3>'+E(title)+'</h3><p>文件：'+E(file.name)+' · '+size+' · '+labelCount(characters,'人物')+' · '+labelCount(factions,'势力')+'</p></div>'+
          '<div class="supportBlock"><h3><i>入</i> 确认后打开独立草稿</h3>'+
          '<p>'+E(current)+'</p><p>尚未导入，也不会覆盖官方原卷或已有存卷。此检查只验证文件格式；开局校验请在编辑台另做。</p></div>'+
          '<div class="actions">'+btn('close',request.from?'取消 · 返回案卷库':'取消 · 返回编辑','','inkBtn')+
          btn('acceptImport','打开导入草稿','into','vermilion')+'</div>','supportTransfer docketImport');
        importTicket={open,title,from:request.from};
      });
  }
  const isBuiltIn=()=>!!window.TM.ScrollSources?.builtInId?.(sc().id);
  function exportPage(asCopy=isBuiltIn(),{repaired='',focus=''}={}) {
    formatTicket=null;
    exportViewLease=adapter.captureLease();
    const report=app.validateImportedScenario(sc(),{locate:true});
    const formats=window.TM.ScrollCheck.formatIssues(report);
    const large = !!(sc().mapData || recordsOf('map.regions') >= 100);
    const item=currentDocket(), revision=docketRevision(item);
    const bodySource=state.dirty || titledDraft() ? '包含当前未入库的正文' :
      revision ? '来自当前案卷的修订 '+revision : '来自当前打开的草稿';
    const prepare = report.ok && large && window.TM.fileExport?.saveJsonParts && !window.TM.fileExport.isNative();
    const stored=!!revision&&!state.dirty&&!titledDraft();
    const title=asCopy?'改编副本（新编号）':'剧本备份（保留编号）';
    dialog('导出剧本 JSON','<div class="r18ExportHead"><small>当前正文 · 文件导出</small><h3>'+E(titleOf(sc()))+'</h3>'+
      '<p>输出完整剧本，不带未采纳的拟稿、未发送的要求或案卷编辑历史。</p></div>'+
      '<dl class="r18ExportFacts"><div><dt>本次产物</dt><dd>'+title+'</dd></div><div><dt>正文状态</dt><dd>'+E(bodySource)+'</dd></div>'+
      '<div data-r18-valid="'+(report.ok?'yes':'no')+'"><dt>文件格式</dt><dd>'+(report.ok?'已通过格式核对':'有 '+report.errors.length+' 项格式问题')+'</dd></div></dl>'+
      '<div class="r18ExportCommand"><label for="exportVersion">导出用途</label><select id="exportVersion"><option value="copy"'+
      (asCopy?' selected':'')+'>另存为改编副本</option><option value="original"'+(!asCopy?' selected':'')+'>保留原编号备份</option></select>'+
      '<p>'+(asCopy?'文件用新剧本编号，可与原剧本并存；导出不会替换案卷或启动游戏。':
        '文件保留原编号。若要与原剧本并存，请另存为改编副本。')+'</p>'+
      (!stored?'<p class="r18Unstored">下载不等于保存到案卷库。'+(state.dirty?'当前正文修改会进入文件。':'当前没有已核实的存卷修订。')+'</p>':'')+
      '<p>格式通过不代表可正式开局。</p>'+
      (prepare?'<p id="exportProgress" class="r18ExportProgress" role="status">大卷仅在点击「准备下载」后整理文件。</p>':'')+'</div>'+
      (asCopy&&report.ok?checkView.copyOpening(sc()):'')+
      (repaired?'<p class="r22ExportReceipt" role="status">已修正「'+E(repaired)+'」。未保存到案卷库，可在编辑台撤销。</p>':'')+
      (formats.length?'<section class="r22ExportBlocked" aria-labelledby="exportBlockTitle"><h3 id="exportBlockTitle" tabindex="-1">需修正 '+formats.length+' 项才可下载</h3>'+
      '<p>可直接处理下列栏目；切换导出用途不能跳过格式问题。</p><ul>'+
      formats.map(row=>'<li>'+ (row.repair ?
        btn('exportFormat:'+row.field,'<span><b>'+E(row.label)+'</b><small>'+E(row.place)+' · 应为'+E(row.expected)+'</small></span><strong>恢复格式'+icon('right')+'</strong>','','checkRow r22FormatRow r22ExportRepair'):
        '<div class="checkRow r22FormatRow"><span><b>'+E(row.label)+'</b><small>'+E(row.place)+'</small></span></div>')+'</li>').join('')+'</ul></section>':'')+
      (report.warnings.length?'<details class="r18ExportMore"><summary>查看 '+report.warnings.length+' 条格式提示</summary>'+
      report.warnings.map(text=>'<p class="issue">'+E(locale.validation(text))+'</p>').join('')+'</details>':'')+
      '<details class="r18ExportMore"><summary>文件详情与备份方式</summary>'+
      (sc().id!=null?'<p>当前编号：<code>'+E(sc().id)+'</code></p>':'')+
      (docketTitle()!==titleOf(sc())?'<p>案卷名「'+E(docketTitle())+'」不改变文件内的剧本名。</p>':'')+
      (large&&canArchive()?'<p>如需只备份已保存的修订，可使用 '+btn('archive','轻量备份','out','archiveLink')+'。</p>':'')+
      (!large&&!asCopy?'<p>'+btn('raw','查看原文','scroll','inkBtn')+'</p>':'')+'</details>'+
      '<div class="actions">'+btn('checkFromExport',report.ok?'检查剧本':'去校验并修正','inspect','inkBtn')+
      (!stored?btn('saveFromExport','保存到案卷库','save','inkBtn'):'')+
      btn(prepare?'prepareExport':'download',prepare?'准备下载':'下载 JSON','out','vermilion',report.ok?'':'disabled')+'</div>','supportTransfer supportExport r18Export');
    const selector=$('#exportVersion');
    selector.addEventListener('change',()=>{exportPage(selector.value==='copy');$('#exportVersion')?.focus({preventScroll:true});});
    if (focus||repaired) {
      const actions=Array.from(modal.querySelectorAll('.r22ExportRepair'));
      (actions.find(b=>focus&&b.dataset.act==='exportFormat:'+focus)||actions[0]||$('#exportBlockTitle')||
        modal.querySelector('[data-act="prepareExport"],[data-act="download"]'))?.focus();
    }
  }
  function prepareExport(){
    const progress=$('#exportProgress'),button=$('#modal [data-act="prepareExport"]');
    if(!progress||!button||exportTask||!app.validateImportedScenario(sc()).ok)return;
    const asCopy=$('#exportVersion')?.value==='copy';
    const task=exportTask={asCopy};
    button.disabled=true;
    progress.textContent='正在整理当前正文；关闭可以停止。';
    const size = n => (n / 1048576).toFixed(1) + ' MiB';
    const guard = () => { if (task !== exportTask) throw Error('已取消准备。'); };
    requestAnimationFrame(() => requestAnimationFrame(async () => {
      if (task !== exportTask) return;
      try {
        task.ready = await scrollDoc.prepareDownload(guard, n => {
          if (task === exportTask) progress.textContent = '已整理 ' + size(n) + '，关闭即可停止。';
        },asCopy);
        guard();
        progress.textContent='JSON 已就绪 · '+size(task.ready.size);
        button.dataset.act='download';
        button.innerHTML=icon('out')+'下载 JSON';
        button.disabled=false;
      } catch (error) {
        if (task === exportTask) operationError(error, 'export');
      }
    }));
  }
  const recordsOf = k => Array.isArray(val(k)) ? val(k).length : 0;
  function download() {
    if (!app.validateImportedScenario(sc()).ok) return exportPage();
    // 保留原生文件对话框及安卓文件选择器所需的用户手势。
    const asCopy=exportTask?exportTask.asCopy:$('#exportVersion')?.value==='copy';
    const name = (asCopy?'改编-':'') + shortName(sc()).slice(0,60).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_') + '.json';
    if (exportTask && !exportTask.ready) return;
    let promise;
    try { promise = exportTask ? exportTask.ready.start(name) : scrollDoc.download(name,asCopy); }
    catch (error) { return operationError(error, 'export'); }
    promise.catch(() => {}); // run 等待绘制忙碌状态，先订阅同步拒绝。
    return run('正在导出…',async () => {
      const result = await promise;
      close();
      if(result.mode!=='canceled')exportIntent=null;
      toast(result.mode === 'canceled' ? '已取消导出。' : result.mode === 'native' ? '已导出：' + (result.fileName || name) : '已请求下载：' + name);
    },{kind:'export'});
  }


  // 回到发起处自动恢复那一格及滚动位置；跨文档和进入专业表单时清空导航，不带出旧卷。
  function inspectBinding(hit,path,references,trigger) {
    const samePage=trigger&&$$('#work [data-act]').find(el=>el.dataset.act===trigger&&el.offsetWidth);
    trail.push({doc, m, references, label:fullName(), chapter:group()[0].slice(0,2), id:entry().id,
      sourcePath:listPath(), ...captureView(), action:samePage?trigger:null, path:samePage?null:path});
    if (trail.length>8) trail.shift();
    locate(hit);
  }
  // Returning to a related record may cross an insert, reordering, or undo.
  // Only a unique original ID can move the saved address; never guess from a name.
  function restoreRelatedOrigin(old) {
    if (!old.sourcePath || old.id==null || old.id==='') return old;
    const rows=val(old.sourcePath);
    if (!Array.isArray(rows)) return null;
    let found=-1;
    for (let i=0;i<rows.length;i++) {
      if (rows[i]?.id!==old.id) continue;
      if (found!==-1) return null;
      found=i;
    }
    if (found===-1) return null;
    if (found===old.r) return old;
    const previous=old.sourcePath+'.'+old.r, target=old.sourcePath+'.'+found;
    const rebase=p=>p===previous||p?.startsWith(previous+'.')?target+p.slice(previous.length):p;
    return {...old,r:found,path:rebase(old.path),
      references:old.references&&!old.references.reverse?
        {...old.references,path:rebase(old.references.path)}:old.references};
  }
  function returnEntry() {
    let old=trail.pop();
    if (!old || old.doc!==doc) return;
    if (old.exportStart) {exportIntent=old.exportStart;render();return finishExportCheck();}
    if (old.startManuscript) {
      const tab=fields.groups(sc(),0,'',0).findIndex(([,rows])=>rows.some(([key])=>key==='overview'));
      if (tab<0) return toast('这卷的概述字段已变化，请从卷目重新打开。','warn');
      close();shut();folioHome=true;setPosition(0,0,tab,0);query=old.query;render(old);
      const editor=nodeFor('overview');
      if(editor?.matches('textarea')) {
        editor.focus({preventScroll:true});
        if(old.caret)editor.setSelectionRange(...old.caret);
      }
      return;
    }
    if (old.check) { render(); return check(old.check.prior||null); }
    if (old.audit) { render(); return showLinkAudit(old.audit); }
    if (old.changes) { render(); return changesPage(old.changes); }
    old=restoreRelatedOrigin(old);
    if (!old) {
      render(); return toast('找不到可唯一核实的原条目，请从目录重新定位。','warn');
    }
    shut();setPosition(old.m,old.r,old.t,old.section);query=old.query;
    render(old);
    if(old.action&&!$$('#work [data-act]').some(el=>el.dataset.act===old.action&&el.offsetWidth))
      editPoint().focus({preventScroll:true});
    nodeFor(old.path)?.scrollIntoView({block:'nearest',inline:'nearest'});
    if (old.references && inRegister()) moreLinks(old.references.reverse,old.references);
  }
  function auditRowKey(row) {
    return JSON.stringify([row.path,row.title,row.kind,row.level,row.messages]);
  }
  function showLinkAudit(previous={}) {
    const report=links.audit(sc());
    const rows=report.issues, conflicts=rows.filter(x=>x.level==='identity').length;
    auditSheet={rows,lease:adapter.captureLease(),limit:60};
    dialog('核对关联','<p class="note">核对 '+report.checked+' 项选择，'+rows.length+
      ' 格待核。'+(report.roster?('其中有 '+report.roster+' 项名册冲突，修正前请用顶部保存草稿。'):'')+
      '旧称、批注或未录人物可原样保留，不会自动改文。'+
      (report.outside ? '未附定义的 '+report.outside+' 项特质不在核对范围。' : '')+'</p>'+
      (rows.length ? '<div class="linkTools"><label class="finder">'+icon('search')+
        '<input type="search" id="auditSearch" autofocus aria-label="查找待核关联" aria-controls="auditResults" placeholder="条目、字段、旧值" value="'+E(previous.query||'')+'"></label>'+
        '<select id="auditLevel" aria-label="按原因筛选"><option value="">全部 · '+rows.length+'</option>'+
        '<option value="identity">重名、编号或缺项 · '+conflicts+'</option>'+
        '<option value="legacy">其他待核 · '+(rows.length-conflicts)+'</option></select></div>'+
        '<div id="auditResults"></div>':'<p>可识别的关联未发现冲突。</p>')+
      '<div class="actions">'+btn('check','回到校验','undo','inkBtn')+btn('close','收起','','inkBtn')+'</div>');
    if (rows.length) {
      $('#auditLevel').value=previous.level||'';
      auditResults(false,previous);
    }
  }
  function auditResults(more=false, previous=null) {
    const audit=auditSheet;
    if (!audit) return;
    const word=$('#auditSearch').value.trim().toLowerCase(), level=$('#auditLevel').value;
    audit.limit=more ? audit.limit+60 : Math.max(60,Math.min(audit.rows.length,previous?.limit||60));
    const matches=audit.rows.map((row,i)=>({row,i})).filter(({row})=>
      (!level || row.level===level) && [dict[row.m][0],row.path,row.label,row.kind,row.title,...row.messages]
        .join(' ').toLowerCase().includes(word));
    const max=audit.limit;
    $('#auditResults').innerHTML='<p class="auditCount" role="status">'+(matches.length ? matches.length+' 格 · 点按处理或定位' : '未查到相符的关联。')+'</p>'+
      matches.slice(0,max).map(({row,i})=>btn('auditHit:'+i,
        '<b>'+E(row.title)+' · '+E(row.label)+'</b><small>'+E(dict[row.m][0])+' · '+E(row.messages.slice(0,2).join('；'))+
        (row.messages.length>2?' 等 '+row.messages.length+' 项':'')+'</small>'+
        (row.chooseMissing?'<strong>从名册改选</strong>':''),'','finderRow')).join('')+
      (matches.length>max?btn('auditMore','继续查看（另 '+(matches.length-max)+' 格）','down','linkMore'):'');
    if (more) $$('#auditResults .finderRow')[max-60]?.focus();
    else if (previous?.rowKey) {
      const resultRows=$$('#auditResults .finderRow');
      const found=matches.map((x,i)=>auditRowKey(x.row)===previous.rowKey?i:-1).filter(i=>i>=0);
      if (found.length===1 && resultRows[found[0]]) {
        resultRows[found[0]].focus({preventScroll:true});
        resultRows[found[0]].scrollIntoView({block:'nearest'});
      } else $('#auditSearch').focus({preventScroll:true});
    }
  }
  function activateAuditRow(row) {
    if (!row) return;
    trail.push({doc,label:'关联核对',audit:{query:$('#auditSearch').value,level:$('#auditLevel').value,limit:auditSheet.limit,rowKey:auditRowKey(row)}});
    if (trail.length>8) trail.shift();
    const control=locate(row);
    if (!row.chooseMissing) return;
    const link=control?.offsetWidth&&links.create(sc()).describe(row.path);
    // Recheck against the current document and the exact visible control.
    // No replacement is written here; the ordinary picker still asks for confirmation.
    if(links.missingReference(link)?.canChoose) picker.open(link,row.label);
  }
  function canPlanCheck() {
    return !offline && !pending && !instructions.size && !drafts.size && !adviserMaterials.length && agentDesk.fresh();
  }
  function requestCheckPlan() {
    if (!checkSheet?.task) return;
    scrollDoc.requireCurrent(checkSheet.lease);
    if (!canPlanCheck()) return toast('请先处理上次委托。未覆盖输入，也未发送。','warn');
    const task=checkSheet.task;
    close();shut();adviserPage='task';adviserScope='agent';openDesk('review');
    const box=$('#instructions');
    if (!box || box.value.trim()) return toast('上次委托仍在，未覆盖。','warn');
    askPlans.add(taskKey());box.value=task;keepTask(task);
    updateTaskBar(true);box.focus({preventScroll:true});
  }
  const canStageCheck=()=>typeof openValidationHandoff==='function';
  function check(prior=null,formatFixed='') {
    formatTicket=null;
    const issues=app.validateScenario(),formats=window.TM.ScrollCheck.formatIssues(app.validateImportedScenario(sc(),{locate:true}));
    const page=checkView.review(sc(),issues,app.buildRuntimeFieldAudit(),startSummary(sc(),true),canPlanCheck(),prior,canStageCheck(),!!exportReturn(),{formats,formatFixed});
    checkSheet={lease:adapter.captureLease(),rows:page.rows,task:page.task,counts:page.counts,cluster:page.cluster,formats,detail:-1};
    dialog('校验剧本',page.html,'checkDialog r18Check');
    if (formats.length) $('#r22BlockedTitle')?.focus({preventScroll:true});
    else if (formatFixed) $('#modal [data-act="checkResumeExport"]')?.focus({preventScroll:true});
    else if (prior) $('#modal [data-act="recheck"]')?.focus({preventScroll:true});
  }
  // 首选同卷的有效原稿，不加载其它案卷。手动恢复只解析一栏，而不是把作者要求当模型输入。
  function openFormatFix(i) {
    const row=checkSheet?.formats[i];
    if (!row?.repair) return;
    return startFormatFix(row,checkSheet.lease);
  }
  function exportFormatFix(field) {
    if(!modal.classList.contains('r18Export')||!exportViewLease)return;
    scrollDoc.requireCurrent(exportViewLease);
    const intent=rememberExport();
    const current=window.TM.ScrollCheck.formatIssues(app.validateImportedScenario(sc(),{locate:true}));
    const row=current.find(entry=>entry.repair&&entry.field===field);
    if(!row)return exportPage(intent.asCopy,{focus:field});
    return startFormatFix(row,exportViewLease,intent);
  }
  function startFormatFix(row,lease,outbox=null) {
    scrollDoc.requireCurrent(lease);
    const from=val(row.field), base=state.original;
    const known=typeof sc().id==='string'&&sc().id&&sc().id===base?.id ? fields.at(base,row.field) : undefined;
    formatTicket={row,from,lease,outbox,known:scrollDoc.validFormatValue(row.field,known)?known:undefined,
      manual:'',kind:row.field==='globalRules'?'text':'json',candidate:undefined};
    renderFormatFix();
  }
  function returnFromFormatFix() {
    const f=formatTicket;
    if(f?.outbox&&f.outbox.document===adapter.captureLease().document)
      return exportPage(f.outbox.asCopy,{focus:f.row.field});
    return check();
  }
  function currentFormatFix() {
    if (!formatTicket || !modal.classList.contains('r22FormatFix')) return null;
    scrollDoc.requireCurrent(formatTicket.lease);
    if (!Object.is(val(formatTicket.row.field),formatTicket.from)) throw Error('这栏原文已变化，请从校验重新打开。');
    return formatTicket;
  }
  function formatSummary(v) {
    if (Array.isArray(v)) {
      const names=v.slice(0,3).map(x=>typeof x==='string'?x:scalar(x?.name??x?.title)).filter(Boolean);
      return '列表 · '+v.length+' 条'+(names.length?' · '+names.map(k=>k.slice(0,42)).join('、'):'');
    }
    if (v && typeof v==='object') {
      const keys=[];
      for(const key in v) if(Object.hasOwn(v,key)) {keys.push(key);if(keys.length===4)break;}
      return keys.length?'分组资料 · '+keys.slice(0,3).map(k=>locale.bucket(k,0)).join('、')+(keys.length>3?'等':''):'空的分组资料';
    }
    if (typeof v==='string') return '文字 · '+(v.slice(0,170)||'空白')+(v.length>170?'…':'');
    if (typeof v==='boolean') return '是非值 · '+(v?'是':'否');
    return typeof v==='number'?'数字 · '+String(v):'空值';
  }
  function renderFormatFix() {
    const f=formatTicket;if(!f)return;
    const {row,from,known}=f, rules=row.field==='globalRules';
    dialog('恢复这一栏的格式','<div class="r22FormatLead"><small>'+E(row.place)+'</small><h3>'+E(row.label)+'</h3>'+
      '<p>应为'+E(row.expected)+'。当前是'+E(formatSummary(from))+'。</p></div>'+
      (known!==undefined?'<div class="r22KnownSource"><div><b>取回本卷原有资料</b><p>'+E(formatSummary(known))+'</p>'+
      '<small>来自本卷打开或上次保存时的版本，只取这一栏。</small></div>'+
      btn('formatUseKnown','预览取回','right','vermilion','autofocus')+'</div>':'<p class="r22FormatNote">本卷没有可取回的有效原稿。请从自己的源文件找出这一栏；这里不会用空列表代替原文。</p>')+
      '<details class="r22ManualFormat"'+(known===undefined||f.manual?' open':'')+'><summary>自行提供这一栏的原稿</summary>'+
      (rules?'<label class="field">原稿形式<select id="formatInputKind"><option value="text">整段规则正文</option>'+
      '<option value="json"'+(f.kind==='json'?' selected':'')+'>规则列表（JSON）</option></select></label>':'')+
      '<label class="field">此栏原稿<textarea id="formatInput" spellcheck="false" rows="6" aria-describedby="formatInputHint">'+E(f.manual)+'</textarea></label>'+
      '<p id="formatInputHint">只粘贴这一栏的内容，不要粘贴整个剧本文件。预览不会写入。</p>'+
      btn('formatUseManual','核对原稿','inspect','inkBtn')+'</details>'+
      '<div class="actions">'+btn('formatReturn',f.outbox?'返回导出':'返回校验','back','inkBtn')+'</div>','r22FormatFix');
  }
  function reviewFormatFix(useKnown) {
    const f=currentFormatFix();if(!f)return;
    const raw=f.manual=$('#formatInput')?.value||'';
    const kind=f.kind=$('#formatInputKind')?.value||'json';
    let replacement=f.known;
    if (!useKnown) {
      if (!raw.trim()) throw Error('请先提供这一栏的原稿，原文未改。');
      if (raw.length>2*1024*1024) throw Error('这段原稿太长，请只复制这一栏；原文未改。');
      if (kind==='text' && f.row.field==='globalRules') replacement=raw;
      else try { replacement=JSON.parse(raw); } catch (_) { throw Error('没有读到完整的 JSON 列表或档案；请核对括号和引号。原文未改。'); }
      if (replacement && typeof replacement==='object' && !Array.isArray(replacement) &&
          Object.hasOwn(replacement,'id') && Object.hasOwn(replacement,'name') &&
          (Object.hasOwn(replacement,'characters') || Object.hasOwn(replacement,'factions')))
        throw Error('这看起来是整个剧本。请只粘贴要修正的这一栏；原文未改。');
    }
    if (!scrollDoc.validFormatValue(f.row.field,replacement)) throw Error('这一栏应为'+f.row.expected+'，原文未改。');
    window.TM.StartCompiler.assertData(replacement);
    f.candidate=replacement;
    dialog('核对格式修复','<div class="r22FormatLead"><small>'+E(f.row.place)+'</small><h3>'+E(f.row.label)+'</h3>'+
      '<p>来源：'+(useKnown?'本卷原有资料':'你提供的原稿')+'。这一步尚未写入。</p></div>'+
      '<div class="r22FormatCompare"><section><small>当前内容</small><p>'+E(formatSummary(f.from))+'</p></section>'+
      '<section><small>修复后</small><p>'+E(formatSummary(replacement))+'</p></section></div>'+
      '<p class="r22FormatNote">仅替换这一栏，不自动改动关联栏目或保存到案卷库。格式通过不等于实际开局通过。</p>'+
      '<div class="actions">'+btn('formatBack','返回修改','back','inkBtn','autofocus')+
      btn('formatApply','应用到正文','check','vermilion')+'</div>','r22FormatFix r22FormatProof');
  }
  function applyFormatFix() {
    const f=currentFormatFix();if(!f||f.candidate===undefined||!modal.classList.contains('r22FormatProof'))return;
    scrollDoc.restoreFormat(f.row.field,f.from,f.candidate,f.lease);
    const prior=checkSheet?.counts;
    formatTicket=null;
    render(captureView());
    if(f.outbox)return exportPage(f.outbox.asCopy,{repaired:f.row.label});
    return check(prior,f.row.label);
  }
  function checkDetail(i) {
    if (!checkSheet?.rows[i]) return;
    scrollDoc.requireCurrent(checkSheet.lease);
    checkSheet.detail=i;
    dialog('校验 · 处理这一项',checkView.detail(checkSheet.rows[i],i,canStageCheck()),'checkDetail');
  }
  function checkReturn() {
    const prior=checkSheet?.counts;
    if (trail.at(-1)?.check) trail.at(-1).check={prior};
    else trail.push({doc,label:'重新校验',check:{prior}});
    if (trail.length>8) trail.shift();
  }
  function checkDestination(target) {
    checkReturn();
    const {hit,hasControl,choose,locked}=target;
    if (!hasControl||locked) {
      locate({...hit,path:undefined});
      toast(locked||'已打开所选记录；本页不改编号。看完可重新校验。','warn');
      return;
    }
    const control=locate(hit);
    if (control && !control.hidden && control.matches('input:not([type="hidden"]), textarea, select, button:not([data-special-path])')) {
      if (choose) {
        const spec=groups()[t]?.[1]?.find(row=>row[0]===hit.path), link=links.create(sc()).describe(hit.path);
        if (spec && link && !link.lock && !link.suggest) return picker.open(link,spec[1]);
      }
      control.focus({preventScroll:true});
      control.scrollIntoView({block:'nearest'});
      return;
    }
    // A starter pair may replace the exact rendered scalar with its confirmed two-field workflow.
    if (startPair && hit.path.startsWith('playerInfo.')) {
      const pair=$('#start-'+(hit.path.endsWith('.factionName')?'1':'0'));
      if (pair) {pair.focus();return;}
    }
    toast('当前页没有可直接修改的这一格。请返回报告查看准确位置。','warn');
  }
  function checkProfessional(i) {
    if (checkSheet?.detail!==i) return;
    scrollDoc.requireCurrent(checkSheet.lease);
    const row=checkSheet.rows[i], path=row?.hit?.path||row?.field;
    if (!path || !path.split('.').every(fields.safePart)) return;
    return classic(path);
  }
  function checkOccurrence(i) {
    if (!checkSheet || checkSheet.detail<0) return;
    scrollDoc.requireCurrent(checkSheet.lease);
    const target=checkSheet.rows[checkSheet.detail]?.colliding?.[i];
    if (target) return checkDestination(target);
  }
  function checkCounsel(i) {
    const row=checkSheet?.rows[i];
    if (!row || !canStageCheck()) return;
    scrollDoc.requireCurrent(checkSheet.lease);
    return openValidationHandoff(row,checkSheet.lease);
  }
  function guide(i) {
    if (i===0) return openIdentity();
    if (![1,2,3,6].includes(i)) return;
    const path=dict[i][3];
    if (!modal.open && !recordsOf(path)) {
      const match=relatedChoices().findIndex(([target])=>target===path);
      if (match>=0) return beginRelated(match);
    }
    close();shut();setPosition(i);render();
    if (!records().length) return go('add');
    $('#work').focus({preventScroll:true});
  }
  function fixCheck(i) {
    if (!checkSheet) return;
    scrollDoc.requireCurrent(checkSheet.lease);
    const action=i===-1?{start:true}:checkSheet.rows[i];
    if (!action) return;
    if (action.start) {checkReturn();return openIdentity();}
    if (action.add) {checkReturn();return guide(action.add);}
    if (action.colliding || !action.route?.hasControl || action.route.locked) return checkDetail(i);
    return checkDestination(action.route);
  }
  function reviewStart() {
    if (!startPair) return;
    const {lease,refs}=startPair;
    scrollDoc.requireCurrent(lease);
    const edits=refs.flatMap((ref,i)=>{
      const select=$('#start-'+i);
      if (!select || select.value==='') {
        select?.focus();
        throw Error(i?'请从名册中选择开局势力。':'请从名册中选择开局人物。');
      }
      const row=ref.table.rows[Number(select.value)];
      if (!row) throw Error('人选已变化，请重新选择。');
      const changes=links.changes(sc(),ref,row);
      // 新卷初选时必须明确记录两个独立编号。仅写势力名会被人物档案的 factionId 静默覆盖。
      const key=i?'factionId':'characterId';
      if (typeof row.source?.id!=='string'||!row.source.id.trim()) throw Error('开局条目须有有效文本编号，请在专业编辑核对。');
      if (!Object.hasOwn(sc().playerInfo,key)) changes.push({path:'playerInfo.'+key,from:undefined,to:row.source.id});
      return changes;
    });
    if (edits.length) reviewIdentity(edits,'开局身份',lease,'playerInfo.characterName');
  }
  function auditPage() {
    const rows = app.buildRuntimeFieldAudit().rows.filter(a => a.moduleId === groupIds[m]);
    const keys = new Set(rows.map(a => a.field));
    const module = state.modules.find(a => a.id === groupIds[m]);
    for (const k of module?.topLevelKeys || []) {
      if (!keys.has(k)) rows.push({ field:k, present:Object.hasOwn(sc(), k), title:locale.path(k,sc()), detail:'剧本蓝图字段' });
    }
    results = rows;
    const deferred = window.TM.ScrollSources && !window.TM_OFFICIAL_SCENARIOS;
    const traditions = field => deferred ? '尚未对照三卷' : app.officialScenarios.filter(o =>
      Object.hasOwn(window.TM_OFFICIAL_SCENARIOS?.[o.id] || {},field)).map(o =>
        ({ tianqi7:'启', shaosong:'宋', tang840:'唐' })[o.id]).join('') || '扩展';
    dialog('字段对照 · ' + group()[0],'<p>本章已收录 ' + rows.filter(a => a.present).length + ' / ' + rows.length +
      ' 项。点选字段进入专业表单。</p>' + (deferred ?
        btn('auditAll','装入三份原卷对照（较占内存）','book','inkBtn') : '') + rows.map(({field,title,detail,present,required},i) =>
        btn('field:' + i, '<b>' + E(title===field?locale.path(field,sc()):title) + '</b><small>' +
          (present ? '已收录' : required ? '必需 · 缺项' : '可选 · 未收录') + ' · ' + traditions(field) + '</small><p>' + E(detail) + '</p>', '', 'auditRow')
      ).join(''));
  }
  // 档案便检沿用可编辑的原字段和分栏，不投影、不猜同名条目、不载入其他卷。
  let findDesk=null;
  const folioIndexPath=()=>folio&&inRegister()?base():null;
  const fieldIndexButton=()=>folioIndexPath()?btn('findEntry','查本条字段','search','inkFieldIndex',
    'aria-haspopup="dialog" title="只在这条档案里查找和定位字段"'):'';
  const folioTabName=(title,i)=>eventDeskActive()?['事件正文','触发与结果','涉及人物与势力'][i]||title:title;
  const fieldAliases=Object.freeze({
    officialTitle:'官职 官衔 履职 称谓 职衔',title:'官名 职称 爵位 官职',
    birthYear:'出生年 生辰 年份',birthplace:'故乡 原籍 出生地',faction:'归属 所属 阵营',
    bio:'传记 生平 简介 履历',personality:'性格',description:'说明 记述 详情 正文',
    trigger:'触发 条件 何时',effect:'结果 后果',capital:'都城 京城 首府',governmentType:'政体'
  });
  function folioFindCurrent(ticket) {
    return !!ticket && ticket.path===folioIndexPath() && adapter.isLeaseCurrent(ticket.lease,true);
  }
  function folioFieldReadout(p) {
    const x=val(p), link=viewTable?.describe(p);
    if(link&&!link.multi){
      const place=links.locationChoice(link), resolved=place||links.lookup(link);
      if(resolved.warning)return {value:scalar(x).trim()||scalar(resolved.value)||'未填写',note:resolved.warning};
      if(resolved.row?.title)return {value:resolved.row.title,note:place?'已绑定地块':''};
    }
    if(Array.isArray(x))return {value:x.length?x.length+' 项':'未收录',note:''};
    if(x!=null && typeof x==='object')return {value:Object.keys(x).length?'已收录 · 在档案中展开':'未收录',note:''};
    return {value:locale.enumLabel(p,x)||(typeof x==='boolean'?(x?'是':'否'):scalar(x).trim())||'未填写',note:''};
  }
  function folioFieldRows(word) {
    const ticket=findDesk, out=[], seen=new Set(), tokens=searchTokens(word);
    const exact=searchText(word).trim();
    if(folioFindCurrent(ticket) && ticket.path) groups().forEach(([tabName,rows],tab)=>{
      let sub='';
      for(const [path,original,,,heading] of rows) {
        if(heading)sub=heading;
        if(path!==ticket.path&&!path.startsWith(ticket.path+'.')||seen.has(path))continue;
        seen.add(path);
        const tabLabel=folioTabName(tabName,tab), leaf=path.split('.').at(-1);
        const label=eventDeskActive()&&Object.hasOwn(eventFieldNames,leaf)?eventFieldNames[leaf]:original;
        const {value,note}=folioFieldReadout(path);
        // 字段名和常用叫法排在前面；同分栏只出现一次，避免字段权重把目录割碎。
        const alias=Object.hasOwn(fieldAliases,leaf)?fieldAliases[leaf]:'';
        const words=searchText(label,leaf,alias);
        if(!matches(tokens,searchText(words,tabLabel,sub,value.slice(0,480))))continue;
        const weight=exact?(searchText(label).trim()===exact?40:matches(tokens,words)?20:
          matches(tokens,searchText(value.slice(0,480)))?10:0):0;
        const target=window.TM.ScrollHandoff?.inspect(sc(),path);
        out.push({path,label,tab,tabLabel,sub,value,note,weight,brief:!!target?.canIdentify});
      }
    });
    const ranks=new Map();
    for(const hit of out) ranks.set(hit.tab,Math.max(ranks.get(hit.tab)??0,hit.weight));
    ticket.fields=out.sort((a,b)=>ranks.get(b.tab)-ranks.get(a.tab)||a.tab-b.tab||b.weight-a.weight);
    const show=ticket.fields.slice(0,120);
    $('#findCount').textContent=(tokens.length?'找到 ':'本条 ') + out.length+' 个字段'+(out.length>120?' · 显示前 120 个':'');
    $('#found').innerHTML=show.map(({label,tab,tabLabel,sub,value,note,brief},i)=>{
      const section=(i===0 || show[i-1].tab!==tab)?'<h3 class="folioFindGroup">'+E(tabLabel)+'</h3>':'';
      const current=value.replace(/\s+/g,' ').slice(0,100)+(value.length>100?'…':'');
      return section+'<div class="folioFieldResult">'+btn('fieldFocus:'+i,
        '<span><b>'+E(label)+'</b><small>'+E(sub || tabLabel)+'</small></span><span class="folioFieldValue">'+E(current)+
        (note?'<small> · '+E(note)+'</small>':'')+'</span>'+icon('right'),'','finderRow',
        'title="跳到'+E(tabLabel+' · '+label)+'"')+
        (brief?btn('fieldBrief:'+i,'核对','fan','folioFieldBrief','aria-haspopup="dialog" aria-label="请国师只读核对：'+E(label)+
          '" title="准备单格交办，不自动发送：'+E(label)+'"'):'<span class="folioFieldUnavailable" title="这一格没有可唯一定位的身份，不能直接交办">仅定位</span>')+'</div>';
    }).join('')||'<p class="folioFindEmpty">本条没有匹配字段。可缩短关键词，或切到「全卷检索」查其他条目。</p>';
  }
  const findShortcuts=[[1,'查人物','man'],[2,'查势力','flag'],[7,'查事件','cal']];
  function refreshFind(word) {
    if(!findDesk||!modal.open||!modal.classList.contains('folioFind'))return;
    $('#found').scrollTop=0;
    if(findDesk?.scope==='entry')return folioFieldRows(word);
    if(searchTokens(word).length)return findRows(word);
    results=[];
    $('#findCount').textContent='';
    $('#found').innerHTML='<div class="folioFindWelcome"><b>可直接查姓名、职衔、地名或字段名。</b>'+
      '<p>如果只想查一个名册，先打开它，再从名册内查找。</p><div>'+
      findShortcuts.map(([i,label,ic])=>btn('findRoster:'+i,label,ic,'inkBtn')).join('')+'</div></div>';
  }
  function openFinder(scope='all',word='') {
    const path=folioIndexPath();
    if(!path)scope='all';
    findDesk={path,scope,lease:adapter.captureLease(),fields:[]};
    const entryScope=scope==='entry', subject=path?fullName():'';
    const tabs=path?'<div class="folioFindMode" role="group" aria-label="查找范围">'+
      btn('findScope:entry','本条字段','','','aria-pressed="'+entryScope+'"')+
      btn('findScope:all','全卷检索','','','aria-pressed="'+!entryScope+'"')+'</div>':'';
    dialog('卷内查找','<div class="folioFindTop"><div class="folioFindContext"><span aria-hidden="true">检</span>'+
      '<div><b title="'+E(entryScope?subject:shortName(sc()))+'">'+E(entryScope?subject:'在当前案卷查找')+'</b>'+
      '<small>'+E(entryScope?'定位原字段，或把单格带给国师（不自动发送）。':'查当前案卷的条目、字段和可定位的原文。')+'</small></div>'+tabs+'</div>'+
      '<label class="field"><span class="srOnly">'+(entryScope?'查找本条字段':'查找全卷')+'</span><div class="finder">'+icon('search')+
      '<input type="search" id="findInput" autofocus autocomplete="off" maxlength="160" aria-controls="found" value="'+E(word)+
      '" placeholder="'+(entryScope?'查字段名、分栏或本条的值':'如：袁崇焕、都察院、训练')+'"></div></label>'+
      '<p id="findCount" role="status"></p></div><div id="found" aria-label="查找结果"></div>'+
      '<div class="folioFindFoot">↑↓ 选取 · Enter 定位 · Esc 返回</div>','folioFind');
    refreshFind(word);
  }
  function takeFolioField(i,brief=false) {
    const ticket=findDesk, hit=ticket?.scope==='entry'&&ticket.fields[i];
    if(!modal.open||!modal.classList.contains('folioFind')||!hit||!folioFindCurrent(ticket))return toast('这条档案或字段已有变化，请重新查找。','warn');
    if(brief){
      const target=window.TM.ScrollHandoff?.inspect(sc(),hit.path);
      if(!hit.brief||!target?.canIdentify)return toast('无法唯一定位这一格，没有交办。','warn');
      return openHandoff(hit.path,{label:bucketName()+' · '+fullName()+' · '+hit.label,
        description:'只核对这一字段。若原文或关联不清楚，说明疑点。不扩为全卷检查。',canPropose:false},ticket.lease);
    }
    close();t=hit.tab;studioBookLocate(hit.path);layoutMode();renderWork();
    const point=workFieldControl(hit.path);
    if(point){point.focus({preventScroll:true});point.scrollIntoView({block:'nearest',inline:'nearest'});}
    else {editPoint().focus({preventScroll:true});toast('这一格在当前档案中不可直接编辑，请从原分栏核对。','warn');}
    recordDeskPlace();
  }
  function findRows(word) {
    const tokens=searchTokens(word), exact=searchText(word).trim(), found=[], seen=new Set();
    const has=(...items)=>matches(tokens,searchText(items.flat()));
    function offer(hit,caption,priority) {
      const id=hit.path||hit.field||[hit.m,hit.section,hit.r].join(':');
      if(seen.has(id))return;
      seen.add(id);
      const key=searchText(caption);
      found.push({...hit,rank:priority+(exact?(key===exact?32:key.includes(exact)?8:0):0)});
    }
    function fieldHits(module,sets,row=0,bucket=0,global=false,only) {
      sets.forEach(([title,items],i)=>{
        if(only!=null&&i!==only)return;
        let context='';
        for (const [p,label,,,heading] of items) {
          const raw=val(p), owner=val(p.slice(0,p.lastIndexOf('.')));
          if (heading) context=searchText(owner?.name)?scalar(owner.name)+' · '+heading:heading;
          const shown=Array.isArray(raw)?raw.filter(v=>typeof v==='string'||typeof v==='number').slice(0,80):
            typeof raw==='boolean'?(raw?'是':'否'):scalar(raw).slice(0,8000);
          const rendered=locale.enumLabel(p,raw);
          const display=module===5?studioFiscalFieldName(p,label):label;
          if ((!global||raw!=null)&&has(p,label,display,title,dict[module][0],shown,rendered,context)) {
            offer({title:dict[module][0]+' · '+title,label:context?display+' · '+context:display,path:p,m:module,r:row,t:i,section:bucket},
              display,global?18:20);
          }
        }
      });
    }
    fieldHits(m,groups(),r,section);
    if (tokens.length) {
      [0,5,8].filter(chapter=>chapter!==m).forEach(chapter=>fieldHits(chapter,fields.groups(sc(),chapter,'',0),0,0,true));
      // 官制和军制共用一份字段，不能按每座官署/每支军队复制造出几十条结果。
      for(const [chapter,path] of [[3,'officeTree'],[6,'military.initialTroops']]){
        const row=val(path)?.findIndex?.(x=>x&&typeof x==='object')??-1;
        if(chapter!==m&&row>=0)fieldHits(chapter,fields.groups(sc(),chapter,path+'.'+row,0),row,0,true,2);
      }
      dict.forEach(([name],i) => fields.buckets(sc(),i).forEach(([path,category],index) => {
        const array = path && val(path);
        if (!Array.isArray(array)) return;
        array.forEach((item,j) => {
          if (!item || typeof item!=='object' || Array.isArray(item)) return;
          const address=path+'.'+j;
          const admin=path==='adminHierarchy'||path.startsWith('adminHierarchy.');
          const offices=path==='officeTree';
          if (admin||offices) {
            const branches=offices?['positions','subs']:['children'];
            function children(parent,branch,trail) {
              for (const key of branches) {
                if (!Array.isArray(parent?.[key])) continue;
                parent[key].forEach((child,n)=>{
                  if (!child || typeof child!=='object' || Array.isArray(child)) return;
                  const endpoint=branch+'.'+key+'.'+n, label=titleOf(child);
                  if (has(name,category,trail,recordWords(child,endpoint,i)))
                    offer({title:name+' · '+trail,label,m:i,r:j,t:offices&&key==='subs'?0:1,
                      section:index,path:endpoint+'.name',identity:scalar(child.id)},label,16);
                  children(child,endpoint,trail+' / '+label);
                });
              }
            }
            children(item,address,titleOf(item));
          }
          const label=rowTitle(item,path);
          if (has(name,category,label,recordWords(item,address,i),item.description,item.desc,item.bio,item.trigger,item.effect))
            offer({title:name+' · '+category,label,m:i,r:j,t:0,section:index,identity:scalar(item.id)},label,16);
        });
      }));
      app.buildRuntimeFieldAudit().rows.forEach(({title,field}) => {
        const caption=locale.path(field,sc());
        if (has(title,field,caption)) offer({title:'专业编辑',label:caption,field},caption,1);
      });
    }
    results = found.sort((a,b)=>b.rank-a.rank);
    const counts=new Map();
    for(const {title,label} of results){const key=title+' / '+label;counts.set(key,(counts.get(key)||0)+1);}
    $('#findCount').textContent=results.length?(results.length>120?'找到 '+results.length+' 项，显示前 120 项。可继续缩小范围。':
      '找到 '+results.length+' 项'):'没有匹配项';
    $('#found').innerHTML = results.slice(0,120).map(({title,label,path,field,identity,r},i) =>
      btn('result:'+i,'<b>'+E(label)+'</b><small>'+E(title)+(path || field?' · '+E(locale.path(path||field,sc())):'')+
        (counts.get(title+' / '+label)>1&&identity?' · '+E(identity):counts.get(title+' / '+label)>1&&!path&&r!=null?' · 第 '+(r+1)+' 条':'')+'</small>',
        '','finderRow')).join('') || '<p class="nothing">没有匹配的字段或条目。可缩短检索词，或用空格分开关键信息。</p>'+
        btn('resetFind','清空查找','search','inkBtn');
  }
  function revisions() {
    dialog('修订记录', '<p class="note">撤销、重做与专业编辑共用。重新打开案卷后，历史仍可查阅，不能跨卷撤销。</p>' +
      '<div class="actions">' + btn('undo','撤销','undo','inkBtn',state.undoStack.length?'':'disabled') +
      btn('redo','重做','redo','inkBtn',state.redoStack.length?'':'disabled') + btn('changes','查看改动','inspect','inkBtn') + '</div>' +
      state.history.map(x => '<div class="auditRow"><b>' + E(x.type) + '</b><small>' + E(x.time) + '</small><p>' +
        E(locale.revision(x.detail)) + '</p></div>').join(''));
  }
  function go(action) {
    const [cmd,arg] = action.split(':'), i = Number(arg);
    if (cmd==='stopIo') return stopIo();
    if (cmd==='stopModel' && activeModel) { activeModel.abort(); return; }
    if (cmd === 'restore' && active && !busy) return restoreField(changedControl);
    if(active&&booted&&!modal.open){
      if(cmd==='navToggle')return setSidebar(!navTucked);
      if(cmd==='navGroup')return toggleNavGroup(arg);
      if(cmd==='counselFocus'&&!busy){
        if(agentDesk.focused())return agentDesk.setFocus(false);
        if(!agentDesk.mounted()){
          if(!offline)openAgent();
          else if(rehearsal){deskTab='review';adviserPage='full';toggleDock(true,false);}
          else return;
        }
        return agentDesk.setFocus(true);
      }
    }
    if (!active || busy || !booted || !flush()) return;
    if (docketClosed() && !['switch','shelfReset','new','create','open','project','import','acceptImport','close','archive','goArchive'].includes(cmd)) return;
    if (writer.active()) return writer.command(cmd);
    if (['refPeek','refChoose','refGo','refPeer'].includes(cmd)) return dossierAction(cmd,i);
    if(cmd==='refPost'||cmd==='refPosts')return dossierPosts(cmd==='refPost'?i:undefined);
    if(cmd==='editManuscript') {
      if(!modal.open&&writingSpec()) $('#work .r10Text')?.focus();
      return;
    }
    if(cmd==='expandManuscript') return expandManuscript();
    if(['bookmarkHere','bookmarkBack','bookmarkMenu','bookmarkClear'].includes(cmd)){
      if (atlasStudio?.active() || modal.open && !modal.classList.contains('r44PinDialog')) return;
      if(cmd==='bookmarkHere')return rememberHere();
      if(cmd==='bookmarkBack')return returnBookmark();
      if(cmd==='bookmarkMenu')return bookmarkMenu();
      return clearBookmark();
    }
    if(cmd==='starterFromManuscript') return starterFromManuscript();
    if(cmd==='eventCounsel') {
      if(!modal.open&&eventDeskActive()&&window.TM.ScrollHandoff?.inspect(sc(),base())?.canIdentify)
        return openHandoff(base(),{label:'事件 · '+fullName(),
          description:'对照本条的记述、触发与结果及其直接引用，区分卷内原文、史实疑点与推演设定。不触发事件。',
          canPropose:false});
      return;
    }
    if(cmd==='manuscriptCounsel') {
      const page=writingSpec();
      if(!modal.open&&page) return openHandoff(page[0],{intent:'manuscript',label:'剧本文字 · '+page[1],targetRoots:[page[0]],canPropose:true});
      return;
    }
    if (cmd.startsWith('read')) return reader.command(cmd,i);
    if (cmd.startsWith('rule')) return ruleAct(cmd,i);
    if (cmd.startsWith('study')) return studioBookAction(cmd,i);
    if (cmd.startsWith('post')) return officeAct(cmd,i);
    if (cmd.startsWith('link') && cmd!=='link') return picker.action(cmd,i);
    switch (cmd) {
      case 'writePage': {
        const page=writePages[i];
        if(!page)return;
        const tab=fields.groups(sc(),0,'',0).findIndex(group=>group[1].some(([p])=>p===page[0]));
        if(tab<0)return toast('这卷没有可无损编辑的「'+page[1]+'」。','warn');
        close();shut();folioHome=true;setPosition(0,0,tab);render();$('#work').focus({preventScroll:true});break;
      }
      case 'folioEdit': {
        clearDesk();shut();folioHome=false;setPosition(0,0,i);render();$('#work').focus({preventScroll:true});break;
      }
      case 'folioHome': {
        close();shut();clearDesk();folioHome=true;setPosition(0);render();editPoint().focus({preventScroll:true});break;
      }
      case 'folioList': {
        if(!registerView())return;
        clearDesk();shut();
        const keep=folioEntryReturn;folioPerson='list';layoutMode();
        requestAnimationFrame(()=>{
          if(!registerView() || folioPerson!=='list') return;
          const row=$('#rows [data-act="pick:'+r+'"]');
          if(keep && keep.section===section && keep.q===query) $('#rows').scrollTop=keep.top;
          else if (row) revealSelection();
          (row || $('#catalog')).focus({preventScroll:true});
          folioEntryReturn=null;
        });break;
      }
      case 'chapter': close(); changeChapter(i); break;
      case 'register': close(); shut();clearDesk();if(dict[i]?.[3]){folioPerson='list';folioEntryReturn=null;}setPosition(i); render();editPoint().focus();break;
      case 'deskJump': locate({m,section,r,t:i}); break;
      case 'openIdentity': openIdentity();break;
      case 'confirmIdentity': confirmIdentity();break;
      case 'write': {
        const spec=groups()[t]?.[1]?.[i];
        if (!spec || spec[2]!=='a' || !nodeFor(spec[0])?.matches?.('textarea')) throw Error('没有找到这份文稿，请重开。');
        writer.open(spec[0],spec[1],fullName());break;
      }
      case 'writeOpening': locate({m:0,section:0,r:0,t:4,path:'opening'});break;
      case 'preview': previewPage();break;
      case 'changes': changesPage();break;
      case 'stockChanges': if(m===5&&t===0)changesPage({scope:'stock'});break;
      case 'changeGo': inspectChange(i);break;
      case 'changeMore': showChanges('more');break;
      case 'changeReset': {
        $('#changeFind').value='';
        if ($('#changeSection')) $('#changeSection').value='';
        showChanges(); $('#changeFind').focus();break;
      }
      case 'status': statusPage();break;
      case 'archive': recoveryPage();break;
      case 'goArchive':
        if (canArchive() && !hasDraft() && !saveProblem && !['saving','error'].includes(auto.mode))
          location.href='../scroll-backup.html';
        else recoveryPage();
        break;
      case 'recordMenu': recordMenu();break;
      case 'outgoing': jumpLink(false,i);break;
      case 'incoming': jumpLink(true,i);break;
      case 'moreLinks': moreLinks(false);break;
      case 'allRefs': moreLinks(true);break;
      case 'inspectRef': inspectReference(i);break;
      case 'refMore': showReferences('more');break;
      case 'refReset':
        $('#refFind').value='';
        if ($('#refChapter')) $('#refChapter').value='';
        showReferences();$('#refFind').focus();break;
      case 'duplicate': copyEntry();break;
      case 'flagEdit': inspectColour();break;
      case 'flagPick': {
        const choice=$$('#flagColours [data-shade]')[i];
        if (choice) flagPreview(choice.dataset.shade);break;
      }
      case 'flagApply': writeColour();break;
      case 'copyConfirm': finishCopy();break;
      case 'remove': removeEntry();break;
      case 'removeConfirm': finishRemoval();break;
      case 'goDraft': findDraft();break;
      case 'ch': changeChapter(i); break;
      case 'pick': return pickRosterRecord(i);
      case 'rosterStep': return stepRoster(i);
      case 'literal': {
        const entry=$('#entry-'+i), main=$('#primary-'+i), block=entry?.closest('.field');
        if (!entry || !block || !main) return;
        const link=links.create(sc()).describe(entry.dataset.path);
        if (!link?.suggest || link.lock || link.storedId) return;
        const trigger=block.querySelector('.literalEntry');
        block.querySelector('.literalValue').hidden=false;
        block.querySelector('label').htmlFor=entry.id;
        trigger.dataset.act='link:'+i;
        trigger.dataset.refPath=entry.dataset.path;
        trigger.textContent='选'+link.label;
        trigger.title='从卷内选取';
        trigger.setAttribute('aria-label','从'+link.label+'中选取'+entry.getAttribute('aria-label'));
        trigger.setAttribute('aria-haspopup','dialog');
        main.remove();
        entry.focus();entry.select();break;
      }
      case 'link': {
        const spec = groups()[t]?.[1]?.[i];
        if (spec) picker.open(links.create(sc()).describe(spec[0]),spec[1]);
        break;
      }
      case 'special': return classic(groups()[t]?.[1]?.[i]?.[0] || activePath());
      case 'tabIndex': tabMenu();break;
      case 'goTab':
      case 'tab':
        if (cmd==='goTab') close();
        shut(); if(folio&&m===0)folioHome=false;
        bookEditor=null;t = i;layoutMode();renderWork(); if (!group()[3]) {renderList();renderAI();}
        focusSectionTab(i);recordDeskPlace();break;
      case 'clear': query = ''; renderList(); $('#search')?.focus(); break;
      case 'focus': ($('#work .r10Text') || editPoint()).focus(); break;
      case 'shelfReset':
      case 'shelfBrowseOfficial': {
        const box=$('#shelfFind');if(!box) return;
        box.value='';$('#shelfControls input[value="'+(cmd==='shelfReset'?'all':'official')+'"]').checked=true;
        filterShelf();box.focus();break;
      }
      case 'switch': switcher(); break;
      case 'resumeDocket': return returnDocket();
      case 'tools': tools(); break;
      case 'open': {
        const row=app.officialScenarios[i];
        if (!row) return;
        if (state.documentOrigin?.kind==='official' && state.documentOrigin.key===row.id &&
            !state.currentProjectId && !state.dirty && !sideDraft() && !saveProblem) return returnDocket();
        const label=row.title.replace('（官方）','');
        return replace(()=>load(io=>app.loadOfficialScenario(row.id,io),label),label,'打开','官方底稿');
      }
      case 'project':
      case 'reloadDocket': {
        const id = cmd==='project'?listedProjects[i]:state.currentProjectId;
        if (!id) throw Error('案卷列表有变化，请重新打开案卷库。');
        if (cmd==='project' && id===state.currentProjectId) return returnDocket();
        const label=state.projectLibrary.find(x=>x.id===id)?.name || '本机存卷';
        return replace(()=>load(io=>app.loadProjectSnapshot(id,{...io,scrollReceipt:true}),label),label,'打开','本机存卷');
      }
      case 'closeDocket': return returnCover();
      case 'acceptImport': {
        const ticket=importTicket;
        if(ticket) return replace(()=>load(ticket.open,ticket.title,'导入'),ticket.title,'导入','独立导入草稿');
        break;
      }
      case 'home': return replace(() => {
        active = false;
        location.href = params.get('from') === 'title' ? '../index.html?ui=new' : '../index.html';
      },'游戏首页','返回');
      case 'save': return save(false);
      case 'saveCopy': return newCopy();
      case 'confirmCopy': return save(true);
      case 'verifySave': return save(false,null,true);
      case 'saveNext': {
        const next = replacement;
        if(next) return save(false,next.action);
      }
      case 'discard': {
        const next = replacement;
        return next?.action();
      }
      case 'export': exportPage(); break;
      case 'download': return download();
      case 'raw':
        if (sc().mapData || recordsOf('map.regions')>=100) {
          dialog('大卷原文','<p>为避免将数千万字一次写入文本框，大卷请下载完整 JSON 后查看。</p>' +
            '<div class="actions">'+btn('export','返回导出','','inkBtn')+btn('download','下载 JSON','out','vermilion')+'</div>');
          break;
        }
        dialog('导出原文','<p class="note">可复制原文并另存为 .json 文件。</p><label class="field">当前剧本 JSON' +
          '<textarea id="raw" spellcheck="false" readonly rows="12"></textarea></label><div class="actions">' +
          btn('export','返回导出','','inkBtn') + btn('selectall','全选原文','scroll','vermilion') + '</div>');
        $('#raw').value = JSON.stringify(sc()); break;
      case 'selectall': $('#raw').focus(); $('#raw').select(); break;
      case 'import': uploadLease = {lease:adapter.captureLease(),from:shelfView()}; $('#file').click(); break;
      case 'new': newBook(); break;
      case 'create': createBook(); break;
      case 'add':
        if (!listPath()) return classic(group()[3]);
        if (relational(listPath())) return newRelation();
        if (listPath()==='rigidHistoryEvents' || listPath()?.startsWith('timeline')) return classic(listPath());
        return beginItem(listPath());
      case 'related': return beginRelated(i);
      case 'relationSeed': return beginRelationSeed();
      case 'enrollNew': return enroll.action(arg);
      case 'enrollUseFaction': return enroll.useFaction();
      case 'enrollDrop': return enroll.drop(arg);
      case 'createItem': createItem(); break;
      case 'createDuplicate': createItem(true); break;
      case 'endpoint': return chooseEndpoint(arg);
      case 'addRelation': return addRelation();
      case 'returnEntry': return returnEntry();
      case 'auditRefs': return showLinkAudit();
      case 'auditMore': return auditResults(true);
      case 'auditHit': {
        if (!auditSheet) return;
        scrollDoc.requireCurrent(auditSheet.lease);
        const row=auditSheet.rows[i];
        activateAuditRow(row);break;
      }
      case 'handoffHere': return openHandoff(activePath());
      case 'handoffRecord': {
        const path=folioIndexPath();
        if(path && window.TM.ScrollHandoff?.inspect(sc(),path)?.canIdentify)
          return openHandoff(path,{description:'范围是整条当前档案，不随最后编辑过的字段改变。'});
        return toast('当前档案无法唯一定位，没有交办。','warn');
      }
      case 'stageHandoff': return stageHandoff();
      case 'checkPlan': return requestCheckPlan();
      case 'useYear': return useYear();
      case 'guide': return guide(i);
      case 'checkStart': return fixCheck(-1);
      case 'reviewStart': return reviewStart();
      case 'fixCheck': return fixCheck(i);
      case 'checkCluster': return openCheckCluster();
      case 'prepareExport': return prepareExport();
      case 'checkFromExport': return checkFromExport();
      case 'exportOpening': return guideCopyOpening(arg);
      case 'checkFormat': return openFormatFix(i);
      case 'exportFormat': return exportFormatFix(arg);
      case 'formatReturn': if(modal.classList.contains('r22FormatFix'))return returnFromFormatFix(); break;
      case 'formatUseKnown': return reviewFormatFix(true);
      case 'formatUseManual': return reviewFormatFix(false);
      case 'formatBack': if(currentFormatFix())return renderFormatFix(); break;
      case 'formatApply': return applyFormatFix();
      case 'checkResumeExport': return finishExportCheck();
      case 'saveFromExport': return saveFromExport();
      case 'checkCounsel': return checkCounsel(i);
      case 'checkDetail': return checkDetail(i);
      case 'checkOccurrence': return checkOccurrence(i);
      case 'checkProfessional': return checkProfessional(i);
      case 'recheck': return check(checkSheet?.counts);
      case 'check': check(); break;
      case 'audit': auditPage(); break;
      case 'auditAll': return run('正在对照三份原卷…',async()=> { await window.TM.ScrollSources.all(); auditPage(); });
      case 'review': revisions(); break;
      case 'undo': case 'redo': restoreRevision(cmd); break;
      case 'find': return openFinder();
      case 'findEntry': return openFinder('entry');
      case 'findScope': return openFinder(arg==='entry'?'entry':'all',$('#findInput')?.value||'');
      case 'findRoster':
        if(findShortcuts.some(([chapter])=>chapter===i)){close();changeChapter(i);$('#search')?.focus({preventScroll:true});}
        break;
      case 'fieldFocus': return takeFolioField(i);
      case 'fieldBrief': return takeFolioField(i,true);
      case 'resetFind': $('#findInput').value='';refreshFind('');$('#findInput').focus();break;
      case 'field': case 'result': {
        const hit = results[i];
        if (hit?.field) classic(hit.field); else if (hit) locate(hit); break;
      }
      case 'adopt': case 'reject': resolve(cmd === 'adopt'); break;
      case 'locate': if (pending) locate(pending); break;
      case 'adviserTab': adviserTab(arg); break;
      case 'adviserAdd': addAdviserMaterial(); break;
      case 'adviserSaveMaterial': saveAdviserMaterial(); break;
      case 'adviserChoose': case 'adviserRemove': sourceAdviserMaterial(i,cmd==='adviserRemove'); break;
      case 'adviserOption': adviserOption(i); break;
      case 'adviserDiff':
        adviserCompact=!adviserCompact;renderAI();$('[data-act="adviserDiff"]')?.focus({preventScroll:true});break;
      case 'adviserUndo':
        if (adviserLastMutation && state.undoStack[0]===adviserLastMutation) {
          adviserLastMutation=null;restoreRevision('undo');
          logTask(adviserReceipt,'已撤销');
          reviewNote='已撤销本次采纳。可用「重做」恢复。';renderAI();
          $('[data-act="adviserTab:'+adviserPage+'"]')?.focus({preventScroll:true});
        } else { adviserLastMutation=null;renderAI();toast('之后已有其他修改，请从修订记录按顺序撤销。'); }
        break;
      case 'adviserLocal': case 'adviserMaterial': return requestLocal(cmd==='adviserMaterial');
      case 'adviserSendLocal': return sendLocal();
      case 'adviserRun': return runTask();
      case 'adviserPreset': taskPreset(arg);break;
      case 'adviserSave':
        return save(false,()=>{if (deskTab==='review') {
          renderAI();const rail=$('#adviser .gsScroll');if(rail)rail.scrollTop=0;
        }});
      case 'adviserRecall': {
        const item=taskLog[i], box=$('#instructions');
        if (!box || !item?.text) return;
        if (box.value.trim()) return toast('已保留当前要求。清空后可带回旧指令。');
        box.value=item.text;keepTask(item.text);updateTaskBar(true);box.focus();break;
      }
      case 'subbook': {
        const chooser=$('#bucket');
        if(chooser&&chooser.options[i]){
          chooser.value=String(i);chooser.dispatchEvent(new Event('change',{bubbles:true}));
          $('#catalog .svPicks [aria-pressed=true]')?.focus({preventScroll:true});
        }
        break;
      }
      case 'openProtagonist': {
        const person=protagonist(startSummary(sc()));
        if(!person)return toast('请重新核定开局人选。');
        const index=sc().characters.indexOf(person);
        if(index<0)return;
        clearDesk();shut();folioPerson='detail';folioEntryReturn=null;
        setPosition(1,index,0,0);render();$('#work').focus({preventScroll:true});break;
      }
      case 'goalNew': return goalDialog();
      case 'goalStart': return startGoal();
      case 'goalSetup': close();return openAgent('settings');
      case 'startTrial': return startTrial();
      case 'rehearse': {
        const box=$('#instructions');
        if (!box || !canRehearse() || box.value.trim()) return;
        box.value=rehearsal.exercise;keepTask(box.value);updateTaskBar(true);
        $('[data-act="sendExercise"]')?.focus();break;
      }
      case 'sendExercise': return openAgent(null,true,true);
      case 'sendWhole': return openAgent(null,true);
      case 'sendPlan': return openAgent(null,true,false,true);
      case 'agentSetup': return openAgent('settings');
      case 'agentHistory': return openAgent('ledger');
      case 'agentMore': return agentDesk.more();
      case 'agentCompose': return agentDesk.compose();
      case 'agentReset': return agentDesk.reset();
      case 'restoreHunk': return agentDesk.restoreHunk();
      case 'agentResume': adviserPage='full';return renderAI();
      case 'agentClassic': if (!offline) return classic(activePath(),true);break;
      case 'agentBack': return adviserTab(pending?'review':'task');
      case 'agentSave': return saveReviewed();
      case 'sendModel': return sendModel();
      case 'propose':
        if (pending) dialog('替换待审稿？','<p>只替换待审建议，不会改变正文。</p><div class="actions">' +
          btn('close','保留建议','','inkBtn') + btn('replace','替换待审稿','','vermilion') + '</div>');
        else propose();
        break;
      case 'replace': close(); propose(); break;
      case 'fold': shut();toggleDock(false);break;
      case 'showDesk': if(inRegister())recordMenu();else statusPage();break;
      case 'showAI': openDesk('review'); break;
      case 'showNav': showPanel('nav'); break;
      case 'showList':
        if(folio && registerView() && rosterWidth()) return go('folioList');
        if(folio && m===0 && sheet.dataset.folio==='overview') return go('folioEdit:0');
        showPanel('list'); break;
      case 'shut': shut(); break;
      case 'close': dismiss(); break;
      case 'agent': return openAgent();
      case 'classic': return classic(activePath());
      case 'map': return mapPage();
      case 'adminOpen':return focusAdmin(adminIndex()?.slots[i]);
      case 'mapHere': return mapPage(boundPlace(),false,'',{returnToMap:true});
      case 'adminCounsel': return mapPage(boundPlace(),true,'',{returnToMap:true});
      case 'applyAdminMap': return applyAdminMap();
      case 'adviserMap': return mapPage(boundPlace(),true,'',{returnToMap:true});
      case 'sandbox': return checkSandbox();
    }
  }

  function act(name) {
    try { Promise.resolve(go(name)).catch(err => toast(err.message,'error')); }
    catch (err) { toast(err.message,'error'); }
  }
  // Clicking a layout switch while composing must not blur/commit the field or discard IME/caret state.
  root.addEventListener('pointerdown',event=>{
    const control=event.target.closest?.('[data-act="navToggle"],[data-act^="navGroup:"]');
    const input=root.activeElement||document.activeElement;
    if(event.button===0&&control&&input?.matches?.('textarea,input,[contenteditable=true]')&&!modal.open)event.preventDefault();
  });
  root.addEventListener('click', event => {
    if (agentDesk.inside(event)) return;
    event.stopPropagation();
    const b = event.target.closest('[data-act]');
    if (b) act(b.dataset.act);
    else if (event.target === modal && !busy) {
      const rect = modal.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
    }
  });
  root.addEventListener('input', e => {
    if (agentDesk.inside(e)) return;
    e.stopPropagation();
    const x = e.target;
    if (modal.open && modal.classList.contains('editForm') && modal.contains(x)) {
      const note=modal.querySelector('.message[data-tone=error]');
      if (note) note.textContent='';
    }
    if (x.id==='starter') { starterNote();return; }
    if (['newName','newYear','newDyn'].includes(x.id)) {
      if (x.id==='newYear') { $('#yearIssue').hidden=true;x.removeAttribute('aria-invalid'); }
      starterCaption();return;
    }
    if (x.id==='shelfFind') {if (!e.isComposing) filterShelf();return;}
    if (x.id==='copyName' && !e.isComposing) {updateCopyTarget();return;}
    if (x.id==='flagHue' || x.id==='flagNumber') {flagPreview(x.value);return;}
    if (x.dataset.for) {tune(x,false);return;}
    if (x.id==='writeBody' || x.id==='writeBoth') { writer.refresh();return; }
    if (x.dataset.filter) {enroll.input(x);return;}
    if (x.id === 'itemName' && adding) { adding.duplicate=''; $('#duplicateItem').replaceChildren(); return; }
    if (x.id === 'refFind') { if (!e.isComposing) showReferences(); return; }
    if (x.id === 'changeFind') { if (!e.isComposing) showChanges(); return; }
    if (x.id === 'auditSearch') { if (!e.isComposing) auditResults(); return; }
    if (x.id === 'groupSearch') { if (!e.isComposing) groupOptions(groups()[t][1]); return; }
    if (x.id === 'linkSearch') { if (!e.isComposing) picker.search(x); return; }
    if (x.id === 'search') { if (!e.isComposing) applyListSearch(x); }
    else if (x.id === 'findInput') { if (!e.isComposing) refreshFind(x.value); }
    else if (x.id==='instructions') {
      keepTask(x.value);
      updateTaskBar();syncDocketPending();
      const note=$('#adviser .gsNotice');if (note) {reviewNote='';note.remove();}
    }
    else if (x.id === 'compose') {
      textDraft = x.value;
      if (textDraft.trim()) drafts.set(manual,textDraft); else drafts.delete(manual);
      syncDocketPending();
    }
    else if (x.dataset.path) {
      if (changedControl && changedControl !== x && !flush()) { restoreFieldValue(x); return; }
      changedControl = readControl(x) !== x._original || x.validity.badInput ? x : null;
      if(x.matches('.r10Text')){
        setWriterHeight(x);
        const tally=$('#work .r10Tally b');
        if(tally)tally.textContent=window.TM.ScrollWriting.tally(x.value);
      }
      clearIssue(x);
      refreshScale(x);
      indicate(auto);
    }
  });
  function applyListSearch(x){
    query=x.value.trim();$('#rows').innerHTML=listRows();$('#rows').scrollTop=0;refreshRosterStepper();
  }
  root.addEventListener('compositionend',e=>{
    const x=e.target;
    if(x.id==='search')applyListSearch(x);
    if(x.id==='findInput')findRows(x.value);
    if(x.id==='groupSearch')groupOptions(groups()[t][1]);
    if(x.id==='linkSearch')picker.search(x);
  });
  root.addEventListener('change', e => {
    if (agentDesk.inside(e)) return;
    e.stopPropagation();
    const x = e.target;
    if (locale.choose(x,raw=>{
      if (changedControl&&changedControl!==raw&&!flush()) {restoreFieldValue(raw);return false;}
      return flush(raw);
    })) return;
    if (x.dataset.for) {tune(x,true);return;}
    if (x.dataset.batch!==undefined && pending?.source==='batch') {
      const item=pending.items[Number(x.dataset.batch)];
      if (!item) return;
      item.selected=x.checked;
      const selected=pending.items.filter(item=>item.selected).length;
      $('#batchLabel').textContent='采纳 '+selected+' 处';
      $('.gsBatch [data-act="adopt"]').disabled=!selected||!adapter.isLeaseCurrent(pending.plan.lease,true);
      return;
    }
    if (x.name==='shelfScope') {filterShelf();return;}
    if (x.id==='starter') { starterNote();return; }
    if (x.id==='gsMode' && !offline && ['agent','field','local'].includes(x.value)) {
      adviserScope=x.value;askPlans.delete(taskKey());renderAI();$('#instructions')?.focus();return;
    }
    if (x.dataset.enroll) return enroll.change(x);
    if (x.id==='postDept' && officeTicket?.options) {
      const dept=officeTicket.options[Number(x.value)];
      if (dept) $('#newPostLink').innerHTML=enroll.begin(dept.path+'.positions',offices.blank(dept));
      return;
    }
    if (x.id === 'file') { const f = x.files[0]; x.value = ''; importFile(f).catch(err => toast(err.message,'error')); }
    else if (x.id === 'target') { if(x.value==='@full') return act('agent'); chooseDraft(x.value);renderAI();$('#target')?.focus({preventScroll:true}); }
    else if (x.id === 'refChapter') showReferences();
    else if (x.id === 'changeSection') showChanges();
    else if (x.id === 'auditLevel') auditResults();
    else if (x.id === 'groupJump') { jumpTo(x.value); x.value=''; }
    else if (x.id === 'linkScope') picker.search(x);
    else if (x.dataset.adminChange) return changeAdminControl(x);
    else if (x.id === 'bucket') {
      if (!flush()) { x.value=String(section);return; }
      if (registerView()){folioPerson='list';folioEntryReturn=null;}
      setPosition(m,0,0,Number(x.value)); render(); $('#bucket')?.focus(); }
    else if (x.dataset.path) flush(x);
  });
  // 旋转屏幕后，键盘在用的那格不能藏在固定操作栏下面。不会抢走焦点。
  function fitEditFocus() {
    const x=root.activeElement;
    if (!x || !modal.open || !modal.classList.contains('editForm') || !x.matches('input,select,textarea')) return;
    const inner=modal.querySelector('.inside');
    if (!inner?.contains(x) || inner.scrollHeight<=inner.clientHeight) return;
    if (inner.querySelector('.message[data-tone=error]:not(:empty)')) return;
    const top=inner.getBoundingClientRect().top+6,bottom=inner.querySelector(':scope>.actions')?.getBoundingClientRect().top-5;
    const box=x.getBoundingClientRect();
    if (box.top<top) inner.scrollTop+=box.top-top;
    else if (bottom>top && box.bottom>bottom) inner.scrollTop+=Math.min(box.top-top,box.bottom-bottom);
  }
  root.addEventListener('focusin',e => {
    if (agentDesk.inside(e)) return;
    if (modal.open) requestAnimationFrame(fitEditFocus);
    const p = e.target.dataset.path || e.target.dataset.refPath || e.target.dataset.specialPath || e.target.dataset.choiceFor ||
      (e.target.dataset.for && $('#'+e.target.dataset.for)?.dataset.path);
    if (p) {
      const label=$('#pathLabel'), caption=e.target.getAttribute('aria-label') || e.target.closest('.field')?.querySelector('span')?.textContent;
      label.dataset.source=p;
      label.textContent=caption ? caption.replace(/ *\*$/,'') : groups()[t]?.[0] || '';
      label.title=p;
      state.selectedField=p.split('.')[0];
    }
  });
  modal.addEventListener('cancel',e => { e.preventDefault(); if (!busy) dismiss(); });
  $('#file').addEventListener('cancel',()=>{uploadLease=null;});
  root.addEventListener('compositionend',e=>{
    if (e.target.id==='shelfFind') filterShelf();
    else if (e.target.id==='findInput') refreshFind(e.target.value);
    else if (e.target.id==='copyName' && $('#copyTargetNote')) updateCopyTarget();
  });
  root.addEventListener('scroll',e=>{
    if(!e.target.matches?.('#rows,#work .r10Writer,#work .fieldsWrap,.tabStrip .tabs'))return;
    clearTimeout(deskLocationTimer);
    const old=doc;
    deskLocationTimer=setTimeout(()=>{if(doc===old)recordDeskPlace();},180);
  },true);
  root.addEventListener('keydown', e => { if (!agentDesk.inside(e)) e.stopPropagation(); });
  window.addEventListener('keydown', e => {
    if (!active || e.isComposing) return;
    if(!busy&&!modal.open&&agentDesk.focusKey(e))return;
    if ((agentDesk.inside(e) || agentDesk.focused()&&!modal.open) && !busy) {
      if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='s') {
        e.preventDefault();e.stopImmediatePropagation();act('agentSave');
      }
      return;
    }
    if (busy) {
      if (e.key==='Escape') { if (activeModel) activeModel.abort(); else stopIo(); }
      if (['Enter',' '].includes(e.key) && ['stopIo','stopModel'].includes(root.activeElement?.dataset?.act))
        act(root.activeElement.dataset.act);
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    const x = root.activeElement, key = e.key.toLowerCase();
    if (atlasStudio?.active() && !modal.open) return atlasStudio.key(e,x);
    if (modal.open) {
      // 原生 dialog 连按 Esc 可能触发不可取消的 close；先拦截有临时改稿的退出。
      if (modal.classList.contains('shelfDialog') && shelfKey(e,x,key)) return;
      if (key==='escape' && modal.classList.contains('docketReplace')) {
        e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)dismiss();return;
      }
      if (key==='escape' && writer.active()) {
        e.preventDefault();e.stopImmediatePropagation();if (!e.repeat) dismiss();return;
      }
      if (writer.active() && (e.ctrlKey || e.metaKey) && ['enter','s'].includes(key)) {
        e.preventDefault();e.stopImmediatePropagation();
        if (!e.repeat && e.keyCode!==229) act(key==='s'?'writeSave':'writeApply');return;
      }
      if ((e.ctrlKey || e.metaKey) && key==='s') {
        e.preventDefault();e.stopImmediatePropagation();
        if (e.repeat) return;
        const command=modal.classList.contains('docketStatus')?(saveProblem==='verify'?'verifySave':'save'):
          x?.id==='copyName'?'confirmCopy':modal.classList.contains('docketReplace') && $('[data-act="saveNext"]')?'saveNext':'';
        if (command) act(command);
        return;
      }
      if (x?.id==='findInput') {
        if(e.isComposing || e.keyCode===229)return;
        if(key==='enter' && findDesk?.scope==='entry' && findDesk.fields.length===1){
          e.preventDefault();if(!e.repeat)act('fieldFocus:0');return;
        }
      }
      if (['auditSearch','findInput','changeFind','refFind'].includes(x?.id) && ['arrowdown','enter'].includes(key)) {
        e.preventDefault();$('#modal .finderRow')?.focus();return;
      }
      if (x?.classList?.contains('finderRow') && ['arrowdown','arrowup'].includes(key)) {
        const list=$$('#modal .finderRow'), idx=list.indexOf(x);
        e.preventDefault();
        (list[idx+(key==='arrowdown'?1:-1)] || (key==='arrowup' ? $('#modal input[type=search]') : $('#modal .linkMore')))?.focus();
        return;
      }
      if (key==='escape' && ['linkSearch','refFind','changeFind','auditSearch','findInput'].includes(x?.id)) {
        e.preventDefault(); e.stopImmediatePropagation(); dismiss(); return;
      }
      try { if (picker.keydown(e,x) || reader.keydown(e)) return; } catch(err) { toast(err.message,'error'); return; }
      if (key==='enter' && x?.id==='newRule' && (e.ctrlKey || e.metaKey)) {e.preventDefault();act('ruleInsert');return;}
      if (key==='enter' && /^(?:variableName|variableType|variableUnit|limit[012])$/.test(x?.id)) {e.preventDefault();act('ruleTypeApply');return;}
      if (key==='enter' && x?.id==='flagNumber') {e.preventDefault();act('flagApply');return;}
      if (key==='enter' && (x?.dataset?.quick || x?.id==='enrollCount')) {
        e.preventDefault();act($('#postName')?'postCreate':'createItem');return;
      }
      if (key==='enter' && ['postName','postRank'].includes(x?.id)) {e.preventDefault();act('postCreate');return;}
      if (key==='enter' && x?.id==='duplicateName') { e.preventDefault();act('copyConfirm');return; }
      if (key==='enter' && x?.id==='copyName') { e.preventDefault();act('confirmCopy');return; }
      if (key === 'enter' && ['itemName','newName','newDyn','newYear'].includes(x?.id)) {
        if (x.id!=='itemName' && (e.repeat || e.keyCode===229)) return;
        e.preventDefault(); act(x.id === 'itemName' ? 'createItem' : 'create');
      }
      return;
    }
    if (x?.id==='instructions' && key==='enter' && !e.shiftKey && e.keyCode!==229) {
      e.preventDefault();e.stopImmediatePropagation();
      const run=$('#gsRun .gsBar > button');
      // 回车可直接处理本机请求；外发前仍需确认地址及范围。
      if (!e.repeat && run && !run.disabled) {
        if (run.dataset.act==='adviserRun') act(run.dataset.act); else run.focus();
      }
      return;
    }
    if (x?.id==='groupSearch' && (key==='enter' || key==='arrowdown')) {
      e.preventDefault();
      const box=$('#groupJump');
      if (box?.options.length===2 && key==='enter') jumpTo(box.options[1].value);
      else if (!box.disabled) box.focus();
      return;
    }
    if (x?.id==='search' || x?.matches?.('#rows .row')) {
      const rows=$$('#rows .row'), idx=rows.indexOf(x);
      if(x.id==='search' && key==='enter' && e.keyCode===229)return;
      if(x.id==='search' && key==='enter' && x.value.trim() && rows.length===1 && /^pick:\d+$/.test(rows[0].dataset.act)){
        e.preventDefault();if(!e.repeat)act(rows[0].dataset.act);return;
      }
      if ((key==='arrowdown' || key==='enter' && x.id==='search') && rows.length) {
        e.preventDefault();(rows[idx+1] || rows[idx])?.focus(); return;
      }
      if (key==='arrowup') {e.preventDefault();(rows[idx-1] || $('#search'))?.focus();return;}
    }
    if (x?.matches?.('.tabs [data-act^="tab:"]') && ['arrowleft','arrowright','home','end'].includes(key)) {
      const len=groups().length;
      const index=key==='home'?0:key==='end'?len-1:(t+(key==='arrowright'?1:len-1))%len;
      e.preventDefault();act('tab:'+index);return;
    }
    const isInput = x?.matches('input,textarea,select');
    if(key==='enter' && e.keyCode!==229 && x?.matches(':is(.sbStockValue,.sbInlineFact) input[data-path]')) {
      e.preventDefault();e.stopImmediatePropagation();flush(x);return;
    }
    if (key === 'escape') {
      e.stopImmediatePropagation();
      if (changedControl) { e.preventDefault(); restoreField(changedControl); }
      else if (sheet.dataset.open) shut();
      else if(folioDesk) act('fold');
      else if(folio && registerView() && rosterWidth() && folioPerson==='detail')act('folioList');
      return;
    }
    const command = e.altKey && /^[1-9]$/.test(key) ? 'ch:' + (+key - 1) :
      (e.ctrlKey || e.metaKey) ? ({s:'save',k:'find',z:!isInput ? e.shiftKey?'redo':'undo' : '',y:!isInput?'redo':''})[key] : '';
    if (command) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat || command!=='save') act(command); }
  },true);
  window.addEventListener('resize', () => {
    const type = sheet.dataset.open;
    if (type && innerWidth > ({ai:1140,list:660,nav:795})[type]) shut();
    if (active && booted) {
      measureTabs();
      revealSelection();
      placeReceipt();
      const body=$('#work .r10Text');if(body)setWriterHeight(body);
      if (modal.open) requestAnimationFrame(fitEditFocus);
      if (deskTab==='record' && !folded && $('#deskReferences')?.textContent?.includes('正在核对'))
        renderDesk();
    }
  });
  window.addEventListener('beforeunload', e => {
    if (active && (busy || !docketClosed() && (saveProblem || agentDesk.pending() || changedControl || writer.dirty() || atlasStudio?.dirty() || auto.mode === 'error' || auto.mode === 'saving' || drafts.size || instructions.size || adviserMaterials.length || pending && !pending.partial))) {
      e.preventDefault(); e.returnValue = '';
    }
  });

  // Use identifiers, never an old place name, to move from a record into the same atlas.
  function boundPlace() {
    if(![4,6].includes(m)) return '';
    if(m===4&&section) {
      const j=adminIndex(),target=j?.link(currentAdmin());
      return target?.id||target||'';
    }
    const row=entry();
    if(!row||row.dispersed) return '';
    const ids=[row.regionId,row.mapRegionId,row.garrisonRegionId,row.mapLocationBinding?.regionId]
      .map(scalar).filter(Boolean);
    if(m===6&&row.garrison && row.garrison===row.location&&row.garrisonName&&row.garrisonName===row.locationName)
      ids.push(String(row.garrison));
    if(!ids.length||new Set(ids).size!==1) return '';
    const map=sc().map?.regions?.length?sc().map:sc().mapData;
    return Array.isArray(map?.regions)&&map.regions.filter(o=>o&&String(o.id??o.mapRegionId)===ids[0]).length===1?ids[0]:'';
  }
  // The professional form is another view of this document. A hand-off through
  // localStorage both lost the edit history and duplicated large maps.
  document.addEventListener('tm-scroll-use-atlas',event=>{
    if(failed||!booted||!cssReady||!window.TM.ScrollAtlas) return;
    event.preventDefault();
    if(!active) activate(true);
    act('map');
  });
  function canResumeAtlasAdmin(origin,slot,target,j) {
    if (!origin || origin.document!==doc || origin.m!==4 || m!==4 || !section ||
        origin.view.section!==section || !origin.adminPath || origin.adminPath!==slot?.pathKey ||
        currentAdmin()!==slot) return false;
    const current=atlasTargetKey(j.link(slot));
    return !!current && current===atlasTargetKey(target);
  }
  function mapPage(regionId='',invite=false,pack='',options={}) {
    if (!window.TM.ScrollAtlas) throw Error('舆图资源未载入，请重新打开工坊。');
    if(atlasStudio?.active())return;
    atlasOrigin={document:doc,m,view:captureView(),adminPath:currentAdmin()?.pathKey};
    const origin=currentAdmin()?'辖区':m===6&&regionId?'军队条目':'剧本';
    const resume=options.returnToMap?mapReturn(regionId):null;
    close(); shut();clearDesk();agentDesk.setFocus(false,false);agentDesk.closeReview?.();$('#toast').classList.remove('show');
    if (!atlasStudio) atlasStudio=window.TM.ScrollAtlas.create({
      sheet,app,state,adapter,E,icon,name:()=>shortName(sc()),busy:()=>!!busy,
      atlasIndex:lease=>atlasCatalog(lease).idx, atlasRegistry:adminIndex,
      history:restoreRevision,save:next=>save(false,next),
      back:lastFocus=>{
        const origin=atlasOrigin;
        atlasOrigin=null;syncSummary();measureTabs();
        if(origin?.document===doc&&origin.m===m&&origin.view.section===section&&
          (origin.view.adminId?origin.view.adminId===adminId:origin.view.r===r)){
          const v=origin.view;
          if (lastFocus?.isConnected&&lastFocus.offsetWidth) {restoreView({...v,path:null,action:null});return lastFocus;}
          restoreView(v);
          if(root.activeElement?.offsetWidth)return root.activeElement;
          if(v.action==='adminCounsel'||v.action==='mapHere')return $('#atlasAdmin [data-act="'+v.action+'"]')||$('#work');
        } else revealSelection();
        return $('#work');
      },
      exportProject:async ()=>{
        const asCopy=isBuiltIn();
        const title=(asCopy?'改编-':'')+shortName(sc()).slice(0,60).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')+'.json';
        const report=app.validateImportedScenario(sc());
        if(!report.ok)throw Error(report.errors.slice(0,2).join('；')||'剧本尚未通过校验。');
        const lease=adapter.captureLease();
        const guard=()=>scrollDoc.requireCurrent(lease);
        const files=window.TM.fileExport;
        const ready=files?.saveJsonParts&&!files.isNative()?await scrollDoc.prepareDownload(guard,()=>{},asCopy):null;
        guard();
        const receipt=await(ready?ready.start(title):scrollDoc.download(title,asCopy));
        return receipt?.mode==='canceled'?'已取消导出':receipt?.mode==='native'?'已导出剧本':asCopy?'已请求下载独立副本':'已请求下载剧本';
      },
      admin:(target,view)=>{
        const j=adminIndex();
        const slot=target.scope?j.slices.get(JSON.stringify([target.owner,target.scope])):j.cells.get(target.id);
        if(!slot)throw Error('当前地块没有唯一的正式行政登记。');
        const origin=atlasOrigin, resume=canResumeAtlasAdmin(origin,slot,target,j);
        atlasBookmark={document:doc,key:atlasTargetKey(target),view};atlasOrigin=null;
        atlasStudio.leave(true);
        if (!resume) return focusAdmin(slot);
        // This is the same authored jurisdiction, not another selection.
        // Leave its dock/composer and chapter in place, but redraw the bookmark label.
        syncSummary();renderWork();restoreView(origin.view);
        if (!origin.view.action && !origin.view.path) $('#work').focus({preventScroll:true});
      },
      faction:index=>{setPosition(2,index);render();$('#work').focus({preventScroll:true});},
      addFaction:()=>{setPosition(2,0);render();act('add');}
    });
    atlasStudio.open(regionId,invite,pack,{origin,resume});
  }
  async function checkSandbox() {
    return run('本机预检中…',async () => {
      const lease = adapter.captureLease();
      const report = app.buildQuickTestReport({silent:true});
      const compiler = window.TM.StartCompiler;
      const source = await compiler.createSource(sc(),{capabilities:window.TM.NativeWorld?.capabilities});
      try {
        scrollDoc.requireCurrent(lease);
        const previews = compiler.previews(source),enabled=previews.filter(row=>row.enabled===true).length;
        const identity=source.catalog.mode==='native'?'原生开局配置 '+previews.length+' 项 · 核对识别 '+enabled+' 项':
          enabled?'已识别旧版开局身份':'旧版开局身份待核对';
        dialog('沙盒预检','<div class="supportLead"><small class="supportKicker">工坊 · 本机预演</small><h3>'+E(titleOf(sc()))+
          '</h3><p>错误 '+report.errors+' 项 · 提示 '+report.warnings+' 项 · '+E(identity)+'</p></div>'+
          '<div class="supportBlock"><h3><i>验</i> 已做的检查</h3><p>开局准备器已核对源卷，共 '+
          source.byteLength.toLocaleString('zh-CN')+' 字节。旧版剧本可使用原流程，不要求包含原生身份。</p>'+
          '<p class="note">只做本机预检，不启动游戏，也不使用模型。结果不代表实际开局通过。</p></div>'+
          (report.issues.length?'<div class="supportBlock supportFindings"><h3><i>录</i> 预检发现</h3>'+
            report.issues.map(v=>'<p class="'+(v.level==='error'?'issue':'note')+'">'+E(v.text)+'</p>').join('')+'</div>':'')+
          '<div class="actions">'+btn('close','返回编辑','','inkBtn')+
          (exportReturn()?btn('checkResumeExport','回到导出','out','vermilion'):btn('export','导出剧本','out','vermilion'))+
          '</div>','supportTransfer');
      } finally { compiler.cancel(source); }
    });
  }
})();
