'use strict';
// Real Electron renderer and NewUI production issue/court components. Only the
// surrounding desk, 3D furniture and initial model response are fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function({win, check}) {
  const js = source => win.webContents.executeJavaScript(source, true);
  const wait = async (expression, detail) => {
    const end = Date.now() + 10000;
    let value;
    do {
      value = await js(expression);
      if (value) return value;
      await new Promise(r => setTimeout(r, 35));
    } while (Date.now() < end);
    throw new Error('NewUI issue court: ' + detail);
  };
  const select = (scope, label) => `Array.from(document.querySelectorAll(${JSON.stringify(scope)}))
    .find(node => ${label === undefined ? 'true' : `node.textContent.trim() === ${JSON.stringify(label)}`})`;
  const click = async (scope, label) => {
    const point = await wait(`(() => {
      const button = ${select(scope, label)};
      if (!button || button.disabled) return false;
      button.scrollIntoView({block:'nearest',inline:'nearest'});
      const r = button.getBoundingClientRect(), x = Math.round(r.x + r.width/2), y = Math.round(r.y + r.height/2);
      return r.width && r.height && button.contains(document.elementFromPoint(x,y)) && {x,y};
    })()`, 'not a visible clickable button: ' + (label || scope));
    for (const type of ['mouseDown', 'mouseUp']) win.webContents.sendInputEvent({type, ...point, button:'left', clickCount:1});
  };
  const press = (keyCode, modifiers = []) => {
    win.webContents.sendInputEvent({type:'keyDown',keyCode,modifiers});
    win.webContents.sendInputEvent({type:'keyUp',keyCode,modifiers});
  };
  const mirror = async id => {
    const result = await js(`(() => {
      const host = document.getElementById(${JSON.stringify(id)});
      if (!host) return null;
      const control = host.querySelector('button, input');
      const s = getComputedStyle(host);
      control.focus();
      return { layout: host.getClientRects().length > 0, opacity: s.opacity,
        pointer: s.pointerEvents, inert: host.inert, aria: host.getAttribute('aria-hidden'),
        focused: host.contains(document.activeElement), layer: !!host.__tmModalLayer };
    })()`);
    assert.deepEqual(result, {layout:true,opacity:'0',pointer:'none',inert:true,aria:'true',focused:false,layer:false}, id);
  };
  const root = path.resolve(__dirname, '../../web');
  const index = fs.readFileSync(path.join(root,'index.html'),'utf8');
  const startup = Array.from(index.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1])
    .find(source => source.includes('window.TM_NEW_UI = true'));
  assert(startup, 'production NewUI switch and hiding rules must be present');
  // Electron opens production index.html as file://. Bundle unchanged ES modules
  // to avoid file-origin module loading differences without changing webSecurity.
  const bundle = require('esbuild').buildSync({
    stdin:{ resolveDir:root, contents:`
      export { game } from './ui/adapter/game.js';
      export { createCourt } from './ui/screens/court.js';
      export { createIssues } from './ui/screens/issues.js';
      export { createAudience } from './ui/screens/audience.js';
      export { PROFILES } from './ui/model/identity.js';
      export { installViewport } from './ui/core/viewport.js';
    ` },
    bundle:true, write:false, format:'iife', globalName:'issueCourtFixture'
  }).outputFiles[0].text;
  await js(`(async () => {
    // Run the shipped switch without loading the 3D scene/assets; all component,
    // adapter, court kernel, modal stack and energy logic stay production code.
    localStorage.setItem('tm_ui','new');
    const script = document.createElement('script');
    script.textContent = ${JSON.stringify(startup)};
    document.head.append(script);
    if (!window.TM_NEW_UI) throw Error('the real NewUI selector did not run');
    window.__issueCourtPlayed = 0;
    _ty2_phaseInitialRound = async () => { window.__issueCourtPlayed++; };
    _cc3_buildAgendaFromGM = async () => [];
    runOpening = async () => {};
    const css = ['kit/tokens.css','kit/qi.css','screens/screens.css','screens/issues.css','screens/audience.css','screens/court.css'];
    await Promise.all(css.map(file => new Promise((resolve,reject) => {
      const link = document.createElement('link');
      link.dataset.newui='1';link.rel='stylesheet';link.href='./ui/'+file;
      link.onload=resolve;link.onerror=() => reject(Error(file));document.head.append(link);
    })));
    const moduleScript=document.createElement('script');
    moduleScript.textContent=${JSON.stringify(bundle)};
    document.head.append(moduleScript);
    const {game,createCourt,createIssues,createAudience,PROFILES,installViewport}=window.issueCourtFixture;
    await game.boot();
    installViewport();
    const root=document.createElement('div');
    root.id='tm-newui-root';root.className='q-root';document.body.append(root);
    const profile=() => PROFILES.sovereign;
    const faction='朝廷', location='京师';
    const chars=[
      {id:'player',name:'隔离君主',faction,location,isPlayer:true,alive:true},
      {id:'official-a',name:'试议文臣甲',officialTitle:'侍郎',rank:'正三品',faction,location,alive:true},
      {id:'official-b',name:'试议文臣乙',officialTitle:'尚书',rank:'正二品',faction,location,alive:true}
    ];
    P.ai={key:'',url:'',model:''};
    GM={sid:'newui-issue-court',turn:2,running:true,_capital:location,_energy:100,_energyMax:100,
      _campaignId:'issue-court-fixture',_timelineId:'tml_issue_court_fixture',playerCharacterId:'player',
      playerInfo:{characterId:'player',characterName:'隔离君主',factionId:'court',factionName:faction},
      chars,facs:[{id:'court',name:faction,isPlayer:true}],vars:{},rels:{},evtLog:[],
      currentIssues:[{id:'review-tinyi',title:'通用一案',status:'pending',description:'议定春耕',raisedTurn:2}]};
    P.playerInfo={...GM.playerInfo};
    if (typeof buildIndices==='function') buildIndices();
    const court=createCourt({root,study:{setShot(){}},game,profile});
    const issues=createIssues({game,profile,onConvene:id=>court.convene(id)});
    const entry=document.createElement('button');
    entry.id='test-issue-entry';
    entry.textContent=profile().issues.title;
    entry.addEventListener('click',()=>issues.open());
    Object.assign(entry.style,{position:'fixed',left:'2rem',top:'2rem',zIndex:'2'});
    const audience=createAudience({root,study:{setShot(){}},game,profile,onCourt:mode=>court.begin(mode)});
    const roster=document.createElement('button');
    roster.id='test-court-entry';roster.textContent='召对';
    roster.addEventListener('click',()=>audience.openRoster());
    Object.assign(roster.style,{position:'fixed',left:'8rem',top:'2rem',zIndex:'2'});
    root.append(entry,roster);
  })()`);
  win.show(); win.focus();
  const detail = '.q-juan-veil.open [aria-label="通用一案"]';
  const setup = '.q-juan-veil.open [aria-label="廷议"]';
  const openDetail = async () => {
    await click('#test-issue-entry');
    await click('.q-juan-veil.open .iss-card.open');
  };
  const convene = () => click(detail + ' footer button','御前召对群臣');
  const cancel = async () => {
    await wait('!document.querySelector("#chaoyi-modal, #ty2-setup-bg, .q-juan-veil") && !document.querySelector(".scr-court.on")',
      'cancelling the preparation must leave no empty court or hidden modal');
    assert.equal(await js('GM._energy'),100);
  };
  await check('newui-issue-court-opens-populated-preparation-without-spending',async()=>{
    await openDetail();await convene();
    await wait(`document.querySelector(${JSON.stringify(setup+' .ct-topicin')})?.value.includes('通用一案')`,'populated preparation');
    const evidence=await js(`(() => {
      const host=document.getElementById('chaoyi-modal'),s=getComputedStyle(host);
      return {layout:host.getClientRects().length>0,opacity:s.opacity,pointer:s.pointerEvents,
        energy:GM._energy,initial:window.__issueCourtPlayed,screen:!!document.querySelector('.scr-court.on')};
    })()`);
    assert.deepEqual(evidence,{layout:true,opacity:'0',pointer:'none',energy:100,initial:0,screen:false});
    await mirror('chaoyi-modal');
    await mirror('ty2-setup-bg');
  });
  await check('newui-issue-court-tab-stays-in-visible-setup-and-escape-cancels',async()=>{
    const inSetup=`document.activeElement?.closest(${JSON.stringify(setup)}) != null`;
    await wait(inSetup,'visible topic initially focused');
    press('Tab');
    await wait(`${inSetup} && !document.activeElement.matches('.ct-topicin')`,'Tab did not reach a visible next control');
    press('Escape');
    await cancel();
  });
  await check('newui-issue-court-refusal-leaves-detail-and-later-confirm-charges-once',async()=>{
    await js('GM._chaoyiCount[GM.turn]=2');
    await openDetail();await convene();
    assert.equal(await js(`!!document.querySelector(${JSON.stringify(detail)}) && !document.querySelector('#chaoyi-modal,#ty2-setup-bg,.scr-court.on') && GM._energy===100`),true);
    await js('GM._chaoyiCount[GM.turn]=0');
    await convene();
    await click(setup+' footer button','收卷');
    await cancel();
    await openDetail();await convene();
    await click(setup+' footer button','开议');
    await wait(`document.querySelector('.scr-court.on') && CY.phase==='tinyi2' && window.__issueCourtPlayed===1`,'confirmed court with the real roster and state');
    assert.equal(await js('GM._energy'),85);
    assert.equal(await js('CY._ty2.topic.includes("通用一案") && CY._ty2.attendees.length===2'),true);
    await click('.scr-court.on button.back');
    await wait('!document.querySelector(".scr-court.on,#chaoyi-modal,#ty2-setup-bg")','return to desk after confirmed session');
    assert.equal(await js('GM._energy===85 && window.__issueCourtPlayed===1'),true);
  });
  const pickCourt = async label => {
    await click('#test-court-entry');
    await click('.q-juan-veil.open .au-court button b', label);
  };
  await check('newui-private-audience-keeps-both-mirrors-out-of-keyboard-focus', async () => {
    const setup = '.q-juan-veil.open [aria-label="御前会议"]';
    await pickCourt('御前会议');
    const topic = setup + ' .ct-topicin';
    const inSetup = `document.activeElement?.closest(${JSON.stringify(setup)}) != null`;
    await wait(`document.activeElement === document.querySelector(${JSON.stringify(topic)})`, 'visible private topic initially focused');
    await mirror('chaoyi-modal');
    await mirror('yq2-setup-bg');
    assert.equal(await js(inSetup), true);
    press('Tab');
    await wait(`${inSetup} && !document.activeElement.matches('.ct-topicin')`, 'Tab reaches another visible private control');
    assert.equal(await js('GM._energy'), 85);
    press('Escape');
    await wait('!document.querySelector("#chaoyi-modal,#yq2-setup-bg,.q-juan-veil")', 'private preparation cancelled without a leftover mirror');
  });
  await check('newui-common-court-stage-remains-laid-out-but-cannot-take-focus', async () => {
    await pickCourt('常朝');
    await wait('document.querySelector(".scr-court.on button.back") && document.querySelector("#cy-stage")', 'visible common court and legacy stage');
    await mirror('cy-stage');
    await click('.scr-court.on button.back');
    await wait('!document.querySelector(".scr-court.on,#cy-stage")', 'common court and mirror both close');
    assert.equal(await js('GM._energy'), 75);
  });
};
