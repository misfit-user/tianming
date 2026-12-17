/* 国师 · 同一舆图内的任务、差异与本次授权。界面不保存第二份地图。 */
(function(global){
  'use strict';
  const TM=global.TM=global.TM||{},A=TM.ScrollAtlasAgent,M=TM.ScrollAtlasModel;
  function create({state,adapter,lease,E,icon,idx,selected,slice,point,close,apply,locate,locateReview,canLocateReview,offerFile,prefill,registration,review,picked,registry}) {
    const offline=document.documentElement.hasAttribute('data-tm-offline');
    const engine=TM.AuthoringAgent;
    const ctx={id:selected?.id||'',circuitId:slice?.id||'',circuitOwner:slice?.owner||'',from:point?.from?.slice(),step:point?.step};
    if(picked){ctx.picked=picked.slice();ctx.pickOwner=slice.owner;}
    const readRegistration='查看本处登记';
    let pane=null,box=null,task=prefill||(registration?readRegistration:''),auto=false,mode='local',phase='edit',result=null,error=null,progress='',approval=null,controller=null,serial=0,reviewing=-1;
    const current=()=>!!pane?.isConnected&&adapter.isLeaseCurrent(lease,true);
    const button=(k,label,style='',attrs='')=>'<button type="button" data-counsel="'+k+'" class="'+style+'" '+attrs+'>'+label+'</button>';
    const textButton=(k,label,style='',attrs='')=>button(k,E(label),style,attrs);
    const q=selector=>box?.querySelector(selector);
    const sc=()=>state.scenario;
    const canSeed=M.canDraw(sc())&&!idx.cells.some(x=>M.shape.polygons(x.r).length)&&[...idx.factions.values()].some(f=>!f.why);
    const label=picked?slice.label+' · 已选 '+picked.length+' 处':selected?selected.slice.label+' / '+selected.label:slice?slice.label+' · '+slice.cells.length+' 州县':'全卷 · '+idx.cells.length+' 州县';
    const activeCell=picked?idx.byId.get(picked[0])?.[0]:selected||slice?.cells.find(c=>!c.why)||(!slice&&idx.cells.find(c=>!c.why));
    const validFac=[...idx.factions.values()].find(f=>!f.why&&activeCell&&f.id!==activeCell.owner&&idx.realms.has(f.id))||
      [...idx.factions.values()].find(f=>!f.why&&activeCell&&f.id!==activeCell.owner);
    const shortName=c=>c.sameName?'#'+c.id:'「'+c.label+'」';
    const examples=[];
    if(canSeed)examples.push(['铺起始图','按本卷势力生成起始地图']);
    if(ctx.from)examples.push(['移界点','把选中界点向东微移']);
    if(activeCell&&!canSeed) {
      const key=selected?'当前州县':shortName(activeCell);
      if(validFac)examples.push(['改归属','把'+key+'划归「'+validFac.name+'」']);
      const terrain=M.terrainOptions(idx).find(t=>t!==activeCell.r.terrain);
      if(terrain)examples.push(['调地形','把'+key+'的地形改为'+M.terrainLabel(terrain)]);
      const reg=selected?.slice||slice||activeCell.slice;
      if(reg?.registered)examples.push(['省道更名','把省道「'+reg.label+'」改名为「'+reg.label+'新志」']);
      if(terrain&&validFac)examples.push(['多笔同改','把'+key+'划归「'+validFac.name+'」；地形改为'+M.terrainLabel(terrain)]);
    }
    examples.push(['查舆图',selected?'查看当前州县':slice?'查看省道#'+slice.id:'盘点本卷舆图']);
    if(activeCell&&M.canReshape(sc())) {
      const ref=selected?'当前州县':shortName(activeCell);
      const fresh=idx.byName.has('临海县')?'安定县':'临海县';
      examples.push(['分设州县','从'+ref+'分出'+fresh+(idx.cells.some(c=>c.slice.label==='东海道')?'':'并新设东海道')]);
    }
    if(canSeed){
      const seat=idx.cells[0]?.label||[...idx.factions.values()][0]?.f?.capital;
      if(seat)examples.push(['从零制图','按本卷势力生成起始地图；从「'+seat+'」分出临海县并新设东海道；临海县地形改为沿海；校验地图；保存本卷；导出剧本']);
    }
    const other=[];
    if(activeCell&&!canSeed) {
      const opt=M.circuitOptions(sc(),idx,activeCell,registry?.());
      if(opt.rows.length)other.push(['改隶省道','把'+(selected?'当前州县':shortName(activeCell))+'改隶「'+opt.rows[0].label+'」']);
    }
    function addSelectedExamples(){
      if(!selected)return;
      const neighbor=(selected.r.neighbors||[]).map(k=>idx.byId.get(k)?.[0]).find(c=>{
        if(!c||c.why)return false;
        try{return M.shape.seam(selected.r,c.r).chain.length>2;}catch(_){return false;}
      });
      if(neighbor)other.push(['微调共界','把当前州县与'+shortName(neighbor)+'之间的共界向东微移']);
      const routes=selected.why?[]:M.routes(idx,selected.id);
      if(routes.length)other.push(['看通路','查看当前州县的通路']);
      const road=routes.find(r=>!r.why&&r.type==='land');
      if(road)other.push([road.hasPostRoad?'取消驿道':'设驿道','在当前州县与'+shortName(idx.byId.get(road.to)[0])+'之间'+(road.hasPostRoad?'取消':'开通')+'驿道']);
    }
    if(selected&&M.canReshape(sc())){
      const neighbor=(selected.r.neighbors||[]).map(k=>idx.byId.get(k)?.[0]).find(x=>x&&x.owner===selected.owner);
      if(neighbor)other.push(['并入邻地','把当前州县并入'+shortName(neighbor)]);
      other.push(['撤除州县','删除当前州县']);
    }
    other.push(['查省道','列出全卷省道'],['整图校验','校验地图'],['保存并导出','校验地图；保存本卷；导出剧本'],
      ['复用地图','导入地图'],['仅导出地图','单独导出地图']);
    if(picked){
      examples.length=0;other.length=0;
      const land=M.terrainOptions(idx).find(t=>t!==activeCell.r.terrain);
      if(validFac)examples.push(['改归属','所选州县划归「'+validFac.name+'」']);
      if(land)examples.push(['统一地形','所选州县地形改为'+M.terrainLabel(land)]);
      if(land&&validFac)examples.push(['多笔同改','所选州县划归「'+validFac.name+'」；地形改为'+M.terrainLabel(land)+'；校验地图']);
      if(prefill)examples.push(['按原选择',prefill]);
    }
    const exampleCount=Math.min(examples.length,5);
    examples.push(...other);
    let extrasReady=false;
    const isRegistration=()=>registration&&task.trim()===readRegistration;
    const runLabel=()=>isRegistration()?'核对本处登记':mode==='model'?'核对发送内容':auto?'校验并应用':'预览改动';
    function loadScopeExtras(details){
      if(extrasReady||!details.open)return;
      extrasReady=true;
      const i=other.length;
      addSelectedExamples();
      examples.push(...other.slice(i));
      details.querySelector('.gsAtSamples')?.insertAdjacentHTML('beforeend',samples(exampleCount+i,examples.length));
    }
    const scopeDetails=()=>picked?'<details class="gsAtScope gsAtMore"><summary>核对所选 '+picked.length+' 处州县</summary><ol class="atPickedLedger">'+
      picked.map(id=>'<li>'+E(idx.byId.get(id)[0].label)+' <small>'+E(id)+'</small></li>').join('')+'</ol></details>':'<details class="gsAtScope gsAtMore" data-atlas-extras><summary>更多任务 · 查验、制图、文件</summary>'+
      '<div class="gsAtSamples">'+samples(exampleCount,examples.length)+'</div>'+
      '<p class="gsAtHelp">自绘图可分设、并入或撤除州县。合并、删除和导入一律先请你核对。正式分账地图仅能修订既有边界与登记。</p></details>';
    const samples=(start,end)=>examples.slice(start,end).map(([k,v],i)=>textButton('sample:'+(start+i),k,'','title="'+E(v)+'"')).join('');
    const described=plan=>(plan.actions||[]).map(k=>A.actionLabels[k]).join(' → ');
    function heading() {
      const manual=review&&picked&&phase==='review'&&mode==='local';
      return '<div class="atPanelHeading"><div><span class="gsAtKicker">'+(manual?icon('check')+' 批量核对':icon('fan')+' 舆图国师')+'</span>'+
        '<small title="'+E(label)+'">'+E(label)+'</small>'+
        (selected?'<span class="gsAtScopeId">州县编号 · '+E(selected.id)+'</span>':
          slice&&!picked?'<span class="gsAtScopeId">'+E(slice.realm.label)+' · 省道编号 '+E(slice.id)+'</span>':'')+'</div>'+
        button('close',icon('close'),'atIcon','aria-label="关闭舆图国师"')+'</div>';
    }
    function feedback() {
      if(!error)return '<div id="atTaskError" role="alert" hidden></div>';
      const choices=(error.candidates||[]).map((x,i)=>textButton('pick:'+i,x.label+' · '+x.id,'gsAtPick')).join('');
      return '<div id="atTaskError" role="alert"><p>'+E(error.message||'任务未能完成。')+'</p>'+choices+'</div>';
    }
    function edit() {
      const placeholder=examples.find(x=>x[0]===(canSeed?'从零制图':'多笔同改'))?.[1]||examples[0]?.[1]||'先在剧本里添加势力，再生成起始地图';
      const provider=offline?'<span class="gsAtLocal">本机指令 · 不联网</span>':
        '<select id="atTaskMode" aria-label="处理方式"><option value="local">本机指令</option><option value="model"'+(mode==='model'?' selected':'')+'>模型工具</option></select>';
      return '<div class="gsAtCaption"><label for="atTask">要核对或修改什么？</label>'+provider+'</div>'+
        '<textarea id="atTask" maxlength="1200" rows="3" placeholder="'+E(placeholder)+'" aria-describedby="atTaskHelp">'+E(task)+'</textarea>'+
        (examples.length?'<div class="gsAtSamples" aria-label="填入示例，不会执行">'+samples(0,exampleCount)+'</div>':'')+scopeDetails()+
        feedback()+
        '<div id="atTaskHelp" class="gsAtHelp">'+(picked?'限所选州县的归属和地形，写“所选州县”即可。未选地区不会被修改。':canSeed?'起始图仅铺设可改的示意轮廓，不还原史实疆界。':
          ctx.from?'已取用选中的界点。可写“向东微移”，共边同步校验。':
          selected?'写“当前州县”即可指上方编号。也可点名其他州县；重名时用上级/地名或 #编号。':
          slice?'示例使用本段州县；若明确写其他地名，也可以改别处。写多笔时用分号隔开。':
          '可连写多笔，用分号隔开。重名请用上级/地名或 #编号。')+'</div>'+
        '<p class="gsAtHelp" id="gsAtRegistration" '+(isRegistration()?'':'hidden')+'>先按上方编号核对行政登记，只读、不联网。要改地形或归属，可直接改写任务或点示例。</p>'+
        '<label class="gsAtAuto"><input type="checkbox" id="atTaskAuto" '+(auto?'checked':'')+(isRegistration()?' disabled':'')+'><span>本次校验通过后自动应用</span></label>'+
        '<div class="atActions gsAtFoot">'+textButton('close','返回地图')+
          textButton('run',runLabel(),'atAccept','id="atTaskRun"'+(task.trim()?'':' disabled'))+'</div>';
    }
    function confirmation() {
      return '<p class="gsAtLead">仅向你设置的模型发送</p><p class="gsAtEndpoint">'+E(approval.endpoint)+' · '+E(approval.model)+'</p>'+
        '<p class="gsAtHelp">分两步调用模型，服务可能重试并消耗 API 额度。发送本次要求、点名地块的归属、行政登记与所涉邻接、指定通路、地形表和卷内势力名称与编号；不上传整卷、人物资料或材料案匣。停止等待不能撤回已发请求。</p>'+
        '<details class="gsAtScope"><summary>查看将发送的地图资料</summary><pre>'+E(approval.preview)+'</pre></details>'+
        '<p>'+E(auto?'仅在工具操作与可独立解析的明确要求完全一致时，本次才自动应用。':'只拟定改动，确认后才写入。')+'</p>'+
        '<div class="atActions gsAtFoot">'+textButton('return','暂不发送')+textButton('send','确认发送','atAccept')+'</div>';
    }
    function reportView(){
      const r=result.report;
      return '<div class="gsAtReview"><b>'+E(r.title)+'</b><span>只读</span></div><p class="gsAtHelp">'+E(r.count)+'</p>'+
        (r.audit?'<p class="gsAtHelp">核对编号、归属、行政绑定、轮廓范围、邻接和图册副本。局部自交及共边在改界时另验。不是正式开局测试。</p>':'')+
        '<div class="gsAtLocations">'+r.items.map((it,i)=>{
          const line='<b>'+E(it.title)+'</b><small>'+E(it.text)+'</small>';
          return it.id||it.realm||it.scope?button('locate:'+i,line,'gsAtPick'):'<div>'+line+'</div>';
        }).join('')+'</div>'+
        '<div class="atActions gsAtFoot">'+textButton('return','继续交办')+textButton('close','返回地图','atAccept')+'</div>';
    }
    function beforeAfter(edge){
      const {spokes,from,to}=edge;
      if(!spokes.length)return '';
      const max=Math.max(...spokes.concat([to]).map(p=>Math.hypot(p[0]-from[0],p[1]-from[1])));
      const gain=Math.min(65/max,26/Math.hypot(to[0]-from[0],to[1]-from[1]));
      const xy=p=>[150+(p[0]-from[0])*gain,83+(p[1]-from[1])*gain];
      const path=p=>spokes.map(b=>'M'+xy(b).join(' ')+' L'+xy(p).join(' ')).join('');
      const [x,y]=xy(to);
      return '<figure class="gsAtSketch gsAtLine"><svg role="img" aria-label="共界局部放大，虚线为原界，实线为新界" viewBox="0 0 300 166">'+
        '<path d="'+path(from)+'" fill="none" stroke="#735740" stroke-width="2.6" stroke-dasharray="5 4"/>'+
        '<path d="'+path(to)+'" fill="none" stroke="#a73725" stroke-width="2.5"/>'+
        '<circle cx="150" cy="83" r="4" fill="#fff6dc" stroke="#735740"/>'+
        '<circle cx="'+x+'" cy="'+y+'" r="4" fill="#a73725" stroke="#fff6dc"/>'+
        '<text x="283" y="20" font-size="13" text-anchor="end" fill="#654527" stroke="none">北 ↑</text></svg>'+
        '<figcaption>界点放大 · 虚线原界，朱线新界</figcaption></figure>';
    }
    function preview() {
      const plan=result;
      const drawing=plan.shapes.length?'<figure class="gsAtSketch"><svg role="img" aria-label="待应用的地块轮廓" viewBox="0 0 '+plan.width+' '+plan.height+'">'+plan.shapes.map(p=>
        '<polygon fill="'+E(p.color)+'" points="'+p.points.map(v=>v.join(',')).join(' ')+'"><title>'+E(p.name)+'</title></polygon>').join('')+'</svg><figcaption>草创轮廓 · 应用后可勘界</figcaption></figure>':'';
      const grouped=picked&&plan.rows.every(r=>r.id&&picked.includes(r.id)&&!r.edge);
      const compact=grouped&&plan.report?.audit?.ok&&plan.actions?.every(a=>a==='verify');
      const locator=(r,i)=>{
        if(!canLocateReview?.(r))return '';
        return textButton('reviewLocate:'+i,'图上核对','gsAtLocate',
          'aria-label="'+E('在原地图核对 '+r.title+' · '+r.what)+'" aria-pressed="'+(reviewing===i)+'"');
      };
      const row=(r,i)=>{
        const change='<p><del>'+E(r.from)+'</del><i> → </i><ins>'+E(r.to)+'</ins></p>';
        if(grouped)return '<li title="'+E(r.extra)+'"><div><strong class="gsAtOrder">'+(picked.indexOf(r.id)+1)+'</strong><b>'+E(r.title)+'</b><span>'+E(r.what)+'</span>'+locator(r,i)+'</div>'+change+'</li>';
        return '<li><div><b>'+E(r.title)+'</b><span>'+E(r.what)+'</span>'+locator(r,i)+'</div>'+change+'<small>'+E(r.extra)+'</small>'+(r.edge?beforeAfter(r.edge):'')+'</li>';
      };
      return '<div class="gsAtReviewPages" tabindex="0" role="region" aria-label="差异清单"><div class="gsAtReview"><b>'+(plan.command?'核对 '+plan.rows.length+' 项改动':'确认后续操作')+'</b><span>尚未写入</span></div>'+
        (compact?'<span class="gsAtVerified">✓ 地图校验通过 · 可整组撤销</span>':(plan.report?'<p class="gsAtHelp">'+E(plan.report.title+' · '+plan.report.count)+'</p>':'')+
        (plan.actions?.length?'<p class="gsAtSequence">'+E(described(plan))+'</p>':''))+
        (plan.notice?'<p class="gsAtHelp">'+E(plan.notice)+'</p>':'')+drawing+
        '<p class="gsAtLocateStatus" role="status" hidden></p>'+
        '<ol class="gsAtDiff'+(grouped?' gsAtGroup':'')+'">'+plan.rows.map(row).join('')+'</ol>'+
        (grouped?scopeDetails():'')+
        (plan.command?'<p class="gsAtHelp">整组同时写入，一次撤销即可还原。'+(plan.actions?.includes('save')?'如需改回已保存版本，撤销后再保存。':'')+'</p>':'')+
        '</div><div class="atActions gsAtFoot">'+textButton('return','改要求')+textButton('reject','退回')+
        textButton('apply',plan.command?'全部应用':'确认执行','atAccept')+'</div>';
    }
    function render() {
      if(!box)return;
      const running=phase==='running';
      box.dataset.phase=phase;
      box.dataset.registration=String(isRegistration());
      box.innerHTML=heading()+(phase==='edit'?edit():phase==='approve'?confirmation():phase==='review'?preview():phase==='report'?reportView():
        '<div class="gsAtWaiting"><b>正在处理</b><p role="status" id="atTaskProgress">'+E(progress)+'</p>'+textButton('stop','停止任务')+'</div>');
      box.setAttribute('aria-busy',running?'true':'false');
      pane.scrollTop=0;
      if(error)q('#atTaskError')?.scrollIntoView({block:'nearest'});
      if(phase==='review')q('[data-counsel=return]')?.focus({preventScroll:true});
      if(running)q('[data-counsel=stop]')?.focus({preventScroll:true});
    }
    function setDraft(value) {
      task=value;error=null;auto=false;approval=null;phase='edit';render();
      q('#atTask')?.focus({preventScroll:true});
    }
    function toEdit(err) {
      locateReview?.(null);reviewing=-1;review=false;phase='edit';approval=null;result=null;auto=false;error=err||null;render();
    }
    function showSend() {
      if(offline||mode!=='model')return;
      const cfg=engine?.loadEditorApiConfig?.();
      let endpoint;try {endpoint=new URL(cfg?.url);} catch(_){}
      if(!cfg?.key||!endpoint||!['https:','http:'].includes(endpoint.protocol)||endpoint.username||endpoint.password)
        throw Error('还未配置国师服务。可切换“本机指令”，或在完整国师设置模型。');
      const edit=A.workflow(task).edit;
      if(!edit)return execute(false);
      const data=A.inventory(sc(),edit,ctx);
      approval={endpoint:endpoint.origin,model:String(cfg.model||''),preview:JSON.stringify({任务:edit,地图:data},null,2)};
      phase='approve';render();
    }
    function stop() {
      ++serial;controller?.abort();controller=null;
      toEdit(Error(mode==='model'?'已停止等待，未改地图。已发请求可能仍会计费。':'已停止，未改地图。'));
    }
    function commit() {
      if(!current()||!result)throw Error('原卷已变化，任务失效，请重新核对范围。');
      const command=result.command;
      return apply(command,result.actions);
    }
    async function execute(model) {
      if(!current())throw Error('这份卷已变化，请返回后重开舆图。');
      const run=++serial;
      let cfg;
      if(model) {
        if(phase!=='approve'||offline||mode!=='model'||!approval)return;
        cfg=engine?.loadEditorApiConfig?.();
        let endpoint;try {endpoint=new URL(cfg?.url);}catch(_){}
        if(!cfg?.key||endpoint?.origin!==approval.endpoint||endpoint?.username||endpoint?.password||
           String(cfg.model||'')!==approval.model||approval.preview!==JSON.stringify({任务:A.workflow(task).edit,地图:A.inventory(sc(),A.workflow(task).edit,ctx)},null,2))
          throw Error('模型设置或发送内容有变，请重新确认。');
      }
      const token=controller=new AbortController();
      const authorized=auto;auto=false;phase='running';approval=null;progress='正在读取本卷';error=null;render();
      try {
        const candidate=await A.run(sc(),task,ctx,{model,auto:authorized,cfg,caller:model?engine.callWithTools.bind(engine):undefined,
          current:()=>run===serial&&current(),signal:token.signal,progress:async text=>{
            if(run!==serial)return;
            progress=text;
            const msg=q('#atTaskProgress');if(msg)msg.textContent=progress;
            // Paint progress and yield the main thread so users can stop even a local batch.
            await new Promise(resolve=>setTimeout(resolve,model?35:72));
          }});
        if(run!==serial||token.signal.aborted)return;
        controller=null;result=candidate;
        if(candidate.choose)return offerFile();
        if(candidate.readOnly){phase='report';render();}
        else if(candidate.auto)await commit();else {phase='review';render();}
      }catch(err){
        if(run===serial&&!token.signal.aborted){controller=null;toEdit(err);}
      }
    }
    async function action(k) {
      if(k==='close'){close();return;}
      if(k==='stop'&&phase==='running')return stop();
      if(phase==='running')return;
      if(k.startsWith('locate:')&&phase==='report'){
        if(!current())throw Error('舆图已变化，请重新查阅。');
        return locate(result.report.items[Number(k.slice(7))]);
      }
      if(k.startsWith('reviewLocate:')&&phase==='review'){
        if(!current())throw Error('原卷已变化，请重新核对。');
        const index=Number(k.slice(13)), row=result.rows[index];
        if(!row||!canLocateReview?.(row))return;
        const previous=reviewing;
        reviewing=index===previous?-1:index;
        const name=locateReview?.(reviewing<0?null:row);
        for(const b of box.querySelectorAll('[data-counsel^="reviewLocate:"]'))
          b.setAttribute('aria-pressed',String(b.dataset.counsel==='reviewLocate:'+reviewing));
        const notice=q('.gsAtLocateStatus');
        notice.hidden=reviewing<0;
        notice.textContent=reviewing<0?'':'原图已标记：'+name+ '。再点本项可返回原视角；改动尚未应用。';
        return;
      }
      if(k==='return')return toEdit();
      if(k==='reject'&&phase==='review')return close('已退回整组改动。舆图未改。');
      if(k==='apply'&&phase==='review')return commit();
      if(k==='send'&&phase==='approve')return execute(true);
      if(phase!=='edit')return;
      if(k.startsWith('pick:')) {
        const entry=error?.candidates?.[Number(k.slice(5))];
        if(entry&&error.term)return setDraft(task.replace(error.term,()=>entry.token));
      }
      if(k.startsWith('sample:'))return setDraft(examples[Number(k.slice(7))][1]);
      if(k==='run'&&task.trim())return !isRegistration()&&mode==='model'?showSend():execute(false);
    }
    function mount(host) {
      if(box?.isConnected&&pane===host)return;
      pane=host;
      box=document.createElement('div');box.className='gsAtlas';pane.replaceChildren(box);
      box.addEventListener('click',e=>{
        e.stopPropagation();
        const b=e.target.closest('[data-counsel]');if(!b||b.disabled)return;
        action(b.dataset.counsel).catch(err=>toEdit(err));
      });
      box.addEventListener('toggle',e=>{if(e.target.matches?.('[data-atlas-extras]'))loadScopeExtras(e.target);},true);
      box.addEventListener('input',e=>{
        if(e.target.id==='atTask'){
          task=e.target.value;
          const read=isRegistration(),button=q('#atTaskRun'),toggle=q('#atTaskAuto');
          if(read){auto=false;toggle.checked=false;}
          toggle.disabled=read;
          box.dataset.registration=String(read);
          q('#gsAtRegistration').hidden=!read;
          button.disabled=!task.trim();button.textContent=runLabel();
          if(q('#atTaskError'))q('#atTaskError').hidden=true;
        }
      });
      box.addEventListener('change',e=>{
        if(e.target.id==='atTaskAuto'){auto=e.target.checked;
          q('#atTaskRun').textContent=runLabel();}
        if(e.target.id==='atTaskMode'){mode=e.target.value==='model'&&!offline?'model':'local';toEdit();}
      });
      box.addEventListener('keydown',e=>{
        if(e.target.id==='atTask'&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!e.isComposing){
          e.preventDefault();e.stopPropagation();action('run').catch(err=>toEdit(err));
        }
      });
      render();
      if(global.innerWidth>795)q('#atTask')?.focus({preventScroll:true});
    }
    function dispose(){locateReview?.(null);serial++;controller?.abort();controller=null;approval=null;result=null;box=null;pane=null;}
    return {mount,dispose,previewPicked:()=>{if(picked&&phase==='edit'&&mode==='local'&&task.trim())execute(false).catch(e=>toEdit(e));},holding:()=>phase!=='report'&&(phase!=='edit'||!!task.trim()&&!isRegistration()),running:()=>phase==='running'};
  }
  TM.ScrollAtlasCounsel=Object.freeze({create});
})(window);
