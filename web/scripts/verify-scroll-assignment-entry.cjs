'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE);
const phase=process.argv[2]||'fixed',base=process.argv[3]||path.resolve('web'),out=process.argv[4]||path.resolve('output/direct-appointments'),old=false;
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




  const req=p.locator('#tm-aa-req');
  const shot=(w,k)=>p.screenshot({path:path.join(out,phase+'-'+w+'-'+k+'.png'),animations:'disabled',timeout:15000});
  const rootInfo=()=>p.evaluate(()=>{const s=TM_SCENARIO_EDITOR_RESET_APP.state.scenario;return {
    officer:s.officeTree?.[0]?.positions?.[0], ruler:s.factions?.[0], commander:s.military?.initialTroops?.[0]
  }});
  const ct=await rootInfo();
  console.log('records',JSON.stringify(Object.fromEntries(Object.entries(ct).map(([k,v])=>[k,[v?.name,v?.holder||v?.leader||v?.commander]]))));
  await do_('showAI','#bar');await req.waitFor();await req.fill('未发送：请核对这份卷里的任职依据。');
  for(const [w,h] of [[1060,650],[1440,900]]){
   await p.setViewportSize({width:w,height:h});
   for(const [chapter,field,kind] of [[3,'officeTree.0.positions.0.holder','officer'],[6,'military.initialTroops.0.commander','commander'],[2,'factions.0.leader','ruler']]){
    await ch(chapter);
    await q('#work .studioBook').first().waitFor();
    await shot(w,kind);
    if(phase==='before'){
      assert.equal(await q('#work [data-ref-path="'+field+'"]').count(),0);
      if(kind==='officer')await q('#work .sbOfficeTable [data-act^="studyPost:"]').first().click();
      else await do_('studyEdit','#work');
      const link=q('#work [data-ref-path="'+field+'"]');
      assert(await link.isVisible());
      await link.click();
    }else await q('#work [data-ref-path="'+field+'"]').click();
    await q('#linkSearch').waitFor();
    await shot(w,kind+'-picker');
    if(phase==='fixed'){
      const change=q('#linkRows button.linkRow').filter({hasText:'孙承宗'});
      await q('#linkSearch').fill('孙承宗');await change.waitFor();assert.equal(await change.count(),1);
      await change.press('Enter');
      assert.deepEqual(await rootInfo(),ct,'staging selection must not commit');
      await q('#linkSearch').press('Escape');
      assert.deepEqual(await rootInfo(),ct,'cancel preserves original assignment');
      const direct=q('#work [data-ref-path="'+field+'"]');
      await direct.press('Enter');
      await q('#linkSearch').fill('孙承宗');await change.press('Enter');
      await act('linkApply','#modal').press('Enter');
      assert.equal(await q('#modal').evaluate(e=>e.open),false);
      assert.equal(await q('#work .studioEditHead').count(),0,'should remain on reading page');
      assert.match(await direct.innerText(),/孙承宗/);
      const parts=field.split('.'), chosen=(await rootInfo())[kind];
      assert.equal(chosen[parts.at(-1)],'孙承宗');
      await q('#bar [data-act="switch"]').first().focus();await p.keyboard.press('Control+z');
      assert.deepEqual(await rootInfo(),ct,'undo restores full affected records');
    }else await q('#linkSearch').press('Escape');
    assert.equal(await req.inputValue(),'未发送：请核对这份卷里的任职依据。');
   }
  }
  assert.deepEqual(await rootInfo(),ct);
  if(phase==='fixed'){
    await c.close();
    const cc=await b.newContext({viewport:{width:1060,height:650},locale:'zh-CN',timezoneId:'Asia/Shanghai',serviceWorkers:'block',acceptDownloads:true});
    await cc.route('**/*',r=>{
      const q=r.request(), u=new URL(q.url());
      if(q.method()!=='GET'||u.origin!==origin||!u.pathname.startsWith(prefix)){network.push([q.method(),u.origin]);return r.abort();}
      const f=path.resolve(base,decodeURIComponent(u.pathname.slice(prefix.length)));
      return f.startsWith(base+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.fulfill({status:404});
    });
    const page=await cc.newPage();page.on('pageerror',e=>faults.push(e.message));page.on('dialog',d=>d.dismiss());page.setDefaultTimeout(14000);
    const q2=s=>page.locator('#tm-scroll-editor #sheet').locator(s);
    const act2=(key,p='#work')=>q2(p+' [data-act="'+key+'"]');
    await page.goto(origin+prefix+'preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&from=title',{waitUntil:'domcontentloaded'});
    await act2('switch','#bar').waitFor();
    const book=await page.evaluate(()=>{
      const doc=TM_SCENARIO_EDITOR_RESET_APP.buildStarterScenario('blank');
      doc.name='选人器保存验收';doc.id='assignment-edit-fixture';
      doc.characters=[{id:'char-a',name:'谢安',alive:true},{id:'char-b',name:'王导',alive:true},{id:'char-c',name:'桓温',alive:false}];
      doc.factions=[{id:'court',name:'中朝',leader:'谢安',leaderId:'char-a',leadership:{ruler:'谢安'},leaderTitle:'原称'},{id:'court-2',name:'无首领势力',leader:''}];
      doc.officeTree=[{id:'dept',name:'尚书省',positions:[{id:'post',name:'尚书令',rank:'正一品',holder:'谢安',holderId:'char-a',establishedCount:1,vacancyCount:0,occupancyStatus:'occupied',compatExtra:{flags:[1,null]}}]}];
      doc.military={...doc.military,initialTroops:[{id:'army',name:'卫军',commander:'谢安',commanderId:'char-a',commanderTitle:'原衔',soldiers:35,faction:'中朝'},{id:'army-2',name:'未设统帅之军',commander:'',soldiers:1,faction:'中朝'}]};
      doc.compatExtra={keep:true};return doc;
    });
    const file=page.waitForEvent('filechooser');await act2('import:desk','#bar').click();
    await (await file).setFiles({name:'选人验收.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(book))});
    await act2('acceptImport','#modal').click();
    await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin?.kind==='import');
    const pickModel=s=>({characters:s.characters,factions:s.factions,officeTree:s.officeTree,military:s.military,compatExtra:s.compatExtra,playerInfo:s.playerInfo});
    const read=async()=>pickModel(await page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario));
    const expected=await read();
    for(const [chapter,field] of [[3,'officeTree.0.positions.0.holder'],[6,'military.initialTroops.0.commander'],[2,'factions.0.leader']]){
      await act2('ch:'+chapter,'#chapters').click();
      await q2('#work [data-ref-path="'+field+'"]').press('Enter');
      const query=q2('#linkSearch');
      if(chapter!==2){
        const show=q2('#modal [data-act="linkRetired"]');
        if(await show.isVisible()) await show.click();
        await query.fill('桓温');
        assert(await q2('#linkRows .linkRow').filter({hasText:'桓温'}).isDisabled(),'deceased cannot be newly assigned');
      }
      await query.fill('王导');
      await q2('#linkRows .linkRow').filter({hasText:'王导'}).press('Enter');
      await act2('linkApply','#modal').press('Enter');
      assert.equal(await q2('#work .studioEditHead').count(),0);
    }
    for(const [chapter,field] of [[2,'factions.1.leader'],[6,'military.initialTroops.1.commander']]){
      await act2('ch:'+chapter,'#chapters').click();await act2('pick:1','#catalog').click();
      const empty=q2('#work [data-ref-path="'+field+'"]');
      assert.match(await empty.innerText(),/从人物簿选择/);
      await empty.press('Enter');await q2('#linkSearch').press('Escape');
    }
    Object.assign(expected.factions[0],{leader:'王导',leaderId:'char-b'});
    expected.factions[0].leadership.ruler='王导';
    Object.assign(expected.officeTree[0].positions[0],{holder:'王导',holderId:'char-b'});
    Object.assign(expected.military.initialTroops[0],{commander:'王导',commanderId:'char-b'});
    assert.deepEqual(await read(),expected);
    await act2('save','#bar').click();
    await page.waitForFunction(()=>!!TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId&&!!TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision&&!TM_SCENARIO_EDITOR_RESET_APP.state.dirty);
    const id=await page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId);
    await act2('switch','#bar').click();await act2('closeDocket','#modal').click();
    await page.waitForFunction(()=>!TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId);
    await act2('switch','#r14DocketCover').click();
    await q2('#modal [data-act^="project:"]').filter({hasText:'选人器保存验收'}).click();
    await page.waitForFunction(id=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId===id,id);
    assert.deepEqual(await read(),expected);
    await act2('export','#bar').click();await q2('#exportVersion').selectOption('original');
    const dl=page.waitForEvent('download');await act2('download','#modal').click();
    const raw=JSON.parse(fs.readFileSync(await (await dl).path(),'utf8'));
    assert.deepEqual(pickModel(raw),expected);
    console.log('PASS native picker > three names and matching IDs > save > reopen from shelf > JSON export; characterized mirrors only, player/office/title preserved');
    await cc.close();
  }
  assert.deepEqual(network,[]);assert.deepEqual(faults,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e,faults,network);process.exitCode=1;});
