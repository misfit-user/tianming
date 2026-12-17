'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE);
const phase=process.argv[2]||'fixed',base=process.argv[3]||path.resolve('web'),out=process.argv[4]||path.resolve('output/atlas-peek'),old=false;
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





  const req=p.locator('#tm-aa-req');await do_('showAI','#bar');await req.fill('未发送：核对疆界史料。');
  const picks=await p.evaluate(()=>{
    const M=TM.ScrollAtlasModel,I=M.index(TM_SCENARIO_EDITOR_RESET_APP.state.scenario);
    const seen=new Set();return I.cells.filter(c=>c.id && !c.why && I.byId.get(c.id)?.length===1 && M.shape.polygons(c.r).length &&
      !seen.has(c.owner) && seen.add(c.owner)).slice(0,2).map(c=>{
      const newTerrain=M.terrainOptions(I).find(t=>t!==c.r.terrain);
      return {id:c.id,name:c.label,old:c.r.terrain,to:newTerrain,toLabel:M.terrainLabel(newTerrain)};
    });
  });
  assert.equal(picks.length,2);
  const read=()=>p.evaluate(picks=>{
    const state=TM_SCENARIO_EDITOR_RESET_APP.state,idx=TM.ScrollAtlasModel.index(state.scenario);
    return {terrains:picks.map(c=>idx.byId.get(c.id)[0].r.terrain),
      undo:state.undoStack.length,dirty:state.dirty,section:state.scenario.id};
  },picks);
  const setWidth=w=>p.setViewportSize({width:w,height:w===1060?650:900});
  const shot=(w,k)=>p.screenshot({path:path.join(out,phase+'-'+w+'-'+k+'.png'),animations:'disabled',timeout:15000});
  const at=k=>q('#atlasStudio [data-atlas="'+k+'"]');
  const ai=k=>q('#atlasStudio [data-counsel="'+k+'"]');
  const canvas=q('#atlasSurface canvas');
  const initial=await read();
  await do_('map','#bar');await canvas.waitFor({timeout:35000});await at('ask').click();
  const task=q('#atTask'),ins=picks.map(x=>'#'+x.id+'地形改为'+x.toLabel).join('；');
  await task.fill(ins);await ai('run').press('Enter');
  await ai('apply').waitFor();
  const mapState=()=>q('#atlasStudio').evaluate(e=>({level:e.dataset.level,mode:e.dataset.mode,phase:e.querySelector('#atlasPhase').textContent}));
  const stable=await mapState();assert.deepEqual(await read(),initial);
  if(phase==='before'){
    for(const w of [1060,1440]){await setWidth(w);await shot(w,'review');}
    assert.equal(await q('#atlasPane [data-counsel^="reviewLocate:"]').count(),0);
  }else{
    for(const [order,w] of [[0,1060],[1,1440]]){
      await setWidth(w);
      await ai('reviewLocate:'+order).press('Enter');
      assert.equal(await canvas.getAttribute('data-review-cell'),picks[order].id);
      assert.equal(await ai('reviewLocate:'+order).getAttribute('aria-pressed'),'true');
      assert.deepEqual(await mapState(),stable);
      assert.deepEqual(await read(),initial);
      assert(await ai('apply').isVisible());
      await shot(w,'review');
      const hierarchy=at('level:1');
      if(await hierarchy.isEnabled())await hierarchy.click();
      assert.deepEqual(await mapState(),stable,'定位不能绕过待审保护');
      assert.deepEqual(await read(),initial);
    }
    assert.equal(await ai('reviewLocate:1').getAttribute('aria-pressed'),'true');
    await ai('reviewLocate:1').click();
    assert.equal(await ai('reviewLocate:1').getAttribute('aria-pressed'),'false');
    assert.equal(await canvas.getAttribute('data-review-cell'),null);
    await ai('reviewLocate:0').press('Enter');
    await ai('return').click();
    assert.equal(await canvas.getAttribute('data-review-cell'),null);
    assert.equal(await task.inputValue(),ins);
    await ai('run').click();await ai('apply').waitFor();await ai('reviewLocate:0').click();
  }
  await ai('apply').press('Enter');
  assert.deepEqual((await read()).terrains,picks.map(v=>v.to));
  assert.equal((await read()).undo,initial.undo+1);
  assert.equal(await canvas.getAttribute('data-review-cell'),null);
  await at('undo').press('Enter');assert.deepEqual((await read()).terrains,initial.terrains);
  await q('#atlasTop .atBack').press('Enter');
  assert.equal(await req.inputValue(),'未发送：核对疆界史料。');
  if(phase==='fixed'){
    await c.close();
    const c2=await b.newContext({viewport:{width:1060,height:650},locale:'zh-CN',serviceWorkers:'block'});
    await c2.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url());if(req.method()!=='GET'||u.origin!==origin||!u.pathname.startsWith(prefix)){network.push([req.method(),u.origin]);return r.abort();}
      const f=path.resolve(base,decodeURIComponent(u.pathname.slice(prefix.length)));
      return f.startsWith(base+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.fulfill({status:404});
    });
    const f=await c2.newPage();f.setDefaultTimeout(12000);f.on('pageerror',e=>faults.push(e.message));f.on('dialog',d=>d.dismiss());
    await f.goto(origin+prefix+'preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&from=title',{waitUntil:'domcontentloaded'});
    const q2=s=>f.locator('#tm-scroll-editor #sheet').locator(s);
    await q2('#bar [data-act="switch"]').waitFor();
    const fixture=await f.evaluate(()=>{
      const s=TM_SCENARIO_EDITOR_RESET_APP.buildStarterScenario('blank');s.id='atlas-peek-fixture';s.name='差异定位验收';
      s.factions=[{id:'east',name:'东府',capital:'东城'},{id:'west',name:'西府',capital:'西城'}];
      const plan=TM.ScrollAtlasAgent.prepare(s,'按本卷势力生成起始地图');
      const built=TM.ScrollAtlasModel.plan(s,plan.command).next;
      const regions=TM.ScrollAtlasModel.mapsOf(built).map(k=>built[k].regions);
      for(const band of regions){
        const first=band[0],second=band[1];first.name=second.name='重名地';
        for(const key of ['points','polygon','polygons','geometry','coords','path','d'])delete second[key];
      }
      const probe=TM.ScrollAtlasModel.index(built);
      const rows=probe.cells.slice(0,2).map(c=>({id:c.id,name:c.label,shape:TM.ScrollAtlasModel.shape.polygons(c.r).length}));
      return {built,rows};
    });
    assert.equal(fixture.rows[0].name,fixture.rows[1].name);
    assert(fixture.rows[0].shape>0&&!fixture.rows[1].shape);
    const pickFile=f.waitForEvent('filechooser');await q2('#bar [data-act="import:desk"]').click();
    await (await pickFile).setFiles({name:'重名与无轮廓小卷.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture.built))});
    await q2('#modal [data-act="acceptImport"]').click();
    await f.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.id==='atlas-peek-fixture');
    await q2('#bar [data-act="map"]').click();await q2('#atlasSurface canvas').waitFor();await q2('#atlasStudio [data-atlas=ask]').click();
    const localTask=q2('#atTask'),run2=q2('#atlasStudio [data-counsel=run]'),apply2=q2('#atlasStudio [data-counsel=apply]');
    await localTask.fill('重名地地形改为湿地');await run2.click();
    await q2('#atTaskError p').waitFor();assert.equal(await apply2.count(),0);
    assert.equal(await q2('#atlasPane [data-counsel^="reviewLocate:"]').count(),0);
    await localTask.fill('#'+fixture.rows[1].id+'地形改为湿地');await run2.click();await apply2.waitFor();
    assert.equal(await q2('#atlasPane [data-counsel^="reviewLocate:"]').count(),0,'known ID without any geometry cannot offer map locator');
    await q2('#atlasStudio [data-counsel=reject]').click();
    assert.equal(await q2('#atlasSurface canvas').getAttribute('data-review-cell'),null);
    assert.equal(await f.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.undoStack.length),0);
    await c2.close();
  }
  assert.deepEqual(network,[]);assert.deepEqual(faults,[]);
  console.log('PASS actual map: view-only review marker, original apply/undo, no map confusion or network access');
 }finally{await b.close();}
})().catch(e=>{console.error(e,faults,network);process.exitCode=1;});
