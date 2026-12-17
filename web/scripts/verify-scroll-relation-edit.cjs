'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE);
const phase=process.argv[2]||'fixed',base=process.argv[3]||path.resolve('web'),out=process.argv[4]||path.resolve('output/direct-relations'),old=false;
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



  const read=(page=p)=>page.evaluate(()=>{const s=TM_SCENARIO_EDITOR_RESET_APP.state.scenario;return {relations:s.relations,factionRelations:s.factionRelations, compat:s.compatExtra};});
  const req=p.locator('#tm-aa-req');
  const shot=(w,k)=>p.screenshot({path:path.join(out,phase+'-'+w+'-'+k+'.png'),animations:'disabled',timeout:15000});
  await do_('showAI','#bar');await req.waitFor();
  await req.fill('未发送：核对卷中两方交往。');
  for(const [w,h] of [[1060,650],[1440,900]]){
   await p.setViewportSize({width:w,height:h});
   for(const [page,section,key] of [[1,'人物关系','relations'],[2,'势力关系','factionRelations']]){
    await ch(page);
    await q('#catalog').getByRole('button',{name:section,exact:true}).click();
    const rows=await p.evaluate(key=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario[key].slice(0,3),key);
    console.log(w,key,JSON.stringify(rows.map(({from,to,value,reverseValue,affinity,trust,respect,fear,type})=>({from,to,value,reverseValue,affinity,trust,respect,fear,type}))));
    assert(rows.length>0);
    const row=rows.findIndex(row=>typeof row.value==='number');
    const index=row<0?0:row;
    await q('#catalog #rows [data-act="pick:'+index+'"]').click();
    const field=key+'.'+index+'.value';
    const input=q('#work input[data-path="'+field+'"]');
    if(phase==='before'){
      assert.equal(await input.count(),0);
      await shot(w,key);
      await do_('studyEdit','#work');
      assert(await input.isVisible());
    }
    else {
      assert(await input.isVisible());
      assert.equal(await q('#work .studioEditHead').count(),0);
      await shot(w,key);
      const original=await read();
      const raw=original[key][index].value;
      const probe=raw===0?1:0;
      await input.fill('101');await input.press('Enter');
      assert.equal(await input.getAttribute('aria-invalid'),'true');
      assert.deepEqual(await read(),original);
      await input.press('Escape');assert.equal(await input.inputValue(),String(raw));
      await input.fill(String(probe));await input.press('Enter');
      const updated=structuredClone(original);
      updated[key][index].value=probe;
      assert.deepEqual(await read(),updated);
      if(key==='factionRelations'){
        const item=q('#catalog #rows .row.sel .rowTxt b');
        const style=await item.evaluate(e=>({nowrap:getComputedStyle(e).whiteSpace,spill:e.scrollWidth-e.clientWidth,text:e.innerText}));
        assert(style.nowrap!=='nowrap' && style.spill<=2 && style.text.includes('后金'),JSON.stringify(style));
      }
      await q('#catalog #rows .row.sel').focus();await p.keyboard.press('Control+z');
      assert.deepEqual(await read(),original);
      assert.equal(await input.inputValue(),String(raw));
      await q('#catalog #rows .row.sel').focus();await p.keyboard.press('Control+Shift+z');
      assert.deepEqual(await read(),updated);
      await q('#catalog #rows .row.sel').focus();await p.keyboard.press('Control+z');
      assert.deepEqual(await read(),original);
      await input.fill(String(probe));await input.press('Escape');
      assert.deepEqual(await read(),original);
      await do_('studyEdit','#work');
      assert(await q('#work .studioEditHead').isVisible());
      await do_('studyBack','#work');assert(await input.isVisible());
    }
   }
  }
  assert.equal(await req.inputValue(),'未发送：核对卷中两方交往。');
  if(phase==='fixed'){
   await c.close();
   const cc=await b.newContext({viewport:{width:1060,height:650},locale:'zh-CN',timezoneId:'Asia/Shanghai',serviceWorkers:'block',acceptDownloads:true});
   await cc.route('**/*',r=>{
     const q=r.request(), u=new URL(q.url());
     if(q.method()!=='GET'||u.origin!==origin||!u.pathname.startsWith(prefix)){network.push([q.method(),u.origin]);return r.abort();}
     const f=path.resolve(base,decodeURIComponent(u.pathname.slice(prefix.length)));
     return f.startsWith(base+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.fulfill({status:404});
   });
   const qpage=await cc.newPage();qpage.on('pageerror',e=>faults.push(e.message));qpage.on('dialog',d=>d.dismiss());qpage.setDefaultTimeout(16000);
   const q2=s=>qpage.locator('#tm-scroll-editor #sheet').locator(s);
   const act2=(key,p='#work')=>q2(p+' [data-act="'+key+'"]');
   await qpage.goto(origin+prefix+'preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&from=title',{waitUntil:'domcontentloaded'});
   await act2('switch','#bar').waitFor();
   const book=await qpage.evaluate(()=>{
     const doc=TM_SCENARIO_EDITOR_RESET_APP.buildStarterScenario('blank');doc.name='关系原位编辑验收';doc.id='relations-edit-fixture';
     doc.characters=[{id:'jia',name:'甲'},{id:'yi',name:'乙'}];
     doc.factions=[{id:'west',name:'西府'},{id:'east',name:'东府'}];
     doc.relations=[{from:'甲',to:'乙',type:'故交',value:11,reverseValue:-27,desc:'只读史料头',unknown:{notes:[3,null]}},
       {from:'乙',to:'甲',type:'友人',value:29}];
     doc.factionRelations=[{from:'西府',to:'东府',type:'neutral',value:31,reverseValue:40,desc:'外交史料头'},
       {from:'东府',to:'西府',type:'hostile',value:-2}];
     doc.compatExtra={keep:true};return doc;
   });
   const file=qpage.waitForEvent('filechooser');await act2('import:desk','#bar').click();
   await (await file).setFiles({name:'关系验收.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(book))});
   await act2('acceptImport','#modal').click();
   await qpage.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin?.kind==='import');
   const orig=await read(qpage);
   for(const [chapter,name,key,value] of [[1,'人物关系','relations',-20],[2,'势力关系','factionRelations',68]]){
     await act2('ch:'+chapter,'#chapters').click();
     await q2('#catalog').getByRole('button',{name,exact:true}).click();
     const input=q2('#work input[data-path="'+key+'.0.value"]');
     await input.fill(String(value));await input.press('Tab');
   }
   const expected=structuredClone(orig);expected.relations[0].value=-20;expected.factionRelations[0].value=68;
   assert.deepEqual(await read(qpage),expected);
   await act2('save','#bar').click();
   await qpage.waitForFunction(()=>!!TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId&&!!TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision&&!TM_SCENARIO_EDITOR_RESET_APP.state.dirty);
   const id=await qpage.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId);
   await qpage.reload({waitUntil:'domcontentloaded'});
   await qpage.waitForFunction(id=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId===id,id);
   assert.deepEqual(await read(qpage),expected);
   await act2('export','#bar').click();await q2('#exportVersion').selectOption('original');
   const dl=qpage.waitForEvent('download');await act2('download','#modal').click();
   const raw=JSON.parse(fs.readFileSync(await (await dl).path(),'utf8'));
   assert.deepEqual(raw.relations,expected.relations);
   assert.deepEqual(raw.factionRelations,expected.factionRelations);
   assert.deepEqual(raw.compatExtra,expected.compat);
   console.log('PASS import > both signed values > save > reload > export; reverse edges/legacy/extras unchanged');
   await cc.close();
  }
  assert.deepEqual(network,[]);assert.deepEqual(faults,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e,faults,network);process.exitCode=1;});
