// Internal owner for construction intents submitted through the existing edict UI.
// Proposals are not commands. Only a collected/promulgated reference may be adjudicated.
(function(root) {
  'use strict';
  var TM = root.TM;
  if (!TM) throw new Error('building-orders requires the canonical TM provider');
  var writing = new WeakSet();
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function id() { return 'build-' + (root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)); }
  function book(game) { return Array.isArray(game && game._buildingOrders) ? game._buildingOrders : []; }
  function identity(game) { return { campaign: String(game._campaignId || ''), timeline: String(game._timelineId || '') }; }
  function ordersById(game, key) { var matches = book(game).filter(function(o) { return o && o.id === key; }); return matches.length === 1 ? matches[0] : null; }
  function regionEntries(game, project, mirrors) {
    var entries = [], objects = new Set(), keys = new Set();
    // 区划只留游戏里那份（GM），剧本库那份只给开局与编辑器（2026-11-15）：营造订单只认 GM 的区划（旧先找 P 那份，建筑落进死拷贝）
    [game && game.adminHierarchy].forEach(function(tree) {
      Object.keys(tree || {}).forEach(function(faction) {
        function walk(nodes, names) {
          (Array.isArray(nodes) ? nodes : []).forEach(function(d) {
            if (!d || objects.has(d)) return;
            objects.add(d);
            var path = names.concat(String(d.name || '')), regionId = d.id == null ? '' : String(d.id), key = JSON.stringify([faction, path, regionId]);
            // P/GM may hold mirrors; same semantic path/id denotes the same region.
            if (mirrors || !keys.has(key)) { entries.push({ div: d, ref: { id: regionId, faction: faction, path: path } }); keys.add(key); }
            walk(d.divisions || d.children, path);
          });
        }
        var branch = tree[faction]; walk(branch && (branch.divisions || branch.children), []);
      });
    });
    return entries;
  }
  function resolve(game, project, ref) {
    var rows = regionEntries(game, project).filter(function(row) {
      return ref.id ? row.ref.id === ref.id : row.ref.faction === ref.faction && JSON.stringify(row.ref.path) === JSON.stringify(ref.path);
    });
    return rows.length === 1 ? rows[0].div : null;
  }
  function propose(game, project, regionName, req, appraisal, body) {
    if (!game || !project) return { ok: false, reason: '当前世界未就绪' };
    if (!req || typeof req.name !== 'string' || !req.name.trim() || typeof body !== 'string' || !body.trim()) return { ok: false, reason: '营造名目或正文无效' };
    if (game._buildingOrders != null && !Array.isArray(game._buildingOrders)) return { ok: false, reason: '营造案账格式损坏，未覆盖原记录' };
    var scope = identity(game);
    if (!scope.campaign || !scope.timeline) return { ok: false, reason: '当前世界缺少稳定身份，请完成开局或重新读档' };
    var hits = regionEntries(game, project).filter(function(row) { return row.div.name === regionName; });
    if (hits.length !== 1) return { ok: false, reason: '地区未找到或有重名，请先核对区划' };
    var order = { id: id(), campaign: scope.campaign, originTimeline: scope.timeline, region: hits[0].ref,
      regionName: regionName, req: copy(req), appraisal: appraisal ? copy(appraisal) : null,
      createdTurn: game.turn || 0, status: 'draft', receipt: null };
    order.content = '〔营造案 ' + order.id + '〕\n' + body;
    if (!Array.isArray(game._buildingOrders)) game._buildingOrders = [];
    game._buildingOrders.push(order);
    return { ok: true, id: order.id, content: order.content };
  }
  function draftRefs(game, text) {
    text = String(text || ''); var refs = [], errors = [];
    var seen = new Set(), re = /〔营造案 (build-[a-zA-Z0-9-]+)〕/g, match;
    while ((match = re.exec(text))) {
      if (seen.has(match[1])) continue; seen.add(match[1]);
      var order = ordersById(game, match[1]);
      if (!order || order.campaign !== identity(game).campaign) errors.push('营造案不属于当前局：' + match[1]);
      else if (text.indexOf(order.content) < 0) errors.push('「' + order.req.name + '」营造案正文已改，请重新核议/录入；不要沿用旧案号');
      else refs.push(order.id);
    }
    return { refs: refs, errors: errors };
  }
  function capturePolish(game, project, source) {
    var r = draftRefs(game, source), scope = identity(game);
    return { source: source, refs: r.refs, errors: r.errors, campaign: scope.campaign, timeline: scope.timeline,
      loadGen: root._tmLoadGen || 0, turn: game.turn || 0 };
  }
  function polishedRefs(game, binding, text, currentSource) {
    if (!binding) return draftRefs(game, text);
    if (!(binding.refs || []).length && !(binding.errors || []).length) return { refs: [], errors: [] };
    var scope = identity(game);
    if (binding.source !== currentSource || binding.text !== text || binding.campaign !== scope.campaign || binding.timeline !== scope.timeline || binding.turn !== game.turn || binding.loadGen !== (root._tmLoadGen || 0)) {
      return { refs: [], errors: ['营造所附的润色稿/原草稿或世界已变化，请重新润色后颁行'] };
    }
    var omitted = binding.refs.filter(function(key) { var o = ordersById(game, key); return !o || String(text).indexOf(o.req.name) < 0; });
    if (omitted.length) return { refs: [], errors: ['润色稿遗漏营造名目，未颁行；请重试润色或保留原文'] };
    return { refs: binding.refs.slice(), errors: binding.errors.slice() };
  }
  function announce(game, order, receipt) {
    var status = receipt.status;
    var line = '「' + order.req.name + '」' + (status === 'applied' ? '已立项开工' : status === 'rejected' ? '未准兴工' : status === 'deferred' ? '暂缓兴工' : '未开工') + '：' + receipt.reason;
    try {
      (game._edictTracker || []).forEach(function(e) { if (e && String(e.content || '').indexOf(order.id) >= 0) e.feedback = line; });
      if (!Array.isArray(game._turnReport)) game._turnReport = [];
      game._turnReport.push({ type: 'building_receipt', requestId: order.id, status: status, text: line, turn: game.turn || 0 });
      if (typeof root.addEB === 'function') root.addEB('营造核办', line);
    } catch (e) { console.warn('[building-orders] 回执已保存，日志展示失败'); }
  }
  function feedback(game, order, status, reason, extra, quiet) {
    var receipt = Object.assign({ requestId: order.id, name: order.req.name, region: order.regionName, status: status,
      reason: String(reason || ''), turn: game.turn || 0, committed: status === 'applied' }, extra || {});
    order.status = status; order.receipt = receipt;
    if (!quiet) announce(game, order, receipt);
    return { ok: status === 'applied' || status === 'rejected' || status === 'deferred', changed: status === 'applied', receipt: receipt, reason: receipt.reason };
  }
  // The narrow native player lane accepts only a single civilian granary,
  // with an explicit fixed directive from the original sovereign paper.
  // It cannot approve, fund, start or redesign this or another project.
  function identifiedGranary(game,edict) {
    var ids=edict?.buildingOrderRefs, order=ids?.length===1&&ordersById(game,ids[0]), scope=identity(game);
    if(!order||!Array.isArray(ids)||!scope.campaign||!scope.timeline||order.campaign!==scope.campaign||
       order.createdTurn!==edict.turn||order.req?.name!=='义仓'||order.req.category!=='economic'||
       typeof order.regionName!=='string'||!order.regionName||order.regionName.length>30||
       /[<>〔〕\u0000-\u001f]/u.test(order.regionName)||edict.source!=='polish'||edict.status!=='promulgated'||
       !Array.isArray(edict._chainEffects)||edict._chainEffects.length||
       ![order.content,'【经济】'+order.content].includes(edict.text)||edict.buildingBindingText!==edict.text||
       order.content!=='〔营造案 '+order.id+'〕\n'+order.regionName+'义仓。\n本案暂缓兴工。')return null;
    return order;
  }
  function granaryJurisdiction(game,order,place,faction){
    var R=TM.Referee,live=root.GM,pathVisible=true;
    var path=R?.ProjectProgress?.pathProof?.(game,place,faction,place.name,
      function(parent){if(!R.PublicHistory.sourceIsUnrestricted(parent,{censusPlace:true}))pathVisible=false;});
    var livePlace=game===live?place:resolve(live,root.P,order.region);
    var owned=R?.Writes?.placeOwnership?.(livePlace,faction);
    if(!path||pathVisible===false||!owned)return null;
    var mapId=place.mapRegionId||place.mapAccounting?.logicalRegionId;
    if(!mapId)return [path,null];
    var cells=Array.isArray(game.mapData?.regions)?game.mapData.regions.filter(t=>t?.id===mapId):[];
    if(cells.length!==1||!R.PublicHistory.sourceIsUnrestricted(cells[0],{censusPlace:true}))return null;
    var tile=cells[0];
    return [path,[mapId,place.mapAccounting,game.mapData.sourceBudgetModel,
      ...['adminBinding','accountingLeafIds','owner','currentOwner','controller','factionId','ownerFactionId',
        'controllerFactionId','sovereignFactionId','occupiedBy','ownerKey','currentOwnerKey','controllerKey','stableFactionId',
        'stableOwnerKey','factionName','ownerName','initialOwner','initialOwnerKey'].map(k=>tile[k])]];
  }
  function granaryDeferralOrigin(game,edict) {
    var R=TM.Referee,seat=R?.Pending?.playerSeat?.(game),o=identifiedGranary(game,edict);
    var place=o&&resolve(game,root.P,o.region);
    var publicSource=R?.PublicHistory?.sourceIsUnrestricted;
    if(!o||o.status!=='draft'||o.receipt!==null||o.issue!=null||!seat?.ruler||seat.f.id!==o.region?.faction||
       o.originTimeline!==game._timelineId||edict.turn!==game.turn||
       !place||place.id!==o.region.id||place.factionId!==seat.f.id||place.name!==o.regionName||
       !publicSource?.(place,{censusPlace:true})||!publicSource(edict)||!publicSource(o)||!publicSource(o.req))return null;
    var jurisdiction=granaryJurisdiction(game,o,place,seat.f);
    return jurisdiction?{schema:1,campaign:game._campaignId,timeline:game._timelineId,actor:seat.a.id,faction:seat.f.id,
      turn:game.turn,edict:edict.id,order:o.id,region:place.id,jurisdiction:JSON.stringify(jurisdiction)}:null;
  }
  // Identity recognition is also used by the old collector to avoid
  // resubmitting this exact paper. It grants no right to view its contents.
  function retiredOriginalPaper(game,edict) {
    if(retiredGranaryStartPaper(game,edict))return true;
    var mark=edict?._nativeGranaryDeferralOrigin,o=mark&&ordersById(game,mark.order),done=o?._nativeGranaryDeferred;
    return !!(mark?.schema===1&&done?.schema===1&&mark.edict===edict.id&&done.edict===edict.id&&
      mark.order===o.id&&done.order===o.id&&mark.campaign===game._campaignId&&done.campaign===mark.campaign&&
      mark.timeline===done.timeline&&mark.actor===done.actor&&mark.faction===done.faction&&mark.turn===done.turn&&
      done.region===mark.region&&done.receipt?.requestId===o.id&&done.receipt.status==='deferred'&&done.receipt.committed===false);
  }
  function uniqueGranaryReissue(game,order) {
    if(!order||order.campaign!==identity(game).campaign)return null;
    var papers=Array.isArray(game.edicts)?game.edicts:[], marker='〔营造案 '+order.id+'〕';
    var candidates=papers.filter(function(e){
      return e?.status==='promulgated'&&e.turn===game.turn&&!retiredOriginalPaper(game,e)&&
        ((Array.isArray(e.buildingOrderRefs)&&e.buildingOrderRefs.includes(order.id))||String(e.text||'').includes(marker));
    });
    var e=candidates.length===1&&candidates[0],body=e?.text;
    // Uniqueness applies to this sealed case and to its new public paper,
    // not to the number of unrelated ordinary construction cases on it.
    if(!e||e.source!=='polish'||typeof e.id!=='string'||!e.id||papers.filter(row=>row?.id===e.id).length!==1||
       !Array.isArray(e.buildingOrderRefs)||e.buildingOrderRefs.filter(key=>key===order.id).length!==1||
       typeof body!=='string'||e.buildingBindingText!==body||typeof order.content!=='string'||
       !order.content.startsWith(marker+'\n')||!body.includes(order.content)||body.indexOf(marker)!==body.lastIndexOf(marker))return null;
    var ink=Array.isArray(game.qijuHistory)?game.qijuHistory.filter(x=>x?._edictRef===e.id):[];
    var q=ink[0];
    if(ink.length!==1||q.turn!==e.turn||q.time!==e.time||q.category!=='诏令'||
       q.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+body)return null;
    return e;
  }
  function filterRetiredGranaryDraft(game,text) {
    if(typeof text!=='string'||!text)return text;
    var editorEcho=false;
    for(var e of Array.isArray(game.edicts)?game.edicts:[]){
      if(!retiredOriginalPaper(game,e))continue;
      if(retiredGranaryStartPaper(game,e)){
        var paid=ordersById(game,e._nativeGranaryStartOrigin.order);
        if(text===e.text||text===paid.content)editorEcho=true;
        continue;
      }
      var o=ordersById(game,e._nativeGranaryDeferralOrigin.order);
      if(!text.includes('〔营造案 '+o.id+'〕'))continue;
      // The matching editor copy is not a second instruction. Leave the
      // unique new formal original to the ordinary decree collector.
      if(text===o.content||text===e.text||uniqueGranaryReissue(game,o)?.text===text)editorEcho=true;
      else throw new Error('原义仓缓办已经封存，请从这份新草稿删去旧案号，或另颁明确原令。');
    }
    return editorEcho?'':text;
  }
  function granaryDeferralBasis(game,id,done=false) {
    var live=root.GM,R=TM.Referee,seat=R?.Pending?.playerSeat?.(live),scope=identity(game);
    var papers=Array.isArray(game.edicts)?game.edicts.filter(x=>x?.id===id):[],edict=papers[0];
    var o=papers.length===1&&identifiedGranary(game,edict),origin=edict?._nativeGranaryDeferralOrigin;
    if(!seat?.ruler||!o||origin?.schema!==1||R.Writes?.localLedgerOwner?.()?.id!==seat.f.id||
       origin.edict!==id||origin.order!==o.id||origin.campaign!==scope.campaign||origin.actor!==seat.a.id||
       origin.actor!==game.playerCharacterId||origin.faction!==seat.f.id||o.region.faction!==seat.f.id||
       origin.turn!==game.turn||origin.turn!==edict.turn||
       !(scope.timeline===origin.timeline||game._parentTimelineId===origin.timeline&&game._forkTurn===origin.turn))return null;
    var place=resolve(game,root.P,o.region),ink=Array.isArray(game.qijuHistory)?game.qijuHistory.filter(x=>x?._edictRef===id):[];
    var source=R.PublicHistory.sourceIsUnrestricted;
    if(!place||place.id!==origin.region||place.id!==o.region.id||place.factionId!==seat.f.id||place.name!==o.regionName||
       ink.length!==1||ink[0].category!=='诏令'||ink[0].time!==edict.time||ink[0].turn!==edict.turn||
       ink[0].content!=='【诏书·颁行天下·第'+edict.polishVersion+'次润色·'+edict.styleLabel+'】\n'+edict.text||
       !source(edict)||!source(origin)||!source(o)||!source(o.req)||!source(ink[0])||!source(place,{censusPlace:true})||
       (place.buildings!=null&&(!Array.isArray(place.buildings)||place.buildings.some(b=>b?._buildingOrderId===o.id||b?.name===o.req.name))))return null;
    if(done?!retiredOriginalPaper(game,edict)||o.status!=='deferred'||JSON.stringify(o.receipt)!==JSON.stringify(o._nativeGranaryDeferred.receipt):
       o.status!=='draft'||o.receipt!==null||o.issue!=null||o._nativeGranaryDeferred)return null;
    var jurisdiction=granaryJurisdiction(game,o,place,seat.f);
    if(!jurisdiction||origin.jurisdiction!==JSON.stringify(jurisdiction))return null;
    var {status,receipt,issue,_nativeGranaryDeferred,...original}=o;
    return {o,edict,origin,proof:JSON.stringify([edict,ink[0],original,place.id,place.factionId,place.name,place.buildings||[]])};
  }
  function granaryDeferralOffer(game) {
    var exact=(Array.isArray(game.edicts)?game.edicts:[]).filter(e=>e?.turn===game.turn&&e.status==='promulgated'&&!retiredOriginalPaper(game,e)&&!TM.TaxPolicy?.retiredOriginalPaper?.(game,e)&&!TM.Referee?.SpringMarket?.retiredMarketPaper?.(game,e));
    var x=exact.length===1&&granaryDeferralBasis(game,exact[0].id);
    return x?Object.freeze({edict:x.edict.id,order:x.o.id,proof:x.proof,region:x.o.regionName}):null;
  }
  function deferOriginalGranary(ctx,offer,receipt) {
    var ref=TM.Referee?.Turn?.current?.(ctx),G=ref?.g,P=ref?.p;
    if(!ref?.configured?.clockWindow||ref.configured.granary!==offer||!/^r[1-9]\d{0,9}$/.test(receipt))return null;
    var guards=TM.AIChange?.WriteGuards;
    var applied=guards?.runAtomicMutation?.(function(){
      var x=granaryDeferralBasis(G,offer.edict),scope=identity(G);
      if(!x||x.o.id!==offer.order||x.proof!==offer.proof)return {ok:false};
      var batch={id:id(),campaign:scope.campaign,timeline:scope.timeline,turn:G.turn,loadGen:root._tmLoadGen||0,ids:[x.o.id],_quiet:true};
      Object.defineProperties(batch,{gm:{value:G},project:{value:P}});
      function unchanged(){return JSON.stringify([G.guoku,G.neitang,G.activeProjects,G.adminHierarchy,G._publicTreasuryTransfers]);}
      var before=unchanged();
      x.o.issue={batchId:batch.id,campaign:batch.campaign,timeline:batch.timeline,turn:batch.turn};
      x.o.status='submitted';
      var result=execute(G,P,batch,{requestId:x.o.id,decision:'defer',reason:'依本位原旨，本案暂缓兴工。'});
      if(!result?.ok||result.changed||result.receipt?.status!=='deferred'||result.receipt.committed!==false||unchanged()!==before)
        return {ok:false};
      x.o._nativeGranaryDeferred={...x.origin,schema:1,number:receipt,receipt:copy(result.receipt)};
      return granaryDeferralRetained(G,offer,receipt)?{ok:true,text:'「'+offer.region+'义仓」据原旨记缓办，未开工、未拨款。'}:{ok:false};
    });
    return applied?.ok?applied:null;
  }
  function granaryDeferralRetained(game,offer,receipt,saved) {
    function same(world){
      var x=granaryDeferralBasis(world,offer.edict,true);
      return !!x&&x.o.id===offer.order&&x.proof===offer.proof&&x.o._nativeGranaryDeferred.number===receipt;
    }
    return game===root.GM&&same(game)&&(saved===undefined||same(saved));
  }

  // Spending requires a fresh uncosted regional proposal and a separately
  // issued sovereign decision fixing BOTH amount and duration. A deferred
  // old order, another original, or an appraisal is not this authority.
  function granaryStartTerms(game,edict,historical=false){
    var ids=edict?.buildingOrderRefs,scope=identity(game);
    var o=Array.isArray(ids)&&ids.length===1&&ordersById(game,ids[0]);
    if(!o||!scope.campaign||!scope.timeline||o.campaign!==scope.campaign||o.createdTurn!==edict.turn||
       o.req?.name!=='义仓'||o.req.category!=='economic'||o.appraisal!==null||o._nativeGranaryDeferred||
       !['备荒存粮','储粮备荒','储粮赈济'].includes(o.req.description)||
       typeof o.regionName!=='string'||!/^\p{Script=Han}{2,20}$/u.test(o.regionName)||
       edict.source!=='polish'||(edict.status!=='promulgated'&&!(historical&&edict.status==='draft'))||!Array.isArray(edict._chainEffects)||edict._chainEffects.length||
       typeof edict.text!=='string'||edict.buildingBindingText!==edict.text)return null;
    var original='〔营造案 '+o.id+'〕\n于 '+o.regionName+' 修建【自定义 · economic（经济）】义仓：'+o.req.description+
      '。——请AI判定此建筑的合理性、成本、工期与实际效果。';
    if(o.content!==original)return null;
    var body=edict.text.startsWith('【经济】')?edict.text.slice(4):edict.text;
    if(!body.startsWith(original+'\n'))return null;
    var m=/^准本案立项兴工，国库实拨银([1-9]\d{0,7})两，工期([1-9]|1[0-2])回合。$/u.exec(body.slice(original.length+1));
    return m?{o,cost:Number(m[1]),duration:Number(m[2])}:null;
  }
  function startTreasury(g){
    var t=g.guoku,m=t?.ledgers?.money;
    return root.FiscalEngine?.explicitCentralMoneyUnit?.(g)==='两'&&Number.isFinite(m?.stock)&&Number.isFinite(m.thisTurnOut)&&t.money===m.stock&&t.balance===m.stock?m:null;
  }
  function granaryStartOrigin(g,e){
    var R=TM.Referee,seat=R?.Pending?.playerSeat?.(g),q=granaryStartTerms(g,e),o=q?.o;
    var place=o&&resolve(g,root.P,o.region),source=R?.PublicHistory?.sourceIsUnrestricted;
    if(g!==root.GM||!o||!seat?.ruler||root.FiscalEngine?.explicitCentralMoneyUnit?.(g)!=='两'||R.Writes?.localLedgerOwner?.()?.id!==seat.f.id||
       !g._campaignId||!g._timelineId||o.originTimeline!==g._timelineId||e.turn!==g.turn||
       o.status!=='draft'||o.receipt!==null||o.issue!=null||o.region?.faction!==seat.f.id||
       !place||place.id!==o.region.id||place.name!==o.regionName||place.factionId!==seat.f.id||
       !source?.(e)||!source(o)||!source(o.req)||!source(place,{censusPlace:true}))return null;
    var jurisdiction=granaryJurisdiction(g,o,place,seat.f);
    return jurisdiction?{schema:1,campaign:g._campaignId,timeline:g._timelineId,actor:seat.a.id,side:seat.f.id,
      turn:g.turn,edict:e.id,order:o.id,region:place.id,cost:q.cost,duration:q.duration,jurisdiction:JSON.stringify(jurisdiction)}:null;
  }
  function retiredGranaryStartPaper(g,e){
    var p=e?._nativeGranaryStartOrigin,o=p&&ordersById(g,p.order),s=o?._nativeGranaryStarted;
    return !!(p?.schema===1&&s?.schema===1&&p.edict===e.id&&p.campaign===g._campaignId&&s.edict===e.id&&
      s.original===JSON.stringify(p)&&o.status==='applied'&&o.id===s.order&&s.receipt===JSON.stringify(o.receipt)&&
      o.receipt?.requestId===o.id&&o.receipt.status==='applied'&&o.receipt.committed&&
      o.receipt.spent?.money===p.cost&&o.receipt.spent.deficit===0);
  }
  function granaryStartBasis(g,id,done=false){
    var R=TM.Referee,seat=R.Pending.playerSeat(root.GM),source=R.PublicHistory.sourceIsUnrestricted;
    var list=(Array.isArray(g.edicts)?g.edicts:[]).filter(e=>e?.id===id),e=list[0],
      p=e?._nativeGranaryStartOrigin,terms=list.length===1&&granaryStartTerms(g,e),o=terms?.o;
    if(!o||p?.schema!==1||!seat?.ruler||R.Writes?.localLedgerOwner?.()?.id!==seat.f.id||
       p.campaign!==g._campaignId||p.actor!==g.playerCharacterId||p.actor!==seat.a.id||p.side!==seat.f.id||
       p.edict!==e.id||p.order!==o.id||p.region!==o.region.id||p.side!==o.region.faction||p.turn!==g.turn||
       p.turn!==e.turn||p.cost!==terms.cost||p.duration!==terms.duration||
       !(p.timeline===g._timelineId||g._parentTimelineId===p.timeline&&g._forkTurn===p.turn)||
       ![e,p,o,o.req].every(row=>source(row))||e.withdrawn||e._withdrawn||e.revoked||e.cancelled||
       (g.letters||[]).some(l=>l?._edictId===e.id))return null;
    var ink=(Array.isArray(g.qijuHistory)?g.qijuHistory:[]).filter(n=>n?._edictRef===id),n=ink[0];
    var place=resolve(g,root.P,o.region),money=startTreasury(g);
    if(ink.length!==1||!source(n)||n.category!=='诏令'||n.turn!==e.turn||n.time!==e.time||
       n.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text||
       !place||place.id!==p.region||place.factionId!==p.side||place.name!==o.regionName||
       !source(place,{censusPlace:true})||!source(g.guoku)||!source(money)||!money||
       place.buildings!=null&&!Array.isArray(place.buildings)||
       JSON.stringify(granaryJurisdiction(g,o,place,seat.f))!==p.jurisdiction)return null;
    var hits=(place.buildings||[]).filter(b=>b?._buildingOrderId===o.id||b?.name===o.req.name),build=hits[0];
    if(done?(!retiredGranaryStartPaper(g,e)||hits.length!==1||!source(build)||build._buildingOrderId!==o.id||
      build.name!=='义仓'||build.status!=='building'||build.costActual!==p.cost||build.timeActual!==p.duration||
      build.remainingTurns!==p.duration||build.startTurn!==p.turn||build._globalRuleSpec):
      (o.status!=='draft'||o.receipt!==null||o.issue!=null||o._nativeGranaryStarted||hits.length||money.stock<p.cost))return null;
    var {issue,status,receipt,_nativeGranaryStarted,...original}=o;
    return {o,e,p,place,money,build,proof:JSON.stringify([e,n,original,place.id,place.name,place.factionId])};
  }
  function granaryStartOffer(g){
    var entries=(Array.isArray(g.edicts)?g.edicts:[]).filter(e=>e?.status==='promulgated'&&e.turn===g.turn&&!retiredOriginalPaper(g,e)),
      x=g===root.GM&&entries.length===1&&granaryStartBasis(g,entries[0].id);
    return x?Object.freeze({edict:x.e.id,order:x.o.id,region:x.place.name,cost:x.p.cost,duration:x.p.duration,
      proof:x.proof,treasury:JSON.stringify(g.guoku),buildings:JSON.stringify(x.place.buildings||[])}):null;
  }
  function startOriginalGranary(ctx,offer,receipt){
    var ref=TM.Referee.Turn.current(ctx),g=ref.g,project=ref.p,win=ref.configured?.clockWindow;
    if(!win||ref.configured.granaryStart!==offer||!/^r[1-9]\d{0,9}$/.test(receipt))return null;
    return TM.AIChange?.WriteGuards?.runAtomicMutation?.(function(){
      var cur=granaryStartOffer(g),x=granaryStartBasis(g,offer.edict);
      if(!x||JSON.stringify(cur)!==JSON.stringify(offer))return {ok:false};
      var batch={id:id(),campaign:x.p.campaign,timeline:g._timelineId,turn:g.turn,loadGen:root._tmLoadGen||0,
        ids:[x.o.id],_quiet:true};
      Object.defineProperties(batch,{gm:{value:g},project:{value:project}});
      var stock=x.money.stock,out=x.money.thisTurnOut;
      x.o.status='submitted';x.o.issue={batchId:batch.id,turn:batch.turn,campaign:batch.campaign,timeline:batch.timeline};
      var landed=execute(g,project,batch,{requestId:x.o.id,decision:'approve',costActual:offer.cost,
        timeActual:offer.duration,effectsStructured:{},reason:'依已颁原旨实拨立项，未完工。'});
      var money=startTreasury(g);
      if(!landed?.ok||!landed.changed||!landed.receipt?.committed||landed.receipt.spent?.money!==offer.cost||
         landed.receipt.spent.deficit!==0||!money||money.stock!==stock-offer.cost||money.thisTurnOut!==out+offer.cost||
         JSON.stringify(x.place.buildings.filter(b=>b._buildingOrderId!==offer.order))!==offer.buildings)return {ok:false};
      var stamp={schema:1,original:JSON.stringify(x.p),edict:x.e.id,order:x.o.id,number:receipt,
        day:win.toDay,receipt:JSON.stringify(landed.receipt),unit:'两'};
      x.o._nativeGranaryStarted=stamp;
      var after=granaryStartBasis(g,offer.edict,true);
      if(!after||after.proof!==offer.proof)return {ok:false};
      return {ok:true,stamp,build:JSON.stringify(after.build),money:JSON.stringify(g.guoku),
        fact:offer.region+'义仓已据原旨立项开工，国库实付'+offer.cost+'两，工期'+offer.duration+'回合，未完工。'};
    });
  }
  function granaryStartRetained(g,offer,out,saved){
    function same(world){
      var x=granaryStartBasis(world,offer.edict,true);
      return x&&x.proof===offer.proof&&JSON.stringify(x.o._nativeGranaryStarted)===JSON.stringify(out.stamp)&&
        JSON.stringify(x.build)===out.build&&JSON.stringify(world.guoku)===out.money&&
        JSON.stringify(x.place.buildings.filter(b=>b._buildingOrderId!==offer.order))===offer.buildings;
    }
    return !!(g===root.GM&&out?.ok&&same(g)&&(saved===undefined||same(saved)));
  }
  // Construction remains owned by the existing works engine. These records
  // witness a native month-end completion; no route here can start work or pay.
  function completionOriginal(g,o) {
    const src=TM.Referee?.PublicHistory?.sourceIsUnrestricted,s=o?._nativeGranaryStarted;
    if(!s||root.FiscalEngine?.explicitCentralMoneyUnit?.(g)!=='两'||(Object.hasOwn(s,'unit')&&s.unit!=='两')||
       !Array.isArray(g.edicts)||!Array.isArray(g.qijuHistory))return null;
    const es=g.edicts.filter(e=>e?.id===s.edict),e=es[0],p=e?._nativeGranaryStartOrigin;
    const terms=es.length===1&&granaryStartTerms(g,e,true);
    if(!src||!terms||terms.o!==o||!p||!retiredGranaryStartPaper(g,e)||p.region!==o.region?.id||
       p.side!==o.region?.faction||p.turn!==e.turn||p.turn!==o.createdTurn||
       p.cost!==terms.cost||p.duration!==terms.duration||!Number.isSafeInteger(s.day)||
       s.day<=0||s.day>g.clock?.lastInferenceDay||!/^r[1-9]\d{0,9}$/.test(s.number)||
       e._withdrawn||e.withdrawn||e.revoked||e.cancelled||(g.letters||[]).some(l=>l?._edictId===e.id)||
       ![o,o.req,o.receipt,p,e].every(row=>src(row)))return null;
    const ns=(g.qijuHistory||[]).filter(n=>n?._edictRef===e.id),n=ns[0],place=resolve(g,root.P,o.region);
    const f=TM.Referee?.Writes?.find?.('fac',p.side)?.it;
    if(ns.length!==1||!src(n)||n.category!=='诏令'||n.turn!==e.turn||n.time!==e.time||
       n.content!=='【诏书·颁行天下·第'+e.polishVersion+'次润色·'+e.styleLabel+'】\n'+e.text||
       !place||place.id!==p.region||place.name!==o.regionName||place.factionId!==p.side||
       f?.id!==p.side||!src(place,{censusPlace:true})||JSON.stringify(granaryJurisdiction(g,o,place,f))!==p.jurisdiction)return null;
    const hits=(place.buildings||[]).filter(b=>b?._buildingOrderId===o.id||b?.name==='义仓'),b=hits[0];
    if(hits.length!==1||!src(b)||b._buildingOrderId!==o.id||b.name!=='义仓'||b.costActual!==p.cost||
       b.timeActual!==p.duration||b.startTurn!==p.turn||b._globalRuleSpec)return null;
    return {o,p,e,place,b,start:JSON.stringify([p,s]),key:JSON.stringify([p,s,e.id,e.text,n.id,n.content,place.id,place.name])};
  }
  function collectNativeGranaryCompletion(g,prior,day){
    if(g!==root.GM||g.turn!==prior||TM.SimTime?.now(g)!==day)return null;
    let found=[];
    for(const o of book(g)){
      const x=completionOriginal(g,o);
      if(x&&!o._nativeGranaryCompletion&&x.b.status==='building'&&x.b.remainingTurns===1&&x.b.appliedTurn==null)found.push(x);
    }
    if(!found.length)return null;
    const observed=new Set();
    return {note(place,b){
      for(const x of found)if(x.place.id===place?.id&&x.b===b)observed.add(x);
    },seal(month){
      if(g!==root.GM||g.turn!==prior+1||!month||TM.SimTime.now(g)!==day||TM.Clock.configuredMonthlyReceipt(g)!==month)return;
      for(const before of observed){
        const x=completionOriginal(g,before.o);
        if(x?.b===before.b&&x.key===before.key&&x.b.status==='completed'&&x.b.remainingTurns===0&&x.b.appliedTurn===g.turn)
          x.o._nativeGranaryCompletion={schema:1,order:x.o.id,campaign:x.p.campaign,timeline:g._timelineId,
            actor:x.p.actor,side:x.p.side,day,turn:g.turn,month,source:x.key};
      }
      found=[];observed.clear();
    }};
  }
  function completionViewer(g,x){
    const seat=TM.Referee?.Pending?.playerSeat?.(root.GM);
    return !!(seat?.ruler&&seat.a.id===x.p.actor&&seat.f.id===x.p.side&&
      g.playerCharacterId===x.p.actor&&TM.Referee?.Writes?.localLedgerOwner?.()?.id===x.p.side&&
      root.__newui?.game?.perspective?.()?.previewing===false);
  }
  function completionMonth(g,x){
    const s=x.o._nativeGranaryCompletion,days=TM.Clock?.MONTHLY_DAYS;
    return s?.schema===1&&TM.Referee.PublicHistory.sourceIsUnrestricted(s)&&s.order===x.o.id&&
      s.campaign===x.p.campaign&&s.source===x.key&&s.actor===x.p.actor&&s.side===x.p.side&&
      Number.isSafeInteger(s.turn)&&s.turn>x.p.turn&&s.turn<=g.turn&&Number.isSafeInteger(s.day)&&
      s.day>=days&&s.day<=g.clock?.lastMonthlyDay&&
      s.month===JSON.stringify(['monthly:'+(s.turn-1)+':'+s.day,s.turn-1,s.turn,s.day,s.day,days,s.day-days])&&
      x.b.appliedTurn===s.turn&&x.b.remainingTurns===0&&['completed','damaged','neglected'].includes(x.b.status)?s:null;
  }
  function granaryCompletionPreview(g,rolled){
    const matches=[];
    for(const o of book(g)){
      const x=completionOriginal(g,o),s=x&&completionMonth(g,x);
      if(s&&completionViewer(g,x)&&!s.annal&&s.day===rolled.day&&s.month===rolled.receipt&&s.turn===g.turn&&
         s.timeline===g._timelineId)matches.push({id:o.id,start:x.start,source:s.source,day:s.day,month:s.month});
    }
    return matches.length===1?Object.freeze(matches[0]):null;
  }
  function pastGranaryCompletion(g,seal){
    const rows=[];
    for(const o of book(g)){
      const x=completionOriginal(g,o);
      if(x&&x.b.status==='building'&&x.b.remainingTurns===1&&x.b.appliedTurn==null&&!o._nativeGranaryCompletion&&
         seal.to>=o._nativeGranaryStarted.day)rows.push({id:o.id,start:x.start,source:x.key});
    }
    return rows.length?Object.freeze(rows.map(Object.freeze)):null;
  }
  function granaryCompletionCandidate(g,rolled,previous,offered){
    const now=granaryCompletionPreview(g,rolled);
    if(!now||JSON.stringify(now)!==JSON.stringify(offered)||
       previous?.filter(r=>r?.id===now.id&&r.start===now.start&&r.source===now.source).length!==1)return null;
    const x=completionOriginal(g,ordersById(g,now.id));
    return Object.freeze({...now,receipt:'native-granary-completion:'+now.id,
      fact:'第 '+now.day+' 日，'+x.place.name+'义仓据原营造单工竣；未记开仓或赈发。'});
  }
  function fileGranaryCompletion(g,win,basis){
    const x=completionOriginal(g,ordersById(g,basis.id)),s=x&&completionMonth(g,x);
    if(!s||s.annal||!completionViewer(g,x)||s.day!==basis.day||s.month!==basis.month||s.source!==basis.source||s.turn!==win.turn)return null;
    const annal={schema:1,day:s.day,turn:s.turn,month:s.month,receipt:basis.receipt,source:s.source,
      timeline:g._timelineId,campaign:g._campaignId,actor:s.actor,side:s.side,sequence:win.inferenceSeq+1};
    s.annal=annal;
    return Object.freeze({...annal});
  }
  function granaryCompletionRetained(g,basis,annal,saved){
    function same(G){
      const x=completionOriginal(G,ordersById(G,basis.id)),s=x&&completionMonth(G,x);
      return !!(s&&completionViewer(G,x)&&s.day===basis.day&&s.month===basis.month&&s.source===basis.source&&
        x.start===basis.start&&JSON.stringify(s.annal)===JSON.stringify(annal));
    }
    return same(g)&&(saved===undefined||same(saved));
  }
  function filedGranary(g,o){
    const x=completionOriginal(g,o),s=x&&completionMonth(g,x),a=s?.annal;
    if(!s||!a||!completionViewer(g,x)||!TM.Referee.PublicHistory.sourceIsUnrestricted(a)||a.schema!==1||
       a.campaign!==g._campaignId||a.timeline!==s.timeline||a.actor!==s.actor||a.side!==s.side||
       a.day!==s.day||a.turn!==s.turn||a.month!==s.month||a.source!==s.source||
       a.receipt!=='native-granary-completion:'+o.id||!Number.isSafeInteger(a.sequence)||a.sequence<1||
       a.sequence>g.clock?.inferenceSeq)return null;
    return {x,s,a};
  }
  function filedGranaryRecap(g,receipt,sequence){
    const found=book(g).filter(o=>o?._nativeGranaryCompletion?.annal?.receipt===receipt);
    const e=found.length===1&&filedGranary(g,found[0]);
    if(!e||e.a.sequence!==sequence)return null;
    const {x,s,a}=e;
    return {day:s.day,turn:s.turn,month:s.month,timeline:a.timeline,
      text:'第 '+s.day+' 日，'+x.place.name+'义仓据原营造单工竣，不记开仓或赈发。',
      proof:JSON.stringify([x.key,s])};
  }
  function readGranaryCompletionAnnals(g){
    if(g!==root.GM||!g?.running||g.busy||g._endTurnBusy||g._endTurnCommitPending||g._loadHydrationPending||
       g._clockMonthlyBusy||root._tmActiveLoadTransaction||root._tmWorldRollbackActive||
       TM.RefereeRehearsalStorage?.name||TM.Referee?.Rehearsal?.partition?.()||TM.Endturn?.SaveReconcile?.archiveWritesBlocked?.())return [];
    const rows=[];
    for(const o of book(g)){
      const e=filedGranary(g,o);
      if(!e)continue;
      const {x,s}=e;
      rows.push({id:'native-granary-annal:'+o.id,title:x.place.name+'义仓工竣',day:s.day,turn:s.turn,
        text:'原义仓营造已据本月实账工竣，不记开仓或赈发。'});
    }
    return rows.sort((a,b)=>b.day-a.day).slice(0,20);
  }
  function collect(game, project, edicts) {
    var text = ['political','military','diplomatic','economic','other'].map(function(k) { return edicts[k] || ''; }).join('\n\n');
    var parsed = draftRefs(game, text), refs = parsed.refs;
    if (parsed.errors.length) throw new Error(parsed.errors.join('；'));
    function retired(key) {
      return (game.edicts||[]).some(function(e){
        return e?._nativeGranaryDeferralOrigin?.order===key&&retiredOriginalPaper(game,e);
      });
    }
    function alreadyStarted(key){
      return (game.edicts||[]).some(e=>e?._nativeGranaryStartOrigin?.order===key&&retiredGranaryStartPaper(game,e));
    }
    refs=refs.filter(key=>!retired(key)&&!alreadyStarted(key));
    var fixedSilver=Object.create(null);
    (game.edicts || []).forEach(function(e) {
      if (!e || retiredOriginalPaper(game,e) || e.status !== 'promulgated' || e.turn !== game.turn || !String(edicts.decree || '').includes(e.text)) return;
      // ★ 2026-09-18·双补丁叠加（修玩家「已颁行诏书的营造绑定已变化」死档）
      //
      // 补丁 1·refs 为空直接跳过（另一 AI 贡献·最小防线保留方案）
      //   病灶：「无营造案的普通诏书」也走 binding 校验——refs=[] + binding='' 时 ''!==text 恒成立
      //   会被当成「营造绑定已变化」误伤拦截。refs 空 = 无事可核·直接跳过。
      //
      // 补丁 2·refs 非空但 binding 失配时自愈（本方·救存量存档）
      //   玩家存档里已经落盘的 edict 可能 refs=[某营造案] 但 binding=''（早期漏写/合并微调），
      //   让它 throw 就是死档。refs 是权威索引（营造案 ID 直接指工程），binding 只是 stale 快照——
      //   binding 不准时收编 refs 而非逼玩家重返档。console.warn 留痕。
      //
      // 两道补丁缺一不可：补丁 1 救「普通诏书误伤」·补丁 2 救「refs 非空 + binding 空」存量档。
      var _refsArr = Array.isArray(e.buildingOrderRefs) ? e.buildingOrderRefs : [];
      _refsArr=_refsArr.filter(key=>!alreadyStarted(key));
      if (!_refsArr.length) return;   // 补丁 1·无营造案·无事可核
      // The legacy stale-binding repair cannot bootstrap proof for a
      // previously sealed granary. No marker without a linked new paper.
      var hasRetiredRef=_refsArr.some(retired);
      if (hasRetiredRef) {
        _refsArr=_refsArr.filter(function(key){
          return !retired(key)||uniqueGranaryReissue(game,ordersById(game,key))===e;
        });
        if (!_refsArr.length) return;
      }
      if (!hasRetiredRef && e.buildingBindingText !== e.text) {   // 补丁 2·只为普通旧案自愈，不补义仓原证
        try {
          console.warn('[building-orders] 诏书 binding 与当前 text 不一致·自动对齐 refs 权威·id=' + (e.id || '?') + '·binding.len=' + String(e.buildingBindingText || '').length + '·text.len=' + String(e.text || '').length);
          e.buildingBindingText = e.text || '';
        } catch(_healE) {}
      }
      // Preserve the exact fixed-silver authority of this submitted ordinary
      // batch, so a change while awaiting the reply cannot turn it into an
      // unpriced native-unit building. Do not infer it from old draft text.
      var pin=granaryStartTerms(game,e);
      if(pin&&_refsArr.includes(pin.o.id)){
        var key=pin.o.id;
        fixedSilver[key]=Object.hasOwn(fixedSilver,key)?null:Object.freeze({edict:e.id,text:e.text,cost:pin.cost,duration:pin.duration});
      }
      refs = refs.concat(_refsArr);
    });
    refs = Array.from(new Set(refs));
    var scope = identity(game), batch = { id: id(), campaign: scope.campaign, timeline: scope.timeline, turn: game.turn || 0, loadGen: root._tmLoadGen || 0, ids: [] };
    Object.defineProperties(batch, { gm:{value:game},project:{value:project},fixedSilver:{value:Object.freeze(fixedSilver)} });
    refs.forEach(function(key) {
      var order = ordersById(game, key);
      if (!order || order.campaign !== scope.campaign) throw new Error('诏书所附营造案身份不符');
      if (order.status === 'recovery_required') throw new Error('营造案账务回滚未完成，禁止重复开工');
    });
    refs.forEach(function(key) {
      var order = ordersById(game, key);
      order.issue = { batchId: batch.id, campaign: batch.campaign, timeline: batch.timeline, turn: batch.turn };
      if (order.status !== 'applied') order.status = 'submitted';
      batch.ids.push(key);
    });
    return batch;
  }
  function current(game, project, batch, agent) {
    var scope = game && identity(game), turn = game && game.turn || 0;
    return !!(batch && batch.gm === game && batch.project === project && batch.campaign === scope.campaign && batch.timeline === scope.timeline && batch.loadGen === (root._tmLoadGen || 0) &&
      (turn === batch.turn || (agent && turn === batch.turn + 1)));
  }
  function issued(game, batch, key) {
    var o = ordersById(game, key);
    return o && batch.ids.indexOf(key) >= 0 && o.issue && o.issue.batchId === batch.id ? o : null;
  }
  function prompt(game, batch, agent) {
    if (!batch || !batch.ids.length) return '';
    var rows = batch.ids.map(function(key) {
      var o = issued(game, batch, key); if (!o) throw new Error('营造批次身份失效');
      return { requestId: o.id, region: o.regionName, name: o.req.name, category: o.req.category, alreadyApplied: o.status === 'applied',
        description: String(o.req.description || '').slice(0, 800), appraisal: o.appraisal };
    });
    return '\n【本回合已颁行的营造案·必须逐案核办】\n' + JSON.stringify(rows) + '\n' +
      (agent ? '每案必须调用 building_project，带 requestId 和 decision。' : '必须返回 building_decisions 数组，每案一条：{"requestId":"案号","decision":"approve|defer|reject","reason":"本回合裁定原因"}。') +
      'approve准行/defer缓行/reject驳回，实际本回合诏意优先，若取消/缓办则据实驳回/缓行，核议仅为参考，未裁定不得在叙事声称已开工。已核议的费用/工期/效果可直接引用；如调整请给 costActual、timeActual、effectsStructured；无核议者准行必须给费用与工期。案号固定地区身份，不要重新猜地名。营造造价由专用账本入口一次扣付，禁止又在 fiscal_adjustments/changes/adjust_treasury 记同笔支出。不要另报同案 building_changes/project_updates 或 record_construction_events。\n';
  }
  function matching(game, project, batch, value) {
    if (!batch) return null;
    if (value.requestId) return issued(game, batch, value.requestId) || null;
    var name = value.type || value.name, region = value.territory || value.region;
    var rows = batch.ids.map(function(key) { return issued(game, batch, key); }).filter(function(o) {
      var d = o && resolve(game, project, o.region);
      return o && name === o.req.name && region != null && region !== '' && (region === o.regionName || (d && (region === d.name || (d.id && String(region) === String(d.id)))));
    });
    return rows.length === 1 ? rows[0] : null;
  }
  function remember(obj, key) {
    var descriptor = Object.getOwnPropertyDescriptor(obj, key), original = obj[key];
    var value = original === undefined ? undefined : copy(original);
    return function() {
      if (!descriptor) { delete obj[key]; return; }
      if (original && typeof original === 'object' && value && typeof value === 'object') {
        Object.keys(original).forEach(function(k) { delete original[k]; });
        Object.keys(value).forEach(function(k) { Object.defineProperty(original, k, { value: value[k], writable: true, configurable: true, enumerable: true }); });
        if (Array.isArray(original)) original.length = value.length;
      }
      Object.defineProperty(obj, key, descriptor);
    };
  }
  function execute(game, project, batch, decision, agent) {
    if (!current(game, project, batch, agent)) return { ok: false, reason: '营造回包已过期，未写入当前世界' };
    var o = issued(game, batch, decision.requestId);
    if (!o) return { ok: false, reason: '营造案未由本回合原诏书提交' };
    function record(status, reason, extra) { return feedback(game, o, status, reason, extra, batch._quiet); }
    if (Object.isFrozen(o)) return { ok: false, reason: '营造回执只读，未开工' };
    if (o.status === 'applied') return { ok: true, changed: false, receipt: o.receipt, reason: '同案已执行，不重复扣款' };
    if (o.status === 'recovery_required') return { ok: false, reason: '营造账务待恢复，禁止重试扣款' };
    if (decision.decision === 'reject' || decision.decision === 'defer') return record(decision.decision === 'reject' ? 'rejected' : 'deferred', decision.reason || '有司未准本回合兴工');
    if (decision.decision !== 'approve') return record('unresolved', '模型未给出有效裁定，未开工');
    if(batch.fixedSilver&&Object.hasOwn(batch.fixedSilver,o.id)){
      var pin=batch.fixedSilver[o.id],papers=pin&&(game.edicts||[]).filter(e=>e?.id===pin.edict&&e.turn===batch.turn);
      var e=papers?.length===1&&papers[0],q=e&&granaryStartTerms(game,e);
      if(!q||q.o!==o||e.text!==pin.text||q.cost!==pin.cost||q.duration!==pin.duration||
         Number(decision.costActual)!==pin.cost||Number(decision.timeActual)!==pin.duration||
         root.FiscalEngine?.explicitCentralMoneyUnit?.(game)!=='两')
        return record('unresolved','未核明原旨银两、费用或工期，未开工');
    }
    var div = resolve(game, project, o.region);
    if (!div) return record('unresolved', '原地区已变更或身份有歧义，未开工');
    if (div.buildings != null && !Array.isArray(div.buildings)) return record('unresolved', '该地建筑账格式损坏，未开工');
    var existing = (div.buildings || []).find(function(b) { return b && (b._buildingOrderId === o.id || b.name === o.req.name); });
    if (existing) return record('unresolved', '该地已有同名工程，未重复扣款或另建');
    var ap = copy(o.appraisal || {});
    ['costActual','timeActual','effectsStructured','judgedEffects','globalRule'].forEach(function(k) { if (decision[k] !== undefined) ap[k] = copy(decision[k]); });
    if (!['costActual','timeActual'].every(function(k) { return (typeof ap[k] === 'number' || (typeof ap[k] === 'string' && ap[k].trim())) && isFinite(Number(ap[k])) && Number(ap[k]) >= 0; })) return record('unresolved', '裁定缺少有效费用或工期，未开工');
    var CBA = TM.CustomBuildAgent, BW = TM.BuildingWorks;
    if (!CBA || !BW || typeof CBA.approveBuild !== 'function' || typeof BW.sanitizeStructuredFx !== 'function') return record('unresolved', '正式营建引擎未就绪，未开工');
    ap.costActual = Number(ap.costActual); ap.timeActual = Number(ap.timeActual); ap.feasibility = '合理';
    var talent = ap.effectsStructured && ap.effectsStructured.talentSource;
    ap.effectsStructured = BW.sanitizeStructuredFx(ap.effectsStructured || {}, ap.costActual) || {};
    if (talent && CBA._normalizeTalentSource) ap.effectsStructured.talentSource = CBA._normalizeTalentSource(talent);
    var restore = [];
    try {
      // Small domain transaction only: no whole-world clone, no live-player file access.
      restore = [remember(game, 'guoku'), remember(game, '_pendingCustomBuilds'), remember(div, 'buildings'), remember(o, 'status'), remember(o, 'receipt')];
      if (Object.isFrozen(o) || (div.buildings && Object.isFrozen(div.buildings))) throw new Error('营造账只读');
      var result = CBA.approveBuild(div.name, ap, o.req, { P: project, GM: game, div: div });
      if (!result || !result.ok || !result.building) throw new Error((result && result.reason) || '正式开工失败');
      result.building._buildingOrderId = o.id;
      if (typeof batch.fault === 'function') batch.fault('after-building'); // isolated fault injection; absent in normal batches
      var stock = game.guoku;
      if (ap.costActual > 0 && (!stock || !stock.ledgers || stock.balance !== stock.money || stock.money !== stock.ledgers.money.stock)) throw new Error('国库账本回执不一致');
      var paid = record('applied', decision.reason || '有司准行，已据正式账落款立项', { spent: result.spent, buildingName: result.building.name, regionId: o.region.id });
      try { (game._edictSuggestions || []).forEach(function(s) { if (s.buildingOrderId === o.id) s.used = true; }); }
      catch (e) { console.warn('[building-orders] 已开工；建议列表刷新失败'); }
      return paid;
    } catch (error) {
      try { restore.reverse().forEach(function(fn) { fn(); }); }
      catch (rollbackError) { return record('recovery_required', '开工失败且回滚未完成，已停止自动重试：' + rollbackError.message); }
      return record('unresolved', '开工失败，未保留本次扣款和建筑：' + error.message);
    }
  }
  function decisions(game, project, batch, output) {
    var rows = Array.isArray(output.building_decisions) ? output.building_decisions.slice() : [];
    (Array.isArray(output.building_changes) ? output.building_changes : []).forEach(function(b) {
      var o = b && matching(game, project, batch, b);
      if (!o || rows.some(function(r) { return r && r.requestId === o.id; })) return;
      if (!/^(build|custom_build|start)$/.test(b.action || '')) return;
      rows.push(Object.assign({}, b, { requestId: o.id, decision: b.feasibility === '不合理' ? 'reject' : 'approve' }));
    });
    return rows;
  }
  function missing(game, project, batch, output) {
    if (!batch || !batch.ids.length) return [];
    var rows = decisions(game, project, batch, output || {});
    return batch.ids.filter(function(key) { return issued(game, batch, key).status !== 'applied' && !rows.some(function(r) { return r && r.requestId === key && /^(approve|defer|reject)$/.test(r.decision); }); });
  }
  function protectOutput(game, project, batch, output) {
    if (!batch || !batch.ids.length || !output) return;
    // Only explicit request IDs are owned here. Unrelated fiscal actions remain untouched.
    ['fiscal_adjustments','project_updates','changes'].forEach(function(k) {
      if (Array.isArray(output[k])) output[k] = output[k].filter(function(row) { return !ownedPayment(batch, row) && !(k === 'project_updates' && row && matching(game, project, batch, row)); });
    });
  }
  function ownedPayment(batch, row) {
    return !!(batch && row && batch.ids.some(function(key) { return row.requestId === key || String(row.reason || '').indexOf(key) >= 0; }));
  }
  function apply(game, project, batch, output, agent) {
    output = output || {};
    if (!batch || !batch.ids.length) return [];
    var rows = decisions(game, project, batch, output || {}), receipts = [];
    batch.ids.forEach(function(key) {
      var choices = rows.filter(function(r) { return r && r.requestId === key; });
      receipts.push(execute(game, project, batch, choices.length === 1 ? choices[0] : { requestId: key, decision: '', reason: '' }, agent));
    });
    if (Array.isArray(output.building_changes)) output.building_changes = output.building_changes.filter(function(b) { return b && !/^build-/.test(b.requestId || '') && !(/^(build|custom_build|start)$/.test(b.action || '') && matching(game, project, batch, Object.assign({}, b, { requestId: null }))); });
    return receipts;
  }
  function manages(game, name, region, batch) {
    return !!(batch && batch.ids.some(function(key) { var o = issued(game, batch, key); return o && o.req.name === name && (!region || region === o.regionName || String(region) === o.region.id); }));
  }
  function pending(game, batch) {
    return batch ? batch.ids.filter(function(key) { var o = issued(game, batch, key); return o && o.status === 'submitted'; }) : [];
  }
  function finish(game, project, batch, agent) {
    return pending(game, batch).map(function(key) { return execute(game, project, batch, { requestId: key, decision: '' }, agent); });
  }
  function begin(game, project, batch) {
    if (!batch || !batch.ids.length) return { commit: function() {}, rollback: function() {} };
    if (!current(game, project, batch, false)) throw new Error('营造批次已过期');
    if (writing.has(game)) throw new Error('营造核办正在提交，禁止并发重入');
    var undo = ['guoku','_pendingCustomBuilds','_buildingOrders','_edictSuggestions'].map(function(k) { return remember(game, k); });
    var prior = {}, snapshots = [];
    batch.ids.forEach(function(key) {
      var o = issued(game, batch, key); prior[key] = JSON.stringify(o.receipt);
      var d = resolve(game, project, o.region); if (!d) return;
      snapshots.push({ ref: copy(o.region), exists: Object.prototype.hasOwnProperty.call(d, 'buildings'), undefinedValue: d.buildings === undefined, buildings: d.buildings == null ? null : copy(d.buildings) });
    });
    writing.add(game);
    batch._quiet = true;
    return {
      commit: function() {
        delete batch._quiet;
        writing.delete(game);
        batch.ids.forEach(function(key) { var o = ordersById(game, key); if (o && o.receipt && JSON.stringify(o.receipt) !== prior[key]) announce(game, o, o.receipt); });
      },
      rollback: function() {
        delete batch._quiet;
        try {
        undo.reverse().forEach(function(fn) { fn(); });
        // The main applier can restore cloned P/GM trees; resolve live counterparts again.
        snapshots.forEach(function(s) {
          regionEntries(game, project, true).filter(function(e) { return s.ref.id ? e.ref.id === s.ref.id : e.ref.faction === s.ref.faction && JSON.stringify(e.ref.path) === JSON.stringify(s.ref.path); }).forEach(function(e) {
            if (!s.exists) delete e.div.buildings; else e.div.buildings = s.undefinedValue ? undefined : copy(s.buildings);
          });
        });
        } catch (error) {
          batch.ids.forEach(function(key) { var o = ordersById(game, key); try { if (o) { o.status = 'recovery_required'; o.receipt = { requestId: key, status: 'recovery_required', committed: false, reason: '主写回撤销失败，需核对账务后再试' }; } } catch (markError) {} });
          throw error;
        } finally { writing.delete(game); }
      }
    };
  }
  function verifyReceipts(game, project, receipts, narrative) {
    if (!Array.isArray(receipts) || !receipts.length) return false;
    return receipts.every(function(r) {
      var o = r && ordersById(game, r.requestId);
      if (!o || !o.receipt || JSON.stringify(r) !== JSON.stringify(o.receipt)) return false;
      if (r.status === 'recovery_required') return false;
      var d = resolve(game, project, o.region), exists = d && (d.buildings || []).some(function(b) { return b._buildingOrderId === o.id; });
      if (r.committed) return !!exists;
      if (exists) return false;
      var at = String(narrative || '').indexOf(o.req.name);
      var nearby = at < 0 ? '' : String(narrative).slice(Math.max(0, at - 15), at + o.req.name.length + 25);
      return !/已(?:经|然)?(?:开工|兴工|建成|落成|竣工)/.test(nearby);
    });
  }
  TM.BuildingOrders = { propose: propose, draftRefs: draftRefs, capturePolish: capturePolish, polishedRefs: polishedRefs,
    collect: collect, current: current, prompt: prompt, matching: matching, execute: execute, missing: missing,
    protectOutput: protectOutput, ownedPayment: ownedPayment, apply: apply, manages: manages,
    granaryDeferralOrigin:granaryDeferralOrigin,granaryDeferralOffer:granaryDeferralOffer,retiredOriginalPaper:retiredOriginalPaper,
    granaryStartOrigin,granaryStartOffer,startOriginalGranary,granaryStartRetained,
    collectNativeGranaryCompletion,granaryCompletionPreview,pastGranaryCompletion,granaryCompletionCandidate,
    fileGranaryCompletion,granaryCompletionRetained,readGranaryCompletionAnnals,filedGranaryRecap,
    deferOriginalGranary:deferOriginalGranary,granaryDeferralRetained:granaryDeferralRetained,filterRetiredGranaryDraft:filterRetiredGranaryDraft, resolve: resolve, list: book, pending: pending, finish: finish, begin: begin, verifyReceipts: verifyReceipts };
  if (typeof module !== 'undefined' && module.exports) module.exports = TM.BuildingOrders;
})(typeof window !== 'undefined' ? window : globalThis);
