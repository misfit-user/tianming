'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {chromium} = require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE || 'playwright-core');
const web=path.resolve('web'), origin='http://127.0.0.1:18803';
const mode='classic', phase=process.argv[2] || 'after';
const errs=[],missing=new Set(),blocked=new Set(),posts=[];
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.TM_WORKSHOP_CHROMIUM,args:['--disable-background-networking','--disable-sync','--lang=zh-CN','--no-default-browser-check','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 const c=await b.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:900},serviceWorkers:'block'});
 await c.route('**/*',route=>{
   const req=route.request(),u=new URL(req.url());
   if(req.method()!=='GET'){posts.push([req.method(),u.pathname]);return route.abort();}
   if(u.origin!==origin||!u.pathname.startsWith('/web/')){blocked.add(u.origin);return route.abort();}
   const filename=path.resolve(web,decodeURIComponent(u.pathname).slice(5));
   if(!filename.startsWith(web+path.sep) || !fs.existsSync(filename) || !fs.statSync(filename).isFile()){
      missing.add(u.pathname);return route.fulfill({status:404});
   }
   return route.fulfill({path:filename});
 });
 const page=await c.newPage();
 page.on('pageerror',e=>errs.push(e.message.slice(0,130)));
 let allowOfflineReload=false;
 page.on('dialog',async d=>{
   console.log('浏览器对话框',d.type(),d.message().slice(0,80));
   await (allowOfflineReload&&d.type()==='beforeunload'?d.accept():d.dismiss());
 });
 const shot=async label=>page.screenshot({path:path.join(__dirname,'shots','classic-book-triptych-'+phase+'-'+label+'.png'),animations:'disabled',timeout:15000});
 const lead=async()=>(await page.locator('body').innerText()).slice(0,200);
 try{
  page.setDefaultTimeout(18000);
  await page.goto(origin+'/web/index.html'+(mode==='classic'?'':'?ui=new'),{waitUntil:'domcontentloaded',timeout:65000});
  console.log('title ready',mode,(await lead()));
  const write=mode==='classic'?page.locator('#btn-editor'):page.locator('.scr-title .board button').filter({hasText:'自撰史卷'});
  await write.waitFor({timeout:mode==='classic'?35000:75000});
  if(mode==='classic'){
    const dismiss=page.locator('#tm-changelog-ov button.tm-cl-close');
    await page.addLocatorHandler(dismiss,async()=>{await dismiss.click();});
    await dismiss.waitFor({timeout:4500}).catch(()=>{});
  }
  await write.click({trial:true});
  await write.click();
  if(mode==='classic'){
    const cards=page.locator('#scn-page .tm-managed-scenario');
    const first=cards.filter({hasText:'天启'}).first();
    const card=await first.count()?first:cards.first();
    console.log('manager',await cards.count(),(await card.innerText()).slice(0,136));
    await card.locator('button.tm-open-reset').click();
  }
  await page.waitForURL('**/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll*',{timeout:45000,waitUntil:'domcontentloaded'});
  console.log('routed',page.url().slice(origin.length,origin.length+130));
  const desk=page.locator('#tm-scroll-editor #sheet');
  const q=selector=>desk.locator(selector), bar=act=>q('#bar [data-act="'+act+'"]');
  await bar('new:desk').waitFor({timeout:50000});
  await page.evaluate(()=>document.fonts.ready);

  const command=(act,within='#work')=>q(within+' [data-act="'+act+'"]');
  await page.setViewportSize({width:1060,height:650});
  await command('open:0','#chapters').click();
  await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin.kind==='official');
  await q('#modal[open]').waitFor({state:'hidden'});
  const input=page.locator('#tm-aa-req');
  await command('manuscriptCounsel').click();
  await command('stageHandoff','#modal').click();
  await page.waitForFunction(()=>!!TM_AuthoringAgentUI._ui._deskBrief,null,{timeout:30000});
  const staged=await input.inputValue();
  await input.fill(staged+'\n未发送：校对两处异文');
  const brief=await input.inputValue();

  const shotDir=process.argv[3];if(shotDir)fs.mkdirSync(shotDir,{recursive:true});
  const field=p=>q('#work [data-path="'+p+'"]');
  const fieldCount=stem=>q('#work [data-path^="guoku.'+stem+'"]').count();
  const finance=()=>page.evaluate(()=>Object.fromEntries(Object.entries(TM_SCENARIO_EDITOR_RESET_APP.state.scenario.guoku).filter(([k])=>/^(initial|quota)/.test(k))));
  for(const [w,h] of [[1060,650],[1440,900]]){
    await page.setViewportSize({width:w,height:h});
    const shot=label=>shotDir&&page.screenshot({path:path.join(shotDir,phase+'-'+w+'-'+label+'.png'),animations:'disabled',timeout:15000});
    const tab=n=>command('tab:'+n,'#work .tabs').press('Enter');
    const act=(s)=>command(s).press('Enter');
    await command('ch:5','#chapters').press('Enter');
    await tab(0);await shot('treasury');
    const orig=await finance();assert.equal(await fieldCount('quota'),0);
    assert.equal(await input.inputValue(),brief);
    const left=await q('#chapters').evaluate(e=>Math.round(e.getBoundingClientRect().left));
    assert.equal(left,0);
    if(phase==='before') {assert.match(await q('#work').innerText(),/剧本定额/); continue;}
    assert.doesNotMatch(await q('#work').innerText(),/剧本定额|已用额度/);
    for(const i of [0,1,2]){
      await act('studyResource:'+i);
      await act('studyItem');
      assert.equal(await fieldCount('initial'),1);assert.equal(await fieldCount('quota'),0);
      const key=['Money','Grain','Cloth'][i], el=field('guoku.initial'+key);
      assert(await el.isVisible());assert.equal(await el.getAttribute('aria-label'),'开局库存（'+['钱','粮','布'][i]+'）');
      assert.equal(await q('#work [data-path="guoku.initial'+key+'"]:focus').count(),1);
      await act('studyBack');
      assert.equal(await q('#work [data-act="studyItem"]:focus').count(),1);
    }
    await act('studyEdit');assert.equal(await fieldCount('initial'),3);assert.equal(await fieldCount('quota'),0);
    const stock=field('guoku.initialMoney'), starting=await stock.inputValue();
    await stock.fill(String(Number(starting)+8));await stock.press('Tab');
    assert.deepEqual(await finance(),{...orig,initialMoney:Number(starting)+8});await shot('stock-edit');
    await act('studyBack');await act('studyQuota');
    assert.equal(await fieldCount('initial'),0);assert.equal(await fieldCount('quota'),3);
    assert.match(await q('#work .sbMast').innerText(),/当前新局没有初始化已用额度记录/);
    const grain=field('guoku.quotaGrain'),quota=await grain.inputValue();
    await grain.fill(String(Number(quota)+4));await grain.press('Escape');assert.equal(await grain.inputValue(),quota);
    assert.deepEqual(await finance(),{...orig,initialMoney:Number(starting)+8});
    await grain.fill(String(Number(quota)+3));await grain.press('Tab');
    assert.deepEqual(await finance(),{...orig,initialMoney:Number(starting)+8,quotaGrain:Number(quota)+3});
    await shot('advanced-edit');await act('studyBack');
    assert.equal(await q('#work [data-act="studyQuota"]:focus').count(),1);
    await bar('find').press('Enter');
    await q('#findInput').fill('拨款额度 布');
    await q('#found button.finderRow').filter({hasText:'拨款额度（布）'}).press('Enter');
    assert.equal(await fieldCount('initial'),0);
    assert.equal(await field('guoku.quotaCloth').evaluate(e=>e.getRootNode().activeElement===e),true);
    await act('studyBack');
    await tab(1);await act('studyEdit');
    assert.equal(await field('populationConfig.initial.hiddenPopulation').getAttribute('aria-label'),'未登记人口（人）');
    await act('studyBack');await tab(2);await act('studyEdit');
    assert.equal(await field('economyConfig.baseIncome').getAttribute('aria-label'),'地区收入计算基数');
    assert.equal(await field('economyConfig.taxRate').getAttribute('aria-label'),'税率（填小数）');
    await shot('tax');await act('studyBack');await tab(0);
    assert.equal(await input.inputValue(),brief);
    assert.equal(await desk.evaluate(e=>e.scrollWidth-e.clientWidth),0);
    console.log('PASS',w,'normal/advanced separate; stock and quota independent; Esc + focus return; plain neighboring fields; draft and left contents preserved');
  }
  if(phase==='after'){
    await bar('map').click();const canvas=q('#atlasSurface canvas');await canvas.waitFor({timeout:35000});
    const map=act=>q('#atlasStudio [data-atlas="'+act+'"]');
    await map('level:1').press('Enter');
    if(!(await q('#atScopeTools').isVisible()))await map('lensToggle').press('Enter');
    await map('layer:terrain').press('Enter');assert.equal(await map('level:1').getAttribute('aria-pressed'),'true');
    assert.equal(await map('layer:terrain').getAttribute('aria-pressed'),'true');
    await q('#atlasTop [data-atlas="back"]').click();assert.equal(await input.inputValue(),brief);
  }
  assert.deepEqual(posts,[]);assert.deepEqual(errs,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e,errs);process.exitCode=1;});
