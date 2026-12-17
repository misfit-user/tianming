'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {chromium}=require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE);
const phase=process.argv[2]||'fixed',base=process.argv[3]||path.resolve('web'),out=process.argv[4]||path.resolve('output/dress-audit'),old=false;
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
  await do_('showAI','#bar');await req.fill('未发送：复核这些开局设定。');
  const slots=await p.evaluate(()=>{
    const s=TM_SCENARIO_EDITOR_RESET_APP.state.scenario;
    const office=(s.officeTree||[]).map((d,i)=>{
      const rows=d=>[...(d.positions||[]),...(d.subs||[]).flatMap(rows)];
      const names=rows(d).map(o=>String(o.name||''));
      return {i,name:d.name,position:names.sort((a,b)=>b.length-a.length)[0],total:names.length};
    }).filter(d=>d.position).sort((a,b)=>b.position.length-a.position.length||b.total-a.total)[0];
    const army=(s.military?.initialTroops||[]).map((r,i)=>({i,name:r.name,len:String(r.name||'').length,desc:String(r.description||r.desc||r.activity||'').length})).sort((a,b)=>b.len-a.len||b.desc-a.desc)[0];
    const rules=Array.isArray(s.rules)?s.rules.map(v=>String(v||'').length):Object.fromEntries(Object.entries(s.rules||{}).map(([k,v])=>[k,String(v||'').length]));
    return {office,army,rules,militaryNotes:[String(s.military?.systemDesc||'').length,String(s.military?.supplyDesc||'').length]};
  });
  console.log('official audit selections',JSON.stringify(slots));
  const shots=(w,k)=>p.screenshot({path:path.join(out,phase+'-'+w+'-'+k+'.png'),animations:'disabled'});
  async function capture(w,name){
    await q('#work .studioBook').first().waitFor();
    await p.evaluate(()=>document.fonts.ready);
    const data=await q('#work .studioBook').evaluate(n=>{
      const read=e=>({txt:e.textContent.trim().slice(0,90),w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height),spill:e.scrollWidth-e.clientWidth,line:getComputedStyle(e).lineHeight,align:getComputedStyle(e).textAlign});
      const section=s=>[...n.querySelectorAll(s)].slice(0,6).map(read);
      return {root:read(n),heading:section('.sbMast h2'),actions:section('.sbTools'),columns:section('.sbOfficeTable thead th'),
        jobs:section('.sbOfficeTable th[scope=row]'),prose:section('.stPassage p'),facts:section('.sbFacts>div'),sub:section('.stPassage h4')};
    });
    console.log(w,name,JSON.stringify(data));
    await shots(w,name);
  }
  const stored=()=>p.evaluate(()=>{
    const s=TM_SCENARIO_EDITOR_RESET_APP.state.scenario;
    return {rule:s.globalRules,sections:s.rules,army:s.military.initialTroops,office:s.officeTree};
  });
  const initial=await stored();
  for(const [w,h] of [[1060,650],[1440,900]]){
    await p.setViewportSize({width:w,height:h});
    await ch(3);await act('pick:'+slots.office.i,'#catalog').click();await capture(w,'office');
    if(phase==='fixed'){
      const longJob=q('#work th[scope=row]').filter({hasText:slots.office.position});
      assert(await longJob.locator('[data-act^="studyPost:"]').isVisible());
      assert.equal(await longJob.evaluate(e=>e.scrollWidth-e.clientWidth),0);
    }
    await ch(6);await act('pick:'+slots.army.i,'#catalog').click();
    await act('tab:0','#work .tabs').click();await capture(w,'army');
    if(phase==='fixed'){
      const name=q('#catalog #rows .row.sel .rowTxt b');
      assert.equal(await name.textContent(),slots.army.name);
      assert.equal(await name.evaluate(e=>e.scrollWidth-e.clientWidth),0);
      assert.notEqual(await name.evaluate(e=>getComputedStyle(e).whiteSpace),'nowrap');
    }
    await act('tab:2','#work .tabs').click();await capture(w,'military-rules');
    await ch(8);await capture(w,'rules');
    if(phase==='fixed'){
      await act('tabIndex','#work .tabs').press('Enter');
      await act('goTab:1','#modal').press('Enter');
      assert.match(await q('#work .studioBook').innerText(),/分项规则/);
      await capture(w,'rules-tabs');
      await do_('studyEdit','#work');
      assert.equal(await q('#work [data-path="rules.base"]').inputValue(),initial.sections.base);
      await do_('studyBack','#work');
      await act('tabIndex','#work .tabs').press('Enter');await act('goTab:0','#modal').press('Enter');
    } else {
      await act('showList','#work .tabs').click();
      assert.equal(await act('tab:1','#catalog').isVisible(),false);
      assert.equal(await q('#modal').evaluate(e=>e.open),false);
    }
    assert.equal(await req.inputValue(),'未发送：复核这些开局设定。');
    assert.equal(await q('#chapters').evaluate(e=>Math.round(e.getBoundingClientRect().left)),0);
  }
  if(phase==='fixed'){
    await ch(3);await act('pick:'+slots.office.i,'#catalog').click();
    const nominee=q('#work .sbOfficeTable [data-act^="studyHolder:"]').first();
    await nominee.press('Enter');await q('#linkSearch').waitFor();await q('#linkSearch').press('Escape');
    await q('#work th[scope=row]').filter({hasText:slots.office.position}).locator('[data-act^="studyPost:"]').press('Enter');
    assert(await q('#work .studioEditHead').isVisible());
    await ch(6);await act('pick:'+slots.army.i,'#catalog').click();await act('tab:0','#work .tabs').click();
    await do_('studyEdit','#work');assert(await q('#work .studioEditHead').isVisible());await do_('studyBack','#work');
  }
  assert.deepEqual(await stored(),initial);
  assert.deepEqual(network,[]);assert.deepEqual(faults,[]);
 }finally{await b.close();}
})().catch(e=>{console.error(e,faults,network);process.exitCode=1;});
