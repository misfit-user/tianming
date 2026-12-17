'use strict';
const assert=require('node:assert/strict'), path=require('node:path'), fs=require('node:fs');
const {chromium}=require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE);
const mode=process.argv[2]||'small', base=process.argv[3]||path.resolve('web'), expectDraft=process.argv[4]==='fixed', origin='http://127.0.0.1:18812';
const logs=[], jsFault=[], net=[], nav=[], html=[];let leaveMode='accept';
const http=require('node:http');
const types={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.ogg':'audio/ogg','.woff':'font/woff','.jpg':'image/jpeg'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,origin);
 const f=path.resolve(base,decodeURIComponent(url.pathname.slice('/web/'.length)));
 if(!url.pathname.startsWith('/web/')||!f.startsWith(base+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile()){
  res.writeHead(404);res.end();return;
 }
 if(f.endsWith('scenario-editor-reset-preview.html')){html.push(req.url);log('nav.http',req.url);}
 res.setHeader('Content-Type',types[path.extname(f)]||'application/octet-stream');
 res.setHeader('Cache-Control','no-store');
 if(req.method==='HEAD')return res.end();
 fs.createReadStream(f).pipe(res);
});
const log=(name,rows)=>console.log(name,JSON.stringify(rows));
const pidRSS=id=>{try{return +(fs.readFileSync('/proc/'+id+'/status','utf8').match(/^VmRSS:\s+(\d+)/m)?.[1]||0)}catch{return 0}};
async function stat(where,session){
 try{
  const {processInfo}=await session.send('SystemInfo.getProcessInfo');
  const m=fs.readFileSync('/proc/meminfo','utf8').match(/^MemAvailable:\s+(\d+)/m)?.[1];
  log(where,{memAvailableKb:Number(m),processes:processInfo.map(p=>({type:p.type,id:p.id,rssKb:pidRSS(p.id)}))});
 }catch(e){log(where,{unavailable:String(e.message)})}
}
async function refresh(p,label,system){
 const start=Date.now();
 await p.reload({waitUntil:'commit',timeout:18000});
 log(label+'.commit',Date.now()-start);
 try {
  await p.waitForLoadState('domcontentloaded',{timeout:25000});
  log(label+'.domReady',Date.now()-start);
 }catch(e){
  await stat(label+'.timeout',system);
  log(label+'.url',p.url());throw e;
 }
}
async function bind(b){
 const c=await b.newContext({viewport:{width:1060,height:650},locale:'zh-CN',timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
 await c.route(url=>url.origin!==origin,r=>{net.push([r.request().method(),r.request().url()]);return r.abort();});
 const p=await c.newPage();p.setDefaultTimeout(12000);
 p.on('pageerror',e=>{jsFault.push(e.message);log('pageerror',e.message)});
 p.on('crash',()=>{logs.push(['playwright','page crashed']);log('crash',logs)});
 p.on('dialog',d=>{log('dialog',[d.type(),leaveMode]);return d.type()==='beforeunload'&&leaveMode==='accept'?d.accept():d.dismiss()});
 p.on('requestfailed',r=>{if(r.isNavigationRequest())nav.push([r.url(),r.failure()?.errorText])});
 const cp=await c.newCDPSession(p);
 cp.on('Inspector.targetCrashed',x=>{logs.push(['inspector',x]);log('Inspector.targetCrashed',x)});
 await cp.send('Inspector.enable');
 const q=s=>p.locator('#tm-scroll-editor #sheet').locator(s);
 const act=(key,part='#work')=>q(part+' [data-act="'+key+'"]');
 const wait=()=>act('switch','#bar').waitFor();
 return {c,p,q,act,wait,cp};
}
async function official(b,system,reload=true){
 const {c,p,wait,act}=await bind(b);
 try{
  const route='/web/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&tmScenarioEditorSource=runtime&scnId=sc-tianqi7-1627';
  await p.goto(origin+route,{waitUntil:'domcontentloaded',timeout:28000});await wait();
  await p.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario?.id==='sc-tianqi7-1627');
  await act('showAI','#bar').click();
  const req=p.locator('#tm-aa-req');await req.fill('离线核验：天启未发手稿。');
  await stat('official.initial',system);
  if(reload){
   await refresh(p,'refresh',system);await wait();
   await p.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario?.id==='sc-tianqi7-1627');
   await act('showAI','#bar').click();await req.waitFor();
   log('official.reopened',{id:await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.id),draftAfter:await req.inputValue()});
   await stat('official.after',system);
  }
 }finally{await c.close();}
}
async function small(b,system){
 const {c,p,act,wait,q}=await bind(b);
 try{
  await p.goto(origin+'/web/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&from=title',{waitUntil:'domcontentloaded',timeout:28000});await wait();
  const doc=await p.evaluate(()=>{const s=TM_SCENARIO_EDITOR_RESET_APP.buildStarterScenario('blank');s.id='refresh-fixture';s.name='硬刷新诊断小卷';s.compatExtra={marker:'入库前留此值'};return s;});
  const file=p.waitForEvent('filechooser');await act('import:desk','#bar').click();await (await file).setFiles({name:'硬刷新诊断.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(doc))});
  await act('acceptImport','#modal').click();await p.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin?.kind==='import');
  await act('save','#bar').click();
  await p.waitForFunction(()=>!!TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId&&!!TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision&&!TM_SCENARIO_EDITOR_RESET_APP.state.dirty);
  const saved=await p.evaluate(()=>({id:TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId,revision:TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot.revision,marker:TM_SCENARIO_EDITOR_RESET_APP.state.scenario.compatExtra.marker}));
  await act('showAI','#bar').click();
  const req=p.locator('#tm-aa-req');
  const sample='小卷本机未发手稿；此处只测试草稿恢复。';
  await req.fill(sample);
  log('small.pending.before',await p.evaluate(()=>({hasArchive:!!TM_AuthoringAgentUI._ui._workSession,logs:document.querySelector('#tm-aa-loglist')?.children.length})));
  await stat('small.beforeReload',system);
  leaveMode='cancel';
  await assert.rejects(p.reload({waitUntil:'commit',timeout:1100}),/Timeout/);
  assert.equal(await req.inputValue(),sample);
  leaveMode='accept';
  await refresh(p,'refresh',system);await wait();
  await p.waitForFunction(id=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId===id,saved.id);
  const opened=await p.evaluate(()=>({id:TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId,revision:TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot.revision,marker:TM_SCENARIO_EDITOR_RESET_APP.state.scenario.compatExtra.marker}));
  assert.deepEqual(opened,saved);
  await act('showAI','#bar').click();await req.waitFor();
  if(expectDraft){
    await p.waitForFunction(expected=>document.querySelector('#tm-aa-req')?.value===expected,sample);
    assert(await p.locator('#tm-aa-empty .emp-start').isVisible());
  }
  assert.equal(await req.inputValue(),expectDraft?sample:'');
  if(process.env.TM_DRAFT_SHOTS){
    fs.mkdirSync(process.env.TM_DRAFT_SHOTS,{recursive:true});
    const kind=expectDraft?'fixed':'before';
    for(const [w,h] of [[1060,650],[1440,900]]){
      await p.setViewportSize({width:w,height:h});await p.evaluate(()=>document.fonts.ready);
      await p.screenshot({path:path.join(process.env.TM_DRAFT_SHOTS,kind+'-'+w+'.png'),animations:'disabled'});
    }
    await p.setViewportSize({width:1060,height:650});
  }
  log('small.savedReload',{sameSavedData:true,ordinaryDraftRecovered:(await req.inputValue())===sample});
  await stat('small.afterReload',system);
  if(expectDraft){
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('tm_workshop_reload_composer_v1')),null);
    assert.equal(await p.evaluate(()=>TM_AuthoringAgentUI._ui._workSession===null),true);
    assert.equal(await p.locator('#tm-aa-loglist').evaluate(el=>el.children.length),0);
    const plainTab=await c.newPage();plainTab.on('pageerror',e=>jsFault.push(e.message));plainTab.on('dialog',d=>d.dismiss());
    await plainTab.goto(p.url(),{waitUntil:'domcontentloaded',timeout:28000});
    await plainTab.waitForFunction(id=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId===id,saved.id);
    const fresh=plainTab.locator('#tm-scroll-editor #sheet #bar [data-act="showAI"]');
    await fresh.click();
    assert.equal(await plainTab.locator('#tm-aa-req').inputValue(),'','same project in another tab does not see unsent text');
    await plainTab.close();
    assert.equal(await req.inputValue(),sample);
    await act('export','#bar').click();await q('#exportVersion').selectOption('original');
    const output=p.waitForEvent('download');await act('download','#modal').click();
    const json=fs.readFileSync(await (await output).path(),'utf8');
    assert(!json.includes(sample)&&!json.includes('reload_composer'));
    assert.equal(JSON.parse(json).compatExtra.marker,saved.marker);
    await req.fill('');
    await refresh(p,'afterClearing',system);await wait();
    await p.waitForFunction(id=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId===id,saved.id);
    await act('showAI','#bar').click();await req.waitFor();assert.equal(await req.inputValue(),'');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('tm_workshop_reload_composer_v1')),null);
    // An intentional new conversation keeps an old draft only in the existing
    // archive (as its own thread), not in the new thread or reload buffer.
    await req.fill('另存旧会话的材料；新会话不要带入。');
    await p.locator('#tm-aa-newchat').click();
    await p.locator('#tm-aa-panel [data-railconfirm]').click();
    await p.waitForFunction(()=>document.querySelector('#tm-aa-req')?.value==='');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('tm_workshop_reload_composer_v1')),null);
    await refresh(p,'afterNewConversation',system);await wait();
    await p.waitForFunction(id=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId===id,saved.id);
    await act('showAI','#bar').click();await req.waitFor();assert.equal(await req.inputValue(),'');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('tm_workshop_reload_composer_v1')),null);
    await req.fill('只属第一卷的文字。');
    const importFile=p.waitForEvent('filechooser');await act('import:desk','#bar').click();
    await (await importFile).setFiles({name:'另一卷.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...doc,id:'different-volume',name:'另一份书稿'}))});
    await act('acceptImport','#modal').click();
    const leaveDoc=q('#modal button[data-act="discard"]');if(await leaveDoc.isVisible())await leaveDoc.click();
    await p.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.id==='different-volume');
    await act('showAI','#bar').click();await req.waitFor();assert.equal(await req.inputValue(),'','draft does not follow to a different document');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('tm_workshop_reload_composer_v1')),null);
  }
 }finally{await c.close()}
}
(async()=>{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(18812,'127.0.0.1',resolve)});
 const b=await chromium.launch({headless:true,executablePath:process.env.TM_WORKSHOP_CHROMIUM,args:['--disable-background-networking','--disable-gpu','--disable-sync','--no-proxy-server','--lang=zh-CN']});
 try{
  const sys=await b.newBrowserCDPSession();
  sys.on('Target.targetCrashed',e=>{logs.push(['browserTarget',e]);log('Target.targetCrashed',e)});
  await sys.send('Target.setDiscoverTargets',{discover:true});
  await stat('browser.fresh',sys);
  if(mode==='official')await official(b,sys);
  if(mode==='mixed')await official(b,sys,false);
  if(mode==='small'||mode==='mixed')await small(b,sys);
  assert.deepEqual(jsFault,[]);assert.deepEqual(net,[]);assert.deepEqual(nav,[]);assert.deepEqual(logs,[]);
 }finally{console.log('SUMMARY',mode,JSON.stringify({logs,nav,jsFault,net}));await b.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
