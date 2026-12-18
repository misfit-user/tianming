'use strict';
// Optional real Chromium UI smoke. Set CHROME_PATH for a system browser.
// Requires playwright-core on Node's module path; no model or network traffic.
const assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const {fixture,web}=require('./lib-npc-action-fixture');
const {chromium}=require('playwright-core');
async function run() {
  const modules=[];
  const c=fixture({source(file){modules.push(file);return fs.readFileSync(path.join(web,file),'utf8');}});
  const head=c.actor('head','在位者',{isPlayer:true,factionId:'court',role:'皇帝'});
  const writer=c.actor('reader','江州书生',{factionId:'court',location:'江州'});
  const sender=c.actor('sender','东都友人',{factionId:'court',location:'东都'});
  Object.assign(c.GM,{playerCharacterId:head.id,playerInfo:{characterId:head.id,characterName:head.name,factionId:'court'},
    facs:[{id:'court',name:'朝廷',leaderId:head.id,leader:head.name,isPlayer:true}],
    _campaignId:'browser-private-letter',_timelineId:'browser-private-letter-timeline'});
  c.P.ai.key='';
  for(const file of ['tm-indices.js','tm-player-possess.js','tm-hongyan-office.js']) c.load(file);
  assert(c.TM.Player.possess(writer.id).ok);
  const led=c.TM.NPC.ActionLedger;
  const init=led.ingest({actionId:'browser:private-letter',actorId:sender.id,targetId:writer.id,name:sender.name,target:writer.name,
    behaviorType:'private_correspondence',intent:'请核对旧书名目',task:{kind:'document'}},'main_ai:npc_actions');
  assert.equal(init.outcome,'submitted');c.GM.turn++;assert(led.advance(c.GM).ok);
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    const page=await browser.newPage();page.setDefaultTimeout(6000);
    const origin='http://private-letter.test';
    // Serve only this checkout's JavaScript from an intercepted test origin.
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url());if(u.origin!==origin) return route.abort();
      if(u.pathname==='/') return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div id="desk"></div>'});
      const f=path.resolve(web,'.'+u.pathname);
      if(!f.startsWith(web+path.sep) || !f.endsWith('.js') || !fs.existsSync(f))return route.abort();
      await route.fulfill({contentType:'application/javascript',body:fs.readFileSync(f)});
    });
    await page.goto(origin);
    await page.evaluate(({gm,p})=>{
      let serial=10000;
      Object.assign(window,{GM:gm,P:p,uid:()=> 'browser-'+(++serial),random:()=>.5,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),
        _dbg(){},SettlementPipeline:{register(){}},getTSText:t=>'T'+t,_getDaysPerTurn:()=>30,getCompressionParams:()=>({scale:1}),
        escHtml:String,_$:id=>document.getElementById(id),toast(){},findCharByName:n=>GM.chars.find(x=>x.name===n),
        findFacByName:n=>GM.facs.find(x=>x.name===n||x.id===n),addEB:(type,text)=>GM.evtLog.push({type,text})});
    },JSON.parse(JSON.stringify({gm:c.GM,p:c.P})));
    for(const f of modules) await page.addScriptTag({url:origin+'/'+f});
    await page.evaluate(async name=>{
      const letters=await import('/ui/adapter/letters.js'),{createLetters}=await import('/ui/screens/letters.js');
      const events={};window.testEvents=events;
      const t={reply:'回书',send:'遣使',compose:'拟书',excerpt:'摘录',empty:'无书',intercepted:'截获',hint:'写信',idle:'等信',mine:'本位',
        types:['personal'],dflt:'personal',to:s=>s,theirs:s=>s};
      window.book=createLetters({root:document.getElementById('desk'),study:{onFrame(){},setMemorialPaper(){},setShot(){}},
        game:{letters,select:{date:()=>({text:'次月'})},perspective:()=>({previewing:false}),on:(k,f)=>{events[k]=f;}},
        profile:()=>({letters:t,desk:'案头',channels:[]})});
      await book.open(name);
    },sender.name);
    const button=t=>page.getByRole('button',{name:t,exact:true});
    const act=(t)=>button(t).click();
    const advance=()=>page.evaluate(()=>{
      GM.turn++;if(!TM.NPC.ActionLedger.advance(GM).ok) throw Error('advance failed');
      testEvents['game:advanced']();
    });
    const plan=()=>page.evaluate(()=>GM._npcPlans[0]);
    await act('回书');await page.getByRole('tab',{name:'延期',exact:true}).click();await act('遣使');
    assert.equal((await plan()).messages.at(-1).data.response,'defer');
    await advance();assert.equal(await button('回书').count(),0);
    await advance();await act('回书');await page.getByRole('tab',{name:'接受',exact:true}).click();await act('遣使');
    await advance();let p=await plan();assert.equal(p.status,'ready');
    while(await page.evaluate(()=>GM.turn)<p.nextTurn)await advance();
    await act('交付文书');await act('遣使');assert.equal((await plan()).steps.length,0);
    const body='复核目录：甲卷、乙卷。';
    await page.locator('textarea.lt-ta').fill(body);await act('遣使');
    p=await plan();assert.equal(p.steps.length,1);assert.equal(p.messages.at(-1).content,body);assert.equal(p.messages.at(-1).status,'in_transit');
    await page.evaluate(id=>{if(!TM.Player.possess(id).ok)throw Error('possess failed');testEvents['view:changed']();},sender.id);
    await advance();await page.evaluate(n=>book.open(n),writer.name);
    await act('回示文书');await act('遣使');assert.equal((await plan()).messages.at(-1).kind,'delivery');
    await page.getByRole('tab',{name:'仅确认收悉',exact:true}).click();await act('遣使');
    assert.equal((await plan()).messages.at(-1).kind,'feedback');await advance();
    assert.equal((await plan()).status,'done');assert.equal((await plan()).steps.length,1);
    console.log('PASS Chromium: actual letter panel, deferral, acceptance, handwritten delivery, recipient and single receipt.');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
