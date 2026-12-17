#!/usr/bin/env node
'use strict';
// 正式入口的联合回归：墨案档案与 R32 本机资料同卷。依赖已安装的 Playwright + Chromium。
// TM_WORKSHOP_PLAYWRIGHT_CORE=... TM_WORKSHOP_CHROMIUM=... node web/scripts/verify-scroll-reference-coexistence.cjs [新建截图目录]
// 无网络、无真实密钥或个人文件。模型协议只回放一条固定答复，不调用外部模型。
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE||'playwright-core');
const web=path.resolve(__dirname,'..');
const origin='http://127.0.0.1:18422';
const entry=origin+'/web/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll';
const mockPath='/__workshop_combined_fixture__/v1/chat/completions';
const mockKey='local-combined-regression-only',model='combined-workshop-fixture';
const marker='仅供本机的夹具起始XXQ';
const needle='合并边界跨块标记YYZ';
const reply='本机协议回放：只核对了所选虚构人物的职衔，未改写。';
const baseFilename='联合验收-本机资料-129MiB.jsonl';
const output=process.argv[2];
const faults=[],calls=[];
const fonts=new Set(['MaShanZheng-Regular.ttf','ZCOOLXiaoWei-Regular.ttf'].map(f=>'/web/assets/fonts/'+f));
async function routeFixture(route){
  const req=route.request(),u=new URL(req.url());
  if(u.origin===origin&&u.pathname===mockPath&&req.method()==='POST'){
    const payload=req.postDataJSON(),body=JSON.stringify(payload);
    const summary={auth:req.headers().authorization===('Bearer '+mockKey),model:payload.model,scope:body.includes('characters.1.officialTitle'),
      isLocalOnly:[marker,needle,baseFilename].every(x=>!body.includes(x)),
      tools:(payload.tools||[]).map(t=>t.function?.name||t.name)};
    calls.push(summary);
    const review={id:'review-1',type:'function',function:{name:'submitReview',arguments:JSON.stringify({summary:reply,findings:[]})}};
    if(payload.stream) {
      const frame=x=>'data: '+JSON.stringify({id:'mock-1',object:'chat.completion.chunk',model,choices:[{index:0,...x}]})+'\n\n';
      return route.fulfill({status:200,contentType:'text/event-stream; charset=utf-8',
        body:frame({delta:{role:'assistant'},finish_reason:null})+frame({delta:{tool_calls:[{index:0,...review}]},finish_reason:null})+
          frame({delta:{},finish_reason:'tool_calls'})+'data: [DONE]\n\n'});
    }
    return route.fulfill({status:200,json:{id:'mock-1',object:'chat.completion',model,
      choices:[{index:0,message:{role:'assistant',content:null,tool_calls:[review]},finish_reason:'tool_calls'}],
      usage:{prompt_tokens:100,completion_tokens:27,total_tokens:127}}});
  }
  if(u.origin===origin&&u.pathname.startsWith('/web/')&&req.method()==='GET'){
    const file=path.resolve(web,decodeURIComponent(u.pathname).slice(5));
    if(file.startsWith(web+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    if(fonts.has(u.pathname))return route.fulfill({status:404});
  }
  faults.push(req.method()+' '+u.pathname);return route.abort();
}
function makeFile(leaf){
  const stream=fs.openSync(leaf,'wx',0o600), size=129*1024*1024;
  try{
    // 只有数百 KiB 实际占用；跨 256 KiB 读块检验为文件搜索加入 UTF-8 标记。
    const first=Buffer.alloc(330000,32);
    const banner=Buffer.from(marker+'\n');
    const hit=Buffer.from(needle+'\n');
    const cut=256*1024-2;
    const fill=(start,end,text)=>{
      const line=Buffer.from(text+'\n');
      for(let at=start;at+line.length<=end;at+=line.length)line.copy(first,at);
    };
    banner.copy(first);
    fill(banner.length,cut,'{"札记":"东渡口木牌已记：夜间不渡。此为合成样本。"}');
    hit.copy(first,cut);
    fill(cut+hit.length,first.length,'{"核对":"渡口名与卷内记载各自保留，不擅自对应。"}');
    fs.writeSync(stream,first);
    fs.ftruncateSync(stream,size);
  }finally{fs.closeSync(stream);}
}
async function run(browser,file,keep){
  const ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:900},serviceWorkers:'block'});
  await ctx.route('**/*',routeFixture);
  await ctx.addInitScript(({origin,mockPath,mockKey,model})=>{
    if(location.origin!==origin || localStorage.getItem('__tm_combined_fixture__'))return;
    localStorage.setItem('tm_api',JSON.stringify({url:origin+mockPath,key:mockKey,model}));
    localStorage.setItem('tm_aa_stream','0');
    localStorage.setItem('tm_aa_web','0');
    localStorage.setItem('__tm_combined_fixture__','1');
  },{origin,mockPath,mockKey,model});
  const p=await ctx.newPage();
  p.setDefaultTimeout(14000);
  p.on('pageerror',e=>faults.push(e.message));
  p.on('crash',()=>faults.push('renderer crashed'));
  const q=s=>p.locator(s),desk=s=>q('#tm-scroll-editor #sheet').locator(s);
  const go=(act,where)=>desk((where||'')+' [data-act="'+act+'"]');
  const lr=(key)=>q('[data-lr-act="'+key+'"]'), val=k=>q('[data-lr-value="'+k+'"]');
  const pre=q('[data-lr-content]'), composer=q('#tm-aa-req'), layer=q('.tm-aa-sheet');
  const key=k=>p.keyboard.press(k);
  const wait=fn=>p.waitForFunction(fn,null,{timeout:30000});
  const shot=async name=>{
    if(!keep)return;
    await p.evaluate(()=>document.fonts.ready);
    await p.screenshot({path:path.join(keep,name+'.png'),animations:'disabled'});
  };
  const pick=async (button,source)=>{
    const event=p.waitForEvent('filechooser');
    await button.click();
    await (await event).setFiles(source);
  };
  const loaded=async()=>q('#tm-scroll-editor #sheet[data-ready=true]').waitFor({state:'visible',timeout:60000});
  await p.goto(entry,{timeout:65000});await loaded();
  assert.match(await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.name),/天启七年/);
  const seed={id:'combined-panel-fixture',name:'河防编纂试卷',characters:[
    {id:'fixture-a',name:'陆衡',officialTitle:'司仓'},
    {id:'fixture-b',name:'陆衡',officialTitle:'司录'}],factions:[],gameSettings:{startYear:1093}};
  await pick(go('import:desk','#bar'),{name:'河防编纂试卷.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(seed))});
  await go('acceptImport','#modal').click();
  await wait(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.id==='combined-panel-fixture');
  await go('save','#bar').click();
  await wait(()=>TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision===1);
  await q('#tm-scroll-editor #sheet[aria-busy=true]').waitFor({state:'hidden'});
  assert(await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.getAuthoringSessionScope().durable));
  const selectedId=await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId);

  // 从档案便检真实点选第二位同名人物的单格国师交办。
  await go('ch:1','#chapters').click();
  await desk('#catalog #search').fill('陆衡');
  await go('pick:1','#rows').click();
  await go('findEntry','#work').click();
  await desk('#findInput').fill('职衔（原文）');
  await go('fieldBrief:0','#found').click();
  await go('stageHandoff','#modal').click();
  await wait(()=>TM_AuthoringAgentUI._ui._deskBrief?.binding.record?.id==='fixture-b');
  const staged=await composer.inputValue();
  assert.match(staged,/陆衡.*职衔/);
  await shot('01-便检单格交办未发送');
  assert.equal(calls.length,0);

  await p.evaluate(()=>{
    const blob=Blob.prototype, read=blob.arrayBuffer,text=FileReader.prototype.readAsText;
    window.__tmLocalRead={slices:[],textCalls:0};
    blob.arrayBuffer=function(...as){window.__tmLocalRead.slices.push(this.size);return read.apply(this,as);};
    FileReader.prototype.readAsText=function(...as){window.__tmLocalRead.textCalls++;return text.apply(this,as);};
  });
  await pick(q('#tm-aa-attach-btn'),file);
  await wait(()=>document.querySelector('[data-lr-position]')?.textContent.includes('135,266,304'));
  assert((await pre.textContent()).startsWith(marker));
  assert.equal(await lr('choose').isVisible(),false,'网页没有目录访问授权按钮');
  assert.equal(await lr('plan-edit').isVisible(),false,'网页不能写本机文件');
  await p.setViewportSize({width:1060,height:650});
  await val('query').fill(needle);await lr('find').click();
  assert.match(await lr('hit').first().innerText(),/262,142/);
  await lr('hit').first().click();
  await p.waitForFunction(s=>document.querySelector('[data-lr-content]')?.textContent.includes(s),needle);
  await p.waitForFunction(()=>document.activeElement===document.querySelector('[data-lr-content]'));
  const reader=await pre.evaluate(e=>{
    const r=e.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),view:innerHeight,focus:document.activeElement===e};
  });
  assert(reader.focus&&reader.top>=0&&reader.bottom<=reader.view+1,'1060 宽下点命中直接聚焦可见读段 '+JSON.stringify(reader));
  console.log('PASS 命中读段留在视口并有焦点',JSON.stringify(reader));
  await shot('02-1060宽本机大资料跨块命中');
  const stats=await p.evaluate(()=>{
    const u=TM_AuthoringAgentUI._ui;
    return {reading:window.__tmLocalRead,attachments:u._att.files.length,images:u._att.images.length,
      pending:u._att.pending,binding:u._deskBrief.binding.path,request:u.els.req.value};
  });
  assert(stats.reading.slices.length>3&&stats.reading.slices.every(n=>n<270000));
  assert.equal(stats.reading.textCalls,0);
  assert.equal(stats.attachments+stats.images+stats.pending,0);
  assert.equal(stats.binding,'characters.1.officialTitle');assert.equal(stats.request,staged);
  assert.equal(calls.length,0);

  // Esc 关闭本机面板，不合上国师，也不丢掉还没发送的范围。
  await key('Escape');
  await layer.waitFor({state:'hidden'});
  assert.equal(await pre.textContent(),'');
  assert(await composer.isVisible());
  assert(await composer.evaluate(e=>e.ownerDocument.activeElement===e),'Esc 后光标回到原国师输入框');
  assert.equal(await composer.inputValue(),staged);
  await p.waitForFunction(()=>TM_AuthoringAgentUI._ui._workSession?.meta?.rev>0);
  const checkArchive=async()=>{
    const archive=await p.evaluate(async()=>TM.AuthoringWorkSessions.read(TM_AuthoringAgentUI._ui._workSession.meta.id));
    const bytes=JSON.stringify(archive);
    assert([marker,needle,baseFilename].every(x=>!bytes.includes(x)),'本机资料不写进联合案卷会话');
    return archive;
  };
  const a=await checkArchive();
  assert.equal(a.state.input,staged);assert.equal(a.state.composerBrief.binding.path,stats.binding);
  assert.equal(a.events.filter(e=>e.type==='request').length,0);
  assert.equal(calls.length,0);
  console.log('PASS 129 MiB 只按段读取，跨块查找，Esc 清空本机页，原单格输入与存卷会话仍在');

  // 重开同卷，精确委托仍是待发送；点击原发送按钮只走测试中的本机协议回放。
  await p.setViewportSize({width:1440,height:900});
  await p.reload({timeout:65000});await loaded();
  await wait(()=>TM_AuthoringAgentUI._ui._deskBrief?.restoredScope&&TM_AuthoringAgentUI._ui._deskBrief.binding.record?.id==='fixture-b');
  assert.equal(await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId),selectedId);
  assert.equal(await composer.inputValue(),staged);
  assert.equal(calls.length,0);
  await q('#tm-aa-go').click();
  await q('#tm-aa-panel').getByText(reply,{exact:true}).filter({visible:true}).first().waitFor({timeout:30000});
  assert.equal(calls.length,1);
  assert.deepEqual({...calls[0],tools:[]},{auth:true,model,scope:true,isLocalOnly:true,tools:[]});
  assert(calls[0].tools.includes('submitReview'));
  assert(!calls[0].tools.some(n=>/applyEdit|readAttachment|localReference/i.test(n)));
  assert.deepEqual(await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.characters.map(v=>v.officialTitle)),['司仓','司录']);
  await p.waitForFunction(async()=>{
    const u=TM_AuthoringAgentUI._ui,a=await TM.AuthoringWorkSessions.read(u._workSession.meta.id);
    return a.events.some(e=>e.type==='request')&&!u.running;
  });
  await checkArchive();
  await shot('03-固定回包确认委托边界');
  console.log('PASS 重开复核后才发送一条合成请求，精确保留第二位的人物职衔，不带本机大文件、不改正文');
  await ctx.close();
}
(async()=>{
  if(output)fs.mkdirSync(output);
  const area=fs.mkdtempSync(path.join(os.tmpdir(),'tm-reference-fixture-'));
  const leaf=path.join(area,baseFilename);
  let browser;
  try{
    makeFile(leaf);
    browser=await chromium.launch({headless:true,executablePath:process.env.TM_WORKSHOP_CHROMIUM});
    await run(browser,leaf,output);
    assert.deepEqual(faults,[]);
  }finally{
    if(browser)await browser.close();
    if(fs.existsSync(leaf))fs.unlinkSync(leaf);
    fs.rmdirSync(area);
  }
})().catch(err=>{console.error(err);console.error(faults);process.exitCode=1;});
