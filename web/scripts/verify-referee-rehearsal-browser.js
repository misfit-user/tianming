'use strict';
// Local browser acceptance only. Use pinned Playwright and Chromium installed
// separately from the repository; this runner always makes a new BrowserContext.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {fixedAnswer}=require('./lib-referee-rehearsal-answer');
const {SONG_SCENARIO,SONG_TITLE,SONG_CHOICE,officialRound}=require('./lib-referee-official-round');
const root=path.resolve(__dirname,'..');
const officialAssets=process.env.REFEREE_NEWUI_ASSETS&&path.resolve(process.env.REFEREE_NEWUI_ASSETS);
if(!fs.existsSync(path.join(root,'ui/assets/map/dem.png'))&&(!officialAssets||!fs.existsSync(path.join(officialAssets,'map/dem.png'))))
  throw Error('The official NewUI release art is missing: stage newui-assets-v1 or set REFEREE_NEWUI_ASSETS to its verified extraction.');
const allow=['sc-tianqi7-1627','sc-tang840-840','sc-jianyan1-1127-shaosong'];
const sid=process.argv[2]||allow[0];
assert(allow.includes(sid),'only bundled official rehearsal');
const browserTools=process.env.REFEREE_BROWSER_TOOLS;
assert(browserTools,'set REFEREE_BROWSER_TOOLS to a local directory containing pinned playwright-core');
const responseTypes={'.js':'application/javascript','.mjs':'application/javascript','.json':'application/json','.html':'text/html',
  '.css':'text/css','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'};
const shelf=require('node:crypto').randomBytes(16).toString('hex');
const previewHost='tm-referee-'+shelf+'.localhost';
const privateCsp="default-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";
const server=http.createServer((req,res)=>{
  if(req.headers.host?.split(':')[0]===previewHost)res.setHeader('Content-Security-Policy',privateCsp);
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end();}
  let rel;
  try{rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '')||'index.html';}
  catch(_){res.writeHead(400);return res.end();}
  if(rel==='__referee_fixture_answer.js'&&req.headers.host?.split(':')[0]===previewHost){
    res.writeHead(200,{'Content-Type':'application/javascript','Cache-Control':'no-store'});
    return res.end('window.__fixedRehearsalFixture=('+fixedAnswer.toString()+');window.__officialRound=('+officialRound.toString()+');');
  }
  if(rel==='__referee_fixture_shelf.html'){
    res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; connect-src 'self'"});
    return res.end('<!doctype html><meta charset="utf-8"><script src="/tm-referee-rehearsal-storage.js"></script><script src="/tm-storage.js"></script>');
  }
  let file=path.resolve(root,rel);
  if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
  if(officialAssets&&rel.startsWith('ui/assets/')&&!fs.existsSync(file)){
    const assetFile=path.resolve(officialAssets,rel.slice('ui/assets/'.length));
    if(assetFile.startsWith(officialAssets+path.sep))file=assetFile;
  }
  fs.stat(file,(e,stat)=>{
    if(e||!stat.isFile()){res.writeHead(404);return res.end();}
    res.writeHead(200,{'Content-Type':responseTypes[path.extname(file)]||'application/octet-stream','Content-Length':stat.size});
    if(req.method==='HEAD')return res.end();
    const stream=fs.createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);
  });
});
async function main(){
  const {chromium}=require(path.join(browserTools,'node_modules','playwright-core'));
  const executablePath=process.env.REFEREE_CHROME||
    await require(path.join(browserTools,'node_modules','@sparticuz','chromium')).executablePath();
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const ordinaryOrigin='http://127.0.0.1:'+server.address().port;
  const origin='http://'+previewHost+':'+server.address().port;
  let browser,page;
  try{
    browser=await chromium.launch({executablePath,headless:true,timeout:30000,args:[
      '--no-sandbox','--host-resolver-rules=MAP '+previewHost+' 127.0.0.1','--disable-dev-shm-usage','--ignore-gpu-blocklist','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'
    ]});
    console.log('isolated Chromium started',browser.version());
    const context=await browser.newContext({viewport:{width:1200,height:780},serviceWorkers:'block'});
    const blocked=[];
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin||url.origin===ordinaryOrigin)return route.continue();
      blocked.push(url.origin);return route.abort();
    });
    await context.routeWebSocket(/.*/,socket=>socket.close());
    const ordinary=await context.newPage();
    await ordinary.goto(ordinaryOrigin+'/__referee_fixture_shelf.html');
    const normalWrite=turn=>ordinary.evaluate(async turn=>{
      await TM_SaveDB.open();
      const identity={_campaignId:'browser-fixture-ordinary',_timelineId:'tml_browser_fixture_ordinary',turn};
      const st={GM:identity,P:{}};
      await TM_SaveDB.save('pre_endturn',st,{turn,type:'pre_endturn'});
      if(!await TM_SaveDB.saveManyAtomic(['autosave','slot_0'].map(id=>({id,gameState:st,meta:{turn}}))))throw Error('ordinary fixture could not write original slots');
      const marker=JSON.stringify({turn,snapshotId:'raw-normal-fixture',commitState:'committed'});
      for(const k of ['tm_save_index','tm_pre_endturn_mark','tm_autosave_mark'])localStorage.setItem(k,marker);
      // Never use any real credential: this synthetic value must not appear in preview profile.
      localStorage.setItem('tm_api',JSON.stringify({key:'ordinary-fixture-not-a-key'}));
      localStorage.setItem('tm_online_session',JSON.stringify({token:'ordinary-fixture-not-a-token'}));
      localStorage.setItem('tm_P',JSON.stringify({fixtureForeignProfile:true,ai:{key:'ordinary-fixture-not-a-key'}}));
      localStorage.setItem('tm_P_lite',JSON.stringify({conf:{fixtureForeignLite:true}}));
      return marker;
    },turn);
    await normalWrite(7);
    page=await context.newPage();
    await page.addInitScript(s=>{
      Object.defineProperty(window,'__tmRefereeOfflineShelf',{value:s});
      window.__rehearsalBlocked=[];
      document.addEventListener('securitypolicyviolation',e=>{
        if(/^https?:/.test(e.blockedURI)&&new URL(e.blockedURI).origin!==location.origin)window.__rehearsalBlocked.push(e.blockedURI);
      });
    },shelf);
    page.on('pageerror',e=>console.error('page-error:',e.message));
    page.on('console',msg=>{if(/\[RehearsalFixture\]|EndTurn|endTurn error|[Ll]oading/.test(msg.text()))console.log(msg.text().slice(0,300));});
    await page.goto(origin+'/index.html?ui=new',{waitUntil:'domcontentloaded',timeout:120000});
    console.log('local entry document loaded');
    await page.waitForFunction(()=>window.__newui&&document.body.dataset.ready==='1'||document.body.dataset.newuiError,null,{timeout:240000});
    const bootError=await page.evaluate(()=>document.body.dataset.newuiError||'');
    if(bootError)throw Error('NewUI bootstrap: '+bootError);
    assert(await page.evaluate(()=>TM.RefereeRehearsalStorage.name&&!TM.OnlineClient&&!(P.ai?.key||P.ai?.secondary?.key||P.fixtureForeignProfile||P.conf?.fixtureForeignLite)));
    assert.deepEqual(await page.evaluate(()=>TM_SaveDB.list()),[]);
    assert(await ordinary.evaluate(()=>!TM.RefereeRehearsalStorage.name));
    console.log('fresh isolated NewUI ready; ordinary profile and slots invisible',sid);
    const open=()=>page.locator('.scr-title .board button').filter({hasText:'開卷'}).click();
    await open();
    const launch=page.getByRole('dialog',{name:'開卷'});
    await launch.waitFor();
    assert.equal(await launch.getByText('隔离的离线裁判预演',{exact:true}).count(),0);
    await launch.getByText('收卷',{exact:true}).click();
    await launch.waitFor({state:'hidden'});
    await page.addScriptTag({url:origin+'/__referee_fixture_answer.js'});
    const council=sid===SONG_SCENARIO?SONG_CHOICE:'';
    const mounted=await page.evaluate(async ({sid,council})=>{
      if(P.ai?.key||P.ai?.secondary?.key)throw Error('expected a fresh no-key profile');
      window.__rehearsalFixture={requests:0,binds:0,events:0,autoAnnals:0};
      window.__newui.game.on('game:turn-result',()=>window.__rehearsalFixture.autoAnnals++);
      window.__newui.game.on('game:advanced',()=>window.__rehearsalFixture.events++);
      const modelFactory=window.__fixedRehearsalFixture;
      return await TM.Referee.Rehearsal.stage(sid,({turn})=>{
        window.__rehearsalFixture.binds++;
        const answer=modelFactory({council:turn===3?council:''});
        return (c,o)=>{window.__rehearsalFixture.requests++;return answer(c,o);};
      });
    },{sid,council});
    assert.equal(mounted.ok,true,mounted.reason);
    await open();
    const needle={'sc-tianqi7-1627':'天启','sc-tang840-840':'晚唐','sc-jianyan1-1127-shaosong':'绍宋'}[sid];
    await launch.locator('.pick-item').filter({hasText:needle}).first().click();
    await launch.getByText('隔离的离线裁判预演',{exact:true}).click();
    console.log('selected original launch',sid);
    const opening=page.locator('.q-juan').filter({has:page.locator('.opening')});
    await opening.waitFor({state:'visible',timeout:180000});
    await opening.locator('footer button').first().click();
    await page.waitForFunction(s=>GM?.sid===s&&GM.running===true&&window.__newui.game.refereeTrial.isWorld()&&document.querySelector('.q-clock .tuiyan')?.offsetParent,sid,{timeout:240000});
    console.log('settled as original player',sid);
    // The normal transition still owns the title veil until map and desk settle.
    await page.locator('.scr.scr-load.veil').waitFor({state:'hidden',timeout:180000});
    const welcome=page.getByRole('dialog',{name:'天下大势',exact:true});
    await welcome.waitFor({state:'visible',timeout:45000});
    assert.match(await welcome.innerText(),/离线裁判预演，不需要密钥/);
    await welcome.getByText('开卷理事',{exact:true}).click();
    await welcome.waitFor({state:'hidden',timeout:45000});
    assert.equal(await page.getByRole('dialog',{name:'密钥未配',exact:true}).count(),0);
    console.log('actual welcome dismissed and main turn control available',sid);
    assert.equal(await page.evaluate(()=>!!GM.clock?.enabled),false);
    assert.equal(await page.evaluate(()=>TM.Clock.setSpeed(1).enabled),false);
    assert.equal(await page.evaluate(()=>P.ai?.key||''),'');
    const control=page.locator('.q-clock .tuiyan');
    const ask=page.getByRole('dialog',{name:'离线裁判预演',exact:true});
    const annals=page.getByRole('dialog',{name:'史官实录',exact:true});
    await control.click();await ask.waitFor();await ask.getByText('收卷',{exact:true}).click();await ask.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>__rehearsalFixture.requests),0);
    let oldMarker,lastSeal,lastFromDay,day=await page.evaluate(()=>TM.SimTime.now(GM));
    assert.equal(day,0);
    for(let turn=1;turn<=3;turn++){
      if(turn===2)oldMarker=await normalWrite(8);
      await control.click();await ask.waitFor();
      if(turn===3&&council){
        const requests=await page.evaluate(()=>__rehearsalFixture.requests);
        const slots=()=>page.evaluate(()=>Promise.all(['slot_0','autosave'].map(async k=>{
          const row=await TM_SaveDB.load(k);return [row.refereeWriteId,row.turn,row.refereeArchive?.checksum];
        })));
        const before=await slots();
        assert.equal(await ask.getByText('确认预演本回合',{exact:true}).count(),0,'the due original prevents turn submission');
        await ask.getByRole('button',{name:'去「政」选原议',exact:true}).click();
        const politics=page.getByRole('dialog',{name:'御案时政',exact:true});
        const original=page.getByRole('dialog',{name:SONG_TITLE,exact:true});
        await politics.waitFor();
        await politics.locator('button.iss-card').filter({hasText:SONG_TITLE}).click();
        await original.waitFor();
        const options=original.locator('button.iss-choice');
        assert.equal(await options.count(),3,'the actual original choices, not a generic modal');
        const choose=options.filter({hasText:council});
        assert.equal(await choose.count(),1);
        await choose.click();await original.waitFor({state:'hidden'});
        await politics.locator('button.iss-card').filter({hasText:SONG_TITLE}).click();
        await original.waitFor();
        assert.match(await original.innerText(),/原选择回执/);
        assert.equal(await original.getByText(council,{exact:true}).count(),1);
        assert.equal(await options.count(),0);
        await original.getByRole('button',{name:'收卷',exact:true}).click();await original.waitFor({state:'hidden'});
        await politics.getByRole('button',{name:'收卷',exact:true}).click();await politics.waitFor({state:'hidden'});
        assert.equal(await page.evaluate(()=>__rehearsalFixture.requests),requests,'choosing is a local player action');
        assert.deepEqual(await slots(),before,'choosing does not seal another turn');
        await control.click();await ask.waitFor();
      }
      await ask.getByText('确认预演本回合',{exact:true}).click();
      const report=page.getByRole('dialog',{name:'预演回报',exact:true});
      await report.waitFor({state:'visible',timeout:180000});
      assert.match(await report.innerText(),/已按原回执核对/);
      assert.equal(await page.evaluate(()=>GM.turn),turn+1);
      const round=await page.evaluate(async ({turn,fromDay,council})=>{
        const slots=await Promise.all(['slot_0','autosave'].map(k=>TM_SaveDB.load(k)));
        const proof=__officialRound(...slots,{turn,fromDay,council});
        if(TM.SimTime.now(GM)!==proof.day)throw Error('current clock differs from paired saves');
        return proof;
      },{turn,fromDay:day,council});
      lastFromDay=day;day=round.day;lastSeal=round;
      assert.equal(await page.evaluate(()=>__rehearsalFixture.autoAnnals),0);
      assert.equal(await annals.isVisible(),false,'an isolated commit never automatically opens Annals');
      const samePage=await page.evaluate(t=>{
        const rows=window.__newui.game.select.annals().filter(a=>a.turn===t);
        return rows.length===1&&rows[0].title===TM.Referee.PublicHistory.title&&rows[0].summary===TM.Referee.PublicHistory.text;
      },turn);
      assert(samePage,'the original public reader has exactly this confirmed trial page');
      await report.getByRole('button',{name:'查看本回合公开试录',exact:true}).click();
      await report.waitFor({state:'hidden'});
      await annals.waitFor({state:'visible'});
      assert.match(await annals.innerText(),/卷不[錄录]/);
      assert.match(await annals.locator('.tiantou small').innerText(),new RegExp('第['+turn+'一二三'[turn-1]+']回合'));
      assert.equal(await page.evaluate(()=>__rehearsalFixture.autoAnnals),0);
      await annals.getByRole('button',{name:'收卷',exact:true}).click();
      await annals.waitFor({state:'hidden'});
      console.log('clicked, committed, and explicitly opened original Annals panel',sid,turn,'day',day);
    }
    const evidence=await page.evaluate(async()=>{
      const a=await TM_SaveDB.load('autosave'),b=await TM_SaveDB.load('slot_0');
      if(!a||!b)throw Error('canonical dual slots missing');
      const ga=a.gameState.GM,gb=b.gameState.GM;
      const s=ga.shijiHistory.filter(x=>x.generatedBy==='endturn.referee-receipts');
      const before=__rehearsalFixture.requests;
      const loaded=await window.__newui.game.saves.load('slot:0');
      return {turns:[ga.turn,gb.turn,GM.turn],days:[ga._tmTime?.currentDay,gb._tmTime?.currentDay,TM.SimTime.now(GM)],
        same:ga._timelineId===gb._timelineId,keyless:!(P.ai?.key||P.ai?.secondary?.key),
        records:s.length,safe:s.every(x=>x.shizhengji===TM.Referee.PublicHistory.text&&!x.refereeReceipts?.length),
        noTrialAfterRead:!TM.Referee.Rehearsal.isWorld()&&!TM.Referee.Rehearsal.state().ready,loaded,
        noNewReply:before===__rehearsalFixture.requests,driver:__rehearsalFixture};
    });
    assert.deepEqual(evidence.turns,[4,4,4]);
    assert.deepEqual(evidence.days,[day,day,day]);
    assert(evidence.same&&evidence.keyless&&evidence.loaded&&evidence.safe&&evidence.noTrialAfterRead&&evidence.noNewReply,JSON.stringify(evidence));
    assert.equal(evidence.records,3);assert.equal(evidence.driver.binds,3);assert.equal(evidence.driver.events,3);
    const blockedFirstDocument=await page.evaluate(()=>__rehearsalBlocked.slice());
    await page.reload({waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(()=>window.__newui&&document.body.dataset.ready==='1'||document.body.dataset.newuiError,null,{timeout:240000});
    assert.equal(await page.evaluate(()=>document.body.dataset.newuiError||''),'');
    assert(await page.evaluate(()=>!GM?.running&&!TM.Referee.Rehearsal.state().ready));
    const openArchive=()=>page.locator('.scr-title .board button').filter({hasText:'續卷'}).click();
    const directory=page.getByRole('dialog',{name:'案卷目录',exact:true});
    await openArchive();await directory.getByRole('button',{name:'启封',exact:true}).first().waitFor();
    assert.equal(await directory.getByRole('button',{name:'续离线预演',exact:true}).count(),0);
    await directory.getByRole('button',{name:'收卷',exact:true}).click();await directory.waitFor({state:'hidden'});
    await page.addScriptTag({url:origin+'/__referee_fixture_answer.js'});
    const witness=async (turn,fromDay)=>page.evaluate(async ({turn,fromDay,council})=>
      __officialRound(...await Promise.all(['slot_0','autosave'].map(k=>TM_SaveDB.load(k))),{turn,fromDay,council}),
      {turn,fromDay,council});
    // Case files and clock are the original; only the in-memory driver is fresh.
    assert.deepEqual(await witness(3,lastFromDay),lastSeal);
    const resumeStage=await page.evaluate(async sid=>{
      window.__resumeFixture={requests:0,binds:0,events:0,autoAnnals:0};
      window.__newui.game.on('game:turn-result',()=>__resumeFixture.autoAnnals++);
      window.__newui.game.on('game:advanced',()=>__resumeFixture.events++);
      return await TM.Referee.Rehearsal.stageArchive(sid,()=>{
        __resumeFixture.binds++;
        const answer=window.__fixedRehearsalFixture({});
        return (conversation,opts)=>{__resumeFixture.requests++;return answer(conversation,opts);};
      });
    },sid);
    assert.equal(resumeStage.ok,true,resumeStage.reason);
    await openArchive();
    await directory.getByRole('button',{name:'续离线预演',exact:true}).click();
    const resume=page.getByRole('dialog',{name:'续离线预演？',exact:true});
    await resume.getByRole('button',{name:'收卷',exact:true}).click();
    await resume.waitFor({state:'hidden'});
    assert(await page.evaluate(()=>!GM?.running&&__resumeFixture.binds===0&&__resumeFixture.requests===0));
    await directory.getByRole('button',{name:'续离线预演',exact:true}).click();
    await resume.getByRole('button',{name:'续原档',exact:true}).click();
    await page.waitForFunction(s=>GM?.sid===s&&GM.running===true&&TM.Referee.Rehearsal.request().ready&&document.querySelector('.q-clock .tuiyan')?.offsetParent,sid,{timeout:240000});
    await page.locator('.scr.scr-load.veil').waitFor({state:'hidden',timeout:180000});
    assert.deepEqual(await page.evaluate(()=>[GM.turn,TM.SimTime.now(GM),GM._campaignId,GM._timelineId,__resumeFixture.binds,__resumeFixture.requests]),
      [4,day,lastSeal.campaign,lastSeal.timeline,0,0]);
    assert.deepEqual(await witness(3,lastFromDay),lastSeal,'reading the original after explicit permission does not write a round');
    await control.click();await ask.waitFor();
    assert.equal(await page.evaluate(()=>__resumeFixture.requests),0);
    await ask.getByRole('button',{name:'确认预演本回合',exact:true}).click();
    const successor=page.getByRole('dialog',{name:'预演回报',exact:true});
    await successor.waitFor({state:'visible',timeout:180000});
    assert.match(await successor.innerText(),/已按原回执核对/);
    const afterResume=await witness(4,day);
    assert.equal(afterResume.day,day+30);assert.notEqual(afterResume.writeId,lastSeal.writeId);
    assert.equal(afterResume.campaign,lastSeal.campaign);assert.equal(afterResume.timeline,lastSeal.timeline);
    assert.equal(afterResume.receipt,lastSeal.receipt);
    const resumed=await page.evaluate(()=>({driver:__resumeFixture,turn:GM.turn,day:TM.SimTime.now(GM)}));
    assert.equal(resumed.turn,5);assert.equal(resumed.day,afterResume.day);
    assert.equal(resumed.driver.binds,1);assert.equal(resumed.driver.events,1);
    assert.equal(resumed.driver.autoAnnals,0);assert(resumed.driver.requests>0);
    console.log('explicit archive reopen and later player-confirmed turn',sid,'day',afterResume.day);
    const normal=await ordinary.evaluate(async()=>{
      const saves=await Promise.all(['autosave','slot_0','pre_endturn'].map(k=>TM_SaveDB.load(k)));
      return {turns:saves.map(s=>s?.turn),own:saves.every(x=>x?.campaignId==='browser-fixture-ordinary'),
        markers:['tm_save_index','tm_pre_endturn_mark','tm_autosave_mark'].map(k=>localStorage.getItem(k)),
        profile:JSON.parse(localStorage.getItem('tm_P')).fixtureForeignProfile,welcome:localStorage.getItem('tm_ui_seen_guide')};
    });
    assert.deepEqual(normal,{turns:[8,8,8],own:true,markers:[oldMarker,oldMarker,oldMarker],profile:true,welcome:null});
    await normalWrite(9);
    assert.equal(await page.evaluate(async()=>(await TM_SaveDB.load('autosave'))?.turn),5);
    await ordinary.close();
    assert.deepEqual(blocked,[],'the preview must not attempt an external request');
    assert.deepEqual([...blockedFirstDocument,...await page.evaluate(()=>__rehearsalBlocked)],[],'the offline policy must not mask active external requests');
    console.log('PASS genuine NewUI official launch, three explicit fixed-response turns, neutral histories, dual slots, ordinary read revokes and an explicit original continuation commits',JSON.stringify({sid,...evidence,resumed,blockedExternalAttempts:blocked.length}));
  }catch(e){
    if(page&&!page.isClosed()){
      const details=await Promise.race([page.evaluate(()=>({
        ready:document.body?.dataset.ready||'',startupError:document.body?.dataset.newuiError||'',view:!!window.__newui,running:!!window.GM?.running,
        splash:document.getElementById('tm-boot-splash')?.textContent?.trim().slice(-100),
        dialogs:Array.from(document.querySelectorAll('[role=dialog]')).map(e=>e.getAttribute('aria-label'))
      })).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),2500))]);
      console.error('browser phase at failure',JSON.stringify(details));
    }
    throw e;
  }finally{
    if(browser)await browser.close();
    server.closeAllConnections?.();
    await new Promise(resolve=>server.close(resolve));
  }
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
