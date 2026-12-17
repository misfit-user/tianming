/* 著卷 · 舆图。一个工作区、一份活动剧本、同源的保存和撤销历史。 */
(function(global){
  'use strict';
  const TM=global.TM=global.TM||{}, M=TM.ScrollAtlasModel;
  function create(api) {
    const {sheet,state,icon,E,app,adapter}=api;
    let el=null,view=null,idx=null,lease=null,level=0,realm=null,slice=null,selected=null,mode='',drawing=null;
    let multi=null,files=null,counselor=null,guardNext=null,menu=[],shown=40,working=false,lastFocus=null,timer=null,flashTimer=null;
    const $=s=>el?.querySelector(s);
    const active=()=>!!el;
    const blocked=()=>working || api.busy();
    const button=(k,label,ic='',cl='',attrs='')=>'<button type="button" data-atlas="'+k+'" class="'+cl+'" '+attrs+'>'+(ic?icon(ic):'')+label+'</button>';
    const ip=(k,label,ic,cl='')=>button(k,'',ic,'atIcon '+cl,'title="'+E(label)+'" aria-label="'+E(label)+'"');
    const swatch=(color,key)=>'<i class="atSwatch" aria-hidden="true" style="--swatch:'+(view?.realmPaint(color,key)||TM.ScrollAtlasView.ownershipKey(color,key))+'"></i>';
    const count=(n,what)=>'<span class="atCount">'+n+' '+what+'</span>';
    const nameOf=c=>E(c.label)+(c.sameName?'<small class="atId">'+E(c.id)+'</small>':'');
    const stateLine=()=>state.dirty?'有改动 · 未入库':state.currentProjectId?'已入案卷库':'尚未入库';
    function status(text,error=false) {
      const x=$('#atlasMessage');if(!x) return;
      x.dataset.tone=error?'error':'ok';x.textContent=text;x.hidden=!text;
      clearTimeout(timer);
      if(text) timer=setTimeout(()=>{if(el)x.hidden=true;},error?7000:3300);
    }
    function updateBar() {
      if(!el) return;
      for(const k of ['undo','redo']) {
        const b=$('[data-atlas="'+k+'"]'),item=state[k+'Stack'][0];
        b.disabled=!item;b.title=(k==='undo'?'撤销':'重做')+(item?' · '+item.type+' · '+item.detail:'');
      }
      $('#atlasStatus').textContent=stateLine();
      $('#atlasStatus').dataset.dirty=state.dirty?'yes':'no';
      $('[data-atlas="save"]').title='保存到案卷库 · Ctrl+S · '+stateLine();
    }
    // 读的是当前范围内已登记的地形，色标和纹样也来自画布，不补造地图记录。
    let legendShown=false,terrainRows=[],litTerrain='',lensesOpen=false,searchOpen=false;
    // Formal New UI: view lens and camera tier are independent. The workshop
    // deliberately offers only its own three edit-safe lenses.
    const lenses={
      land:['势力','势','各方疆域'],terrain:['地形','地','卷内地貌'],roads:['交通','路','州县通路']
    };
    const tiers=[['天','天下','各方疆域'],['省','省道','查看省道边界'],['府','府州','查看州县治所']];
    function terrainLegend(){
      const box=$('#atlasLegend');
      const showing=layer==='terrain'&&!mode&&!selected&&idx.cells.length;
      box.hidden=!showing;
      if(!showing){
        legendShown=false;terrainRows=[];litTerrain='';box.replaceChildren();return;
      }
      const groups=new Map(),cells=slice?.cells||realm?.cells||idx.cells;
      for(const c of cells){
        const label=M.terrainLabel(c.r.terrain)||'未登记';
        groups.set(label,(groups.get(label)||0)+1);
      }
      terrainRows=Array.from(groups,([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);
      const chosen=terrainRows.find(r=>r.name===litTerrain);
      if(!chosen)litTerrain='';
      const mark=r=>{
        const {color,path}=TM.ScrollAtlasView.terrainKey(r.name);
        return '<i class="atTone" style="--tone:'+color+'" aria-hidden="true">'+
          (path?'<svg viewBox="-26 -16 52 32"><path d="'+path+'"/></svg>':'')+'</i><span>'+E(r.name)+'</span>';
      };
      const row=(r,i)=>button('light:'+i,mark(r)+'<small>'+r.count+'</small>','','atLegendRow','aria-pressed="'+(r.name===litTerrain)+'" title="'+E(r.name)+' · '+r.count+' 处"');
      const active=chosen?'仅突出：'+chosen.name+' · '+chosen.count+' 处':'按地形突出显示';
      const short=chosen?mark(chosen)+'<small>'+chosen.count+' 处</small>':
        terrainRows.slice(0,4).map(r=>'<span class="atKeyItem">'+mark(r)+'</span>').join('');
      box.innerHTML=(legendShown?'<div id="atlasLegendSheet"><div class="atLegendHead"><b>'+E(active)+'</b>'+button('light:all','全部','','',!chosen?'disabled':'')+'</div>'+
        '<div class="atLegendGrid">'+terrainRows.map(row).join('')+'</div></div>':'')+
        '<div class="atLegendBar">'+button('legend','<b>图例</b>'+(legendShown?'<span>收起</span>':short),'right','atLegendButton','aria-expanded="'+legendShown+'" title="查看当前范围的地形统计，点选色标突出显示"')+
        (chosen&&!legendShown?button('light:all','显示全部','','atClearTone'):'')+'</div>';
    }
    function fileButtons() {
      $('[data-atlas="files"]').setAttribute('aria-expanded',String(mode==='files'&&!files?.direct()));
      $('[data-atlas="verify"]').setAttribute('aria-expanded',String(mode==='files'&&files?.direct()));
    }
    function bars() {
      updateBar();
      el.dataset.level=String(level);
      $('#atlasTrail').textContent=[tiers[level][1],realm?.label,slice?.label,selected?.label].filter(Boolean).join(' · ');
      const tierBlocked=Boolean(mode&&!['list','routes'].includes(mode)||guardNext);
      for(const b of $('#atTierSeals').querySelectorAll('button')){
        const isTier=b.dataset.atlas==='level:'+level;
        b.setAttribute('aria-pressed',String(isTier));b.disabled=tierBlocked;
      }
      $('[data-atlas="up"]').disabled=!level&&!selected&&!['ask','files'].includes(mode);
      fileButtons();
      const wholeMapCounsel=$('[data-atlas="ask"]');
      wholeMapCounsel.setAttribute('aria-expanded',String(mode==='ask'));
      wholeMapCounsel.hidden=!!(selected||slice);
      el.dataset.mode=mode||'read';
      const next=$('#atlasNext');
      next.hidden=!['','routes'].includes(mode);
      next.textContent=selected?'已选地块。可在右侧编辑，或查看行政登记。':level===0?'点势力看省道，也可直接搜地名。':level===1?'点省道看辖下州县。':'点一个州县，右侧查看资料。';
      const lens=lenses[layer];
      $('#atLensTitle').textContent=lens[0];
      $('#atlasPhase').textContent=lens[2]+' · '+tiers[level][1];
      $('#atlasGuide').textContent=mode==='boundary'?'拖动界点或点击目标':selected?'右侧查看已选州县':
        level===0?'点势力看省道':level===1?'点省道看州县':'点州县看资料';
      $('#atLensToggle').disabled=!['','routes','list'].includes(mode);
      $('#atLensToggle').setAttribute('aria-label','舆图看法：'+lens[0]+'。'+(lensesOpen?'收起':'展开切换'));
      $('#atLensToggle').setAttribute('aria-expanded',String(lensesOpen&&!$('#atLensToggle').disabled));
      $('#atScopeTools').hidden=!lensesOpen||$('#atLensToggle').disabled;
      $('#atSeekToggle').disabled=tierBlocked;
      if(tierBlocked&&searchOpen)toggleSearch(false);
      const empty=$('#atlasEmpty'),mayDraw=M.canDraw(state.scenario),missing=mayDraw&&idx.cells.find(c=>!M.shape.polygons(c.r).length);
      const canStart=[...idx.factions.values()].some(t=>!t.why);
      const noGeometry=!idx.cells.some(c=>M.shape.polygons(c.r).length);
      empty.hidden=!noGeometry||mode!==''||!!selected||!!realm||!!slice;
      if(!empty.hidden) {
        const title=!idx.cells.length?'从第一块地开始':'本卷地块还没有轮廓';
        empty.innerHTML='<h2>'+title+'</h2><p>'+(mayDraw?canStart?'选择势力和省道，在图中依次点出边界。':'请先在剧本里添加势力，再绘制它的辖地。':'这份地图没有可用轮廓，请检查原卷的地块记录。')+'</p>'+
          '<div class="atWelcome">'+(mayDraw?canStart?button('seed','国师起图','fan','atAccept')+
            button(missing?'trace:'+missing.i:'draw',missing?'勾绘'+E(missing.label):'绘制州县','brush'):
            button('addFaction','添加势力','plus','atAccept'):button('back','返回剧本','back','atAccept'))+
          (mayDraw?button('fileIn','导入地图'):'')+'</div>';
      }
      $('#atDrawButton').hidden=!mayDraw||!canStart||mode==='draw'||!empty.hidden;
      terrainLegend();
      const layers=$('#atLayers');
      layers.hidden=noGeometry||!['','routes','list'].includes(mode);
      for(const b of layers.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.atlas==='layer:'+layer));
      if(layer==='roads'&&!mode) {
        $('#atlasGuide').textContent='陆路 · 驿道 · 水路／海路';
      }else if(layer==='terrain'&&selected&&!mode){
        $('#atlasGuide').textContent=(M.terrainLabel(selected.r.terrain)||'未登记')+' · 点「编辑州县」可改';
      }else if(mode==='routes'||mode==='route')$('#atlasGuide').textContent='邻接示意 · 点邻地选路';
      if(mode==='draw') $('#atlasGuide').textContent='点选界点 · 拖动画幅';
      if(mode==='ask') $('#atlasGuide').textContent=multi?'编号对应所选州县':'国师修图 · 改动可整组撤销';
      const atlasPlate=$('#atlasPlate');
      atlasPlate.hidden=!!(level||mode||!idx.cells.length||noGeometry);
      $('#atPlateScript').textContent=api.name();
      const lore=$('#atPlateWater');
      const hasRelief=TM.ScrollAtlasRelief?.frame(idx.map);
      lore.textContent=hasRelief?'山川据正式游戏同源高程；每条疆界和编辑点仍据本卷。':idx.map.rivers?.length?'据卷内河线入图，非测绘古河道。':idx.map.oceans?.length?'据卷内海域入图；未登记的河线不补绘。':'本卷未载河线，仅绘地貌示意。';
      $('#atReadExtent').textContent=idx.realms.size+' 势力 · '+idx.circuits.size+' 省道 · '+idx.cells.length+' 州县。'+lore.textContent;
      if(!atlasPlate.hidden)
        $('#atPlateCount').innerHTML='<span>'+idx.realms.size+' 势力</span><span>'+idx.circuits.size+' 省道</span><span>'+idx.cells.length+' 州县</span>';
    }
    function focusMap() {$('canvas')?.focus({preventScroll:true});}
    function toggleSearch(on=!searchOpen,refocus=false,retain=false) {
      const b=$('#atSeekToggle'),input=$('#atlasFind');
      if(on&&b.disabled)return;
      searchOpen=on;$('#atlasSearch').hidden=!on;
      b.setAttribute('aria-expanded',String(on));
      if(on){if(!retain)clearSearch();input.focus({preventScroll:true});}
      else {hideMenu();if(refocus)b.focus({preventScroll:true});}
    }
    function toggleLenses(on=!lensesOpen,focus=false) {
      if($('#atLensToggle').disabled)return;
      lensesOpen=on;$('#atScopeTools').hidden=!on;
      const b=$('#atLensToggle');
      b.setAttribute('aria-expanded',String(on));
      b.setAttribute('aria-label','舆图看法：'+lenses[layer][0]+'。'+(on?'收起':'展开切换'));
      if(focus)b.focus({preventScroll:true});
    }
    function hideMenu() {
      if(!el) return;
      $('#atlasResults').hidden=true;$('#atlasFind').setAttribute('aria-expanded','false');menu=[];
    }
    function clearSearch() {
      hideMenu();$('#atlasFind').value='';$('#atlasClear').hidden=true;
    }
    function match(input,keep=false) {
      if(!el) return;
      const norm=v=>String(v??'').trim().toLowerCase();
      const query=norm(input).replace(/^＃/,'#'),byNumber=query.startsWith('#');
      const sections=byNumber?[]:query.replace(/／/g,'/').split('/').map(norm);
      const qualified=sections.length>1&&sections.length<=3&&sections.every(Boolean);
      const parts=query.split(/\s+/).filter(Boolean);
      if(!keep) shown=40;
      $('#atlasClear').hidden=!input;
      const rows=[];
      const add=(type,item,title,id,detail,color,address)=>{
        const idText=norm(id),titleText=norm(title),tier=address.length-1;
        let exact=false;
        if(byNumber){
          if(!id||idText!==query.slice(1).trim())return;
          exact=true;
        }else if(qualified){
          if(sections.length>address.length||!address.slice(-sections.length).every((v,i)=>norm(v)===sections[i]))return;
          exact=true;
        }else{
          const hay=norm(address.join(' ')+' '+id+' '+detail);
          if(parts.length&&!parts.every(p=>hay.includes(p)))return;
          exact=!!query&&(idText===query||titleText===query);
        }
        const score=!query?Math.abs(level-tier)*10-(item.cells?.length||0)/500:
          (exact?-20:titleText.startsWith(query)?-10:titleText.includes(query)?-4:0)-tier;
        rows.push({type,item,title,id,detail,color,score,exact});
      };
      for(const r of idx.realms.values()) add('realm',r,r.label,r.key,'势力 · '+r.slices.length+' 省道 · '+r.cells.length+' 州县',r.color,[r.label]);
      for(const s of idx.slices.values()) add('slice',s,s.label,s.id,'省道 · '+s.realm.label+' · '+s.cells.length+' 州县',s.color,[s.realm.label,s.label]);
      for(const c of idx.cells) add('cell',c,c.label,c.id,'州县 · '+c.realm.label+' / '+c.slice.label+' · '+(M.terrainLabel(c.r.terrain)||'未设地形'),c.color,[c.realm.label,c.slice.label,c.label]);
      rows.sort((a,b)=>a.score-b.score);
      const exactCount=rows.filter(x=>x.exact).length;
      menu=rows.slice(0,shown);
      const box=$('#atlasResults');
      box.innerHTML='<div class="atResultHead">'+(query?'找到 '+rows.length+' 项':'按层级浏览')+ip('cancelSearch','关闭查找','close')+'</div>'+
        (menu.length?menu.map((x,i)=>button('result:'+i,swatch(x.color,x.item?.owner||x.item?.key||x.owner||x.key)+'<span><strong>'+E(x.title)+'</strong><small>'+E(x.detail)+'</small>'+
          (x.exact||x.item.sameName||exactCount>1?'<em>'+E(x.id)+'</em>':'')+'</span>','','atResult','data-type="'+x.type+'" data-record="'+E(x.id)+'"')).join(''):
          '<p>没有找到。试试部分地名、上级/地名，或 #编号。</p>')+
        (rows.length>menu.length?button('more','更多结果','down','atMore'):'');
      box.hidden=false;$('#atlasFind').setAttribute('aria-expanded','true');
      if(!keep) box.scrollTop=0;
    }
    function goResult(x) {
      if(!x) return;
      guard(()=>{
        clearSearch();toggleSearch(false);
        if(x.type==='cell') inspectCell(x.item);
        else if(x.type==='slice') selectSlice(x.item);
        else selectRealm(x.item);
      });
    }
    function controls(r,options={}) {
      return '<div class="atPanelHeading"><div><span class="atKicker">'+E(options.kind||'舆图')+'</span><h2>'+swatch(r.color,r.owner||r.key)+nameOf(r)+'</h2></div>'+
        ip('dismissPane',options.close||'收起','close')+'</div>';
    }
    function formButtons() {
      return '<div class="atActions">'+button('cancelDraft','取消')+button('apply','应用','check','atAccept')+'</div>';
    }
    function list(items,kind) {
      return '<div class="atList">'+items.map((x,i)=>button('list:'+i,swatch(x.color,x.item?.owner||x.item?.key||x.owner||x.key)+'<span>'+nameOf(x)+'</span>'+
        (kind==='cell'?'<small>'+E(M.terrainLabel(x.r.terrain))+'</small>':count(x.cells.length,kind==='realm'?'地':'州县'))+'<b aria-hidden="true">›</b>','','atListItem',
        'data-record="'+E(x.id||x.key)+'"')).join('')+'</div>';
    }
    function drawPanel() {
      const c=drawing.source,items=[...idx.factions.values()].filter(x=>!x.why);
      const entries=[...idx.registry.values()].filter(list=>list.length===1).map(list=>list[0].e);
      const circuit=String(c?.r.adminBinding||'');
      const existing=entries.find(e=>(e.key||e.id)===c?.slice?.id || e.name===circuit);
      return '<div class="atPanelHeading"><h2>'+(c?'勾绘'+E(c.label):'新绘州县')+'</h2>'+ip('dismissDraw','关闭勾绘','close')+'</div>'+
        (!c?'<label class="atField">地名<input id="atDrawName" maxlength="100" placeholder="如：京师"></label>':'')+
        '<label class="atField">归属<select id="atDrawOwner" aria-label="绘地归属势力">'+items.map(t=>'<option value="'+E(t.id)+'"'+(t.id===(c?.owner||realm?.key)?' selected':'')+'>'+E(distinctFaction(t))+'</option>').join('')+'</select></label>'+
        (entries.length?'<label class="atField">省道<select id="atDrawParent" aria-label="所属省道">'+entries.map(e=>'<option value="'+E(e.key||e.id)+'"'+(existing===e?' selected':'')+'>'+E(e.name)+'</option>').join('')+'<option value="">另建省道</option></select></label>':'')+
        '<label id="atParentNameField" class="atField" '+(entries.length?'hidden':'')+'>省道名<input id="atDrawCircuit" maxlength="100" value="'+E(circuit)+'" placeholder="如：京畿"></label>'+
        '<p class="atNote">依次点出轮廓，至少三点。点击已有白点，可与邻地拼接。</p>'+
        '<div class="atSubhead"><span id="atCornerCount">0 个界点</span>'+button('removeCorner','撤回一点','undo','','disabled')+'</div>'+formButtons();
    }
    function beginDraw(c) {
      if(!M.canDraw(state.scenario)) throw Error('本卷有受保护的分账记录，不能直接扩图。');
      if(![...idx.factions.values()].some(t=>!t.why)) throw Error('请先在剧本中登记一个势力。');
      if(c&&c.why) throw Error(c.why);
      clearSearch();mode='draw';drawing={source:c,points:[],redo:[],edited:false};render();
      cornersChanged();focusMap();
    }
    function cornersChanged() {
      if(!drawing||mode!=='draw') return;
      const n=drawing.points.length;
      $('#atCornerCount').textContent=n+' 个界点';
      $('[data-atlas="removeCorner"]').disabled=n===0;
      $('[data-atlas="apply"]').disabled=n<3;
      $('[data-atlas="undo"]').disabled=n===0;
      $('[data-atlas="redo"]').disabled=!drawing.redo.length;
      view.repaint();
    }
    function addCorner(p) {
      if(!drawing||mode!=='draw'||blocked()) return;
      if(drawing.points.length>=160) return status('单个新地块最多 160 点。',true);
      if(drawing.points.some(pt=>M.shape.eq(pt,p))) return status('已选过这个点。轮廓会自动闭合。');
      drawing.points.push(p);drawing.redo=[];cornersChanged();
    }
    function removeCorner(redo) {
      if(!drawing||mode!=='draw') return;
      const from=redo?drawing.redo:drawing.points,to=redo?drawing.points:drawing.redo;
      if(from.length) to.push(from.pop());
      cornersChanged();
    }
    function drawDelta() {
      if(!drawing?.edited&&!drawing?.points.length) return null;
      return {kind:'draw',id:drawing.source?.id||'',points:drawing.points,name:$('#atDrawName')?.value||'',
        ownerId:$('#atDrawOwner').value,circuitId:$('#atDrawParent')?.value||'',circuitName:$('#atDrawCircuit').value};
    }
    function dismissCounsel(message) {
      counselor?.dispose();counselor=null;mode=multi?'multi':'';
      render(false);focusMap();if(message)status(message);
    }
    function openFiles(choosing=false,pack='',checking=false){
      if(!TM.ScrollAtlasExchange||!TM.ScrollAtlasFiles)throw Error('地图文件模块未载入。');
      clearSearch();files?.dispose();
      files=TM.ScrollAtlasFiles.create({state,adapter,lease,idx,icon,E,choosing,checking,locate:locateTask,pack,app,onChange:fileButtons,
        close:()=>{mode='';render(false);focusMap();},
        confirm:(command,whole)=>{
          if(!adapter.isLeaseCurrent(lease,true)||blocked())throw Error('案卷已变化，请重新核对后再导入。');
          const out=app.applyMapPatch(null,{scrollAtlas:{...command,lease}});
          if(!out?.ok)throw Error('本卷没有收到导入回执。');
          mode='';preserve(whole);
          if(whole)navigate(0,null,null,null);else if(out.id&&idx.byId.has(out.id))selectCell(idx.byId.get(out.id)[0]);
          status(out.detail+' · 可整组撤销');
        }});
      mode='files';render(false);
    }
    function downloadMap(old){return TM.ScrollAtlasExchange.download(state.scenario,old);}
    function locateTask(x){
      if(x.scope&&idx.slices.has(JSON.stringify([x.owner,x.scope])))return selectSlice(idx.slices.get(JSON.stringify([x.owner,x.scope])));
      if(x.id&&idx.byId.get(x.id)?.length===1)return selectCell(idx.byId.get(x.id)[0]);
      if(x.realm&&idx.realms.has(x.realm))return selectRealm(idx.realms.get(x.realm));
      throw Error('找不到唯一对象，未定位。请先核对编号。');
    }
    function reviewTarget(row){
      if(!row?.id||['分设','绘地'].includes(row.what))return null;
      const matches=idx.byId.get(row.id);
      const found=matches?.length===1&&matches[0];
      return found&&view.hasShape(found)?found:null;
    }
    function locateReview(row){
      if(!row){view?.reviewAt(null);return false;}
      if(mode!=='ask'||!adapter.isLeaseCurrent(lease,true))throw Error('原卷已变化，请重新核对。');
      const found=reviewTarget(row);
      if(!found||!view.reviewAt(found))throw Error('原图没有可唯一定位的轮廓。');
      return found.label;
    }
    async function applyTask(edit,actions=[]) {
      if(!el||blocked()||!adapter.isLeaseCurrent(lease,true))throw Error('这卷内容已变化，请重新核对。');
      try {
        if(edit){locateReview(null);transact(edit);}else dismissCounsel();
        if(!actions.length)return;
        const done=edit?['已应用，可撤销']:[];
        if(actions.includes('verify'))done.push('地图通过校验');
        const verified=adapter.captureLease();
        if(actions.includes('save')){
          if(!await save()){
            status((edit?'已应用，可撤销。':'')+'保存未完成，未继续下载。',true);return;
          }
          if(!el||!adapter.isLeaseCurrent(verified,false))throw Error('案卷已切换，未下载。');
          done.push('已保存');
        }
        if(actions.includes('projectExport')||actions.includes('mapExport')){
          working=true;el.setAttribute('aria-busy','true');status('正在整理本卷…');
          try{
            if(!adapter.isLeaseCurrent(lease,true))throw Error('下载前卷内已有新修改，请重新核对。');
            if(actions.includes('projectExport'))done.push(await api.exportProject());
            else done.push(await downloadMap(false));
          }catch(err){
            status(done.concat('导出未完成：'+err.message).join(' · '),true);return;
          }finally{working=false;el?.removeAttribute('aria-busy');}
        }
        status(done.join(' · '));
      } catch(err){if(mode==='ask')throw err;status(err.message,true);}
    }
    function ask(prefill='',review=false) {
      clearSearch();
      const point=mode==='boundary'?view.selection():null;
      const registration=!prefill&&!multi&&!point?.from&&!!(selected?.id||slice?.id);
      counselor=TM.ScrollAtlasCounsel.create({state,adapter,lease,E,icon,idx,selected,slice,point,close:dismissCounsel,apply:applyTask,locate:locateTask,locateReview,canLocateReview:r=>!!reviewTarget(r),prefill,registration,review,picked:multi?[...multi.ids]:null,registry:adminIndex,offerFile:()=>openFiles(true)});
      mode='ask';render(false);
      if(review&&multi)counselor.previewPicked();
      else $('#atTask')?.focus({preventScroll:true});
    }
    let activeList=null,adminCache=null;
    function adminIndex(){
      return adminCache?.idx===idx?adminCache:(adminCache=api.atlasRegistry?.()||M.jurisdictions(state.scenario,idx));
    }
    function circuitField(c) {
      const available=M.circuitOptions(state.scenario,idx,c,adminIndex());
      return '<label class="atField">上级省道<select id="regionParent"'+(available.why?' disabled':'')+'>'+
        '<option value="'+E(c.slice.id)+'" selected>'+E(c.slice.label)+'</option>'+
        available.rows.map(s=>'<option value="'+E(s.id)+'">'+E(s.label)+
          (available.rows.some(x=>x!==s&&x.label===s.label)?' · '+E(s.id):'')+'</option>').join('')+
        '</select></label>'+(available.why?'<p class="atNote">'+E(available.why)+'</p>':'');
    }
    let routeRows=[],routeDest='',layer='land';
    function describeRoad(r) {
      return r.why?'待核对':r.type==='land'?r.hasPostRoad?'驿道':'陆路':r.type==='sea'?'海路':'水路';
    }
    function routePanel(c){
      routeRows=M.routes(idx,c.id);
      const row=routeRows.find(x=>x.to===routeDest);
      if(mode==='routes'||!row){
        return '<div class="atSubhead">'+count(routeRows.length,'条相邻通路')+button('routeBack','返回地块','back')+'</div>'+
           '<p class="atNote">点邻地或选下方通路，改路名或设驿道。</p><div class="atList">'+
            routeRows.map((r,i)=>button('route:'+i,'<span><b>'+E(r.target)+'</b><small>'+E(r.why||[r.name,idx.byId.get(r.to)?.[0]?.slice.label].filter(Boolean).join(' · '))+
            '</small></span><em>'+E(describeRoad(r))+'</em><b aria-hidden="true">›</b>','','atListItem atRouteItem','data-road-to="'+E(r.to)+'"'+(r.why?' disabled':''))).join('')+'</div>';
      }
      return '<div class="atSubhead"><b>至 '+E(row.target)+'</b>'+button('routes','所有通路','back')+'</div>'+
        '<p class="atNote">'+E(describeRoad(row))+(Number.isFinite(row.distanceKm)?' · 约 '+E(row.distanceKm)+' 公里':'')+' · 双向连通，保留原距离</p>'+
        '<label class="atField">路名<input maxlength="60" id="atRoadName" placeholder="未命名" value="'+E(row.name)+'"></label>'+
        (row.type==='land'?'<label class="atField">驿道<select id="atRoadPost"><option value="no">未开通</option><option value="yes"'+(row.hasPostRoad?' selected':'')+'>已开通</option></select></label>':
        '<p class="atNote">水路不能改设陆路驿道。</p>')+formButtons();
    }
    function chooseRoad(i){
      const r=routeRows[i];if(!r||r.why)return status(r?.why||'请重新选择邻地。',true);
      routeDest=r.to;mode='route';render(true);
    }
    // 只从眼前这个势力分段点选，绝不默选同名省道或另一势力的辖地。
    function distinctFaction(f){
      if(!f)return '';
      const ambiguous=[...idx.factions.values()].some(other=>other.id!==f.id&&(other.name===f.name||other.id===f.name));
      return ambiguous?f.name+' · '+f.id:f.name;
    }
    function startMulti(){
      if(!slice)throw Error('请先选定一段省道。');
      const ids=new Set();
      if(selected&&!selected.why)ids.add(selected.id);
      multi={ids,owner:'',terrain:''};
      selected=null;layer='land';mode='multi';clearSearch();render(true);
    }
    function multiPanel(){
      const count=slice.cells.length,shared=slice.circuit.members.length>count;
      const option=(id,title,value)=>'<option value="'+E(id)+'"'+(id===value?' selected':'')+'>'+E(title)+'</option>';
      return controls(slice,{kind:slice.realm.label+' / 多选州县',close:'结束多选'})+
        '<p class="atMultiNote">'+(shared?'只选当前势力分段，不含其他势力辖地。':'点图或勾选下方名册，再统一调整。')+'</p>'+
        '<div class="atMultiBar"><b id="atBulkCount" aria-live="polite"></b>'+
          button('bulkAll',shared?'全选本段':'全选','','',count>64||slice.cells.some(c=>c.why)?'disabled title="含锁定地块或超过 64 处，请分组选择"':'')+
          button('bulkNone','清空')+'</div>'+
        '<div class="atMultiRows" aria-label="选择多个州县">'+slice.cells.map((c,i)=>
          button('bulkPick:'+i,'<i aria-hidden="true"></i><span>'+nameOf(c)+'</span><small>'+E(M.terrainLabel(c.r.terrain)||'未设地形')+'</small>','','atMultiRow',
            'data-record="'+E(c.id)+'" aria-pressed="'+multi.ids.has(c.id)+'"'+(c.why?' disabled title="'+E(c.why)+'"':''))).join('')+'</div>'+
        '<div class="atMultiInputs"><label>归属<select id="atBulkOwner" aria-label="批量归属">'+option('','不变',multi.owner)+
          [...idx.factions.values()].filter(f=>!f.why&&f.id!==slice.owner).map(f=>option(f.id,distinctFaction(f),multi.owner)).join('')+'</select></label>'+
        '<label>地形<select id="atBulkTerrain" aria-label="批量地形">'+option('','不变',multi.terrain)+
          M.terrainOptions(idx).map(t=>option(t,M.terrainLabel(t),multi.terrain)).join('')+'</select></label></div>'+
        '<div class="atActions atMultiAct">'+button('bulkCounsel','交给国师','fan')+button('bulkReview','核对改动','check','atAccept')+'</div>';
    }
    function multiSync(){
      if(mode!=='multi'||!multi)return;
      const n=multi.ids.size;
      $('#atBulkCount').textContent='已选 '+n+' / '+slice.cells.length+' 处';
      const trail=$('[data-atlas="level:2"]'),ids=[...multi.ids];
      if(trail?.querySelector('small')){
        const label='已选 '+n+' 处';trail.querySelector('small').textContent=label;
        trail.title='州县 · '+label;trail.setAttribute('aria-label','州县 · '+label);
      }
      for(const b of el.querySelectorAll('.atMultiRow')){
        const id=b.dataset.record;
        b.setAttribute('aria-pressed',String(multi.ids.has(id)));
        b.querySelector('i').dataset.order=String(ids.indexOf(id)+1);
      }
      $('[data-atlas="bulkNone"]').disabled=!n;
      $('[data-atlas="bulkCounsel"]').disabled=!n;
      $('[data-atlas="bulkReview"]').disabled=!n||!(multi.owner||multi.terrain);
      $('#atlasGuide').textContent=n?'已选 '+n+' 处 · 再点取消':'点州县，可多选';
      view.repaint();
    }
    function togglePick(c){
      if(!c||c.why||c.slice!==slice)return status(c?.why||'只能点选当前势力和省道内的州县。',true);
      if(!multi.ids.delete(c.id)){
        if(multi.ids.size>=64)return status('一次最多选 64 处，请分批修改。',true);
        multi.ids.add(c.id);
      }
      multiSync();
    }
    function multiTask(review){
      if(!multi.ids.size)throw Error('请先点选州县。');
      const actions=[];
      const clean=v=>typeof v==='string'&&/^[\p{L}\p{N}_.·-]{1,100}$/u.test(v);
      if(multi.owner){
        const owner=idx.factions.get(multi.owner);
        const name=distinctFaction(owner)===owner?.name?owner.name:'';
        if(!clean(name)&&!clean(multi.owner))throw Error('目标势力名与编号包含特殊字符，请在单地详情中选择。');
        actions.push('所选州县划归'+(clean(name)?'「'+name+'」':'#'+multi.owner));
      }
      if(multi.terrain){
        const ground=M.terrainLabel(multi.terrain);
        if(!clean(ground))throw Error('地形含特殊字符，请在单地详情中选择。');
        actions.push('所选州县地形改为'+ground);
      }
      if(review&&!actions.length)throw Error('请选择要调整的归属或地形。');
      if(actions.length)actions.push('校验地图');
      return ask(actions.join('；'),review);
    }
    function handleMulti(cmd,i){
      if(cmd==='bulkPick')return togglePick(slice.cells[i]);
      if(cmd==='result'){
        const row=menu[i];clearSearch();
        return togglePick(row?.type==='cell'?row.item:null);
      }
      if(cmd==='bulkAll'){
        if(slice.cells.length>64||slice.cells.some(x=>x.why))throw Error('请按有效地块分批选择，每批不超过 64 处。');
        for(const c of slice.cells)multi.ids.add(c.id);
        return multiSync();
      }
      if(cmd==='bulkNone'){multi.ids.clear();return multiSync();}
      if(cmd==='bulkCounsel'||cmd==='ask'||cmd==='bulkReview')return multiTask(cmd==='bulkReview');
      if(['back','up','dismissPane','level','menu'].includes(cmd)){
        const finish=()=>{multi=null;mode='';if(cmd==='back')return leave();if(cmd==='level')return goLevel(i);render(false);focusMap();};
        if(!multi.ids.size||!multi.owner&&!multi.terrain)return finish();
        guardNext=finish;
        const g=$('#atlasGuard');
        g.innerHTML='<b>多选修改尚未应用</b><div>'+button('keep','继续多选')+button('drop',cmd==='back'?'放弃并返回':'放弃修改','','atAccept')+'</div>';
        g.hidden=false;$('[data-atlas="keep"]').focus({preventScroll:true});return;
      }
      return status('请先核对修改，或关闭多选。',true);
    }
    function panel() {
      const pane=$('#atlasPane'),territory=$('#atlasTerritory');
      activeList=null;
      if(files&&mode!=='files'){files.dispose();files=null;}
      if(mode==='ask') {
        pane.hidden=false;pane.dataset.mode='ask';territory.dataset.pane='ask';counselor.mount(pane);return;
      }
      if(counselor){counselor.dispose();counselor=null;}
      if(mode==='files'){
        pane.hidden=false;pane.dataset.mode='files';territory.dataset.pane='files';files.mount(pane);return;
      }
      if(!selected && !realm && !slice && mode!=='list'&&mode!=='draw') {
        pane.hidden=true;pane.innerHTML='';territory.dataset.pane='none';return;
      }
      pane.hidden=false;territory.dataset.pane=selected?'place':'scope';
      let body='';
      if(mode==='multi'){body=multiPanel();territory.dataset.pane='multi';}
      else if(mode==='draw') body=drawPanel();
      else if(selected) {
        const c=selected;
        body=controls(c,{kind:c.realm.label+' / '+c.slice.label,close:'收起州县详情'});
        if(c.why) body+='<p class="atNote">'+E(c.why)+'</p>';
        else if(mode==='routes'||mode==='route')body+=routePanel(c);
        else if(mode==='boundary') {
          body+='<div class="atSubhead">微调边界</div><p class="atNote" id="atPointHint">拖动图上白点，或点选白点后再点新位置。共边会随相邻地块一起移动。</p>'+
            '<div class="atNudges">'+['←','↑','↓','→'].map((a,i)=>button('nudge:'+i,a,'','','disabled aria-label="向'+['左','上','下','右'][i]+'微移"')).join('')+button('resetPoint','重选','','','disabled')+'</div>'+formButtons();
        } else if(mode==='owner') {
          const choices=[...idx.factions.values()],hasOwner=idx.factions.has(c.owner);
          body+='<h3 class="atFormTitle">更改归属势力</h3><p class="atNote">当前归属：'+E(c.realm.label)+'。选择后须按「应用」；可以撤销。</p>'+
            '<label class="atOwnership"><span>新的归属</span><select id="atlasOwner" aria-label="新的归属势力"'+(!choices.length?' disabled':'')+'>'+
            (!hasOwner?'<option value="" disabled selected>'+E(c.realm.label)+'</option>':'')+
            choices.map(t=>'<option value="'+E(t.id)+'"'+(t.id===c.owner?' selected':'')+(t.why?' disabled':'')+'>'+E(distinctFaction(t))+(t.why?' · '+E(t.why):'')+'</option>').join('')+
            '</select></label>'+formButtons();
        } else if(mode==='edit') {
          const t=String(c.r.terrain||''),terrainOptions=M.terrainOptions(idx);
          body+='<h3 class="atFormTitle">编辑州县资料</h3><label class="atField">地名<input id="regionName" maxlength="100" value="'+E(c.label)+'"></label>'+
            '<label class="atField">地形<select id="regionTerrain">'+(!t?'<option value="">未设定</option>':'')+
            terrainOptions.map(v=>'<option value="'+E(v)+'"'+(v===t?' selected':'')+'>'+E(M.terrainLabel(v))+'</option>').join('')+'</select></label>'+circuitField(c)+formButtons();
        } else {
          const linked=adminIndex().cells.has(c.id);
          body+='<dl class="atRecordFacts"><div><dt>归属势力</dt><dd>'+E(c.realm.label)+'</dd></div>'+
            '<div><dt>所属省道</dt><dd>'+E(c.slice.label)+'</dd></div>'+
            '<div><dt>地形</dt><dd>'+E(M.terrainLabel(c.r.terrain)||'未登记')+'</dd></div>'+
            (c.r.data?.governor?'<div><dt>长官</dt><dd>'+E(c.r.data.governor)+'</dd></div>':'')+'</dl>'+
            '<div class="atRecordActions">'+button('edit','编辑州县资料','brush','atRecordPrimary','title="修改地名、地形和上级省道"')+
            (linked?button('admin','查看行政登记','court','atRegisterJump','title="切换到本州县的行政记录，仍可返回地图原位"'):'')+'</div>'+
            '<small class="atRecordHelp">舆图与行政登记同步，应用后可以撤销。</small>'+
            '<div class="atHandoff">'+button('askScope','交办给国师','fan','atScopeAsk','title="只带入当前州县的范围，不会自动发送或修改"')+
            '<small>范围：'+E(c.label)+'。先核对本处登记，不会自动发送。</small></div>'+
            '<details class="atRecordMore"><summary>更多地图操作</summary><div class="atRecordMinor">'+
             button('owner','更改归属势力','flag','atRoadLink')+
             (!M.shape.polygons(c.r).length&&M.canDraw(state.scenario)?button('trace:'+c.i,'勾绘轮廓','map','atRoadLink'):button('boundary','微调边界','map','atRoadLink','title="调整相邻地块的共同界点"'))+
             (c.r.neighbors?.length?button('routes','相邻通路 <span class="roadN">'+c.r.neighbors.length+' 条</span>','right','atRoadLink','title="修改路名、开通或取消驿道"'):'')+
             (c.slice.cells.length>1?button('multi','多选州县','right','atRoadLink atMultiFromCell','title="在本段多选州县，统一改归属或地形"'):'')+
            '</div></details>'+
            '<details class="atRecordIdentity"><summary>查看地块编号</summary><code>'+E(c.id)+'</code></details>'+
            (M.canReshape(state.scenario)?'<details class="atTopology"><summary>分设、合并与撤除</summary>'+
            '<p class="atNote">先在国师面板核对行政和边界变化，整组可以撤销。</p>'+
            button('split','分设州县','plus')+button('merge','并入邻地')+button('remove','撤除州县')+'</details>':'');
        }
      } else if(slice) {
        body=controls(slice,{kind:slice.realm.label+' / 省道',close:'返回省道'});
        if(mode==='circuit') {
          const owners=new Set(slice.circuit.members.map(m=>m.owner));
          body+='<label class="atField">省道名<input maxlength="100" id="atCircuitName" value="'+E(slice.label)+'"></label>'+
            '<p class="atNote">按同一省道编号更名，涉及 '+slice.circuit.members.length+' 个州县'+(owners.size>1?'、'+owners.size+' 个势力':'')+'。不改变归属。</p>'+formButtons();
        } else {
          activeList={items:slice.cells,kind:'cell'};
          body+='<div class="atSubhead">'+count(slice.cells.length,'州县')+
            (adminIndex().slices.has(slice.key)?button('admin','查看行政登记','court'):'')+
            (slice.registered?button('circuit','省道更名','brush'):'')+'</div>'+
            '<div class="atHandoff">'+button('askScope','交办给国师','fan','atScopeAsk','title="只带入当前省道和归属，不会自动发送或修改"')+
            '<small>范围：'+E(slice.realm.label)+' / '+E(slice.label)+'。不会自动发送。</small></div>'+
            (slice.cells.length>1?button('multi','多选州县 <span>调整归属或地形</span>','right','atRoadLink atMultiStart'):'')+
            list(slice.cells,'cell');
        }
      } else if(realm) {
        body=controls(realm,{kind:'势力 / '+realm.cells.length+' 州县',close:'返回天下'});
        activeList={items:realm.slices,kind:'slice'};
        body+='<div class="atSubhead">'+count(realm.slices.length,'省道')+(realm.fac&&!realm.fac.why?button('faction','编辑势力','flag'):'')+'</div>'+
          list(realm.slices,'slice');
      } else {
        const items=level===0?[...idx.realms.values()].sort((a,b)=>b.cells.length-a.cells.length):level===1?[...idx.slices.values()]:idx.cells;
        const kind=['realm','slice','cell'][level];activeList={items,kind};
        body='<div class="atPanelHeading"><h2>'+['天下势力','省道名录','州县名录'][level]+'</h2>'+ip('dismissPane','收起名录','close')+'</div>'+list(items,kind);
      }
      pane.innerHTML=body;pane.scrollTop=0;pane.dataset.mode=mode;
      if(mode==='multi')multiSync();
      if(mode==='boundary') point(null,null);
    }
    function point(from,to) {
      if(!el||mode!=='boundary'||!$('#atPointHint')) return;
      for(const b of el.querySelectorAll('.atNudges button')) b.disabled=!from;
      $('[data-atlas="apply"]').disabled=!to;
      $('#atPointHint').textContent=!from?'拖动图上白点，或先选白点再点新位置。共边会联动邻地。':to?'朱线为新边界。可继续微移，应用后可撤销。':'已选界点，点新位置或用下方箭头微移。';
    }
    function render(refit=true) {
      if(!el) return;
      $('#atlasHover').hidden=true;
      $('#atlasMessage').hidden=true;
      if(!['multi','ask'].includes(mode))multi=null;
      bars();panel();
      const roads=mode==='routes'?routeRows:mode==='route'?routeRows.filter(x=>x.to===routeDest):null;
      if(!roads) {routeRows=[];routeDest='';}
      view.set(idx,{level,realm,slice,selected,roads,layer,litTerrain,multi:multi?.ids,boundary:mode==='boundary',drawing:mode==='draw'?drawing.points:null},refit);
      if(mode!=='draw') drawing=null;
      $('#atlasTerritory').classList.toggle('isBoundary',mode==='boundary');
      $('#atlasStudioTitle').textContent=api.name();
      $('#atCartoucheTitle').textContent=api.name();
      $('#atCartoucheCounts').textContent=idx.realms.size+' 势力 · '+idx.circuits.size+' 省道 · '+idx.cells.length+' 州县';
    }
    function navigate(l,r,s,c,m='',refit=true) {
      legendShown=false;litTerrain='';
      clearSearch();realm=r;slice=s;selected=c;level=l;mode=m;render(refit);focusMap();
    }
    const selectRealm=r=>navigate(1,r,null,null);
    const selectSlice=s=>navigate(2,s.realm,s,null);
    const selectCell=(c,refit=true)=>navigate(2,c.realm,c.slice,c,'',refit);
    const inspectCell=(c,refit=true)=>layer==='roads'?navigate(2,c.realm,c.slice,c,'routes',true):selectCell(c,refit);
    function choose(c) {
      if(!c||blocked()) return;
      if(mode==='multi')return togglePick(c);
      if(mode==='ask'&&multi)return status('请先返回多选，再点图调整范围。',true);
      if(mode==='files'&&files.holding())return status('请先核对或取消导入，当前地图尚未改动。',true);
      if(mode==='ask'&&counselor.holding())return status('请先核对改动，或关闭国师再选地。',true);
      if(mode==='routes'&&routeRows.some(x=>x.to===c.id))return chooseRoad(routeRows.findIndex(x=>x.to===c.id));
      guard(()=>{
        if(level===0) selectRealm(c.realm);
        else if(level===1) selectSlice(c.slice);
        else inspectCell(c,!selected);
      });
    }
    function goLevel(n) {
      if(n===0) navigate(0,null,null,null);
      else if(n===1) navigate(1,realm,null,null);
      else if(n===2) navigate(2,realm,slice,null);
    }
    function sealTier(n) {
      if(!tiers[n]||mode&&!['list','routes'].includes(mode))return;
      return guard(()=>{
        // At an explicitly selected realm/county keep the edit navigation
        // semantics. Unscoped tiers zoom about the camera like the formal UI.
        if(selected||slice||realm){
          if(n===level){view.fit();return;} // The active seal must not close a selected record.
          goLevel(n);$('[data-atlas="level:'+n+'"]')?.focus({preventScroll:true});return;
        }
        if(n!==level){level=n;mode='';render(false);}
        view.flyTier(n);
      });
    }
    function zoomTier(k,fitted,flying) {
      if(!el||fitted||flying||mode||realm||slice||selected||guardNext||!Number.isFinite(k))return;
      // Match the formal tier distance cuts (1350 / 680) with an orthographic
      // scale relative to the fit at distance 2000. A small dead band avoids
      // alternating tiers during a touchpad gesture.
      const [scopeCut,cellCut]=[2000/1350,2000/680],band=.04;
      const n=k>=cellCut*(level===2?1-band:1+band)?2:
        k>=scopeCut*(level>=1?1-band:1+band)?1:0;
      if(n!==level){level=n;render(false);}
    }
    function up() {
      if(mode==='route'||mode==='routes'){mode=mode==='route'?'routes':'';render(true);return;}
      if(['edit','owner','circuit','boundary','draw'].includes(mode)) {const reset=mode==='draw';mode='';render(reset);return;}
      if(mode==='list'&&!selected) {mode='';render(false);return;}
      if(selected) {selectSlice(slice);return;}
      if(level>0) goLevel(level-1); else leave();
    }
    function preserve(refit=false) {
      const oldId=selected?.id,oldIndex=selected?.i,key=slice?.key,owner=realm?.key;
      lease=adapter.captureLease();idx=api.atlasIndex?.(lease)||M.index(state.scenario);
      selected=(oldId&&idx.byId.get(oldId)?.find(x=>x.i===oldIndex))||idx.byId.get(oldId)?.[0]||null;
      slice=selected?.slice||idx.slices.get(key)||null;
      realm=selected?.realm||slice?.realm||idx.realms.get(owner)||null;
      if(!selected&&mode!=='list') mode='';
      render(refit);
    }
    function transact(edit) {
      if(!adapter.isLeaseCurrent(lease,true)) throw Error('这卷内容已变化，请先返回剧本，重新选地。');
      const out=app.applyMapPatch(null,{scrollAtlas:{...edit,lease}});
      if(!out?.ok) throw Error('修改未能记入剧本，请重试。');
      mode='';preserve(false);
      if(out.id&&idx.byId.has(out.id)) selectCell(idx.byId.get(out.id)[0]);
      status(out.detail+' · 可撤销');
    }
    function delta() {
      if(mode==='draw') return drawDelta();
      if(mode==='route'){
        const r=routeRows.find(x=>x.to===routeDest),input=$('#atRoadName'),post=$('#atRoadPost');
        if(!r||!input)return null;
        const values={};if(input.value.trim()!==r.name)values.name=input.value.trim();
        if(post&&(post.value==='yes')!==r.hasPostRoad)values.hasPostRoad=post.value==='yes';
        return Object.keys(values).length?{kind:'route',id:selected.id,to:r.to,values}:null;
      }
      if(mode==='boundary') {
        const p=view.selection();
        return p.to?{kind:'boundary',id:selected.id,from:p.from,to:p.to}:null;
      }
      if(mode==='owner') {
        const ownerId=$('#atlasOwner')?.value;
        return ownerId&&ownerId!==selected?.owner?{kind:'cell',id:selected.id,values:{ownerId}}:null;
      }
      if(mode==='edit') {
        const name=$('#regionName').value.trim(),terrain=$('#regionTerrain').value,values={};
        if(name!==selected.label) values.name=name;
        if(terrain && terrain!==selected.r.terrain) values.terrain=terrain;
        const ops=[];
        if(Object.keys(values).length)ops.push({kind:'cell',id:selected.id,values});
        const circuitId=$('#regionParent')?.value;
        if(circuitId&&circuitId!==selected.slice.id)ops.push({kind:'jurisdiction',id:selected.id,circuitId});
        return ops.length>1?{kind:'atlasBatch',origin:'manual',operations:ops}:ops[0]||null;
      }
      if(mode==='circuit') {
        const name=$('#atCircuitName').value.trim();
        return name!==slice.label?{kind:'circuit',id:slice.id,name}:null;
      }
      return null;
    }
    function dirty() {return !!el&&!!delta();}
    function apply() {
      const edit=delta();
      if(edit) transact(edit);else {mode='';render(false);status('没有改动。');}
    }
    function guard(next) {
      if(!dirty()) {next();return;}
      guardNext=next;
      const x=$('#atlasGuard');
      x.innerHTML='<b>这项修改尚未应用</b><div>'+button('keep','继续改')+button('drop','放弃本项')+button('carry','应用后继续','','atAccept')+'</div>';
      x.hidden=false;
      $('[data-atlas="keep"]').focus({preventScroll:true});
    }
    function settle(what) {
      const next=guardNext;guardNext=null;$('#atlasGuard').hidden=true;
      if(what==='keep') return;
      if(what==='carry') apply(); else {mode='';render(false);}
      if(next) next();
    }
    function restore(k) {
      if(!state[k+'Stack'].length) return;
      const entry=state[k+'Stack'][0];
      api.history(k);
      if(state[k+'Stack'][0]===entry) throw Error('没有可恢复的改动。');
      mode='';preserve(false);status((k==='undo'?'已撤销':'已重做')+' · '+entry.detail);
    }
    async function save() {
      if(dirty()) apply();
      working=true;el.setAttribute('aria-busy','true');
      try{
        let success=false;
        await api.save(()=>{success=true;});
        if(!el) return;
        if(success) {
          if(!adapter.isLeaseCurrent(lease,true)) preserve(false);
          else updateBar();
          clearTimeout(flashTimer);
          el.classList.add('isSaved');
          flashTimer=setTimeout(()=>el?.classList.remove('isSaved'),1700);
        } else updateBar();
        return success;
      } finally {working=false;el?.removeAttribute('aria-busy');}
    }
    function leave(silent=false) {
      if(!el)return;
      files?.dispose();files=null;
      counselor?.dispose();counselor=null;
      view?.dispose();view=null;
      el.remove();el=null;delete sheet.dataset.atlas;
      idx=realm=slice=selected=lease=activeList=guardNext=drawing=adminCache=multi=null;mode='';menu=[];
      clearTimeout(timer);clearTimeout(flashTimer);
      if(!silent) {
        const back=api.back(lastFocus);
        back?.focus({preventScroll:true});
      }
      lastFocus=null;
    }
    function hover(c,p) {
      const tag=$('#atlasHover');if(!tag) return;
      if(!c || !$('#atlasResults').hidden) {tag.hidden=true;return;}
      tag.textContent=level===0?c.realm.label+' · '+c.realm.cells.length+' 州县':level===1?c.realm.label+' / '+c.slice.label:c.slice.label+' / '+c.label;
      if(layer==='terrain')tag.textContent=c.label+' · '+(M.terrainLabel(c.r.terrain)||'未定地形');
      if(layer==='roads'&&!mode)tag.textContent=c.label+' · '+(Array.isArray(c.r.neighbors)?c.r.neighbors.length:0)+' 处邻地';
      tag.hidden=false;
      tag.style.left=Math.max(6,Math.min(p[0]+14,$('#atlasSurface').clientWidth-tag.offsetWidth-6))+'px';
      tag.style.top=Math.max(6,Math.min(p[1]+17,$('#atlasSurface').clientHeight-tag.offsetHeight-6))+'px';
    }
    function command(k) {
      if(!el||blocked()) return;
      const [cmd,arg]=k.split(':'),i=Number(arg);
      if(guardNext&&!['keep','carry','drop'].includes(cmd)) return;
      if(!['more','result','clear','cancelSearch'].includes(cmd)) hideMenu();
      if(mode==='multi'&&!['fit','plus','minus','clear','cancelSearch','more','keep','drop'].includes(cmd))return handleMulti(cmd,i);
      if(mode==='ask'&&multi&&!['ask','up','back','fit','plus','minus','clear','cancelSearch','more','keep','drop'].includes(cmd))
        return status('请先返回多选，或确认这组修改。',true);
      if(mode==='files'&&cmd==='up'){mode='';render(false);focusMap();return;}
      if(mode==='files'&&!files.holding()&&['verify','files'].includes(cmd)){
        if((cmd==='verify')===files.direct()){mode='';render(false);focusMap();}
        else openFiles(false,'',cmd==='verify');
        return;
      }
      if(mode==='files'&&!['fit','plus','minus','clear','cancelSearch','more','keep','drop'].includes(cmd)){
        if(files.holding()){
          if(cmd!=='back')return status('请先核对或取消这次导入。',true);
          guardNext=()=>leave();
          const g=$('#atlasGuard');
          g.innerHTML='<b>文件尚未导入</b><div>'+button('keep','继续核对')+button('drop','取消导入并返回','','atAccept')+'</div>';
          g.hidden=false;$('[data-atlas="keep"]').focus({preventScroll:true});return;
        }
        mode='';render(false);
      }
      if(mode==='ask'&&['ask','up'].includes(cmd))return dismissCounsel();
      if(mode==='ask'&&!['fit','plus','minus','clear','cancelSearch','more','keep','drop'].includes(cmd)) {
        if(counselor.holding()) {
          if(cmd!=='back')return status('请先核对改动或关闭国师。未应用的内容不会保存。',true);
          guardNext=()=>leave();
          const g=$('#atlasGuard');
          g.innerHTML='<b>国师任务还未应用</b><div>'+button('keep','继续核对')+button('drop','放弃任务并返回','','atAccept')+'</div>';
          g.hidden=false;$('[data-atlas="keep"]').focus({preventScroll:true});return;
        }
        dismissCounsel();
      }
      switch(cmd) {
        case 'legend':
          if(layer!=='terrain'||mode||selected)return;
          legendShown=!legendShown;terrainLegend();
          $('[data-atlas="legend"]')?.focus({preventScroll:true});return;
        case 'light':
          if(layer!=='terrain'||mode||selected)return;
          litTerrain=arg==='all'||terrainRows[i]?.name===litTerrain?'':terrainRows[i]?.name||'';
          legendShown=false;render(false);focusMap();return;
        case 'layer':{
          if(!Object.hasOwn(lenses,arg)||!['','routes','list'].includes(mode))return;
          const old=mode;layer=arg;legendShown=false;litTerrain='';
          mode=old==='list'?'list':arg==='roads'&&selected?'routes':'';
          render(old!==mode);return;
        }
        case 'multi':return guard(startMulti);
        case 'ask':return guard(ask);
        case 'seed':return ask('按本卷势力生成起始地图');
        case 'files':return guard(()=>openFiles());
        case 'verify':return guard(()=>openFiles(false,'',true));
        case 'askScope':return guard(()=>ask());
        case 'fileIn':return guard(()=>openFiles(true));
        case 'split':return ask('从当前州县分出'+(idx.byName.has('临海县')?'安定县':'临海县'));
        case 'merge':{
          const choices=(selected.r.neighbors||[]).map(k=>idx.byId.get(k)?.[0]).filter(c=>c&&c.owner===selected.owner);
          if(!choices.length)throw Error('没有同属一个势力的相邻州县。');
          return ask('把当前州县并入'+(choices.length===1?choices[0].sameName?'#'+choices[0].id:choices[0].label:''));
        }
        case 'remove':return ask('删除当前州县');
        case 'keep':case 'carry':case 'drop':return settle(cmd);
        case 'back':return guard(()=>leave());
        case 'up':return guard(up);
        case 'dismissPane':return guard(()=>{
          if(selected) selectSlice(slice);
          else if(slice) goLevel(1);
          else if(realm) goLevel(0);
          else {mode='';render(false);focusMap();}
        });
        case 'level': return sealTier(i);
        case 'lensToggle': return toggleLenses();
        case 'seekToggle': return toggleSearch(!searchOpen,true);
        case 'result':return goResult(menu[i]);
        case 'list':return goResult({type:activeList.kind,item:activeList.items[i]});
        case 'realm':return selectRealm(idx.cells.find(c=>c.i===i).realm);
        case 'admin':return guard(()=>api.admin(selected?{id:selected.id}:{scope:slice.id,owner:slice.owner},
          {layer,camera:view.readCamera()}));
        case 'faction':return guard(()=>{const pos=realm.fac.i;leave(true);api.faction(pos);});
        case 'menu':return guard(()=>{
          if(mode==='list') {mode='';render(false);return;}
          if(selected) return selectSlice(slice);
          if(realm||slice) {$('#atlasPane').scrollTop=0;return;}
          mode='list';render(false);
        });
        case 'more':shown+=40;return match($('#atlasFind').value,true);
        case 'cancelSearch':return toggleSearch(false,true);
        case 'clear':clearSearch();$('#atlasFind').focus();return;
        // Keyboard navigation only. No on-map zoom, zoom percentage or reset controls.
        case 'fit':return view.fit();
        case 'plus':return view.zoom(1.44);
        case 'minus':return view.zoom(1/1.44);
        case 'undo':case 'redo':return mode==='draw'?removeCorner(cmd==='redo'):guard(()=>restore(cmd));
        case 'draw':return guard(()=>beginDraw(null));
        case 'trace':return guard(()=>beginDraw(idx.cells.find(c=>c.i===i)));
        case 'addFaction':return guard(()=>{leave(true);api.addFaction();});
        case 'removeCorner':return removeCorner(false);
        case 'dismissDraw':return guard(()=>{mode='';render();});
        case 'save':return save();
        case 'routes':return guard(()=>{mode='routes';render(true);});
        case 'route':return chooseRoad(i);
        case 'routeBack':return selectCell(selected);
        case 'edit':case 'owner':case 'circuit':case 'boundary':
          if(cmd==='boundary'&&!view.hasShape(selected)) throw Error('该地无可用轮廓，不能调整边界。');
          mode=cmd;render(cmd==='boundary');
          if(cmd==='boundary') focusMap();
          else $('#atlasPane input, #atlasPane select')?.focus({preventScroll:true});
          return;
        case 'cancelDraft':{if(mode==='route')return up();const reset=mode==='draw';mode='';render(reset);return;}
        case 'apply':return apply();
        case 'resetPoint':return view.clearPoint();
        case 'nudge':return view.nudge(...[[-1,0],[0,-1],[0,1],[1,0]][i]);
      }
    }
    function act(k) {
      try{Promise.resolve(command(k)).catch(err=>status(err.message,true));}
      catch(err){status(err.message,true);}
    }
    function key(e,x) {
      if(!el) return;
      const k=e.key.toLowerCase(),input=x?.matches?.('input,select,textarea'),cmd=e.ctrlKey||e.metaKey;
      const stop=()=>{e.preventDefault();e.stopImmediatePropagation();};
      if(k==='escape') {
        stop();if(e.repeat) return;
        if(guardNext) return settle('keep');
        if(searchOpen)return toggleSearch(false,true);
        if(lensesOpen&&!$('#atLensToggle').disabled&&x?.closest('#atLensPanel'))return toggleLenses(false,true);
        if(legendShown)return act('legend');
        if(litTerrain)return act('light:all');
        return act('up');
      }
      if(cmd&&['k','f'].includes(k)) {stop();toggleSearch(true,false,true);if(searchOpen)$('#atlasFind').select();return;}
      if(cmd&&k==='s') {stop();return act('save');}
      if(cmd&&(!input||x?.tagName==='SELECT')&&['z','y'].includes(k)) {stop();return act(k==='y'||e.shiftKey?'redo':'undo');}
      if(x?.id==='atlasFind'&&!e.isComposing&&['enter','arrowdown'].includes(k)) {
        stop();
        if($('#atlasResults').hidden) match(x.value);
        // A typed fragment or an ambiguous number never silently opens the first place.
        if(k==='enter'&&menu[0]?.exact&&!menu[1]?.exact)return act('result:0');
        $('#atlasResults .atResult')?.focus();return;
      }
      if(x?.classList?.contains('atResult')&&['arrowup','arrowdown'].includes(k)) {
        stop();const rows=[...el.querySelectorAll('.atResult')],i=rows.indexOf(x)+(k==='arrowdown'?1:-1);
        (rows[i]||$('#atlasFind')).focus();return;
      }
      if(input) {
        if(k==='enter'&&x?.matches('input')&&['circuit','edit'].includes(mode)) {stop();act('apply');}
        return;
      }
      if(k==='+'||k==='='||k==='-'||k==='0') {stop();act(k==='0'?'fit':k==='-'?'minus':'plus');return;}
      if(x?.tagName==='CANVAS') {
        const direction=['arrowleft','arrowup','arrowdown','arrowright'].indexOf(k);
        if(direction!==-1) {
          stop();
          if(mode==='boundary'&&view.selection().from) return act('nudge:'+direction);
          view.pan(...[[38,0],[0,38],[0,-38],[-38,0]][direction]);
        }
      }
    }
    function open(regionId='',invite=false,pack='',options={}) {
      if(el) return;
      if(!M||!TM.ScrollAtlasView) throw Error('舆图资源未载入，请重新打开工坊。');
      lastFocus=sheet.getRootNode().activeElement;
      lease=adapter.captureLease();idx=api.atlasIndex?.(lease)||M.index(state.scenario);
      const origin=options.origin||'剧本',resume=options.resume;
      level=0;realm=slice=selected=null;mode='';lensesOpen=searchOpen=false;
      layer=['land','terrain','roads'].includes(resume?.layer)?resume.layer:'land';legendShown=false;litTerrain='';terrainRows=[];
      el=document.createElement('section');el.id='atlasStudio';el.setAttribute('aria-label','舆图编辑器');
      el.innerHTML='<header id="atlasTop">'+button('back','<span>返回<span class="atBackFull">'+E(origin)+'</span></span>','back','atBack','aria-label="返回'+E(origin)+'"')+
        '<div class="atBrand"><span class="atSeal" aria-hidden="true">圖</span><span><b>舆图</b><small id="atlasStudioTitle"></small></span></div>'+
        '<div class="atHistory"><span id="atlasStatus"></span>'+button('undo','<span class="atToolText">撤销</span>','undo','','aria-label="撤销"')+button('redo','<span class="atToolText">重做</span>','redo','','aria-label="重做"')+
        button('save','保存','save','atSave','aria-label="保存"')+'</div></header>'+
        '<div id="atlasBar"><div class="atBarIntro"><span>舆图工具</span>'+ip('up','返回上一级','back')+'</div>'+
        '<span id="atlasTrail" role="status" aria-label="当前地图范围"></span>'+
        '<p id="atlasNext"></p>'+
        '<span class="atPanelTools">'+button('menu','地区名录','menu','atBrowse')+
        button('files','<span>导入<span class="atToolLong">／</span>导出地图</span>','out','atFileKey','aria-label="导入或导出地图" title="仅导入或导出地图，不含人物与剧本正文" aria-controls="atlasPane"')+
        button('verify','校验地图','inspect','atVerifyKey','aria-label="校验本卷地图" title="核对地图并定位异常，不改动原卷" aria-controls="atlasPane"')+
        button('ask','交办给国师','fan','atAgent','aria-label="交办当前地图给国师" title="打开本地图的交办，不会自动发送" aria-controls="atlasPane"')+'</span>'+
        '<div class="atBarEnd"><span>拖动地图 · 滚轮缩放<br><kbd>Ctrl K</kbd> 搜地名</span></div></div>'+
        '<div id="atlasTerritory"><div id="atlasMapDeck">'+
        '<div class="atAtlasLeaf"><div id="atlasSurface">'+
        '<canvas tabindex="0" aria-label="舆图画幅。拖动平移，滚轮缩放，点地逐级进入。也可用方向键平移、加减键缩放、零键恢复本级视角。"></canvas>'+
        '<div class="atCartouche"><small>壹 · 总图</small><b id="atCartoucheTitle"></b><span id="atCartoucheCounts"></span></div>'+
        '<div id="atlasLegend" aria-label="地形图例" role="group" hidden></div><div id="atlasHover" hidden></div>'+
        '<section id="atLensPanel" aria-label="舆图看法与层级">'+
        '<div id="atlasSearch" role="search" hidden>'+icon('search')+'<input id="atlasFind" type="search" placeholder="检府州 · 地名或编号" aria-label="查找地名、省道、势力或编号" autocomplete="off" aria-controls="atlasResults" aria-expanded="false">'+
        button('clear','','close','atIcon','id="atlasClear" hidden aria-label="清空搜索"')+'<div id="atlasResults" hidden></div></div>'+
        '<div id="atScopeTools" hidden><div id="atLayers" role="group" aria-label="舆图看法">'+
        Object.entries(lenses).map(([id,[name,stamp,tip]])=>button('layer:'+id,'<b aria-hidden="true">'+stamp+'</b>','','atLensTile','aria-label="'+name+'" title="'+name+' · '+tip+'"')).join('')+'</div>'+
        '<div class="atLensExtras">'+button('draw','绘地','brush','', 'id="atDrawButton" hidden')+
        '<details class="atReadKey"><summary>图例与说明</summary><div><b>本卷读法</b>'+
        '<p><i class="atInkLine"></i>重墨分势力，细墨分省道、州县。同色不代表同一政区，以图签为准。</p><p><i class="atCinnabar"></i>朱线标记当前选区。地形读法含本卷登记；真实山川和彩层不改变地形字段。</p>'+
        '<p><i class="atHydro"></i>卷内河线另绘。交通图为邻接示意。</p><p id="atReadExtent"></p></div></details></div></div>'+
        '<div class="atSealPlaque">'+button('lensToggle','<i aria-hidden="true"></i><b id="atLensTitle"></b>','','atLensToggle','id="atLensToggle" aria-controls="atScopeTools" aria-expanded="false"')+
        '<div class="atSealRow"><nav id="atTierSeals" aria-label="舆图层级">'+tiers.map(([stamp,name,tip],i)=>
          button('level:'+i,'<b aria-hidden="true">'+stamp+'</b>','','atTierSeal','aria-label="'+name+'" title="'+name+' · '+tip+'"')).join('')+'</nav>'+
        button('seekToggle','','search','atSeekToggle','id="atSeekToggle" aria-label="检府州" title="检府州 · Ctrl+K" aria-controls="atlasSearch" aria-expanded="false"')+'</div>'+
        '<div id="atlasHint" role="status"><b id="atlasPhase"></b><span id="atlasGuide"></span></div></div></section>'+
        '<div id="atlasEmpty" hidden><h2>这卷还没有地块</h2><p>返回剧本，选择一份带底图的剧本或导入已有地图的剧本。</p>'+button('back','返回剧本','back','atAccept')+'</div></div>'+
        '<aside id="atlasPlate" aria-label="题签与图说"><span class="atLeafNo">第一折</span><span class="atPlateTitle">天下舆地图</span><span class="atPlateScript" id="atPlateScript"></span>'+
        '<i class="atPlateSeal" aria-hidden="true">天命<br>舆志</i><div id="atPlateCount"></div><p id="atPlateWater"></p></aside></div>'+
        '</div>'+
        '<aside id="atlasPane" hidden aria-label="当前选区"></aside></div><div id="atlasMessage" role="status" aria-live="polite" hidden></div><div id="atlasGuard" hidden></div>';
      sheet.append(el);sheet.dataset.atlas='open';
      if(global.innerWidth<=450)$('#atlasFind').placeholder=global.innerWidth<=350?'搜地名':'搜地名或编号';
      try {
        view=TM.ScrollAtlasView.create($('canvas'),{choose,point,notice:status,addCorner,disabled:()=>blocked()||!!guardNext,hideMenu,hover,
          titleScenario:()=>state.scenario,
          zoomed:(k,fitted,flying)=>{if(el){const stage=$('#atlasSurface');stage.dataset.zoom=String(k);stage.dataset.fit=String(fitted);zoomTier(k,fitted,flying);}}});
        el.addEventListener('click',e=>{
          e.stopPropagation();
          // 外层 sheet 的 data-atlas="open" 只代表编辑器挂载，不是一个按钮。
          const b=e.target.closest('button[data-atlas]');
          if(b) act(b.dataset.atlas);
          else if(!e.target.closest('#atLensPanel')&&searchOpen) toggleSearch(false);
        });
        $('#atlasFind').addEventListener('input',e=>{if(!e.isComposing) match(e.target.value);});
        $('#atlasFind').addEventListener('compositionend',e=>match(e.target.value));
        $('#atlasFind').addEventListener('focus',e=>match(e.target.value));
        $('#atlasFind').addEventListener('click',e=>{if($('#atlasResults').hidden)match(e.target.value);});
        el.addEventListener('input',e=>{if(mode==='draw'&&e.target.closest('#atlasPane'))drawing.edited=true;});
        el.addEventListener('change',e=>{
          if(mode==='multi'&&['atBulkOwner','atBulkTerrain'].includes(e.target.id)){
            multi.owner=$('#atBulkOwner').value;multi.terrain=$('#atBulkTerrain').value;multiSync();return;
          }
          if(mode==='draw'&&e.target.id==='atDrawParent') {$('#atParentNameField').hidden=!!e.target.value;return;}
        });
        const scope=regionId?.scope&&idx.slices.get(JSON.stringify([regionId.owner,regionId.scope]));
        const boundCells=regionId&&idx.byId.get(regionId);
        if(scope)selectSlice(scope);
        else if(boundCells?.length===1) {
          // Returning to a specific jurisdiction keeps its map view, not an old editing draft.
          selectCell(boundCells[0]);
        }
        else {render();if(regionId)status('此条目的地块绑定已变化，请重新选地。',true);}
        if(resume&&((scope&&slice===scope)||boundCells?.length===1))view.restoreCamera(resume.camera);
        if(pack)openFiles(true,pack);else if(invite)ask();else focusMap();
      } catch(err) {leave(true);throw err;}
    }
    return Object.freeze({open,key,active,dirty,leave,notify:status});
  }
  TM.ScrollAtlas=Object.freeze({create});
})(window);
