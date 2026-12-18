'use strict';
// Actual Chromium NewUI letterbook on a synthetic non-sovereign map leaf. No remote requests.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {web}=require('./lib-npc-action-fixture'),{dailyFixture}=require('./lib-npc-daily-fixture');
const {chromium}=require('playwright-core');
async function run(){
 const scripts=[],c=dailyFixture({source(f){scripts.push(f);return fs.readFileSync(path.join(web,f),'utf8');}});
 const origin='http://nearby-greeting.test',host=c.add('head','原来本位',{isPlayer:true}),
   player=c.add('player','无官书生'),guest=c.add('guest','案侧同人');
 c.add('hidden','私下人物',{privateLocation:true});
 Object.assign(c.GM,{_capital:'城内',_campaignId:'actual-letters-greet-screen',_timelineId:'tml_greet_browser',
   playerCharacterId:host.id,playerInfo:{characterId:host.id,characterName:host.name}});
 c._$=()=>null;c.toast=()=>{};
 for(const f of ['tm-indices.js','tm-player-possess.js','tm-hongyan-office.js','tm-npc-local-ai.js'])c.load(f);
 assert(c.TM.Player.possess(player.id).ok);
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{
  const page=await browser.newPage();page.setDefaultTimeout(6500);
  const blocked=[];
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin!==origin){blocked.push(u.origin);return route.abort();}
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div id="desk"></div>'});
    const f=path.resolve(web,'.'+u.pathname);
    if(!f.startsWith(web+path.sep)||!f.endsWith('.js')||!fs.existsSync(f))return route.abort();
    await route.fulfill({contentType:'application/javascript',body:fs.readFileSync(f)});
  });
  await page.goto(origin);
  await page.evaluate(({GM,P})=>{
    let seq=40000;
    Object.assign(window,{GM,P,uid:()=> 'browser-greeting-'+(++seq),random:()=>.5,clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),_dbg(){},
      SettlementPipeline:{register(){}},getTSText:t=>'T'+t,getCurrentGameDay:()=>GM.turn-1,_getDaysPerTurn:()=>1,
      escHtml:String,_$:i=>document.getElementById(i),toast(){},findCharByName:n=>GM.chars.find(c=>c.name===n),
      findFacByName:n=>GM.facs.find(f=>f.name===n),addEB:(t,text)=>GM.evtLog.push([t,text]),
      callAI(){throw Error('no model attempted');},callAISmart(){throw Error('no model attempted');}});
  },JSON.parse(JSON.stringify({GM:c.GM,P:c.P})));
  for(const script of scripts)await page.addScriptTag({url:origin+'/'+script});
  await page.evaluate(async()=>{
    const L=await import('/ui/adapter/letters.js'),{createLetters}=await import('/ui/screens/letters.js');
    const events={};window.letterEvents=events;window.previewing=false;
    const t={reply:'回书',send:'遣使',compose:'拟书',excerpt:'摘录',empty:'无书',intercepted:'截获',hint:'写信',idle:'等信',mine:'本位',
      types:['personal'],dflt:'personal',to:s=>s,theirs:s=>s,atCourt:'同在此处'};
    window.letterBook=createLetters({root:document.getElementById('desk'),study:{onFrame(){},setMemorialPaper(){},setShot(){}},
      game:{letters:L,select:{date:()=>({text:'本月'})},perspective:()=>({previewing:window.previewing}),on:(k,f)=>{events[k]=f;}},
      profile:()=>({letters:t,desk:'案头',channels:[]})});
    await letterBook.open();
  });
  const greeting=page.getByRole('button',{name:/案侧同人.*当面问候/});
  await greeting.waitFor();
  assert.equal(await page.getByRole('button',{name:/私下人物.*当面问候/}).count(),0);
  await greeting.click();
  await page.evaluate(()=>{window.previewing=true;letterEvents['view:changed']();});
  await page.getByRole('button',{name:'确认通问',exact:true}).waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>GM._npcPlans.length),0);
  await page.evaluate(()=>{window.previewing=false;letterEvents['view:changed']();});
  await greeting.click();
  await page.getByRole('button',{name:'确认通问',exact:true}).click();
  const before=await page.evaluate(()=>({p:GM._npcPlans,l:GM.letters}));
  assert.equal(before.p.length,1);assert.equal(before.p[0].targetId,guest.id);assert.equal(before.p[0].actorId,player.id);
  assert.equal(before.p[0].messages.length,2);assert.equal(before.l.length,1);assert.equal(before.l[0]._playerRead,false);
  const row=page.locator('.lt-li').filter({hasText:guest.name});
  await row.click();assert.equal(await page.evaluate(()=>GM.letters[0]._playerRead),true);
  assert.equal(await page.getByRole('button',{name:'回书',exact:true}).count(),0);
  await page.getByRole('tab',{name:'名册',exact:true}).click();assert.equal(await greeting.count(),0);
  assert.deepEqual(blocked,[]);
  console.log('PASS Chromium: real non-sovereign letterbook, explicit same-place greeting, borrowed-view dismissal, one exact local answer and no second send.');
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
