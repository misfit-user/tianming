/* 本机资料引用：只保留用户明确选中的 File 或桌面授权目录，不读裸路径，不送模型、不入档。 */
(function(g){
  'use strict';
  const INLINE_BYTES=2*1024*1024, PAGE_BYTES=16*1024, SEARCH_BYTES=4*1024*1024;
  const ACCEPT='.txt,.text,.md,.markdown,.rst,.json,.jsonl,.ndjson,.csv,.tsv,.js,.yml,.yaml,.xml,.html,.htm,.log,.ini';
  const TEXT=/\.(txt|text|md|markdown|rst|json|jsonl|ndjson|csv|tsv|js|yml|yaml|xml|html?|log|ini)$/i;
  const normalize=p=>p.replace(/\\/g,'/');
  const chars=new TextEncoder(), utf8=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  function offset(n,max=Number.MAX_SAFE_INTEGER){
    if(!Number.isSafeInteger(n)||n<0||n>max)throw Error('请输入文件范围内的字节位置。');
    return n;
  }
  const isTail=x=>(x&0xc0)===0x80;
  const validTextFile=f=>!!f&&TEXT.test(f.name)&&Number.isSafeInteger(f.size)&&f.size>=0&&typeof f.slice==='function';
  async function fileBytes(file,start,end) {
    try {return new Uint8Array(await file.slice(start,end).arrayBuffer());}
    catch (_) {throw Error('文件已变化、无法读取或权限已收回，请重新选择。');}
  }
  async function pageFile(file,start) {
    offset(start,file.size);
    const raw=await fileBytes(file,start,Math.min(file.size,start+PAGE_BYTES+4));
    let begin=0;
    while(begin<raw.length&&isTail(raw[begin])&&begin<3)begin++;
    let stop=Math.min(raw.length,begin+PAGE_BYTES);
    if(stop<raw.length)while(stop>begin&&isTail(raw[stop]))stop--;
    if((stop===begin&&raw.length)||raw.subarray(begin,stop).includes(0))throw Error('此处不是可浏览的 UTF-8 文本。');
    let text;
    try {text=utf8.decode(raw.subarray(begin,stop));}
    catch (_) {throw Error('此处不是可浏览的 UTF-8 文本。请先转换文件编码。');}
    return {text,start:start+begin,next:start+stop<file.size?start+stop:null,size:file.size};
  }
  async function findFile(file,query,start) {
    offset(start,file.size);
    const needle=chars.encode(query), hits=[];
    if(!needle.length||needle.length>512||query.includes('\0'))throw Error('请输入 1 至 512 字节的关键词。');
    const table=new Uint16Array(needle.length);
    for(let i=1,j=0;i<needle.length;i++){
      while(j&&needle[i]!==needle[j])j=table[j-1];
      if(needle[i]===needle[j])j++;
      table[i]=j;
    }
    const until=Math.min(file.size,start+SEARCH_BYTES);
    for(let pos=start;pos<until;){
      const stop=Math.min(until,pos+256*1024);
      const bytes=await fileBytes(file,pos,Math.min(file.size,stop+needle.length-1));
      for(let i=0,j=0;i<bytes.length;i++){
        while(j&&bytes[i]!==needle[j])j=table[j-1];
        if(bytes[i]===needle[j])j++;
        if(j===needle.length){
          const hit=pos+i-needle.length+1;j=table[j-1];
          if(hit>=stop)break;
          hits.push({offset:hit});
          if(hits.length===20)return {hits,next:hit+1<file.size?hit+1:null};
        }
      }
      pos=stop;
    }
    return {hits,next:until<file.size?until:null};
  }
  function create(bridge){
    let el=null, state={}, generation=0, lock=null, note='';
    const $=sel=>el?.querySelector(sel);
    const format=n=>Number(n).toLocaleString('zh-CN');
    const hide=(sel,on)=>{const n=$(sel);if(n)n.hidden=on;};
    const label=(sel,text)=>{const n=$(sel);if(n)n.textContent=text;};
    const val=k=>$('[data-lr-value="'+k+'"]')?.value||'';
    const action=(act,allowed)=>{
      const n=$('[data-lr-act="'+act+'"]');if(n)n.disabled=!allowed||!!lock;
    };
    const message=text=>{note=text;label('[data-lr-status]',text);};
    const locally=(which,...args)=>bridge[which](...args).then(r=>{
      if(!r?.ok)throw Error(r?.error||'本机资料权限不可用，请重新选择。');
      return r.canceled?null:r.value;
    });
    function paint() {
      if(!el)return;
      const {root,source,page,results,plan,mode}=state, native=mode==='native';
      label('[data-lr-root-label]',root?'已授权 · '+root:'');
      label('[data-lr-file-label]',source?source.name+' · '+format(source.size)+' 字节':'尚未打开资料');
      hide('[data-lr-native-permission]',!bridge);
      hide('[data-lr-path]',!root);
      hide('[data-lr-browser-note]',!!bridge);
      hide('[data-lr-reading]',!source);
      hide('[data-lr-modify]',!source||!native);
      hide('[data-lr-preview]',!plan);
      action('choose',!!bridge);action('open',!!root);
      action('file',true);action('read',!!source);
      action('prev',!!page&&page.start>0);action('next',!!page&&page.next!=null);
      action('find',!!source);action('find-more',results?.next!=null);
      action('plan-edit',!!source&&!!page?.token);action('plan-move',!!source&&native);
      action('confirm',!!plan);
      label('[data-lr-status]',note);
      label('[data-lr-position]',page?'字节 '+format(page.start)+' / '+format(page.size):'');
      label('[data-lr-content]',page?.text||'');
      const list=$('[data-lr-results]');
      if(list){
        list.replaceChildren(...(results?.hits||[]).slice(0,24).map(row=>{
          const b=list.ownerDocument.createElement('button');b.type='button';b.className='tm-aa-btn ghost';
          b.dataset.lrAct='hit';b.dataset.offset=String(row.offset);b.textContent='到字节 '+format(row.offset);b.disabled=!!lock;return b;
        }));
      }
      if(plan){
        label('[data-lr-plan-title]',plan.kind==='edit'?'新建修改版，保留原文件':'移动文件，现有文件不覆盖');
        label('[data-lr-plan-path]',plan.source+'  →  '+plan.destination);
        label('[data-lr-plan-diff]',plan.kind==='edit'?'字节 '+format(plan.offset)+'\n原文：'+plan.before+'\n改为：'+(plan.after||'（空文本）'):'共 '+format(plan.size)+' 字节');
      }else{
        label('[data-lr-plan-path]','');label('[data-lr-plan-diff]','');
      }
    }
    const revoke=()=>{
      generation++;lock=null;state={};note='';
      if(bridge)Promise.resolve(bridge.close()).catch(()=>{});
    };
    function close(){
      revoke();paint();if(el){el.onclick=null;el.oninput=null;}el=null;
    }
    async function doOne(job, focusReader=false) {
      if(lock)return;
      const view=el, doc=view?.ownerDocument, origin=doc?.activeElement;
      const id=generation,ticket={};lock=ticket;
      const still=()=>generation===id;
      let completed=false;
      paint();
      try{await job(still);completed=true;}
      catch(e){if(still())message(e?.message||'读取未完成。');}
      finally{
        if(lock===ticket){
          lock=null;
          if(still()){
            paint();
            // 只在作者主动定位时让读段露出。读到一半若换了焦点、关了资料或换卷，则不抢焦点。
            const reader=focusReader&&completed&&state.page&&$('[data-lr-content]');
            if(reader?.isConnected && reader.getClientRects().length &&
              (doc.activeElement===origin || doc.activeElement===doc.body)){
              reader.focus({preventScroll:true});reader.scrollIntoView({block:'nearest',inline:'nearest'});
            }
          }
        }
      }
    }
    const loadPage=at=>state.mode==='native'?locally('page',at):pageFile(state.file,at);
    async function read(at,still){
      if(!state.source)throw Error('请先打开一份资料。');
      const target=offset(at,state.source.size), next=await loadPage(target);
      if(!still())return;
      state.page=next;state.plan=null;
      const box=$('[data-lr-value="offset"]');if(box)box.value=String(next.start);
      message('已读取这一段。内容仅在本机显示。');
    }
    function useFile(file) {
      if(!validTextFile(file)){message('请选择 UTF-8 文本、JSON、JSONL、CSV 或日志。');return Promise.resolve();}
      revoke();state={mode:'file',file,source:{path:file.name,name:file.name,size:file.size}};
      message('正在按段读取所选文件…');
      return doOne(still=>read(0,still));
    }
    async function find(query,start,still) {
      if(!query)throw Error('请先写一个要找的关键词。');
      const r=state.mode==='native'?await locally('find',query,start):await findFile(state.file,query,start);
      if(!still())return;
      state.results={...r,query};state.plan=null;
      message((r.hits.length?'本段找到 '+r.hits.length+' 处。':'这段没有找到。')+
        (r.hits.length>24?' 这里只显示前 24 处，可调整关键词。':'')+(r.next!=null?' 可继续向后查找。':' 已到文件末尾。'));
    }
    const relativeDefault=p=>p.replace(/(\.[^.\/]+)$/,'-国师修订$1');
    function mount(node) {
      el=node;
      el.innerHTML='<p class="sh-hint">大文件只在本机按段读取，不随国师发送，也不会写进会话。小段材料仍可用「添加附件」。</p>'+
        '<div class="tm-aa-form" data-local-reference>'+
        '<div><button type="button" class="tm-aa-btn ghost" data-lr-act="file">选择本机文件</button>'+
        '<input type="file" hidden data-lr-input></div>'+
        '<p class="sh-hint" data-lr-browser-note>网页不能通过路径读写本机文件。选中的文件可浏览和查找；移动或另存修改版请用支持此功能的桌面端。</p>'+
        '<section data-lr-native-permission hidden><p><button type="button" class="tm-aa-btn ghost" data-lr-act="choose">授权一个资料目录</button> '+
        '<span data-lr-root-label></span></p><div data-lr-path hidden><label>目录内相对路径<input data-lr-value="path" type="text" maxlength="650" placeholder="例如 资料/史料.jsonl"></label>'+
        '<button type="button" class="tm-aa-btn" data-lr-act="open">打开路径</button></div></section>'+
        '<p data-lr-file-label></p><p role="status" data-lr-status></p>'+
        '<section data-lr-reading hidden><label>查找文本<input type="search" maxlength="300" data-lr-value="query"></label>'+
        '<button type="button" class="tm-aa-btn" data-lr-act="find">查找</button> <button type="button" class="tm-aa-btn ghost" data-lr-act="find-more">继续查找</button>'+
        '<div data-lr-results></div><p><button type="button" class="tm-aa-btn ghost" data-lr-act="prev">上一段</button> '+
        '<button type="button" class="tm-aa-btn ghost" data-lr-act="next">下一段</button> <span data-lr-position></span></p>'+
        '<label>跳到字节<input type="number" min="0" step="1" value="0" data-lr-value="offset"></label> <button type="button" class="tm-aa-btn ghost" data-lr-act="read">定位</button>'+
        '<pre tabindex="0" aria-label="本机资料这一段" style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:17rem;overflow:auto;margin:.5em 0" data-lr-content></pre></section>'+
        '<details data-lr-modify hidden><summary>改一处或移动</summary><p class="sh-hint">修改版支持替换当前段唯一的一处文字（替换内容不能留空）。只在所选目录内另存或移动，不覆盖现有文件。</p>'+
        '<label>当前段唯一的一处原文<textarea rows="2" maxlength="4096" data-lr-value="find"></textarea></label>'+
        '<label>替换为<textarea rows="2" maxlength="4096" data-lr-value="replacement"></textarea></label>'+
        '<label>目标相对路径<input type="text" maxlength="650" placeholder="资料/修改版.txt" data-lr-value="dest"></label>'+
        '<div><button type="button" class="tm-aa-btn ghost" data-lr-act="plan-edit">预览修改版</button> <button type="button" class="tm-aa-btn ghost" data-lr-act="plan-move">预览移动</button></div></details>'+
        '<section data-lr-preview hidden><h4 data-lr-plan-title></h4><p data-lr-plan-path></p>'+
        '<pre style="white-space:pre-wrap;overflow-wrap:anywhere" data-lr-plan-diff></pre>'+
        '<button type="button" class="tm-aa-btn ghost" data-lr-act="cancel">放弃预览</button> <button type="button" class="tm-aa-btn primary" data-lr-act="confirm">继续到系统确认</button></section></div>';
      const input=$('[data-lr-input]');
      input.accept=ACCEPT;
      input.onchange=()=>{const f=input.files?.[0];input.value='';if(f)useFile(f);};
      el.onclick=e=>{
        const b=e.target.closest?.('[data-lr-act]');if(!b||b.disabled||!e.isTrusted)return;
        const act=b.dataset.lrAct;
        if(act==='file'){input.click();return;}
        if(act==='cancel'){state.plan=null;message('已放弃，文件未改变。');paint();return;}
        doOne(async still=>{
          if(act==='choose'){
            const r=await locally('choose');if(!r||!still())return;
            state={root:r.rootName,mode:'native'};
            for(const k of ['path','find','replacement','dest','query'])$('[data-lr-value="'+k+'"]').value='';
            message('请输入所选目录内的相对路径；没有读取目录内容。');
            $('[data-lr-value="path"]').focus();return;
          }
          if(act==='open'){
            const r=await locally('open',normalize(val('path')));if(!still())return;
            state={...state,source:r,page:null,results:null,plan:null};
            $('[data-lr-value="dest"]').value='';
            await read(0,still);return;
          }
          if(act==='read')return read(Number(val('offset')),still);
          if(act==='prev')return read(Math.max(0,state.page.start-PAGE_BYTES),still);
          if(act==='next')return read(state.page.next,still);
          if(act==='hit')return read(Math.max(0,Number(b.dataset.offset)-120),still);
          if(act==='find')return find(val('query'),0,still);
          if(act==='find-more')return find(state.results.query,state.results.next,still);
          if(act==='plan-edit'||act==='plan-move'){
            state.plan=null;
            const edit=act==='plan-edit', dst=normalize(val('dest'))||(edit?relativeDefault(state.source.path):'');
            if(!dst)throw Error('请输入要移到的相对路径。');
            if(edit&&(!val('find')||!val('replacement')))throw Error('请提供一处原文和非空的替换文字。');
            const proposal=edit?await locally('edit',state.page.token,val('find'),val('replacement'),dst):await locally('move',dst);
            if(still()){state.plan=proposal;message('只是预览，还没有改动本机文件。');}
            return;
          }
          if(act==='confirm'&&state.plan){
            const plan=state.plan;state.plan=null;paint();
            const r=await locally('commit',plan.token);
            if(!still())return;
            if(r.partial){
              state.source=null;state.page=null;state.results=null;
              message('原文件未移走。目标位置留下了一份副本，请核对：'+r.path);
            }else if(r.applied&&r.kind==='move'){
              state.source=null;state.page=null;state.results=null;
              $('[data-lr-value="path"]').value=r.path;
              message('已移动到 '+r.path+'。需要继续看时，可重新打开路径。');
            }else if(r.applied){
              message('已写入修改版 '+r.path+'，原文件保留。'+(r.cleanupPending?'有一份临时文件尚未清理。':''));
            }else{message('未确认，文件未改变。');}
          }
        },act==='hit'||act==='read');
      };
      el.oninput=e=>{
        if(state.plan&&e.target.matches('[data-lr-value]')){state.plan=null;message('输入已变化，请重新预览。');paint();}
      };
      paint();
    }
    return {mount,useFile,close};
  }
  g.TM=g.TM||{};
  g.TM.AuthoringLocalReference={create,INLINE_BYTES,ACCEPT,validTextFile};
})(window);
