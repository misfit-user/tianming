'use strict';
// Local browser acceptance only. Use pinned Playwright and Chromium installed
// separately from the repository; this runner always makes a new BrowserContext.
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {fixedAnswer}=require('./lib-referee-rehearsal-answer');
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
    return res.end('window.__fixedRehearsalFixture=('+fixedAnswer.toString()+');');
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
  const pack=require(path.join(browserTools,'node_modules','@sparticuz','chromium'));
  const executablePath=process.env.REFEREE_CHROME||await pack.executablePath();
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
    page.on('crash',()=>console.error('observed renderer crash'));
    page.on('close',()=>console.error('observed page close'));
    browser.on('disconnected',()=>console.error('observed Chromium disconnect'));
    page.on('pageerror',e=>console.error('page-error:',e.message));
    let probeTurn=0;
    const probe=originTag=>Promise.race([
      page.evaluate(()=>({
        turn:window.GM?.turn, gmBusy:!!window.GM?.busy, engineBusy:!!window.GM?._endTurnBusy,
        storagePending:!!window.GM?._endTurnCommitPending,
        events:window.__rehearsalFixture?.events, requests:window.__rehearsalFixture?.requests,
        history:window.GM?.triggeredHistoryEvents?.rh_che_jia_nanxing?.turn||0,
        dialogs:Array.from(document.querySelectorAll('[role=dialog]')).map(el=>el.getAttribute('aria-label')||
          (el.id==='gm-overlay'?el.querySelector('.generic-modal-header h3')?.textContent:'legacy')),
        stageLabel:document.querySelector('.q-juan[aria-label="离线裁判预演进行中"] [role="status"]')?.textContent||'',
        bodyText:document.body.dataset.newuiError||''
      })).catch(()=>null),
      new Promise(resolve=>setTimeout(()=>resolve(null),4500))
    ]).then(data=>console.log('trace',probeTurn,originTag,JSON.stringify(data)));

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
    assert.match(await launch.innerText(),/不能开普通新局/);
    assert.equal(await launch.getByText('展卷',{exact:true}).count(),0);
    assert.equal(await launch.locator('.pick-item').count(),0);
    console.log('ungranted opening offers neither ordinary nor substitute book',sid);
    assert.equal(await launch.getByText('隔离的离线裁判预演',{exact:true}).count(),0);
    await launch.getByText('收卷',{exact:true}).click();
    await launch.waitFor({state:'hidden'});
    await page.addScriptTag({url:origin+'/__referee_fixture_answer.js'});
    const mounted=await page.evaluate(async sid=>{
      if(P.ai?.key||P.ai?.secondary?.key)throw Error('expected a fresh no-key profile');
      window.__rehearsalFixture={requests:0,binds:0,events:0,autoAnnals:0};
      window.__newui.game.on('game:turn-result',()=>window.__rehearsalFixture.autoAnnals++);
      window.__newui.game.on('game:advanced',()=>window.__rehearsalFixture.events++);
      const modelFactory=window.__fixedRehearsalFixture;
      return await TM.Referee.Rehearsal.stage(sid,()=>{
        window.__rehearsalFixture.binds++;
        const answer=modelFactory();
        return (c,o)=>{window.__rehearsalFixture.requests++;return answer(c,o);};
      });
    },sid);
    assert.equal(mounted.ok,true,mounted.reason);
    await open();
    const needle={'sc-tianqi7-1627':'天启','sc-tang840-840':'晚唐','sc-jianyan1-1127-shaosong':'绍宋'}[sid];
    await launch.locator('.pick-item').filter({hasText:needle}).first().click();
    assert.equal(await launch.locator('.pick-item').count(),1);
    assert.equal(await launch.getByText('展卷',{exact:true}).count(),0);
    assert.match(await launch.innerText(),/只用离线固定答复/);
    console.log('only granted original book, no ordinary opening',sid);
    await launch.getByText('隔离的离线裁判预演',{exact:true}).click();
    console.log('selected original launch',sid);
    const opening=page.locator('.q-juan').filter({has:page.locator('.opening')});
    await opening.waitFor({state:'visible',timeout:180000});
    // Playwright waits for the renderer to yield even after the button
    // receives its click. On a large official map this can consume its
    // default 30 s before we reach the existing launch predicate. Give both
    // phases ONE deadline, never another full budget or a second click.
    const within=ms=>{
      const start=performance.now();
      return ()=>{
        const remaining=Math.ceil(ms-(performance.now()-start));
        assert(remaining>0,'transition exceeded its shared '+ms+'ms deadline');
        return remaining;
      };
    };
    const startBudget=within(240000);
    await opening.locator('footer button').first().click({timeout:startBudget()});
    console.log('launch click completed in ms',240000-startBudget(),sid);
    await page.waitForFunction(s=>GM?.sid===s&&GM.running===true&&window.__newui.game.refereeTrial.isWorld()&&document.querySelector('.q-clock .tuiyan')?.offsetParent,sid,{timeout:startBudget()});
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
    // Shaosong's original second-turn event is a blocking player choice.
    // Verify the exact, unchosen three-way offer and use only its own Cancel,
    // never force the underlying controls or choose a historical branch.
    const song='rh_che_jia_nanxing';
    const history=page.locator('#gm-overlay').filter({has:page.locator('[onclick*="rh_che_jia_nanxing"]')});
    const checkSong=async()=>{
      const state=await page.evaluate(id=>{
        const e=GM.rigidHistoryEvents.find(x=>x.id===id);
        const live=GM.triggeredHistoryEvents[id];
        const named=e.branches.map(b=>e.name+'：'+b.name);
        return {count:e.branches.length,turn:live?.turn,unselected:live?.branchApplied===undefined,
          chosen:GM.biannianItems?.some(x=>x.type==='history_event'&&named.includes(x.title))||false};
      },song);
      assert.deepEqual(state,{count:3,turn:3,unselected:true,chosen:false});
    };
    let closedSongOffer=false;
    async function closeOriginalOffer(turn,budget,must=false){
      if(turn!==2||sid!=='sc-jianyan1-1127-shaosong'||closedSongOffer)return;
      if(!must&&!await history.isVisible())return;
      await history.waitFor({state:'visible',timeout:budget()});
      const close=history.locator('.generic-modal-footer').getByRole('button',{name:'取消',exact:true});
      if(!must&&!await close.evaluate(button=>{
        const r=button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }))return;
      await checkSong();
      const branchButtons=history.locator('.generic-modal-body [onclick*="rh_che_jia_nanxing"]');
      assert.deepEqual(await branchButtons.evaluateAll(nodes=>nodes.map(x=>x.getAttribute('onclick'))),
        [0,1,2].map(i=>"applyEventBranch('"+song+"', "+i+")"));
      for(let i=0;i<3;i++)assert(await branchButtons.nth(i).isVisible());
      await close.click({timeout:budget()});
      await history.waitFor({state:'hidden',timeout:budget()});
      closedSongOffer=true;
      await checkSong();
      console.log('closed original unchosen historical event',sid,song);
    }
    let oldMarker,beat;
    for(let turn=1;turn<=3;turn++){
      probeTurn=turn;
      if(turn===2){oldMarker=await normalWrite(8);await probe('after normal origin write');}
      await control.click();await ask.waitFor();
      const reportBudget=within(180000);
      if(turn===2)await probe('pre-confirm click');
      await ask.getByText('确认预演本回合',{exact:true}).click({timeout:reportBudget()});
      const report=page.getByRole('dialog',{name:'预演回报',exact:true});
      /* Instrument only the normal frame and original cancel. */
      try{
        if(turn===2) {
          await probe('confirm click returned');
          beat=setInterval(()=>void probe('pending'),20000);
          // If the original decision modal owns the pointer, handle it as the
          // player would before the commit report. Never click through it.
          await page.waitForFunction(()=>document.querySelector('.q-juan[aria-label="预演回报"]')||
            Array.from(document.querySelectorAll('#gm-overlay [onclick]')).some(n=>n.getAttribute('onclick')?.includes('rh_che_jia_nanxing')),
            null,{timeout:reportBudget()});
          await closeOriginalOffer(turn,reportBudget);
        }
        await report.waitFor({state:'visible',timeout:reportBudget()});
      }finally{if(beat){clearInterval(beat);beat=null;}}
      assert.match(await report.innerText(),/已按原回执核对/);
      assert.equal(await page.evaluate(()=>GM.turn),turn+1);
      assert.equal(await page.evaluate(()=>__rehearsalFixture.autoAnnals),0);
      assert.equal(await annals.isVisible(),false,'an isolated commit never automatically opens Annals');
      const samePage=await page.evaluate(t=>{
        const rows=window.__newui.game.select.annals().filter(a=>a.turn===t);
        return rows.length===1&&rows[0].title===TM.Referee.PublicHistory.title&&rows[0].summary===TM.Referee.PublicHistory.text;
      },turn);
      assert(samePage,'the original public reader has exactly this confirmed trial page');
      // Original 5 x 30s UI steps use a single budget. Never force a click.
      const readerBudget=within(150000);
      await closeOriginalOffer(turn,readerBudget);
      await report.getByRole('button',{name:'查看本回合公开试录',exact:true}).click({timeout:readerBudget()});
      await report.waitFor({state:'hidden',timeout:readerBudget()});
      await closeOriginalOffer(turn,readerBudget);
      await annals.waitFor({state:'visible',timeout:readerBudget()});
      assert.match(await annals.innerText(),/卷不[錄录]/);
      assert.match(await annals.locator('.tiantou small').innerText(),new RegExp('第['+turn+'一二三'[turn-1]+']回合'));
      assert.equal(await page.evaluate(()=>__rehearsalFixture.autoAnnals),0);
      await closeOriginalOffer(turn,readerBudget);
      await annals.getByRole('button',{name:'收卷',exact:true}).click({timeout:readerBudget()});
      await annals.waitFor({state:'hidden',timeout:readerBudget()});
      await closeOriginalOffer(turn,readerBudget,true);
      if(sid==='sc-jianyan1-1127-shaosong'&&turn>=2){
        assert(closedSongOffer);
        assert.equal(await history.count(),0);
        await checkSong();
      }
      readerBudget();
      console.log('clicked, committed, and explicitly opened original Annals panel',sid,turn);
    }
    const beforeArchive=await page.evaluate(async()=>{
      const a=await TM_SaveDB.load('autosave'),b=await TM_SaveDB.load('slot_0');
      if(!a||!b)throw Error('canonical dual slots missing');
      const ga=a.gameState.GM,gb=b.gameState.GM;
      const s=ga.shijiHistory.filter(x=>x.generatedBy==='endturn.referee-receipts');
      return {ga:ga.turn,gb:gb.turn,line:ga._timelineId,campaign:ga._campaignId,same:ga._timelineId===gb._timelineId,
        records:s.length,safe:s.every(x=>x.shizhengji===TM.Referee.PublicHistory.text&&!x.refereeReceipts?.length),
        generation:window._tmLoadGen||0,requests:__rehearsalFixture.requests};
    });
    const openArchive=page.getByRole('button',{name:'案卷目录',exact:true}).filter({visible:true}).first();
    await openArchive.click({timeout:90000});
    const archive=page.getByRole('dialog',{name:'案卷目录',exact:true});
    const approve=page.getByRole('dialog',{name:'启封此卷？',exact:true});
    const pre=archive.locator('section').filter({has:page.getByRole('heading',{name:'过回合前快照',exact:true})});
    const auto=archive.locator('.sv-card.auto');
    await pre.getByRole('button',{name:'读恢复点',exact:true}).waitFor({state:'visible'});
    assert.match(await archive.innerText(),/本窗案卷与普通游戏分开/);
    assert.match(await pre.innerText(),/不表示该回合已经提交/);
    await pre.getByRole('button',{name:'读恢复点',exact:true}).click();
    await approve.getByText('收卷',{exact:true}).click();
    await approve.waitFor({state:'hidden'});
    assert(await archive.isVisible());
    assert(await page.evaluate(x=>TM.Referee.Rehearsal.isWorld()&&GM.turn===4&&
      (window._tmLoadGen||0)===x.generation&&__rehearsalFixture.requests===x.requests,beforeArchive));
    console.log('real recovery-point prompt cancelled; no original load or new reply',sid);
    assert.equal(await auto.count(),1);
    assert.match(await auto.innerText(),/第[4四]回合/);
    await auto.getByRole('button',{name:'启封',exact:true}).click();
    assert.match(await approve.innerText(),/读回不恢复本窗的裁判预演资格/);
    const loadBudget=within(240000);
    await approve.getByRole('button',{name:'启封',exact:true}).click({timeout:loadBudget()});
    await page.waitForFunction(x=>GM.running===true&&GM._parentTimelineId===x.line&&GM._timelineId!==x.line&&
      GM._timelineForkReason==='slot-0'&&GM._campaignId===x.campaign&&
      GM.turn===4&&(window._tmLoadGen||0)>x.generation&&!TM.Referee.Rehearsal.isWorld()&&
      !TM.Referee.Rehearsal.state().ready&&!window._tmActiveLoadTransaction,beforeArchive,{timeout:loadBudget()});
    await archive.waitFor({state:'hidden',timeout:loadBudget()});
    const evidence=await page.evaluate(x=>({
      turns:[x.ga,x.gb,GM.turn],same:x.same,keyless:!(P.ai?.key||P.ai?.secondary?.key),
      records:x.records,safe:x.safe,
      noTrialAfterRead:!TM.Referee.Rehearsal.isWorld()&&!TM.Referee.Rehearsal.state().ready,
      loaded:(window._tmLoadGen||0)>x.generation&&GM._parentTimelineId===x.line&&GM._timelineId!==x.line&&
        GM._timelineForkReason==='slot-0'&&GM._campaignId===x.campaign,
      originalParent:GM._parentTimelineId===x.line, reason:GM._timelineForkReason, newTimeline:GM._timelineId!==x.line,
      noNewReply:x.requests===__rehearsalFixture.requests,driver:__rehearsalFixture
    }),beforeArchive);
    assert.equal(evidence.originalParent,true);
    assert.equal(evidence.reason,'slot-0');
    assert.equal(evidence.newTimeline,true);
    console.log('real archive automatic slot opened original stored game and revoked trial',sid);
    assert.deepEqual(evidence.turns,[4,4,4]);
    assert(evidence.same&&evidence.keyless&&evidence.loaded&&evidence.safe&&evidence.noTrialAfterRead&&evidence.noNewReply,JSON.stringify(evidence));
    assert.equal(evidence.records,3);assert.equal(evidence.driver.binds,3);assert.equal(evidence.driver.events,3);
    const normal=await ordinary.evaluate(async()=>{
      const saves=await Promise.all(['autosave','slot_0','pre_endturn'].map(k=>TM_SaveDB.load(k)));
      return {turns:saves.map(s=>s?.turn),own:saves.every(x=>x?.campaignId==='browser-fixture-ordinary'),
        markers:['tm_save_index','tm_pre_endturn_mark','tm_autosave_mark'].map(k=>localStorage.getItem(k)),
        profile:JSON.parse(localStorage.getItem('tm_P')).fixtureForeignProfile,welcome:localStorage.getItem('tm_ui_seen_guide')};
    });
    assert.deepEqual(normal,{turns:[8,8,8],own:true,markers:[oldMarker,oldMarker,oldMarker],profile:true,welcome:null});
    await normalWrite(9);
    assert.equal(await page.evaluate(async()=>(await TM_SaveDB.load('autosave'))?.turn),4);
    await ordinary.close();
    assert.deepEqual(blocked,[],'the preview must not attempt an external request');
    assert.deepEqual(await page.evaluate(()=>__rehearsalBlocked),[],'the offline policy must not mask active external requests');
    console.log('PASS genuine NewUI official launch, three explicit fixed-response turns, neutral histories, dual slots & reload revoked rehearsal',JSON.stringify({sid,...evidence,blockedExternalAttempts:blocked.length}));
  }catch(e){
    if(page&&!page.isClosed()){
      const details=await Promise.race([page.evaluate(()=>({
        ready:document.body?.dataset.ready||'',startupError:document.body?.dataset.newuiError||'',view:!!window.__newui,running:!!window.GM?.running,
        splash:document.getElementById('tm-boot-splash')?.textContent?.trim().slice(-100),
        turn:window.GM?.turn,songTurn:window.GM?.triggeredHistoryEvents?.rh_che_jia_nanxing?.turn,
        legacyDialogs:document.querySelectorAll('#gm-overlay').length,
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
