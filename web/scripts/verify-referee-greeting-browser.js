'use strict';
// Normal, offline NewUI only. Uses the same pinned Playwright and artwork as
// verify-referee-rehearsal-browser.js but never activates the rehearsal.
// Run after sync-official-scenarios.js, one original scenario per process:
// node web/scripts/verify-referee-greeting-browser.js tianqi|tang|song
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const profiles={
  tianqi:['sc-tianqi7-1627','天启','王承恩'],
  tang:['sc-tang840-840','晚唐','郭太皇太后'],
  song:['sc-jianyan1-1127-shaosong','绍宋','康履']
};
const which=process.argv[2]||'tianqi';
assert(Object.hasOwn(profiles,which));
const [sid,needle,who]=profiles[which];
const root=path.resolve(__dirname,'..'),tools=process.env.REFEREE_BROWSER_TOOLS;
assert(tools,'set REFEREE_BROWSER_TOOLS to a directory containing pinned playwright-core');
const {chromium}=require(path.resolve(tools,'node_modules/playwright-core'));
const art=path.resolve(process.env.REFEREE_NEWUI_ASSETS||path.join(root,'ui/assets'));
assert(fs.existsSync(path.join(art,'map/dem.png')),'stage official newui-assets-v1 artwork first');
const origin='http://127.0.0.1:18707';
async function main(){
  const executablePath=process.env.REFEREE_CHROME||await require(path.resolve(tools,'node_modules/@sparticuz/chromium')).executablePath();
  const browser=await chromium.launch({executablePath,headless:true,args:[
    '--disable-dev-shm-usage','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'
  ]});
  let page;
  const blocked=[],errors=[];
  try{
    console.log('launched',browser.version(),which);
    const context=await browser.newContext({viewport:{width:1200,height:780},deviceScaleFactor:0.75,serviceWorkers:'block'});
    // No network or existing profile. Every local resource is fulfilled from
    // the checkout or the separately staged, official NewUI artwork.
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url());
      if(url.origin!==origin||!['GET','HEAD'].includes(req.method())){
        blocked.push(req.method()+' '+url.origin);
        return route.abort();
      }
      const rel=decodeURIComponent(url.pathname).slice(1);
      let file=path.resolve(root,rel);
      if(!file.startsWith(root+path.sep))return route.abort();
      if(rel.startsWith('ui/assets/')&&!fs.existsSync(file)){
        file=path.resolve(art,rel.slice('ui/assets/'.length));
        if(!file.startsWith(art+path.sep))return route.abort();
      }
      if(!fs.statSync(file,{throwIfNoEntry:false})?.isFile())return route.fulfill({status:404,body:''});
      return route.fulfill({path:file});
    });
    await context.routeWebSocket(/.*/,socket=>socket.close());
    page=await context.newPage();
    page.setDefaultTimeout(90000);
    page.on('pageerror',e=>{errors.push(e.message);console.error('page-error',e.message);});
    page.on('crash',()=>console.error('browser page crashed during',which));
    await page.goto(origin+'/index.html?ui=new',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__newui&&document.body.dataset.ready==='1'||document.body.dataset.newuiError);
    assert(await page.evaluate(()=>!TM.RefereeRehearsalStorage.name&&!P.ai?.key&&!P.ai?.secondary?.key));
    console.log('NewUI ready');
    const dialog=name=>page.getByRole('dialog',{name,exact:true});
    const click=(el,text)=>el.getByText(text,{exact:true}).click();
    await page.locator('.scr-title .board button').filter({hasText:'開卷'}).click();
    const launch=dialog('開卷');
    await launch.locator('.pick-item').filter({hasText:needle}).first().click();
    await click(launch,'展卷');
    console.log('selected original volume',sid);
    const opening=page.locator('.q-juan').filter({has:page.locator('.opening')});
    await opening.locator('footer button').first().click({timeout:180000});
    await page.waitForFunction(s=>GM?.sid===s&&GM.running&&!window.__newui.game.refereeTrial.isWorld(),sid,{timeout:180000});
    await page.locator('.scr.scr-load.veil').waitFor({state:'hidden'});
    await click(dialog('天下大势'),'开卷理事');
    console.log('entered',sid, 'Chromium',browser.version());
    await click(dialog('密钥未配'),'近处通问');
    const paper=page.locator('.scr-letters.on');
    await paper.waitFor();
    const snapshot=()=>page.evaluate(()=>{
      const {letters:L,clock}=window.__newui.game;
      const {day,speed,enabled,modalSuspended}=clock.state();
      const sent=L.sentGreetings();
      return {turn:GM.turn,day,speed,enabled,modalSuspended,sent,unread:L.unreadTotal(),
        budget:L.nearbyGreetingBudget(),contacts:L.nearbyGreetings().map(x=>x.name),
        plans:TM.NPC.DailyActivities.plans(GM).filter(p=>p.actorId===GM.playerCharacterId&&p.localActivity.kind==='greeting')
          .map(p=>p.messages.map(m=>({kind:m.kind,status:m.status,content:m.content})))};
    });
    const before=await snapshot();
    console.log('normal opening',which,'day',before.day,'local contacts',before.contacts.length);
    assert.equal(before.turn,1);
    assert.equal(before.plans.length,0);
    assert(before.contacts.includes(who));
    await click(paper,who);
    const copy=paper.locator('.lt-greeting-copy');
    const preview=await copy.innerText();
    assert(preview.includes(who));
    await click(paper,'暂不递出');
    assert.deepEqual(await snapshot(),before);
    await click(paper,who);
    await click(paper,'确认递出');
    const sent=await snapshot();
    console.log('sent',who,'unread',sent.unread);
    assert.equal(sent.budget.reason,'starts');
    assert.equal(sent.plans.length,1);
    assert.equal(sent.plans[0].length,2);
    const [request,reply]=sent.plans[0];
    assert.deepEqual(request,{kind:'request',status:'delivered',content:preview});
    assert.equal(reply.kind,'response');assert.equal(reply.status,'delivered');
    assert.equal(sent.unread,before.unread+1);
    await click(paper,'展原回书');
    assert((await page.locator('.lt-flow').textContent()).includes(reply.content));
    const read=await snapshot();
    assert.equal(read.unread,before.unread);
    await paper.locator('.back').click();
    await paper.waitFor({state:'hidden'});
    console.log('read original reply; returned to the desk');
    const radio=name=>page.getByRole('radio',{name,exact:true});
    await radio('一速').click();
    await page.waitForFunction(start=>window.__newui.game.clock.state().day>start,before.day,{timeout:30000});
    await radio('暂停').click();
    const next=await snapshot();
    console.log('paused on day',next.day,'turn',next.turn);
    assert.equal(next.speed,0);assert.equal(next.turn,1);
    assert(next.day>before.day&&next.budget.remaining>0);
    assert.deepEqual(next.plans,sent.plans);
    assert(!next.contacts.includes(who),'a day change does not lift same-turn contact cooldown');
    // Test the modal opt-out in a fresh disposable profile. Ordinary opening
    // reads the first original pending letter, unlike the welcome shortcut.
    await page.evaluate(()=>window.__newui.game.clock.setAutoPause({modal:false,interaction:false}));
    await page.locator('.hm-ring').getByRole('button',{name:'鸿雁传书',exact:true}).click();
    await paper.getByRole('tab',{name:'近处通问'}).click();
    await paper.getByText('展原回书',{exact:true}).waitFor();
    assert.equal(await paper.locator('button.lt-li.bare').count(),next.contacts.length);
    const again=await snapshot();
    assert.equal(again.unread,Math.max(0,next.unread-1));
    assert.deepEqual(again.plans,next.plans);
    assert(!again.modalSuspended);
    // Fixture only: the original correspondent asks us a second question,
    // via the real local action ledger (no new actor, money, key or direct mail write).
    await paper.getByRole('tab',{name:/^来函/}).click();
    const oldPaper=await page.locator('.lt-flow').textContent();
    console.log('checking fixture arrival on an open inbox');
    const delivered=await page.evaluate(async name=>{
      const g=window.__newui.game, d=TM.NPC.DailyActivities;
      const sender=GM.chars.find(x=>x.name===name);
      const ticket=d.submitNPC(sender,{actionId:'browser-local-followup',activityKind:'greeting',targetId:GM.playerCharacterId});
      if(ticket.outcome!=='submitted')return {reason:ticket.reason};
      const id=d.get(ticket.planId).messages[0].id;
      if(g.letters.letter(id))return {reason:'expected a real in-transit request'};
      const result=await g.clock.stepDay({silent:true,fromTimer:true});
      return {id,arrived:result.newMailArrived,unread:g.letters.letter(id)?.unread,
        pausedForMail:result.pauseReasons.some(x=>x.detail==='new-letter')};
    },who);
    assert(delivered.arrived&&delivered.unread&&!delivered.pausedForMail,JSON.stringify(delivered));
    assert.equal(await page.locator('.lt-flow').textContent(),oldPaper);
    const row=paper.locator('.lt-li.new').filter({hasText:who});
    assert.equal(await row.count(),1);
    await row.click();
    const answer=paper.getByText('简短答复',{exact:true});
    await answer.waitFor();
    await page.evaluate(()=>window.__newui.game.clock.stepDay({silent:true,fromTimer:true}));
    await answer.click();
    assert.equal(await page.evaluate(()=>TM.NPC.DailyActivities.get('plan:browser-local-followup').messages
      .filter(m=>m.kind==='response'&&m.fromId===GM.playerCharacterId).length),1);
    assert.deepEqual(errors,[]);
    console.log('PASS',which,'blocked external requests:',blocked.length);
  }catch(e){
    if(page&&!page.isClosed())console.error('Failure context',JSON.stringify(await Promise.race([page.evaluate(()=>({
      dialogs:[...document.querySelectorAll('[role=dialog]')].map(x=>x.getAttribute('aria-label')),
      paper:document.querySelector('.scr-letters.on')?.innerText.slice(0,600),
      shown:document.body.innerText.slice(-500)
    })).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),2500))])),errors.slice(-5),blocked.slice(-4));
    throw e;
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
