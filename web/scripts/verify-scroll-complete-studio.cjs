#!/usr/bin/env node
// 离线真实标题入口；用已安装浏览器，传可选截图目录。只允许本地 GET，不调用模型。
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {chromium} = require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE || 'playwright-core');
const web=path.resolve(__dirname,'..'), origin='http://127.0.0.1:18803';
const output=process.argv[2];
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
 page.on('dialog',async d=>{
   console.log('浏览器对话框',d.type(),d.message().slice(0,80));
   await d.dismiss();
 });
 const shot=async label=>output&&page.screenshot({path:path.join(output,'workflow-'+label+'.png'),animations:'disabled',timeout:15000});
 const lead=async()=>(await page.locator('body').innerText()).slice(0,200);
 try{
  page.setDefaultTimeout(18000);
  await page.goto(origin+'/web/index.html',{waitUntil:'domcontentloaded',timeout:65000});
  console.log('title ready',(await lead()));
  const write=page.locator('#btn-editor');
  await write.waitFor({timeout:35000});
  {
    const dismiss=page.locator('#tm-changelog-ov button.tm-cl-close');
    await page.addLocatorHandler(dismiss,async()=>{await dismiss.click();});
    await dismiss.waitFor({timeout:4500}).catch(()=>{});
  }
  await write.click({trial:true});
  await write.click();
  {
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
  const opened=async n=>{
    await command('ch:'+n,'#chapters').click();
    if(n===1||n===3)await q('#rows .row').first().press('Enter');
    await q('#work [data-act="tab:0"]').first().press('Enter');
  };
  const value=key=>page.evaluate(key=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.guoku[key],key);
  const metrics=()=>desk.evaluate(e=>{
    const w=e.querySelector('#work'),a=e.querySelector('#adviser'),b=w.querySelector('.studioBook');
    return {work:w.getBoundingClientRect().width,adviser:a.getBoundingClientRect().width,
      book:b? [b.clientWidth,b.scrollWidth,b.getBoundingClientRect().top]:null};
  });
  if(output)fs.mkdirSync(output,{recursive:true});
  const chapter=(n)=>command('ch:'+n,'#chapters');
  const move=async (n,view=0)=>{
    await chapter(n).click();
    if(view)await command('tab:'+view,'#work .tabs').press('Enter');
  };
  const story=q('#work textarea[data-path="overview"]');
  const official=await page.evaluate(()=>{
    const s=TM_SCENARIO_EDITOR_RESET_APP.state.scenario;
    return {overview:s.overview,playerInfo:JSON.stringify(s.playerInfo),rules:s.globalRules};
  });
  assert.equal(await story.inputValue(),official.overview);
  await q('#work [data-act="expandManuscript"]').click();
  await q('#writeBody').fill(official.overview+'\n\n仅供工坊验收。');
  await page.keyboard.press('Escape');
  if(await q('#modal[open]').count()){
    const back=q('#modal button').filter({hasText:/不写入|放弃修改|放回原文/}).first();
    if(await back.count())await back.click();
    else await page.keyboard.press('Escape');
  }
  await q('#modal[open]').waitFor({state:'hidden'});
  assert.equal(await story.inputValue(),official.overview);
  await command('agentBack','#adviser').press('Enter');
  const advanced=q('#adviser .gsAdvanced');
  if(!(await advanced.evaluate(el=>el.open)))await advanced.locator(':scope > summary').click();
  await q('#gsMode').selectOption('local');
  await q('#instructions').fill('追加：这里是不会发送的本机校对。');
  await command('adviserRun','#adviser').press('Enter');
  await q('#adviser .gsProposal').waitFor();
  await shot('counsel-local-review');
  assert.equal(await story.inputValue(),official.overview);
  await command('reject','#adviser').first().press('Enter');
  const openNative=q('#adviser [data-act="agentResume"]').first();
  if(await openNative.isVisible())await openNative.press('Enter');
  else await command('agent','#adviser').first().press('Enter');
  assert.equal(await input.inputValue(),brief);
  const role=()=>page.evaluate(()=>JSON.stringify(TM_SCENARIO_EDITOR_RESET_APP.state.scenario.playerInfo));
  let firstChange='';
  for(const [w,h] of [[1060,650],[1440,900]]){
    await page.setViewportSize({width:w,height:h});
    await opened(3);
    await shot(w+'-office');
    {
      const m=await metrics();console.log('office',w,m);assert(m.book[1]<=m.book[0]+2 && m.adviser>=280);
      assert(await q('.sbOfficeTable thead').isVisible());
      assert.equal(await q('#work input[data-path*=".positions."]').count(),0);
      const edits=q('#work [data-act^="studyPost:"]');
      assert(await edits.count()>1);
      await edits.first().press('Enter');
      const names=q('#work input[data-path$=".positions.0.name"]');
      assert.equal(await q('#work input[data-path$=".name"]').count(),1);
      const entry=names.first(), before=await entry.inputValue();
      const p=await entry.getAttribute('data-path');
      assert(p.startsWith('officeTree.0.'));
      await entry.fill(before+'（取消）');await entry.press('Escape');
      assert.equal(await entry.inputValue(),before);
      if(w===1440){
        const duties=q('#work textarea[data-path^="officeTree.0"]');
        assert.equal(await duties.count(),1);
        await duties.fill('试稿：掌校勘。');await duties.press('Tab');
      }
      await shot(w+'-office-edit');
      await q('#work .postTurn').first().press('Enter');
      assert.equal(await q('#work input[data-path$=".establishedCount"]:focus').count(),1);
      await command('studyBack').press('Enter');
      assert.equal(await q('#work .sbRowAction:focus').count(),1);
      await command('postNew').press('Enter');
      await q('#postName').fill('新设取消校验 '+w);
      await page.keyboard.press('Escape');await q('#modal[open]').waitFor({state:'hidden'});
      if(w===1440){
        await command('postNew').press('Enter');
        await q('#postName').fill('试录校勘官');
        await command('postCreate','#modal').press('Enter');
        await q('#work .studioEditHead h2').filter({hasText:'试录校勘官'}).waitFor();
        await command('studyBack').press('Enter');
        assert(await q('.sbOfficeTable').getByText('试录校勘官',{exact:true}).count());
      }
    }
    await opened(1);
    await shot(w+'-people');
    {
      const m=await metrics();console.log('people',w,m);assert(m.book[1]<=m.book[0]+2 && m.adviser>=280);
      assert(await q('#work .studioPerson h2').isVisible());
      await command('studyEdit').press('Enter');
      const p=q('#work input[data-path="characters.0.zi"]');
      const old=await p.inputValue();
      await p.fill('取消校验');await p.press('Escape');assert.equal(await p.inputValue(),old);
      if(w===1440){await p.fill('校读试字');await p.press('Tab');firstChange='校读试字';}
      await shot(w+'-people-edit');
      await command('studyBack').press('Enter');
      assert(await q('#work .studioPerson h2').isVisible());
      if(w===1440)assert(await q('#work .studioPerson').getByText(firstChange,{exact:true}).isVisible());
      await command('tab:2').press('Enter');
      console.log('talent labels',await q('#work .studioPerson h3').allTextContents());
      assert(await q('#work .studioPerson').getByRole('heading',{name:'五常',exact:true}).isVisible());
      await shot(w+'-talent');
      assert.equal(await q('#work [data-path^="characters."]').count(),0);
      await command('studyEdit').press('Enter');
      assert(await q('#work [data-path="characters.0.wuchang.ren"]').isVisible());
      await command('studyBack').press('Enter');
    }
    await opened(2);
    assert(await q('#work .stSourceLeaf').isVisible());
    assert.equal(await q('#work [data-path^="factions."]').count(),0);
    await command('studyEdit').press('Enter');
    const realm=q('#work textarea[data-path^="factions."]').first();
    const orig=await realm.inputValue();
    await realm.fill(orig+'\n\n本机验收备注，不进入正式场景。');
    if(w===1060){await realm.press('Escape');assert.equal(await realm.inputValue(),orig);}
    else await realm.press('Tab');
    await command('studyBack').press('Enter');
    if(w===1440)assert.match(await q('#work .stRealm, #work .st-realm').innerText(),/本机验收备注/);
    await shot(w+'-realms');

    await move(6);
    assert(await q('#work .st-army').isVisible());
    assert.equal(await q('#work [data-path^="military."]').count(),0);
    await command('studyEdit').press('Enter');
    const count=q('#work input[data-path$=".soldiers"]').first();
    const n=await count.inputValue();await count.fill('2468');
    if(w===1060)await count.press('Escape');
    else await count.press('Tab');
    if(w===1060)assert.equal(await count.inputValue(),n);
    await command('studyBack').press('Enter');
    assert(await q('#work .st-army').isVisible());
    await shot(w+'-military');

    await move(7,1);
    assert(await q('#work .st-history').isVisible());
    await command('studyEdit').press('Enter');
    const trigger=q('#work textarea[data-path$=".trigger"]').first(), was=await trigger.inputValue();
    await trigger.fill(w===1060?'仅验证取消':'试稿：不执行事件。');
    if(w===1060){await trigger.press('Escape');assert.equal(await trigger.inputValue(),was);}
    else await trigger.press('Tab');
    await command('studyBack').press('Enter');
    await shot(w+'-history');

    await move(4);
    assert(await q('#work .st-district,#work .st-place').isVisible());
    assert(await q('#work #atlasAdmin,#work .adminCity').count()>0);
    await command('studyEdit').press('Enter');
    assert(await q('#work [data-path^="adminHierarchy."],#work [data-path^="cities."]').count()>0);
    await command('studyBack').press('Enter');

    await move(8);
    assert(await q('#work .st-rules').isVisible());
    await command('studyEdit').press('Enter');
    assert(await q('#work textarea').count()>0);
    await command('studyBack').press('Enter');
    assert.equal(await role(),official.playerInfo);
    await opened(5);
    await shot(w+'-fiscal');
    {
      const m=await metrics();console.log('fiscal',w,m);assert(m.book[1]<=m.book[0]+2 && m.adviser>=280);
      const money=await value('initialMoney');
      await command('studyResource:1').press('Enter');
      assert.match(await q('#work .sbLedger h3').innerText(),/粮/);
      assert.equal(await command('studyResource:1').getAttribute('aria-pressed'),'true');
      await command('studyItem').press('Enter');
      assert.equal(await q('#work input[data-path^="guoku."]').count(),1);
      assert.equal(await q('#work input[data-path="guoku.initialGrain"]:focus').count(),1);
      assert.equal(await q('#work input[data-path="guoku.initialMoney"]').count(),0);
      await command('studyBack').press('Enter');
      await command('studyEdit').press('Enter');
      assert.equal(await q('#work input[data-path^="guoku.quota"]').count(),0);
      const r=q('#work input[data-path="guoku.initialMoney"]');
      await r.fill('950000');await r.press('Escape');assert.equal(await value('initialMoney'),money);
      if(w===1440){await r.fill('950000');await r.press('Tab');assert.equal(String(await value('initialMoney')),'950000');}
      await shot(w+'-fiscal-edit');
      await command('studyBack').press('Enter');
      await command('tab:1').press('Enter');
      assert(await q('#work .studioFiscal h2').getByText('户口',{exact:true}).isVisible());
      await shot(w+'-census');
      await command('studyEdit').press('Enter');
      const households=q('#work input[data-path="populationConfig.initial.nationalHouseholds"]');
      assert(await households.isVisible());
      const h=await households.inputValue();await households.fill('1923');await households.press('Escape');assert.equal(await households.inputValue(),h);
      await command('studyBack').press('Enter');
    }
    assert.equal(await input.inputValue(),brief);
  }
  // Check the whole workspace transition and revert to author-only state without editing the map.
  await bar('map').click();
  await page.waitForFunction(()=>document.querySelector('#tm-scroll-editor').shadowRoot.querySelector('#sheet').dataset.atlas==='open',null,{timeout:35000});
  const atlas=q('#atlasSurface canvas').first();
  await atlas.waitFor();
  await shot('1440-map');
  const tier=q('#atlasStudio button').filter({hasText:/^省$/}).first();
  assert(await tier.isVisible());
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.querySelector('#tm-scroll-editor').shadowRoot.querySelector('#sheet').dataset.atlas!=='open',null,{timeout:35000});
  assert.equal(await input.inputValue(),brief);
  {
    await bar('check').click();await q('#modal.r18Check[open]').waitFor();
    await shot('validate');await page.keyboard.press('Escape');
    await q('#modal[open]').waitFor({state:'hidden'});
    await bar('export').click();await q('#modal.r18Export[open]').waitFor();
    await shot('export-option');await page.keyboard.press('Escape');
    await q('#modal[open]').waitFor({state:'hidden'});
    await bar('save').press('Enter');
    await page.waitForFunction(()=>!!TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId,null,{timeout:40000});
    await q('#modal[open]').waitFor({state:'hidden'});
    const stored=()=>page.evaluate(()=>{
      const s=TM_SCENARIO_EDITOR_RESET_APP.state;
      return [s.scenario.characters[0].zi,String(s.scenario.guoku.initialMoney),s.scenario.officeTree[0].positions.some(o=>o.name==='试录校勘官'),s.projectLibrary.length];
    });
    const saved=await stored();
    assert.deepEqual(saved.slice(0,3),['校读试字','950000',true]);assert(saved[3]>=1);
    assert.equal(await input.inputValue(),brief);
    const durable=await page.evaluate(()=>{
      const s=TM_SCENARIO_EDITOR_RESET_APP.state,x=s.original;
      return [x.characters[0].zi,String(x.guoku.initialMoney),x.officeTree[0].positions.some(o=>o.name==='试录校勘官'),
        s.workbenchRoot.revision,!!s.workbenchRoot.worldHash,s.dirty];
    });
    assert.deepEqual(durable.slice(0,3),saved.slice(0,3));
    assert(durable[3]>=1&&durable[4]&&!durable[5]);
    const agreed=await page.evaluate(()=>{
      const s=TM_SCENARIO_EDITOR_RESET_APP.state;
      return [s.original.factions.some(a=>[a.stateDescription,a.desc,a.description].some(v=>String(v).includes('本机验收备注'))),
        s.original.military.initialTroops.some(x=>String(x.soldiers)==='2468'),
        JSON.stringify(s.original.events).includes('试稿：不执行事件。')];
    });
    assert.deepEqual(agreed,[true,true,true]);
    assert.equal(await role(),official.playerInfo);
  }
  assert.deepEqual(posts,[]);assert.deepEqual(errs,[]);

  console.log('PASS 双宽天启工坊：本机国师预览拒绝、六类原字段修改、撤销未写稿、舆图层级、校验导出入口和持久保存回执；无外部请求。');
 } finally{await b.close();}
})().catch(e=>{console.error(e,errs);process.exitCode=1;});
