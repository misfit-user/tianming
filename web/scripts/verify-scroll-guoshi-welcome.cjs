'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE);
const phase=process.argv[2]||'fixed',base=process.argv[3]||path.resolve('web'),out=process.argv[4]||path.resolve('output/welcome-edition'),old=false;
const origin='http://127.0.0.1:18812',prefix='/web/';
const faults=[], network=[];
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.TM_WORKSHOP_CHROMIUM,args:['--disable-background-networking','--disable-gpu','--disable-sync','--no-proxy-server','--lang=zh-CN']});
 const c=await b.newContext({viewport:{width:1060,height:650},locale:'zh-CN',timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
 await c.route('**/*',r=>{
  const q=r.request(), u=new URL(q.url());
  if(q.method()!=='GET'||u.origin!==origin||!u.pathname.startsWith(prefix)){network.push([q.method(),u.origin]);return r.abort();}
  const f=path.resolve(base,decodeURIComponent(u.pathname.slice(prefix.length)));
  return f.startsWith(base+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.fulfill({status:404});
 });
 const p=await c.newPage();p.setDefaultTimeout(18000);
 p.on('pageerror',e=>faults.push(e.message));p.on('dialog',d=>d.dismiss());
 const q=s=>p.locator('#tm-scroll-editor #sheet').locator(s);
 const act=(a,w='#work')=>q(w+' [data-act="'+a+'"]');
 const do_=async (a,w)=>act(a,w).click();
 const ch=n=>do_('ch:'+n,'#chapters');
 try{
  await p.goto(origin+prefix+'preview/scenario-editor-reset-preview.html?tmWorkshop=scroll'+(old?'':'&tmScenarioEditorSource=runtime&scnId=sc-tianqi7-1627'),{waitUntil:'domcontentloaded',timeout:65000});
  await act('switch','#bar').waitFor({timeout:50000});
  const entry=act('open:0','#chapters');if(await entry.isVisible())await entry.click();
  await p.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario?.id==='sc-tianqi7-1627');
  await p.evaluate(()=>document.fonts.ready);
  console.log('official',phase,await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin?.kind));
  fs.mkdirSync(out,{recursive:true});


  const req=p.locator('#tm-aa-req'),box=q('#adviser'), log=p.locator('#tm-aa-loglist'), body=p.locator('#tm-aa-body');
  const dimensions=()=>p.locator('#tm-aa-panel').evaluate(e=>{
   const R=s=>e.querySelector(s).getBoundingClientRect(),r=e.getBoundingClientRect(),b=R('#tm-aa-body'),t=R('#tm-aa-composer');
   const list=e.querySelector('#tm-aa-loglist');
   return {offset:Math.round(t.top-r.top),top:Math.round(t.top),body:Math.round(b.height),panel:Math.round(r.height),
     count:list.children.length,logs:list.scrollHeight,bodyScroll:e.querySelector('#tm-aa-body').scrollHeight};
  });
  const shot=(w,k)=>p.screenshot({path:path.join(out,phase+'-'+w+'-'+k+'.png'),animations:'disabled',timeout:15000});
  await do_('writePage:0','#chapters');await do_('showAI','#bar');await req.waitFor();
  const personIndex=await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.characters.findIndex(x=>x.name==='胡安·塞雷索·德萨拉曼卡'));
  assert(personIndex>=0);
  await ch(1);
  await q('#rows [data-act="pick:'+personIndex+'"]').click();
  await p.locator('.tm-aa-ctx-txt').filter({hasText:'胡安·塞雷索·德萨拉曼卡'}).waitFor();
  const welcome=p.locator('#tm-aa-empty');
  const metrics={};
  for(const [w,h] of [[1060,650],[1440,900]]){
    await p.setViewportSize({width:w,height:h});
    metrics[w]={empty:await dimensions()};
    assert.equal(metrics[w].empty.count,0);
    await shot(w,'empty-person');
    const card=q('#work .studioPerson');const identity=q('#work .sbIdentity');
    const measure=async(el)=>el.evaluate(e=>({w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height),spill:e.scrollWidth-e.clientWidth}));
    metrics[w].person={head:await measure(q('#work .sbMast')),identity:await measure(identity),name:await measure(q('#work .sbMast h2'))};
    await req.fill('未发送：核对人物记述。');
    metrics[w].draft=await dimensions();
    await shot(w,'draft-person');
    if(phase==='fixed'){
      assert(await welcome.isVisible(),'welcome stays visible with an unsent draft');
      const start=welcome.locator('.emp-start');
      assert(await start.isVisible());
      assert.match(await start.locator('.emp-start-case').innerText(),/天启七年/);
      assert(await welcome.locator('[data-i="0"]').isVisible());
      assert.equal(await card.locator('.sbPersonHeading .medal').count(),1);
      assert.equal(await identity.locator('.medal').count(),0);
      assert.equal(metrics[w].person.name.spill,0);
      assert.equal(await q('#chapters').evaluate(e=>Math.round(e.getBoundingClientRect().left)),0);
    } else assert(!(await welcome.isVisible()),'baseline hides welcome with a draft');
    const toggle=act('fold','#adviser');await toggle.click();await req.waitFor({state:'hidden'});
    await do_('showAI','#bar');await req.waitFor({state:'visible'});
    assert.equal(await req.inputValue(),'未发送：核对人物记述。');
    await req.fill('');
    await do_('writePage:0','#chapters');
    await shot(w,'empty-overview');
    await ch(1);
    await q('#rows [data-act="pick:'+personIndex+'"]').click();
    console.log(phase,w,JSON.stringify(metrics[w]));
  }
  // Actual deterministic native report plus its scrollable history; no credentials or LLM.
  await req.fill('手稿不动');
  if(phase==='fixed'){
    await welcome.locator('[data-i="0"]').press('Enter');
    assert.equal(await req.inputValue(),'手稿不动');
  } else await p.evaluate(()=>TM_AuthoringAgentUI.preflight());
  assert(!(await welcome.isVisible()),'real result takes the welcome’s place');await req.fill('');
  for(let i=0;i<2;i++)await p.evaluate(()=>TM_AuthoringAgentUI.preflight());
  await p.waitForFunction(()=>document.querySelector('#tm-aa-loglist')?.children.length>=3);
  for(const [w,h] of [[1060,650],[1440,900]]){
    await p.setViewportSize({width:w,height:h});
    metrics[w].populated=await dimensions();
    assert(metrics[w].populated.body>150);
    const scrollable=await p.locator('#tm-aa-logwrap').evaluate(e=>{
      e.scrollTop=0;const top=e.scrollTop;e.scrollTop=e.scrollHeight;
      return {enabled:getComputedStyle(e).overflowY,top,end:e.scrollTop,view:e.clientHeight,full:e.scrollHeight};
    });
    assert(scrollable.end>0 && scrollable.top===0 && scrollable.full>scrollable.view,JSON.stringify(scrollable));
    console.log(w,'natural log scroll',scrollable);
    await shot(w,'populated-person');
    const hist=act('agentHistory','#adviser .gsNativeBar');
    await hist.click();await p.waitForFunction(()=>TM_AuthoringAgentUI._ui._sheetKind==='ledger');
    await shot(w,'history');
    await p.locator('#tm-aa-panel .tm-aa-sheet .sh-x').press('Escape');
    await p.waitForFunction(()=>TM_AuthoringAgentUI._ui._sheetKind!=='ledger');
    console.log(phase,w,'populated',JSON.stringify(metrics[w].populated));
  }
  for(const [w,h] of [[1060,650],[1440,900]]){
    await p.setViewportSize({width:w,height:h});
    await do_('writePage:0','#chapters');
    await req.fill('未发送：待核对说明。');const brief=await req.inputValue();
    await do_('agentBack','#adviser .gsNativeBar');
    const advanced=q('#adviser .gsAdvanced');
    if(!(await advanced.evaluate(e=>e.open)))await advanced.locator(':scope>summary').click();
    await q('#gsMode').selectOption('local');
    await q('#instructions').fill('追加：仅供本机核对。');
    await do_('adviserRun','#adviser');
    await q('#adviser .gsProposal').waitFor();
    await shot(w,'local-review');
    const story=await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.overview);
    assert(!story.includes('仅供本机核对'));
    await act('reject','#adviser').first().click();
    if(await act('agentResume','#adviser').first().isVisible())await act('agentResume','#adviser').first().click();
    else await act('agent','#adviser').first().click();
    assert.equal(await req.inputValue(),brief);assert((await dimensions()).count>=3);
    console.log(w,'actual offline proposed revision rejected; chat and unsent note intact');
  }
  const maps=key=>q('#atlasStudio [data-atlas="'+key+'"]');await do_('map','#bar');
  await q('#atlasSurface canvas').waitFor({timeout:35000});
  await maps('level:1').press('Enter');
  if(!await q('#atScopeTools').isVisible())await maps('lensToggle').press('Enter');
  await maps('layer:terrain').press('Enter');
  assert.equal(await maps('level:1').getAttribute('aria-pressed'),'true');assert.equal(await maps('layer:terrain').getAttribute('aria-pressed'),'true');
  await q('#atlasTop [data-atlas="back"]').click();
  assert((await dimensions()).count>=3);
  await req.fill('');
  await p.locator('#tm-aa-newchat').click();
  const railConfirm=p.locator('#tm-aa-panel [data-railconfirm]');
  if(await railConfirm.isVisible()) await railConfirm.click();
  await p.waitForFunction(()=>document.querySelector('#tm-aa-loglist')?.children.length===0);
  if(phase==='fixed'){
    for(const [w,h] of [[1060,650],[1440,900]]){
      await p.setViewportSize({width:w,height:h});
      await welcome.locator('.emp-start').waitFor({state:'visible'});
      assert.equal(await welcome.locator('.emp-sub').isVisible(),false);
      assert.equal(await req.inputValue(),'');
      await shot(w,'new-thread');
    }
  }
  fs.writeFileSync(path.join(out,phase+'.json'),JSON.stringify(metrics));
  assert.deepEqual(network,[]);assert.deepEqual(faults,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e,faults,network);process.exitCode=1;});
