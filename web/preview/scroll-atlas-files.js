/* 著卷 · 当前剧本内的地图交换菜单。选择文件与核对期间绝不写入。 */
(function(g) {
  'use strict';
  const TM=g.TM=g.TM||{},X=TM.ScrollAtlasExchange,M=TM.ScrollAtlasModel;
  function create({state,adapter,lease,idx,icon,E,close,confirm,choosing,checking=false,locate,app,onChange,pack=''}){
    let pane=null,body=null,doc=null,proposal=null,stage='home',message='',failure='',serial=0,limit=35,links=[];
    let receiving=null,deadline=null;
    function dropReceiver(){
      clearTimeout(deadline);receiving?.close();receiving=null;deadline=null;
    }
    const current=()=>!!body?.isConnected&&adapter.isLeaseCurrent(lease,true);
    const guard=()=>{if(!current())throw Error('当前案卷已变化，文件预览失效。请重新选择。');};
    const q=k=>body.querySelector(k);
    const button=(k,t,cl='',attrs='')=>'<button type="button" data-at-file="'+k+'" class="'+cl+'" '+attrs+'>'+t+'</button>';
    const text=(k,t,cl='',attrs='')=>button(k,E(t),cl,attrs);
    const eIcon=(k,t,ic,cl='')=>button(k,icon(ic)+'<span>'+E(t)+'</span>',cl);
    const fx=()=>doc.owners.filter(o=>!o.match);
    const menu=()=>'<div class="atFileMenu"><p class="atFileLead">'+(choosing?'先看差异，再决定是否导入本卷。':
        '地图随剧本保存；要在其他剧本中复用时，才需单独交换。')+'</p>'+
      '<div class="atFileLedger"><section><h3><i aria-hidden="true">入</i> 导入地图</h3><p>先对照同编号地块的差异，再决定是否写入。</p>'+
      eIcon('choose','选择地图文件','map','atAccept')+
      '<input hidden id="atMapFile" type="file" accept=".json,application/json" aria-label="选择地图文件">'+
      '</section>'+(idx.cells.length?'<section><h3><i aria-hidden="true">出</i> 导出地图</h3><p>生成可在别卷复用的地图 JSON，不改动本卷。</p>'+
        eIcon('download','单独导出地图','out')+'</section>':'')+'</div>'+
      '<div class="atFileCheck">'+eIcon('check','校验本卷地图','inspect')+'<small>只核对地图；不保存或导出。</small></div>'+
      '<small>交换内容仅限地图轮廓、省道、州县、归属图例、地形和接壤；不含人物、国库、事件、剧本原文或历史。</small>'+
      '<details><summary>旧版文件与兼容范围</summary><small>支持单独舆图及带省道、归属和轮廓的旧版 divisions 文件。正式卷按相同编号核对差异；空白卷可接收三份正式底图和简单自绘图。复杂图层的几何若已变化，请先在对应原卷中校验导入。</small>'+
      (idx.cells.length?text('legacy','导出旧版地图 JSON'):'')+'</details>'+
      (app?.readLegacyAtlas?'<details class="atOldMaps"><summary>找回旧图</summary>'+
        '<small>只读取此浏览器内你选择的旧图。可先下载原稿保留额外图层和旧字段；在本卷导入只采用支持的地理数据，不会删除原件。</small>'+
        '<label class="atField">原稿来源<select id="atArchiveKey"><option value="draft">旧版地图自动暂存</option>'+
          '<option value="return">旧版已画好、未写回的图</option><option value="outbound">旧版从剧本送出的底图</option></select></label>'+
        text('archiveSave','下载原稿备份')+text('archivePreview','核对旧图差异')+'</details>':'')+'</div>';
    const info=()=>'<div class="atFileStats"><b>'+E(doc.official?doc.official+'底图':doc.style)+'</b><span>'+doc.provinces+' 省道 · '+doc.count+' 州县</span></div>';
    const linkView=()=>info()+'<p class="atFileLead">有 '+fx().length+' 个图例未对应。名称不同或编号缺失时，不会按相似地名猜测。</p>'+
      (doc.starting&&fx().some(o=>o.canAdd)?text('addMissing','按图例补建未匹配势力','atFileAll','title="只在确认导入后写入名称、编号与颜色"')+'<small>仅补建名称、编号、颜色；不导入首领、国库或军队。确认前不写入。</small>':'')+
      '<div class="atFileLinks">'+fx().map((o,i)=>{
        const opt=(v,name)=>'<option value="'+E(v)+'"'+(links[i]===v?' selected':'')+'>'+E(name)+'</option>';
        return '<label class="atField"><span>'+E(o.name)+'<small>'+E(o.id)+'</small></span><select data-file-owner="'+i+'">'+
          opt('','选择对应势力')+(doc.starting&&o.canAdd?opt('new','按图例新建'):'')+
          [...idx.factions.values()].filter(f=>!f.why).map(f=>opt('id:'+f.id,f.name+(f.id===o.suggest?' · 同名':''))).join('')+'</select></label>';
      }).join('')+'</div><div class="atActions gsAtFoot">'+text('cancel','重选文件')+text('compare','预览差异','atAccept')+'</div>';
    const review=()=>{
      const p=proposal;
      return info()+'<p class="atFileLead">'+E(p.detail)+'</p>'+
        (p.changed?'<p class="gsAtHelp">待写入当前剧本，尚未保存。只改下列项目，一次撤销可还原。'+(doc.starting?'新图将建立对应的行政登记。':'原有账册和关联按本卷规则联动。')+'</p>':'')+
        '<ol class="gsAtDiff">'+p.rows.slice(0,limit).map(x=>'<li><div><b>'+E(x.title)+'</b><span>'+E(x.action)+'</span></div>'+
          '<p><del>'+E(x.from)+'</del><i> → </i><ins>'+E(x.to)+'</ins></p><small>'+E(x.id)+'</small></li>').join('')+'</ol>'+
        (p.rows.length>limit?text('more','余 '+(p.rows.length-limit)+' 项 · 继续展开','atFileAll'):'')+
        '<div class="atActions gsAtFoot">'+(fx().length?text('links','改对照'):'')+text('cancel','取消导入')+
          (p.changed?text('apply','确认导入本卷','atAccept'):text('close','返回地图','atAccept'))+'</div>';
    };
    function resultView(){
      const r=proposal;
      return '<div class="atFileStats"><b>'+E(r.title)+'</b></div><p class="atFileLead">'+E(r.count)+'</p>'+
        '<p class="gsAtHelp">已核对地块、归属、行政绑定、邻接、轮廓范围与副本。改界时另验自交和共边；不代替正式开局。</p>'+
        (r.items.length?'<h3 class="atFileFindings">问题清单 · 按项定位</h3>':'')+
        '<div class="gsAtLocations">'+r.items.slice(0,limit).map((x,i)=>x.id?text('locate:'+i,x.title+' · '+x.text,'gsAtPick'):'<p>'+E(x.title+' · '+x.text)+'</p>').join('')+'</div>'+
        (r.items.length>limit?text('more','继续展开'):'')+'<div class="atActions gsAtFoot">'+text('cancel','地图文件')+text('close','返回地图','atAccept')+'</div>';
    }
    function render(stay=false) {
      if(!body)return;
      const pos=pane.scrollTop;
      const title=stage==='review'?'导入差异':stage==='links'?'对应势力':['report','checking'].includes(stage)?'地图校验':'地图文件';
      body.dataset.stage=stage;
      const trail=stage==='home'?'舆图 · 图幅档案':stage==='report'?'验图 · 核对结果':
        stage==='review'?'收图 · 比对差异':stage==='links'?'收图 · 对应归属':stage==='checking'?'验图 · 核对中':'图幅档案 · 读取中';
      body.innerHTML='<div class="atPanelHeading"><div><small class="atArchiveLabel">'+trail+'</small><h2>'+title+'</h2></div>'+
        button('close',icon('close'),'atIcon','aria-label="关闭地图文件"')+'</div>'+
        (failure?'<p class="atFileError" role="alert">'+E(failure)+'</p>':'')+
        (message?'<p class="atFileDone" role="status">'+E(message)+'</p>':'')+
        (stage==='home'?menu():stage==='links'?linkView():stage==='report'?resultView():stage==='review'?review():
          stage==='checking'?'<p class="atFileLead" role="status">正在核对本卷地图，原卷不会改动…</p>':
          '<p class="atFileLead" role="status">正在读取和核对本地文件…</p>'+text('cancel','停止导入'));
      pane.scrollTop=stay?pos:0;
      if(failure)q('[role=alert]')?.scrollIntoView({block:'nearest'});
    }
    function cleanup(){
      dropReceiver();serial++;if(doc)X.discard(doc);doc=null;proposal=null;links=[];limit=35;
    }
    function reset(){cleanup();stage='home';checking=false;message=failure='';onChange?.();}
    function onError(e) {
      if(!body)return;
      if(stage==='reading'||stage==='checking')reset();
      message='';failure=e?.message||'未能完成，剧本未改动。';render();
    }
    async function compare(){
      guard();failure=message='';
      const bindings=fx().map((row,i)=>{
        const k=links[i];
        if(!k)throw Error('请先为「'+row.name+'」指定本卷对应势力。');
        return k==='new'?{from:row.id,create:true}:{from:row.id,to:k.slice(3)};
      });
      const run=++serial;
      stage='reading';render();
      await new Promise(r=>setTimeout(r,25));
      if(run!==serial||!current())return;
      try{
        proposal=X.preview(state.scenario,doc,bindings);
        stage='review';render();
      }catch(e){
        if(fx().length)stage='links';
        onError(e);
      }
    }
    async function read(file){
      reset();if(!file)return render();guard();
      if(file.size>X.maxSize)throw Error('请选择 80 MiB 以内的地图文件。');
      const run=++serial;
      stage='reading';render();
      try {
        const raw=await file.text();
        if(run!==serial||!current())return;
        const loaded=await X.read(state.scenario,raw);
        if(run!==serial||!current()){X.discard(loaded);return;}
        doc=loaded;
        if(fx().length){stage='links';render();}
        else await compare();
      }catch(e){if(run===serial)onError(e);}
    }
    function receiveOnce(token) {
      try {
        if(!/^[a-f0-9]{32}$/.test(token)||!g.BroadcastChannel)throw Error('不能接收此图幅。请在此处选择地图文件。');
        receiving=new BroadcastChannel('tm-scroll-map:'+token);
        const run=++serial;
        stage='reading';render();
        receiving.onmessage=e=>{
          if(run!==serial||!receiving||!current())return;
          receiving.postMessage('receipt');dropReceiver();
          if(e.data?.file instanceof Blob)read(e.data.file).catch(onError);
          else onError(Error(typeof e.data?.error==='string'?e.data.error:'图幅传递未完成，剧本未改动。'));
        };
        deadline=setTimeout(()=>{if(run===serial&&current())onError(Error('本次传递已过期。请回到图幅包重新选择，或改选地图文件。'));},90000);
        receiving.postMessage('ready');
      } catch(e) {dropReceiver();onError(e);}
    }
    async function archive(preflight){
      const k=q('#atArchiveKey').value;
      const run=++serial;
      stage='reading';render();
      const raw=await app.readLegacyAtlas(k);
      if(run!==serial||!current())return;
      if(preflight)return read(new Blob([raw],{type:'application/json'}));
      const result=await X.backupLegacy(raw);
      if(run===serial&&current()){
        reset();message=result.includes('取消')?'已取消下载':'已请求下载旧图原稿，未改动本卷。';render();
      }
    }
    function action(k) {
      if(k==='close')return close();
      if(k==='cancel'){reset();return render();}
      guard();failure=message='';
      if(k==='choose')return q('#atMapFile').click();
      if(k==='archiveSave'||k==='archivePreview')return archive(k==='archivePreview');
      if(k.startsWith('locate:')&&stage==='report')return locate(proposal.items[Number(k.split(':')[1])]);
      if(k==='more'){limit+=50;return render(true);}
      if(k==='check')return check();
      if(k==='links'){stage='links';return render();}
      if(k==='addMissing'){
        fx().forEach((row,i)=>{if(!links[i]&&doc.starting&&row.canAdd)links[i]='new';});return render();
      }
      if(k==='compare'&&stage==='links')return compare();
      if(k==='apply'&&stage==='review'&&proposal.changed)return confirm(proposal.command,doc.starting);
      if(k==='download'||k==='legacy'){
        const run=++serial;
        return X.download(state.scenario,k==='legacy').then(msg=>{if(run===serial&&current()){message=msg;render();}});
      }
    }
    async function check() {
      guard();
      const run=++serial;
      stage='checking';render();
      await new Promise(r=>setTimeout(r,25));
      if(run!==serial||!current())return;
      proposal=TM.ScrollAtlasAgent.tally(M.audit(state.scenario));
      stage='report';render();
      q('.gsAtFoot [data-at-file=close]')?.focus({preventScroll:true});
    }
    function mount(host) {
      if(body?.isConnected&&pane===host)return;
      pane=host;body=document.createElement('div');body.className='atFiles';pane.replaceChildren(body);
      body.addEventListener('click',e=>{
        e.stopPropagation();
        const k=e.target.closest('[data-at-file]')?.dataset.atFile;
        if(k)try{Promise.resolve(action(k)).catch(onError);}catch(err){onError(err);}
      });
      body.addEventListener('change',e=>{
        if(e.target.id==='atMapFile')read(e.target.files?.[0]).catch(onError);
        if(e.target.hasAttribute('data-file-owner'))links[Number(e.target.dataset.fileOwner)]=e.target.value;
      });
      render();
      if(pack){const token=pack;pack='';receiveOnce(token);}
      else if(checking)check().catch(onError);
    }
    function dispose(){cleanup();body=null;pane=null;}
    return Object.freeze({mount,dispose,direct:()=>checking,holding:()=>['reading','review','links'].includes(stage)});
  }
  TM.ScrollAtlasFiles=Object.freeze({create});
})(window);
