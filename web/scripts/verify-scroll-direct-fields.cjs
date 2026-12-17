#!/usr/bin/env node
'use strict';
// Offline title/workshop regression for direct scalar editing, using local Chromium only.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {chromium} = require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE || 'playwright-core');
const web=path.resolve('web'), origin='http://127.0.0.1:18803';
const mode='classic', phase=process.argv[2] || 'after';
const errs=[],missing=new Set(),blocked=new Set(),posts=[];
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.TM_WORKSHOP_CHROMIUM,args:['--disable-background-networking','--disable-sync','--lang=zh-CN','--no-default-browser-check','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 const c=await b.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:900},serviceWorkers:'block'});
 const routeAsset=route=>{
   const req=route.request(),u=new URL(req.url());
   if(req.method()!=='GET'){posts.push([req.method(),u.pathname]);return route.abort();}
   if(u.origin!==origin||!u.pathname.startsWith('/web/')){blocked.add(u.origin);return route.abort();}
   const filename=path.resolve(web,decodeURIComponent(u.pathname).slice(5));
   if(!filename.startsWith(web+path.sep) || !fs.existsSync(filename) || !fs.statSync(filename).isFile()){
      missing.add(u.pathname);return route.fulfill({status:404});
   }
   return route.fulfill({path:filename});
 };
 await c.route('**/*',routeAsset);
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
  const runtime='tmScenarioEditorSource=runtime&scnId=sc-tianqi7-1627';
  if(process.env.TM_WORKSHOP_DIRECT_ENTRY==='1'){
    await page.goto(origin+'/web/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&'+runtime,{waitUntil:'domcontentloaded',timeout:65000});
  }else{
    await page.goto(origin+'/web/index.html',{waitUntil:'domcontentloaded',timeout:65000});
    console.log('title ready',mode,(await lead()));
    const write=page.locator('#btn-editor');
    await write.waitFor({timeout:35000});
    const dismiss=page.locator('#tm-changelog-ov button.tm-cl-close');
    await page.addLocatorHandler(dismiss,async()=>{await dismiss.click();});
    await dismiss.waitFor({timeout:4500}).catch(()=>{});
    await write.click();
    await page.locator('#scn-page .tm-managed-scenario').filter({hasText:'天启'}).first().locator('button.tm-open-reset').click();
    await page.waitForURL('**/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll*',{timeout:45000,waitUntil:'domcontentloaded'});
  }
  console.log('routed',page.url().slice(origin.length,origin.length+130));
  const desk=page.locator('#tm-scroll-editor #sheet');
  const q=selector=>desk.locator(selector), bar=act=>q('#bar [data-act="'+act+'"]');
  await bar('new:desk').waitFor({timeout:50000});
  await page.evaluate(()=>document.fonts.ready);

  const command=(act,within='#work')=>q(within+' [data-act="'+act+'"]');
  await page.setViewportSize({width:1060,height:650});
  const officialDoor=command('open:0','#chapters');
  if(await officialDoor.isVisible())await officialDoor.click();
  await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario?.id==='sc-tianqi7-1627');
  console.log('scenario',await page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin?.kind));
  await q('#modal[open]').waitFor({state:'hidden'});
  if(!await command('manuscriptCounsel').isVisible())await command('writePage:0','#chapters').click();
  const input=page.locator('#tm-aa-req');
  await command('manuscriptCounsel').click();
  await command('stageHandoff','#modal').click();
  await page.waitForFunction(()=>!!TM_AuthoringAgentUI._ui._deskBrief,null,{timeout:30000});
  const staged=await input.inputValue();
  await input.fill(staged+'\n未发送：校对两处异文');
  const brief=await input.inputValue();


  const shotDir=process.argv[3];if(shotDir)fs.mkdirSync(shotDir,{recursive:true});
  const ctrl=p=>q('#work .sbInlineFact input[data-path="'+p+'"]');
  const selected=()=>page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.selectedEntityIndex);
  const entryValue=p=>page.evaluate(k=>k.split('.').reduce((x,y)=>x?.[y],TM_SCENARIO_EDITOR_RESET_APP.state.scenario),p);
  const counts=()=>page.evaluate(()=>[TM_SCENARIO_EDITOR_RESET_APP.state.undoStack.length,TM_SCENARIO_EDITOR_RESET_APP.state.redoStack.length]);
  const go=(a,where)=>command(a,where).press('Enter');
  const tab=i=>go('tab:'+i,'#work .tabs');
  const keepRole=()=>page.evaluate(()=>JSON.stringify(TM_SCENARIO_EDITOR_RESET_APP.state.scenario.playerInfo));
  const role=await keepRole();
  const shot=(w,tag)=>shotDir&&page.screenshot({path:path.join(shotDir,phase+'-'+w+'-'+tag+'.png'),animations:'disabled',timeout:14000});
  async function testField(p,value,w,tag){
    if(phase==='before'){
      assert.equal(await q('#work input[data-path="'+p+'"]').count(),0,p);
      await command('studyEdit').click();
      const edit=q('#work [data-path="'+p+'"]');
      console.log('BEFORE',w,tag,'edit page → exact field',await edit.count(),await edit.isVisible(),
        await q('#work .sbMast h2').textContent());
      assert(await edit.count(),p);
      await command('studyBack').click();return;
    }
    const field=ctrl(p), from=await entryValue(p);
    if(!await field.count())console.log('missing inline',tag,w,p,(await q('#work').innerText()).slice(0,1000));
    const current=await field.inputValue();
    assert(await field.isVisible(),p);
    await field.click();await field.fill(String(value));
    await shot(w,tag+'-editing');
    await field.press('Enter');
    assert.equal(await entryValue(p),value,p);
    assert(await q('#work article.studioBook').isVisible(),p);
    await bar('undo').press('Enter');assert.equal(await entryValue(p),from);
    assert.equal(await ctrl(p).inputValue(),current);
    await bar('redo').press('Enter');assert.equal(await entryValue(p),value,p);
    console.log('AFTER',w,tag,'focus exact field → submit, in-place');
  }
  for(const [w,h] of [[1060,650],[1440,900]]){
    await page.setViewportSize({width:w,height:h});
    await go('folioEdit:0','#bar');
    const days='gameSettings.daysPerTurn';
    if(phase==='after'){
      await tab(1);await shot(w,'calendar');await testField(days,w===1060?31:32,w,'calendar');
    }else{
      await bar('find').click();await q('#findInput').fill('每回合天数');
      await q('#found button.finderRow').filter({hasText:'每回合天数'}).first().click();
      assert(await q('#work [data-path="'+days+'"]').count());
      await shot(w,'calendar');console.log('BEFORE',w,'calendar: no direct settings tabs; finder opens form');
    }
    if(phase==='after'){
      const field=ctrl(days);const current=await entryValue(days), undo=await counts();
      await field.fill('0');await field.press('Enter');assert.equal(await field.getAttribute('aria-invalid'),'true');
      await command('ch:5','#chapters').click();
      assert(await field.isVisible(),'invalid input blocks chapter switch');
      assert.equal(await entryValue(days),current);assert.deepEqual(await counts(),undo);
      await field.press('Escape');assert.equal(await field.inputValue(),String(current));assert.equal(await field.getAttribute('aria-invalid'),null);
    }
    await go('ch:1','#chapters');
    if(!await q('#work .studioPerson').isVisible())await q('#rows .row').first().press('Enter');
    const person=await selected(), zi='characters.'+person+'.zi';
    await shot(w,'person');await testField(zi,w===1060?'试字甲':'试字乙',w,'person');
    if(phase==='after'){
      const field=ctrl(zi),original=await entryValue(zi), undo=await counts();await field.click();
      await field.dispatchEvent('compositionstart',{data:''});await field.fill('拟校读中');
      await field.dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true,bubbles:true,composed:true});
      await field.dispatchEvent('keydown',{key:'Enter',code:'Enter',keyCode:229,bubbles:true,composed:true});
      assert.equal(await entryValue(zi),original);assert.deepEqual(await counts(),undo);
      await field.dispatchEvent('compositionend',{data:'拟校读中'});await field.press('Escape');
      assert.equal(await field.inputValue(),original);
      await go('studyEdit');assert(await q('#work textarea').count()>0,'full form keeps bio');
      await go('studyBack');
      await bar('find').press('Enter');await q('#findInput').fill(zi);
      await q('#found button.finderRow').filter({hasText:'表字'}).first().press('Enter');
      assert.equal(await ctrl(zi).evaluate(e=>e.getRootNode().activeElement===e),true);
    }
    await go('ch:5','#chapters');await tab(1);await shot(w,'population');
    await testField('populationConfig.initial.nationalHouseholds',w===1060?970001:970002,w,'population');
    await tab(2);await shot(w,'tax');
    await testField('economyConfig.taxRate',w===1060?0.17:0.18,w,'tax');
    if(phase==='after'){
      const field=ctrl('economyConfig.taxRate');await field.fill('1.1');await field.press('Enter');
      assert.equal(await field.getAttribute('aria-invalid'),'true');await field.press('Escape');
      await field.fill('0.19');await command('ch:6','#chapters').click();
      assert.equal(await entryValue('economyConfig.taxRate'),0.19,'valid value commits when changing chapter');
    } else await go('ch:6','#chapters');
    if(!await q('#work .st-army').isVisible())await q('#rows .row').first().press('Enter');
    await tab(1);
    const unit=await selected(), morale='military.initialTroops.'+unit+'.morale';
    await shot(w,'army');await testField(morale,w===1060?73:74,w,'army');
    if(phase==='after'){
      const field=ctrl(morale);
      assert.equal(await field.locator('xpath=ancestor::div[contains(@class,"sbInlineFact")]//meter').evaluate(m=>m.value),w===1060?73:74);
      await tab(0);assert.equal(await q('#work .sbInlineFact [data-path$=".commander"]').count(),0);
      await go('studyEdit');assert(await q('#work textarea').count()>0,'military complex fields retain entry');
      await go('studyBack');
    }
    assert.equal(await input.inputValue(),brief);
    assert.equal(await keepRole(),role);
    assert.equal(await q('#chapters').evaluate(e=>Math.round(e.getBoundingClientRect().left)),0);
    assert.equal(await desk.evaluate(e=>e.scrollWidth-e.clientWidth),0);
  }
  if(phase==='after'){
    await bar('map').click();const canvas=q('#atlasSurface canvas');await canvas.waitFor({timeout:35000});
    const map=act=>q('#atlasStudio [data-atlas="'+act+'"]');
    await map('level:1').press('Enter');
    if(!(await q('#atScopeTools').isVisible()))await map('lensToggle').press('Enter');
    await map('layer:terrain').press('Enter');assert.equal(await map('level:1').getAttribute('aria-pressed'),'true');
    assert.equal(await map('layer:terrain').getAttribute('aria-pressed'),'true');
    await q('#atlasTop [data-atlas="back"]').click();assert.equal(await input.inputValue(),brief);
    await command('ch:5','#chapters').click();await tab(0);
    assert.equal(await q('#work .sbStockValue input[data-path^="guoku.initial"]').count(),1);
    assert.equal(await q('#work [data-path^="guoku.quota"]').count(),0);
  }
  assert.deepEqual(posts,[]);assert.deepEqual(errs,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e,errs);process.exitCode=1;});
