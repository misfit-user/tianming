#!/usr/bin/env node
'use strict';
// Offline title/workshop + legacy JSON round-trip using locally installed Chromium only.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {chromium} = require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE || 'playwright-core');
const web=path.resolve('web'), origin='http://127.0.0.1:18803';
const mode='classic', phase=process.argv[2] || 'after';
const vm=require('node:vm');
function verifyProfessionalMarkup(){
 const source=fs.readFileSync(path.join(web,'preview/scenario-editor-reset-app.js'),'utf8');
 function declaration(name){
  const start=source.indexOf('  function '+name+'(');
  if(start<0)throw Error('Missing production function '+name);
  const end=source.indexOf('\n  }',start);
  return source.slice(start,end+4);
 }
 const scope={escapeHtml:String,isObject:x=>!!x&&typeof x==='object'&&!Array.isArray(x),
  isPrimitiveConfigValue:x=>['string','number','boolean'].includes(typeof x),isPrimitiveArray:()=>false,
  configValueKind:x=>typeof x,renderFiscalBudgetPreview:()=>'',firstConfigArrayPath:()=>'',
  configInputHtml:row=>'<input data-config-path="'+row.path+'">',labelOf:()=>'',fieldType:()=>'',ENTITY_FIELD_ALIASES:{}};
 vm.createContext(scope);
 vm.runInContext(['collectConfigRows','collectConfigArrays','hidesLegacyCentralQuota','renderConfigWorkbench','specialistSchema','renderEntityList'].map(declaration).join('\n'),scope);
 const value={initialMoney:120,quotaMoney:60,quotaGrain:137,quotaCloth:19,extra:{quotaMoney:47}};
 const before=JSON.stringify(value);
 const config=scope.renderConfigWorkbench('guoku',value), form=Array.from(scope.specialistSchema('guoku',value)), keys=scope.renderEntityList('guoku',value);
 for(const k of ['quotaMoney','quotaGrain','quotaCloth']){
  assert(!config.includes('data-config-path="'+k+'"'));assert(!form.includes(k));
  assert(!keys.includes('data-object-key="'+k+'"'));
 }
 assert(config.includes('data-config-path="initialMoney"'));assert(form.includes('initialMoney'));assert(keys.includes('data-object-key="initialMoney"'));
 assert(config.includes('data-config-path="extra.quotaMoney"'));
 assert(scope.renderConfigWorkbench('neitang',value).includes('data-config-path="quotaMoney"'));
 assert.equal(JSON.stringify(value),before);
 console.log('PASS production professional field rendering skips exactly the three legacy central keys (isolated render contract).');
}
const errs=[],missing=new Set(),blocked=new Set(),posts=[];
(async()=>{
 if(phase==='after')verifyProfessionalMarkup();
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
    if(phase==='before') {assert.match(await q('#work .sbMast').innerText(),/编辑开局库存/);continue;}
    assert.doesNotMatch(await q('#work').innerText(),/编辑开局库存|编辑此物项|剧本定额|已用额度/);
    for(const i of [0,1,2]){
      await act('studyResource:'+i);
      assert.equal(await fieldCount('initial'),1);assert.equal(await fieldCount('quota'),0);
      const key=['Money','Grain','Cloth'][i], el=field('guoku.initial'+key);
      assert(await el.isVisible());assert.equal(await el.evaluate(e=>getComputedStyle(e).opacity),'0');assert.equal(await el.getAttribute('aria-label'),'开局库存（'+['钱','粮','布'][i]+'）');
      for(let step=i;step<3;step++)await page.keyboard.press('Tab');
      assert.equal(await el.evaluate(e=>e.getRootNode().activeElement===e&&getComputedStyle(e).opacity==='1'),true);
      assert(await q('#work .sbLedger .sbLedgerHead').isVisible(),'editing must retain the same book');
      const started=await el.inputValue();
      await el.fill(String(Number(started)+11));await el.press('Escape');
      assert.equal(await el.inputValue(),started);assert.deepEqual(await finance(),orig);
    }
    await act('studyResource:0');
    const stock=field('guoku.initialMoney'), starting=await stock.inputValue();
    await stock.click();await stock.fill(String(Number(starting)+8));await shot('stock-edit');await stock.press('Enter');
    assert.deepEqual(await finance(),{...orig,initialMoney:Number(starting)+8});
    assert(await q('#work .sbLedger .sbLedgerHead').isVisible());
    await act('studyResource:1');const grain=field('guoku.initialGrain');
    const oldGrain=await grain.inputValue();await grain.click();await grain.fill(String(Number(oldGrain)+9));await grain.press('Tab');
    assert.deepEqual(await finance(),{...orig,initialMoney:Number(starting)+8,initialGrain:Number(oldGrain)+9});
    assert.equal(await q('#work .sbStockDisplay').textContent(),(Number(oldGrain)+9).toLocaleString('en-US'));
    await bar('find').press('Enter');
    for(const term of ['拨款额度 布','额定布','剧本定额','guoku.quotaCloth']){
      await q('#findInput').fill(term);
      assert.equal(await q('#found button.finderRow').count(),0,term);
    }
    await q('#findInput').fill('开局库存 布');
    await q('#found button.finderRow').filter({hasText:'开局库存（布）'}).press('Enter');
    assert.equal(await fieldCount('initial'),1);
    assert.equal(await field('guoku.initialCloth').evaluate(e=>e.getRootNode().activeElement===e),true);
    assert(await q('#work .sbLedger .sbLedgerHead').isVisible());
    await tab(1);await act('studyEdit');
    assert.equal(await field('populationConfig.initial.hiddenPopulation').getAttribute('aria-label'),'未登记人口（人）');
    await act('studyBack');await tab(2);await act('studyEdit');
    assert.equal(await field('economyConfig.baseIncome').getAttribute('aria-label'),'地区收入计算基数');
    assert.equal(await field('economyConfig.taxRate').getAttribute('aria-label'),'税率（填小数）');
    await shot('tax');await act('studyBack');await tab(0);
    assert.equal(await input.inputValue(),brief);
    assert.equal(await desk.evaluate(e=>e.scrollWidth-e.clientWidth),0);
    console.log('PASS',w,'stock-only; no retired search result; Esc + focus return; plain neighboring fields; draft and left contents preserved');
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
  if(phase==='after'){
    await c.close();
    const fixture=await b.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1280,height:720},serviceWorkers:'block'});
    await fixture.route('**/*',routeAsset);
    const p=await fixture.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('dialog',d=>d.dismiss());
    p.setDefaultTimeout(16000);
    const view=sel=>p.locator('#tm-scroll-editor #sheet').locator(sel);
    const act=(cmd,where='#work')=>view(where+' [data-act="'+cmd+'"]');
    const open=()=>p.waitForFunction(()=>document.querySelector('#tm-scroll-editor')?.shadowRoot.querySelector('#sheet')?.dataset.ready==='true');
    await p.goto(origin+'/web/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&from=title',{waitUntil:'domcontentloaded'});
    await open();
    const book=await p.evaluate(()=>{
      const item=TM_SCENARIO_EDITOR_RESET_APP.buildStarterScenario('blank');
      item.name='旧卷国库兼容验收';item.id='fiscal-legacy-roundtrip';
      item.guoku={initialMoney:100,initialGrain:240,initialCloth:0,quotaMoney:60,quotaGrain:137,quotaCloth:19,
        historicalContext:'旧卷度支说明',externalAddon:{quotaMoney:271,tags:['原样保留',null],flag:false}};
      item.economyConfig={...item.economyConfig,unit:{money:'贯',grain:'斛',cloth:'匹'}};
      item.compatExtra={marker:'独立未知字段',flags:[1,false,null]};
      return item;
    });
    const file=p.waitForEvent('filechooser');
    await act('import:desk','#bar').click();
    await (await file).setFiles({name:'旧财政卷.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(book))});
    await act('acceptImport','#modal').click();
    await p.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin?.kind==='import');
    const read=()=>p.evaluate(()=>{const s=TM_SCENARIO_EDITOR_RESET_APP.state.scenario;return {guoku:s.guoku,compatExtra:s.compatExtra,economyConfig:s.economyConfig};});
    const imported=await read();
    assert.deepEqual(imported.guoku,book.guoku);assert.deepEqual(imported.compatExtra,book.compatExtra);
    assert.deepEqual(imported.economyConfig.unit,book.economyConfig.unit);
    await act('ch:5','#chapters').click();await act('tab:0','#work .tabs').press('Enter');
    for(const [i,unit] of ['贯','斛','匹'].entries()){
      await act('studyResource:'+i).press('Enter');
      assert.equal(await view('#work .sbLedger .sbLedgerHead h3 small').textContent(),unit);
    }
    assert.equal(await view('#work .sbStockDisplay').textContent(),'0');
    await act('studyResource:0').click();
    const working=view('#work input[data-path="guoku.initialMoney"]');
    await working.click();await working.fill('120');await working.press('Tab');
    const expected={...imported,guoku:{...imported.guoku,initialMoney:120}};
    assert.deepEqual(await read(),expected);
    await act('save','#bar').click();
    await p.waitForFunction(()=>!!TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId&&!!TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision&&!TM_SCENARIO_EDITOR_RESET_APP.state.dirty);
    const saved=await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId);
    await p.reload({waitUntil:'domcontentloaded'});await open();
    await p.waitForFunction(id=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId===id,saved);
    assert.deepEqual(await read(),expected);
    await act('export','#bar').click();
    await view('#exportVersion').selectOption('original');
    const download=p.waitForEvent('download');
    await act('download','#modal').click();
    const output=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
    assert.equal(output.id,book.id);assert.deepEqual(output.guoku,expected.guoku);
    assert.deepEqual(output.compatExtra,book.compatExtra);assert.deepEqual(output.economyConfig.unit,book.economyConfig.unit);
    console.log('PASS browser JSON import→edit stock→save→reload→download keeps all legacy and unknown values and units.');
    await fixture.close();
  }
  assert.deepEqual(posts,[]);assert.deepEqual(errs,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e,errs);process.exitCode=1;});
