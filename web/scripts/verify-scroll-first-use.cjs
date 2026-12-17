#!/usr/bin/env node
'use strict';
// 离线真页面：用已安装的 Playwright/Chromium，测试账号、网络、模型均不需要。
// TM_WORKSHOP_PLAYWRIGHT_CORE=... TM_WORKSHOP_CHROMIUM=... node web/scripts/verify-scroll-first-use.cjs [空的截图目录]
// 此项有浏览器依赖，不加入无浏览器 CI 的 smoke-* 自动发现。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.TM_WORKSHOP_PLAYWRIGHT_CORE || 'playwright-core');
const web = path.resolve(__dirname, '..');
const origin = 'http://127.0.0.1:18421';
const url = origin + '/web/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll&from=title';
const missing = new Set(['MaShanZheng-Regular.ttf','ZCOOLXiaoWei-Regular.ttf'].map(n=>'/web/assets/fonts/'+n));
const output = process.argv[2];
if (output) fs.mkdirSync(output);
const faults = [], oldFonts = new Set();
async function routeAsset(route) {
  // 本机静态目录直接履行所有请求，不监听端口。任何模型请求或站外访问都使测试失败。
  const request = route.request(), u = new URL(request.url());
  const file = path.resolve(web, decodeURIComponent(u.pathname).slice('/web/'.length));
  if (request.method()==='GET' && u.origin===origin && u.pathname.startsWith('/web/') && file.startsWith(web+path.sep)) {
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
    if (missing.has(u.pathname)) {oldFonts.add(u.pathname);return route.fulfill({status:404});}
  }
  faults.push(request.method()+' '+u.pathname);
  return route.abort();
}
async function test(browser) {
  const ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:900},serviceWorkers:'block'});
  await ctx.route('**/*',routeAsset);
  const page=await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>faults.push(e.message));
  const q=s=>page.locator('#tm-scroll-editor #sheet').locator(s);
  const bar=action=>q('#bar [data-act="'+action+'"]');
  const field=q('#work textarea.r10Text');
  const wait=async test=>page.waitForFunction(test,null,{timeout:30000});
  const focused=el=>el.evaluate(e=>e.getRootNode().activeElement===e);
  const key=key=>page.keyboard.press(key);
  const ready=async()=>{
    await page.locator('#tm-scroll-editor #sheet[data-ready=true]').waitFor({state:'visible',timeout:60000});
    await page.evaluate(()=>document.fonts.ready);
  };
  const idle=()=>page.locator('#tm-scroll-editor #sheet[aria-busy=true]').waitFor({state:'hidden'});
  const shot=async name=>{
    if(!output)return;
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
  };
  const scenario=()=>page.evaluate(()=>{
    const s=TM_SCENARIO_EDITOR_RESET_APP.state.scenario;
    return [s.name,s.overview,s.background,s.opening,s.openingText];
  });
  await page.goto(url,{timeout:70000});
  await ready();
  const first=await scenario();
  await shot('01-desk');
  for(const [width,height] of [[1060,650],[1280,720],[1366,768],[1920,1080],[1440,900]]){
    await page.setViewportSize({width,height});
    const geometry=await q('#bar').evaluate(e=>{
      const errors=[];
      const bands=e.querySelectorAll('.r10Titlebar,.r10Commandbar,.r10CmdSet');
      for(const n of bands)if(n.scrollWidth>n.clientWidth+1)errors.push('overflow '+n.className);
      for(const n of e.querySelectorAll('button:not(:disabled):not([hidden])')){
        const b=n.getBoundingClientRect(), top=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
        const hit=e.getRootNode().elementFromPoint(b.x+b.width/2,b.y+b.height/2);
        if(!b.width||b.x<0||b.right>innerWidth+1||top!==e.getRootNode().host||!n.contains(hit))errors.push(n.dataset.act);
      }
      return errors;
    });
    assert.deepEqual(geometry,[],'工具栏 '+width);
    assert(await q('#work .leafShortcut').isVisible());
    if(width===1280)await shot('02-notebook');
    if(width===1060)await shot('02-compact');
  }
  await key('Tab');
  assert(await focused(q('.skip')));
  await key('Enter');
  assert(await focused(field),'跳到编辑区应直达正文');
  const baselineHeight=await field.evaluate(e=>e.offsetHeight);
  await field.fill('暂作试写');
  await key('Escape');
  assert.equal(await field.inputValue(),first[1]);
  assert.equal(await field.evaluate(e=>e.offsetHeight),baselineHeight,'撤回长文不留下过小的滚动框');

  console.log('PASS 首屏、跳转、Esc 还原及 5 档桌面宽度');
  await bar('map').click();
  await q('#atlasSurface canvas[data-ground-titles="ready"]').waitFor({state:'visible',timeout:65000});
  await shot('03-atlas');
  await q('#atlasTop [data-atlas="back"]').click();
  await field.waitFor({state:'visible'});
  assert.deepEqual(await scenario(),first);
  console.log('PASS 官方卷进入舆图并返回同一篇');

  const blank='山河故人';
  await bar('new:desk').click();
  await shot('04-name');
  assert(await focused(q('#newName')));
  // 从同一个“新建”入口看底稿，预览不能提前打开剧本、生成副本或改变已有国师委托。
  const picker=q('#starter'), year=q('#newYear'), dynasty=q('#newDyn'), title=q('#newName');
  const oldBook=await page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.id);
  const untouched=async()=>{
    assert.equal(await page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.id),oldBook);
    assert.deepEqual(await scenario(),first);
  };
  assert.equal(await picker.inputValue(),'blank');
  assert(await q('#starterPreview').isVisible(),'开卷前可预读');
  await title.fill('雁门秋');
  await key('Tab');
  assert(await focused(picker));
  for(const id of ['imperial','frontier']){
    await key('ArrowDown');
    assert.equal(await picker.inputValue(),id);
    const expected=await page.evaluate(id=>TM_SCENARIO_EDITOR_RESET_APP.starterTemplates.find(t=>t.id===id),id);
    assert.equal(await q('#starterNote p').innerText(),expected.opening);
    const names=await q('#starterNote dd').allInnerTexts();
    for(const [i,key] of ['characters','factions','events','regions'].entries()){
      for(const item of expected[key]) assert(names[i].includes(item.name),'预览显示模板原名 '+key);
    }
    assert(names[3].includes('边界待绘'),'地块名不代表已有边界');
    const choice=await picker.locator('option:checked').textContent();
    assert(choice.includes(expected.playerCharacter)&&choice.includes(expected.playerFaction));
    await untouched();
  }
  const box=await picker.boundingBox();
  await page.mouse.click(box.x+44,box.y+box.height/2);
  assert.equal(await picker.inputValue(),'imperial');
  await page.mouse.click(box.x+44,box.y+box.height*5/6);
  assert.equal(await picker.inputValue(),'frontier');
  await dynasty.fill('晋');await year.fill('９１３');
  assert.equal(await q('#starterTitle').textContent(),'雁门秋');
  assert.equal(await q('#starterPeriod').textContent(),'晋 · 公元 913 年');
  await shot('04a-frontier');
  await page.setViewportSize({width:1060,height:650});
  await shot('04b-compact');
  await title.fill('新卷《长风》'.repeat(16));
  assert.equal(await q('#starterTitle').getAttribute('title'),await title.inputValue());
  assert(await q('#modal').evaluate(el=>{
    const frame=el.getBoundingClientRect(), form=el.querySelector('.inside'),list=el.querySelector('#starter');
    return frame.top>=0&&frame.bottom<=innerHeight+1&&form.scrollWidth<=form.clientWidth+1&&
      form.scrollHeight<=form.clientHeight+1&&list.scrollHeight<=list.clientHeight+1;
  }),'小屏仍一次展示三份底稿、原文预览和创建按钮');
  await year.fill('10000');await key('Enter');
  assert(await focused(year)&&await q('#yearIssue').isVisible());await untouched();
  await year.fill('０');
  assert.equal(await q('#starterPeriod').textContent(),'晋 · 0 年');
  await year.fill('−２２１');
  assert.equal(await q('#starterPeriod').textContent(),'晋 · 公元前 221 年');
  assert(!(await q('#yearIssue').isVisible()));
  await picker.selectOption('blank');
  assert.equal(await q('#starterNote dd').filter({hasText:'节帅'}).count(),0);
  assert.equal(await year.inputValue(),'−２２１');
  await untouched();
  await page.setViewportSize({width:1440,height:900});
  await key('Escape');
  assert(await focused(bar('new:desk')),'取消新建返回发起按钮');
  await bar('new:desk').press('Enter');
  assert.equal(await picker.inputValue(),'blank');
  assert.equal(await year.inputValue(),'');
  await q('#newName').fill(blank);
  await key('Enter');
  await wait(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.name==='山河故人');
  await idle();
  assert(await focused(field),'新建后可直接输入');
  assert.deepEqual(await scenario(),[blank,'','','','']);
  assert.equal(await q('.r10Tally b').innerText(),'0 字');
  await shot('04-empty');
  const sentence='暮春三月，驿使渡过大河。';
  await page.keyboard.insertText(sentence);
  await key('ArrowLeft');
  await q('.r24StartGo').click();
  await q('#itemName').waitFor();
  await key('Escape');
  assert(await focused(field));
  assert.equal(await field.inputValue(),sentence);
  const caret=()=>field.evaluate(el=>[el.selectionStart,el.selectionEnd]);
  assert.deepEqual(await caret(),[sentence.length-1,sentence.length-1]);
  await key('Control+s');
  await wait(()=>TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision===1);
  await idle();
  assert(await focused(field),'Ctrl+S 后仍可在原处输入');
  assert.deepEqual(await caret(),[sentence.length-1,sentence.length-1]);
  // 原国师会定时更新“眼下在”提示，登记返回和入库后也应指向刚才的正文。
  await page.locator('.tm-aa-ctx-txt').filter({hasText:'概述'}).waitFor({state:'visible'});
  await shot('05-saved');
  await page.keyboard.insertText('，星夜入城');
  const final=sentence.slice(0,-1)+'，星夜入城。';
  await bar('save').click();
  await wait(()=>TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision===2);
  await idle();
  assert(await focused(bar('save')),'鼠标保存后控件仍聚焦');
  assert.equal(await field.inputValue(),final);
  const savedId=await page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId);
  assert(savedId);
  await page.reload({timeout:70000});await ready();
  assert.equal(await page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId),savedId);
  assert.deepEqual(await scenario(),[blank,final,'','','']);
  console.log('PASS 空白卷、登记返回、两种保存、原光标续写及刷新回读');
  const request=page.locator('#tm-aa-req');
  await q('[data-act="manuscriptCounsel"]').click();
  await q('#modal [data-act=stageHandoff]').click();
  await wait(()=>!!TM_AuthoringAgentUI._ui?._deskBrief);
  assert.equal(await request.count(),1);
  const brief=await request.inputValue();
  assert.match(brief,/只读审阅本篇/);
  assert.equal(await page.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief.binding.path),'overview');
  await q('#adviser [data-act=fold]').first().click();
  await bar('showAI').click();
  assert.equal(await request.inputValue(),brief);
  assert.equal(await page.evaluate(()=>!!TM_AuthoringAgentUI._ui.running),false);
  assert.deepEqual(await scenario(),[blank,final,'','','']);
  await shot('06-counsel');
  await bar('new:desk').click();
  await title.fill('临时预览');await picker.selectOption('frontier');
  await q('#modal [data-act=create]').click();
  await q('#modal.docketReplace [data-act=discard]').waitFor();
  await key('Escape');
  assert.equal(await picker.inputValue(),'frontier');
  await key('Escape');
  assert.equal(await request.inputValue(),brief);
  assert.equal(await page.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief?.binding.path),'overview');
  assert.deepEqual(await scenario(),[blank,final,'','','']);
  console.log('PASS 本篇交办只到原国师输入框，收起再开保留，未发送、未写入');
  await ctx.close();

  // 单独上下文验证非空模板、导入与放弃换卷，避免用已挂起的国师草稿模拟普通空卷。
  const second=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1280,height:720},serviceWorkers:'block'});
  await second.route('**/*',routeAsset);
  const p=await second.newPage();
  p.on('pageerror',e=>faults.push(e.message));
  await p.goto(url,{timeout:70000});p.setDefaultTimeout(12000);
  const f=s=>p.locator('#tm-scroll-editor #sheet').locator(s);
  await f('#bar [data-act="import:desk"]').waitFor({timeout:60000});
  const legacy=await p.evaluate(()=>{
    const t=TM_SCENARIO_EDITOR_RESET_APP.buildStarterScenario('blank');
    t.name='旧卷正本';return t;
  });
  async function choose(){
    const file=p.waitForEvent('filechooser');
    await f('#bar [data-act="import:desk"]').click();
    await (await file).setFiles({name:'旧卷.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(legacy))});
    await f('#modal [data-act=acceptImport]').waitFor();
  }
  await choose();
  await f('#modal .actions [data-act=close]').click();
  assert.equal(await f('#modal[open]').count(),0);
  assert(await focused(f('#bar [data-act="import:desk"]')));
  await choose();
  await f('#modal [data-act=acceptImport]').click();
  await p.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin?.kind==='import');
  assert.equal(await f('.r10Text').inputValue(),legacy.overview);
  await f('.r10Text').fill('旧卷新增未保存的独立内容');
  await f('#bar [data-act="new:desk"]').click();
  await f('#newName').fill('新朝');
  await f('#newDyn').fill('新');
  await f('#newYear').fill('９１３');
  await f('#starter').selectOption('imperial');
  await f('#modal [data-act=create]').click();
  await f('#modal.docketReplace .actions [data-act=close]').click();
  assert.equal(await f('#newName').inputValue(),'新朝');
  assert.equal(await f('#starter').inputValue(),'imperial');
  assert.equal(await f('#starterPeriod').textContent(),'新 · 公元 913 年');
  await p.keyboard.press('Escape');
  assert.equal(await f('.r10Text').inputValue(),'旧卷新增未保存的独立内容');
  await f('#bar [data-act=switch]').click();
  await f('#modal [data-act=new]').click();
  const longTitle='新朝纪事'.repeat(24);
  await f('#newName').fill(longTitle);
  await f('#newDyn').fill('秦');await f('#newYear').fill('−２２１');
  await f('#starter').selectOption('imperial');
  await f('#modal [data-act=create]').click();
  await f('#modal.docketReplace [data-act=discard]').click();
  await p.waitForFunction(title=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.name===title,longTitle);
  const template=await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.buildStarterScenario('imperial'));
  assert.equal(await f('.r10Text').inputValue(),template.overview);
  const starterState=()=>p.evaluate(()=>{
    const s=TM_SCENARIO_EDITOR_RESET_APP.state.scenario;
    return [s.dynasty,s.startYear,s.gameSettings.startYear,s.opening,s.playerInfo.characterName,s.map.regions.map(r=>r.name)];
  });
  const created=['秦',-221,-221,template.opening,template.playerInfo.characterName,template.map.regions.map(r=>r.name)];
  assert.deepEqual(await starterState(),created);
  await p.setViewportSize({width:1060,height:650});
  assert.equal(await f('.r10Crumbs > span:first-child').getAttribute('title'),longTitle);
  const cramped=await f('.r10Crumbs').evaluate(el=>{
    const labels=[...el.children].slice(1),edge=el.getBoundingClientRect().right;
    return labels.filter(n=>n.getBoundingClientRect().right>edge+1||n.scrollWidth>n.clientWidth+1).map(n=>n.textContent);
  });
  assert.deepEqual(cramped,[],'长卷名不挤掉篇名或正文统计');
  assert(await f('#adviser .r13CounselVolume').evaluate(n=>{
    const tools=n.closest('.r10DeskTop').querySelector('.flDeskActions');
    return n.getBoundingClientRect().right<=tools.getBoundingClientRect().left+1;
  }),'卷名不得压住国师控件');
  await f('#bar [data-act=map]').click();
  await f('#atlasTop [data-atlas=back]').click();
  await f('.r10Text').waitFor();
  assert.deepEqual(await starterState(),created);
  await f('#bar [data-act=save]').click();
  await p.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision===1);
  await p.locator('#tm-scroll-editor #sheet[aria-busy=true]').waitFor({state:'hidden'});
  await p.reload({timeout:70000});await f('#bar [data-act=save]').waitFor({timeout:60000});
  assert.deepEqual(await starterState(),created);
  assert.match(await f('.stateOrigin').textContent(),/公元前 221 年/);
  console.log('PASS 底稿预览不换卷、方向键换底稿、全角与公元前年份、地块和开局身份保存重开');
  await second.close();
  console.log('PASS 导入预检取消、同文旧稿不清理、离卷确认保护、案卷库非空模板、长卷名');
}
async function testFolio(browser) {
  const ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',
    viewport:{width:1440,height:900},serviceWorkers:'block'});
  await ctx.route('**/*',routeAsset);
  const p=await ctx.newPage();p.setDefaultTimeout(14000);
  p.on('pageerror',e=>faults.push(e.message));
  const scope=p.locator('#tm-scroll-editor #sheet');
  const q=s=>scope.locator(s), action=(name,where='')=>q(where+' [data-act="'+name+'"]');
  const key=cmd=>p.keyboard.press(cmd);
  const ready=async()=>{
    await p.locator('#tm-scroll-editor #sheet[data-ready=true]').waitFor({timeout:60000});
    await p.evaluate(()=>document.fonts.ready);
  };
  const shot=async name=>{
    if(output)await p.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
  };
  const focused=element=>element.evaluate(e=>e.getRootNode().activeElement===e);
  const result=label=>q('#found .folioFieldResult').filter({has:p.locator('b').filter({hasText:label})});
  const exactField=name=>q('#found .finderRow').filter({has:p.locator('b').filter({hasText:name})});
  const alias=q('#findInput');
  const selectName=async name=>{
    await q('#catalog #search').fill(name);
    const rows=q('#rows button.row').filter({hasText:name});
    await rows.first().click();
    return rows;
  };
  const req=p.locator('#tm-aa-req'), stage=()=>action('stageHandoff','#modal');
  const awaiting=()=>p.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief?.binding);
  const clear=async()=>{
    await p.locator('[data-clear-desk-brief]').click();
    await req.fill('');
  };
  async function noOverlap(w,h,label) {
    await p.setViewportSize({width:w,height:h});
    const problem=await q('#work').evaluate(el=>{
      const bad=[];
      for(const b of el.querySelectorAll('.inkFieldIndex,.inkRecordCounsel,.inkEventActions .evCounsel')){
        const r=b.getBoundingClientRect(),at=el.getRootNode().elementFromPoint(r.x+r.width/2,r.y+r.height/2);
        if(!b.offsetWidth||r.right>el.getBoundingClientRect().right+1||!b.contains(at))bad.push(b.dataset.act);
      }
      return bad;
    });
    assert.deepEqual(problem,[],label+' '+w);
  }
  await p.goto(url,{timeout:70000});await ready();
  assert.match(await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.name),/天启七年/);
  await action('ch:1','#chapters').click();
  await selectName('袁崇焕');
  await p.locator('.tm-aa-ctx-txt').filter({hasText:'袁崇焕'}).waitFor({state:'visible'});
  const yuan=await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.characters.findIndex(x=>x.name==='袁崇焕'));
  assert(yuan>=0);
  await shot('07a-record');
  await noOverlap(1060,650,'人物操作不被挤出');
  await shot('07a-compact');
  await action('findEntry','#work').click();
  assert(await focused(alias));
  const compact=await q('#modal').boundingBox();
  assert(compact.y>=0&&compact.y+compact.height<=651,'窄屏字段抽屉完整留在视口');
  await key('Escape');
  assert(await focused(action('findEntry','#work')),'取消便检回到打开它的按钮');
  await noOverlap(1440,900,'人物操作不被挤出');

  // 同一套检索的全卷检索入口和本条入口均保留；从姓名搜索结果打开的是同一身份。
  await key('Control+k');
  assert(await focused(alias));
  assert.equal(await action('findScope:all','#modal').getAttribute('aria-pressed'),'true');
  await shot('07b-global');
  await alias.fill('袁崇焕');
  const row=q('.finderRow').filter({has:p.locator('b').filter({hasText:/^袁崇焕$/u})});
  await row.first().click();
  assert.equal(await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.selectedEntityIndex),yuan);
  await action('findEntry','#work').click();
  assert.equal(await action('findScope:entry','#modal').getAttribute('aria-pressed'),'true');
  await alias.fill('官职');
  assert(await exactField('职衔（原文）').count());
  await shot('08a-fields');
  await alias.fill('所在地');
  const place=result(/^所在地$/u);
  assert.match(await place.innerText(),/广州府.*已绑定地块/u);
  await alias.fill('五常');
  assert.deepEqual(await q('#found .finderRow b').allTextContents(),['仁','义','礼','智','信']);
  await shot('08a-wuchang');
  await key('ArrowDown');assert(await focused(exactField(/^仁$/u)));
  await key('ArrowUp');assert(await focused(alias));
  await action('findScope:all','#modal').click();
  assert.equal(await alias.inputValue(),'五常');assert(await focused(alias));
  await action('findScope:entry','#modal').click();
  assert.equal(await alias.inputValue(),'五常');assert(await focused(alias));
  await alias.fill('职衔（原文）');
  await alias.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,composed:true})));
  assert(await focused(alias),'正在用输入法时 Enter 不跳出检索');
  await key('Enter');
  const positions=q('[data-path="characters.'+yuan+'.officialTitle"]');
  assert(await focused(positions),'定位后不改选其他人物，直接聚焦可编辑的原字段');
  assert.equal(await q('#catalog #search').inputValue(),'','此处是从全卷定位进入的档案');
  await shot('08b-focused');

  // 整条交办与过去最后点过的职衔无关。
  await action('handoffRecord','#work').click();
  assert.match(await q('#modal').innerText(),/整条当前档案/);
  await stage().click();
  const whole=await awaiting();assert.equal(whole.path,'characters.'+yuan);
  assert.equal(whole.record.path,whole.path);
  await clear();
  await action('findEntry','#work').click();await alias.fill('官职');
  await result('职衔（原文）').locator('button[data-act^=fieldBrief]').first().click();
  assert.match(await q('#modal').innerText(),/只核对这一字段/);
  assert.equal(await q('#modal input[name=handoffMode][value=orchestrate]').count(),0);
  await shot('08c-one-field-confirm');
  await stage().click();
  const one=await awaiting();
  assert.equal(one.path,'characters.'+yuan+'.officialTitle');
  assert.equal(one.record.id,whole.record.id);
  assert.deepEqual(one.allowedDraftRoots,[]);
  assert.match(await req.inputValue(),/袁崇焕.*职衔/);
  assert.equal(await p.evaluate(()=>!!TM_AuthoringAgentUI._ui.running),false);
  await shot('08d-guoshi');
  await clear();
  const unchanged=await p.evaluate(i=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.characters[i].officialTitle,yuan);
  assert.equal(unchanged,await positions.inputValue());
  console.log('PASS 官卷人物档案 1060/1440、全卷与本条双向切换、地图绑定与五常、键鼠定位及两种交办范围');

  await action('ch:7','#chapters').click();
  await noOverlap(1060,650,'事件入口不被挤出');
  await noOverlap(1440,900,'事件入口不被挤出');
  await action('findEntry','#work').click();
  await alias.fill('触发');
  assert(await result(/触发/).count(),'事件专用分栏能找到触发字段');
  await exactField(/^触发条件原文$/u).click();
  assert.equal(await q('#work .tabStrip .tabs button[aria-pressed=true]').innerText(),'触发与结果');
  await shot('09-event');
  await action('findEntry','#work').click();
  await alias.fill('已经触发');
  await key('Enter');
  const hidden=q('#work details.evDetails [data-path$=".triggered"]');
  assert(await hidden.count()&&await focused(hidden));
  assert(await hidden.evaluate(el=>el.closest('details').open));
  console.log('PASS 事件专用分栏与折叠字段定位');
  await ctx.close();

  // 第二个编辑窗口开同名条目。按当前原文 ID 精确定位；保存重开后只改选中的人。
  const small=await browser.newContext({locale:'zh-CN',viewport:{width:1280,height:720},serviceWorkers:'block'});
  await small.route('**/*',routeAsset);
  const page=await small.newPage();page.setDefaultTimeout(14000);
  page.on('pageerror',e=>faults.push(e.message));
  const w=s=>page.locator('#tm-scroll-editor #sheet').locator(s);
  const state=()=>page.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.characters.map(x=>[x.id,x.name,x.officialTitle]));
  await page.goto(url,{timeout:70000});
  await w('#bar [data-act="import:desk"]').waitFor({timeout:60000});
  const file=page.waitForEvent('filechooser');
  await w('#bar [data-act="import:desk"]').click();
  const seed={name:'便检实测卷',id:'folio-index-fixture',characters:[
    {id:'a',name:'陆衡',officialTitle:'司仓',bio:'早年居东。'},
    {id:'b',name:'陆衡',officialTitle:'司录',bio:'另名录。'}],factions:[],gameSettings:{startYear:1093}};
  await (await file).setFiles({name:'便检实测卷.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(seed))});
  await w('#modal [data-act=acceptImport]').click();
  await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.id==='folio-index-fixture');
  await w('#catalog #search').fill('陆衡');
  await w('#rows [data-act="pick:1"]').click();
  await w('#work [data-act=findEntry]').click();
  await w('#findInput').fill('职衔（原文）');
  await w('#found [data-act="fieldFocus:0"]').click();
  const field=w('#work [data-path="characters.1.officialTitle"]');
  assert(await focused(field));
  assert.equal(await w('#catalog #search').inputValue(),'陆衡','局部定位不清除名册过滤');
  await field.fill('改为试录');await page.keyboard.press('Control+s');
  await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision===1);
  await page.locator('#tm-scroll-editor #sheet[aria-busy=true]').waitFor({state:'hidden'});
  const expected=[['a','陆衡','司仓'],['b','陆衡','改为试录']];
  assert.deepEqual(await state(),expected);
  await page.reload({timeout:70000});await w('#bar [data-act=save]').waitFor({timeout:60000});
  assert.deepEqual(await state(),expected);
  console.log('PASS 同名异人不串选，名册搜索保持，只改目标字段并保存重开');
  await small.close();
}
async function testExpandedManuscript(browser) {
  const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1060,height:650},serviceWorkers:'block'});
  await context.route('**/*',routeAsset);
  const page=await context.newPage();page.setDefaultTimeout(12000);
  page.on('pageerror',e=>faults.push(e.message));
  const q=selector=>page.locator('#tm-scroll-editor #sheet').locator(selector);
  const key=cmd=>page.keyboard.press(cmd);
  const shot=async name=>{
    if (output) await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
  };
  const ready=async()=>{
    await q('#bar [data-act="new:desk"]').waitFor({timeout:60000});
    await page.evaluate(()=>document.fonts.ready);
  };
  const action=(act,within='#work')=>q(within+' [data-act="'+act+'"]');
  const modal=q('#modal'), manuscript=()=>q('#work textarea.r10Text');
  const openButton=()=>action('expandManuscript');
  const hasFocus=control=>control.evaluate(el=>el===el.getRootNode().activeElement);
  const selection=control=>control.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]);
  const setRange=(control,v)=>control.evaluate((el,range)=>{el.focus();el.setSelectionRange(...range)},v);
  const content=()=>page.evaluate(()=>{
    const {scenario:s,original:o,undoStack,redoStack}=TM_SCENARIO_EDITOR_RESET_APP.state;
    return [s?.opening,s?.openingText,s?.overview,s?.background,s?.id,o?.opening,o?.openingText,undoStack.length,redoStack.length];
  });
  try {
    await page.goto(url,{timeout:70000});await ready();
    await action('writePage:2','#chapters').click();
    const initial=await content();
    const opening=await manuscript().inputValue();
    assert.equal(opening,initial[0]);assert(opening.length>80);
    const long=opening+'\n\n'+'四方遣使入京。次晨朝会，新任主事呈上数册。'.repeat(180)+'\n草案留待明日核议。';
    await manuscript().fill(long);
    await key('Tab'); // 用普通读写路径提交行内变化，再进入只在本机编辑的展笺。
    const expected=await content();
    assert.equal(expected[0],long);
    assert.deepEqual(expected.slice(1,7),initial.slice(1,7));
    const cursor=[long.length-7,long.length-4,'backward'];
    await setRange(manuscript(),cursor);
    await action('manuscriptCounsel').click();
    await q('#modal [data-act=stageHandoff]').click();
    const request=page.locator('#tm-aa-req');
    await page.waitForFunction(()=>!!TM_AuthoringAgentUI._ui._deskBrief);
    const brief=await request.inputValue();
    assert.match(brief,/只读审阅本篇/);
    assert.equal(await page.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief?.binding.path),'opening');
    const pane=q('#work .r10Writer');
    await setRange(manuscript(),cursor);
    await pane.evaluate(el=>{el.scrollTop=83});
    const previousTop=await pane.evaluate(el=>el.scrollTop);
    await openButton().click();
    const write=q('#writeBody');
    assert(await hasFocus(write));
    assert.equal(await write.inputValue(),long);assert.deepEqual(await selection(write),cursor);
    assert(await write.evaluate(el=>el.scrollTop>0),'长稿末端的选区进入可见行');
    assert.deepEqual(await content(),expected,'展开只读，不改原卷、历史或当前正文');
    await action('writeCompare','#modal').click();
    assert.equal(await q('#writeReference p').textContent(),initial[1]);
    await action('writeOriginal','#modal').click();
    assert.equal(await q('#writeReference p').textContent(),long);
    assert(!(await q('#writeBoth').isChecked()),'不能自动改旧版开场');
    // 在原文前部取景，检查小桌面仍能同时展示写稿、对照与写回按钮。
    await setRange(write,[5,5,'none']);await write.evaluate(el=>{el.scrollTop=0});
    await shot('11-展笺-1060');
    assert(await modal.evaluate(el=>{
      const box=el.getBoundingClientRect(), textarea=el.querySelector('#writeBody').getBoundingClientRect();
      const compare=el.querySelector('#writeReference').getBoundingClientRect(), foot=el.querySelector('#writeFinish').getBoundingClientRect();
      return box.width>900&&box.bottom<=innerHeight&&textarea.height>=260&&compare.width>=260&&
        textarea.left>=compare.right&&foot.bottom<=box.bottom;
    }),'1060×650 的稿纸、对照与写回无需页面横滚');
    await write.fill(long+'\n这段不会写回。');
    await key('Escape');
    assert(await q('#writeLeave').isVisible());assert.deepEqual(await content(),expected);
    await action('writeResume','#modal').click();assert.match(await write.inputValue(),/这段不会写回。$/);
    await key('Escape');await action('writeDiscard','#modal').click();
    assert(!(await modal.evaluate(el=>el.open)));assert(await hasFocus(manuscript()));
    assert.deepEqual(await selection(manuscript()),cursor);
    await page.waitForFunction(y=>document.querySelector('#tm-scroll-editor')?.shadowRoot?.querySelector('#work .r10Writer')?.scrollTop===y,previousTop);
    assert.deepEqual(await content(),expected);
    assert.equal(await request.inputValue(),brief);
    assert.equal(await page.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief?.binding.path),'opening');

    // 从桌面主稿写回时只修改一处；保留另版开场和未发委托，并能从局部选择继续写。
    await openButton().focus();await key('Enter');
    const revised=long+'\n此处保留，待翌日呈奏。';
    await write.fill(revised);await setRange(write,[revised.length-5,revised.length-2,'forward']);
    await key('Control+Enter');assert(!(await modal.evaluate(el=>el.open)));
    assert(await hasFocus(manuscript()));
    assert.deepEqual(await selection(manuscript()),[revised.length-5,revised.length-2,'forward']);
    const edited=await content();
    assert.equal(edited[0],revised);assert.deepEqual(edited.slice(1,7),expected.slice(1,7));
    assert.equal(edited[7],expected[7]+1,'写回只记一笔修订');
    assert.equal(await request.inputValue(),brief,'只允许审阅旧上下文，未发指令文本仍在');
    assert(!(await page.evaluate(()=>!!TM_AuthoringAgentUI._ui.running)));
    await action('undo','#bar').click();assert.equal((await content())[0],long);
    await action('redo','#bar').click();assert.equal((await content())[0],revised);

    // 模拟另一个安全入口先落一笔真实修改：旧展笺必须保住输入，但不能写回旧租约。
    await openButton().click();await write.fill('过期的本机展笺不能覆盖。');
    await page.evaluate(()=>{
      const d=TM.ScrollDocument;
      d.commit(d.prepare('overview',TM_SCENARIO_EDITOR_RESET_APP.state.scenario.overview+' 内部夹具并发一笔。'),'模拟另一路合法改稿');
    });
    await action('writeApply','#modal').click();
    assert.match(await q('#modal .message').textContent(),/原卷已经变化/);
    assert.equal(await write.inputValue(),'过期的本机展笺不能覆盖。');assert.equal((await content())[0],revised);
    await key('Escape');await action('writeDiscard','#modal').click();
    assert.equal(await manuscript().inputValue(),revised);

    // 中文输入法提交不被 Ctrl/Enter 误写回，正常快捷键保存后重开。
    await action('writePage:1','#chapters').click();
    await openButton().click();
    const edit=await content();
    const background=edit[3]+'\n记入同年边地市价。';
    await write.fill(background);
    await write.evaluate(el=>{
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,isComposing:true,bubbles:true,composed:true,cancelable:true}));
    });
    assert(await modal.evaluate(el=>el.open));assert.deepEqual(await content(),edit);
    await key('Control+s');
    await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision===1);
    await page.locator('#tm-scroll-editor #sheet[aria-busy=true]').waitFor({state:'hidden'});
    await page.reload({timeout:70000});await ready();
    const after=await content();assert.equal(after[0],revised);assert.equal(after[1],initial[1]);assert.equal(after[3],background);
    // 已存卷的对照基准会随修订重建；从案卷库重开同一官方底稿才是源卷验收。
    await q('#bar [data-act="switch"]').click();
    await q('#shelfOfficial button').filter({hasText:'天启七年'}).first().click();
    if(await q('#modal.docketReplace [data-act=discard]').isVisible())
      await q('#modal.docketReplace [data-act=discard]').click();
    await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin?.kind==='official' &&
      !TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId);
    await action('writePage:2','#chapters').click();
    assert.deepEqual((await content()).slice(0,5),initial.slice(0,5),'重新开官方底稿得到原文');
    assert.equal(await manuscript().inputValue(),opening);
    console.log('PASS 1060 桌面开场展笺：本篇与旧版对读、长稿选区、取消/继续/丢弃、原卷和未发国师委托保护、事务防竞态、撤销重做、输入法和保存重开');
  } finally {await context.close();}
}
async function testDocketSlip(browser) {
  const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1060,height:650},serviceWorkers:'block'});
  await context.route('**/*',routeAsset);
  const page=await context.newPage();page.setDefaultTimeout(14000);
  page.on('pageerror',e=>faults.push(e.message));
  const q=selector=>page.locator('#tm-scroll-editor #sheet').locator(selector);
  const bind=(act,within)=>q(within+' [data-act="'+act+'"]');
  const ready=()=>bind('new:desk','#bar').waitFor({timeout:60000});
  const officialId='sc-tianqi7-1627', shortcut=q('#chapters .r43OriginAction'), caption=q('#chapters .r43SlipFace small');
  const openFixture=(kind,id)=>page.evaluate(([kind,id])=>{
    const app=TM_SCENARIO_EDITOR_RESET_APP, book=app.buildStarterScenario('imperial');
    book.id=id; book.name='天启七年·九月（传入验收）'; book.opening='';book.openingText='';
    app.openScrollDocument(book,{kind,key:id,label:book.name});
  },[kind,id]);
  const view=()=>page.evaluate(()=>{
    const {scenario:s,documentOrigin:o,currentProjectId}=TM_SCENARIO_EDITOR_RESET_APP.state;
    return {id:s.id,opening:s.opening,old:s.openingText,kind:o.kind,project:currentProjectId};
  });
  const screenshot=async name=>{
    if(output)await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
  };
  try {
    await page.goto(url,{timeout:70000});await ready();
    // 同名不能认作同源；导入的编号也不是「由游戏带入」的凭据。
    for (const [kind,id] of [['runtime','fixture-other'],['import',officialId],['runtime',officialId]]) {
      await openFixture(kind,id);
      await page.waitForFunction(([kind,id])=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin.kind===kind &&
        TM_SCENARIO_EDITOR_RESET_APP.state.scenario.id===id,[kind,id]);
      assert.equal(await shortcut.count(),kind==='runtime'&&id===officialId?1:0);
    }
    await bind('writePage:2','#chapters').click();await page.evaluate(()=>document.fonts.ready);
    assert.match(await caption.textContent(),/游戏传入副本/);
    assert.equal(await shortcut.getAttribute('data-act'),'open:0');
    assert(await caption.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'1060 宽的当前副本来源完整可见');
    const work=q('#work textarea.r10Text');
    const draft='本机修订暂存在游戏副本，不带去官方底稿。';
    await work.fill(draft);
    await bind('manuscriptCounsel','#work').click();
    await bind('stageHandoff','#modal').click();
    await page.waitForFunction(()=>!!TM_AuthoringAgentUI._ui._deskBrief);
    const request=page.locator('#tm-aa-req'), brief=await request.inputValue();
    assert.match(brief,/只读审阅本篇/);
    const snapshot=await view();
    assert.equal(snapshot.opening,draft);
    await shortcut.click();
    const replace=q('#modal.docketReplace');
    await replace.waitFor();
    assert.match(await replace.innerText(),/当前正文尚未确认入库/);
    assert.match(await replace.innerText(),/未发送/);
    await screenshot('12-另开底稿前核对');
    await page.keyboard.press('Escape');
    assert(await shortcut.evaluate(el=>el===el.getRootNode().activeElement),'焦点返回题签快捷入口');
    assert.deepEqual(await view(),snapshot);
    assert.equal(await work.inputValue(),draft);assert.equal(await request.inputValue(),brief);
    assert.equal(await page.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief.binding.path),'opening');
    await bind('save','#bar').click();
    await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.workbenchRoot?.revision===1);
    await page.locator('#tm-scroll-editor #sheet[aria-busy=true]').waitFor({state:'hidden'});
    const saved=await view();assert(saved.project);assert.equal(saved.opening,draft);
    await shortcut.click();
    await q('#modal.docketReplace [data-act=discard]').click();
    await page.waitForFunction(()=>TM_SCENARIO_EDITOR_RESET_APP.state.documentOrigin.kind==='official'&&
      TM_SCENARIO_EDITOR_RESET_APP.state.scenario.opening?.length>100);
    await q('#modal[open]').waitFor({state:'hidden'});
    assert.equal(await shortcut.count(),0);
    assert.match(await caption.textContent(),/官方底稿副本/);
    assert.notEqual((await view()).opening,draft);
    assert.equal(await request.inputValue(),'','未发委托不迁移到另一份文档');
    await bind('switch','#bar').click();
    await q('#shelfList button.shelfRow').first().click();
    await page.waitForFunction(id=>TM_SCENARIO_EDITOR_RESET_APP.state.currentProjectId===id,saved.project);
    await q('#modal[open]').waitFor({state:'hidden'});
    assert.deepEqual(await view(),saved,'回到原存卷仍是此前写好的副本而非官稿');
    assert(await shortcut.isVisible());
    console.log('PASS 案卷题签严格认来源；另开官方底稿可取消，国师未发委托不丢不串；确认后读取全卷，既有存卷未改');
  } finally {await context.close();}
}
async function testDeskBookmark(browser) {
  const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1060,height:650},serviceWorkers:'block'});
  await context.route('**/*',routeAsset);
  const page=await context.newPage();page.setDefaultTimeout(14000);
  page.on('pageerror',e=>faults.push(e.message));
  const q=sel=>page.locator('#tm-scroll-editor #sheet').locator(sel);
  const act=(act,parent='#chapters')=>q(parent+' [data-act="'+act+'"]');
  const edit=()=>q('#work textarea.r10Text'), manuscript=()=>q('#work .r10Writer');
  const find=name=>q('#rows button.row').filter({hasText:name});
  const key=cmd=>page.keyboard.press(cmd);
  const shot=async name=>{
    if(output)await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
  };
  const counts=()=>page.evaluate(()=>{
    const {state}=TM_SCENARIO_EDITOR_RESET_APP;
    return [state.scenario.id,state.scenario.opening,state.undoStack.length,state.redoStack.length,state.currentProjectId];
  });
  const fixture=()=>page.evaluate(()=>{
    const app=TM_SCENARIO_EDITOR_RESET_APP, book=app.buildStarterScenario('blank');
    book.name='本机案签验收';book.id='bookmark-fixture';book.overview='这是一份仅供验收的虚构草稿。';
    book.characters=[{id:'front',name:'可删前条',officialTitle:'司籍'},{id:'same-a',name:'陆衡',officialTitle:'司仓'},
      {id:'same-b',name:'陆衡',officialTitle:'校尉'}];
    book.factions=[];book.events=[{id:'e-stick',name:'试签事件',description:'夜读簿籍。'}];
    book.playerInfo={};
    app.openScrollDocument(book,{kind:'new',label:book.name});
  });
  const recordKey=async()=> (await q('#work #pathLabel').getAttribute('data-source'))?.match(/^characters\.\d+/)?.[0];
  async function removeCurrent(){
    await act('recordMenu','#work').first().click();
    await act('remove','#modal').click();
    await act('removeConfirm','#modal').click();
    await q('#modal[open]').waitFor({state:'hidden'});
  }
  try {
    await page.goto(url,{timeout:70000});
    await act('new:desk','#bar').waitFor({timeout:60000});
    await page.evaluate(()=>document.fonts.ready);
    await act('writePage:2').click();
    const original=await edit().inputValue(), long=original+'\n\n'+'次晨开仓核粮，书吏循旧簿一一指陈。'.repeat(270);
    await edit().fill(long);
    await act('manuscriptCounsel','#work').click();await act('stageHandoff','#modal').click();
    await page.waitForFunction(()=>!!TM_AuthoringAgentUI._ui._deskBrief);
    const req=page.locator('#tm-aa-req'), brief=await req.inputValue();
    await manuscript().evaluate(el=>{el.scrollTop=430});
    const y=await manuscript().evaluate(el=>el.scrollTop);
    assert(y>=400);
    const saved=await counts();assert.equal(saved[1],long);
    await act('bookmarkHere').focus();await key('Enter');
    assert.equal(await act('bookmarkBack').getAttribute('aria-label'),'回到案签：开场叙事');
    assert.equal(await act('writePage:2').locator('.r44RibbonMark').count(),1);
    assert.deepEqual(await counts(),saved,'夹签不改剧本、不创建修订');
    assert.equal(await req.inputValue(),brief);
    await act('ch:1').click();
    await find('袁崇焕').first().click();
    assert.equal(await req.inputValue(),brief);
    await shot('13-查档仍有回签入口');
    await act('bookmarkBack').click();
    await page.waitForFunction(y=>document.querySelector('#tm-scroll-editor')?.shadowRoot?.querySelector('#work .r10Writer')?.scrollTop===y,y);
    assert.equal(await edit().getAttribute('data-path'),'opening');assert.equal(await edit().inputValue(),long);
    assert.equal(await req.inputValue(),brief);assert.deepEqual(await counts(),saved);
    assert.equal(await page.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief?.binding.path),'opening');
    assert(!(await page.evaluate(()=>!!TM_AuthoringAgentUI._ui.running)));
    await act('bookmarkMenu').click();
    assert.match(await q('#modal h3').textContent(),/开场叙事/);
    await shot('14-案签管理');
    await key('Escape');

    // 同名档案从不按姓名猜。真删前一条会挪动序号，回签仍找同一稳定编号。
    await fixture();await act('bookmarkHere').waitFor();
    assert.equal(await act('bookmarkBack').count(),0,'换卷不能带走前卷的案签');
    await act('ch:1').click();await find('陆衡').last().click();
    assert.equal(await recordKey(),'characters.2');
    await act('bookmarkHere').click();
    await find('可删前条').click();await removeCurrent();
    await act('bookmarkBack').click();
    assert.equal(await recordKey(),'characters.1');
    await page.evaluate(()=>{ if(TM_SCENARIO_EDITOR_RESET_APP.state.scenario.characters[1].id!=='same-b')throw Error('错绑同名人'); });
    await removeCurrent();
    assert.equal(await recordKey(),'characters.0');
    await act('bookmarkBack').click();
    assert.equal(await recordKey(),'characters.0');
    assert.match(await q('#toast').textContent(),/未跳转/);
    await act('undo','#bar').click();await act('bookmarkBack').click();
    assert.equal(await recordKey(),'characters.1');
    await act('ch:7').click();await find('试签事件').click();
    await act('bookmarkMenu').click();await act('bookmarkHere','#modal').click();
    assert.match(await act('bookmarkBack').getAttribute('aria-label'),/试签事件/);
    await act('writePage:0').click();await act('bookmarkBack').click();
    assert.match(await q('#work .st-history .sbMast h2').textContent(),/试签事件/);
    await act('bookmarkMenu').click();await act('bookmarkClear','#modal').click();
    assert.equal(await act('bookmarkBack').count(),0);
    assert(await act('bookmarkHere').evaluate(el=>el===el.getRootNode().activeElement));
    console.log('PASS 本卷案签：跨篇查档后复位、未发国师不丢、编号移位不跳同名、删除不误定位、撤销恢复、改夹事件和清除');
  } finally {await context.close();}
}
async function testRosterStepper(browser) {
  const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1060,height:650},serviceWorkers:'block'});
  await context.route('**/*',routeAsset);
  const page=await context.newPage();page.setDefaultTimeout(14000);
  page.on('pageerror',e=>faults.push(e.message));
  const q=selector=>page.locator('#tm-scroll-editor #sheet').locator(selector);
  const command=(act,where='#work')=>q(where+' [data-act="'+act+'"]');
  const key=cmd=>page.keyboard.press(cmd);
  const search=q('#catalog #search');
  const step=dir=>command('rosterStep:'+dir);
  const focused=loc=>loc.evaluate(el=>el.getRootNode().activeElement===el);
  const fieldAt=label=>q('#work input[data-path="'+label+'"]');
  const row=index=>command('pick:'+index,'#rows');
  const read=()=>page.evaluate(()=>{
    const s=TM_SCENARIO_EDITOR_RESET_APP.state;
    return {index:s.selectedEntityIndex, module:s.selectedModuleId, project:s.currentProjectId, dirty:s.dirty,
      undo:s.undoStack.length,people:s.scenario.characters.map(p=>[p.id,p.name,p.zi])};
  });
  const shot=async name=>{
    if(output)await page.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
  };
  try {
    await page.goto(url,{timeout:70000});await command('new:desk','#bar').waitFor({timeout:60000});
    await page.evaluate(()=>{
      const app=TM_SCENARIO_EDITOR_RESET_APP, book=app.buildStarterScenario('blank');
      book.name='只供名册验收的本机稿';
      book.overview='在名册替第三支商队核对登记。';
      book.characters=[{id:'r45-p1',name:'陆衡',zi:'先一'},{id:'r45-p2',name:'闻川',zi:'仲二'},
        {id:'r45-p3',name:'陆衡',zi:'叔三'}];
      book.factions=[{id:'f1',name:'北地联社',capital:'北地'},{id:'f2',name:'田庄'},
        {id:'f3',name:'南地联社',capital:'南地'}];
      book.officeTree=[{id:'d1',name:'东府文署',desc:'理公牍',positions:[{id:'s1',name:'校书',rank:'九品'}]},
        {id:'d2',name:'外局',desc:'不属东府',positions:[]},
        {id:'d3',name:'东府武署',desc:'理军簿',positions:[{id:'s3',name:'典簿',rank:'八品'}]}];
      app.openScrollDocument(book,{kind:'new',label:book.name});
    });
    await command('manuscriptCounsel').click();
    await command('stageHandoff','#modal').click();
    await page.waitForFunction(()=>!!TM_AuthoringAgentUI._ui._deskBrief);
    const request=page.locator('#tm-aa-req'), brief=await request.inputValue();
    assert.match(brief,/只读审阅本篇/);
    await command('ch:1','#chapters').click();await row(1).click();
    await search.fill('陆衡');
    const base=await read();
    assert.equal(base.index,1);
    assert.equal(await q('#rows .row').count(),2);
    assert.match(await q('#work .r45StepCount').getAttribute('title'),/当前档案不在筛选结果/);
    await search.press('Enter');
    assert(await focused(row(0)),'多结果只把焦点送到名册，不自动打开同名首条');
    assert.deepEqual(await read(),base,'不同名册结果之间无自动导航、改动或保存');
    assert.equal(await request.inputValue(),brief);
    await step(1).click();assert.equal((await read()).index,0);
    assert.equal(await step(-1).isDisabled(),true);

    await command('studyEdit').press('Enter');
    const invalid=fieldAt('characters.0.name');
    await invalid.fill('');
    await step(1).click();
    await page.waitForFunction(()=>document.querySelector('#tm-scroll-editor').shadowRoot.querySelector('#work input[data-path="characters.0.name"]')?.getAttribute('aria-invalid')==='true');
    assert.deepEqual(await read(),{...base,index:0},'上一个格的无效输入阻止换人和保存');
    await invalid.press('Escape');assert.equal(await invalid.inputValue(),'陆衡');

    const title=fieldAt('characters.0.zi');
    await title.fill('季安');
    await step(1).click();
    const moved=await read();
    assert.equal(moved.index,2);assert.equal(moved.undo,base.undo+1);
    assert.equal(moved.project,null,'没有擅自入库');
    assert.deepEqual(moved.people,[['r45-p1','陆衡','季安'],['r45-p2','闻川','仲二'],['r45-p3','陆衡','叔三']]);
    assert(await focused(fieldAt('characters.2.zi')),'只把焦点移至对应字段，不把上一条的表字复制下来');
    assert.equal(await search.inputValue(),'陆衡');
    assert(await step(1).isDisabled());assert(!(await step(-1).isDisabled()));
    assert.equal(await request.inputValue(),brief);
    await shot('15-同名筛选与翻档');

    await search.fill('r45-p1');
    await search.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{
      key:'Enter',isComposing:true,bubbles:true,composed:true,cancelable:true
    })));
    assert.deepEqual(await read(),moved,'中文输入法提交不自动跳档');
    await search.press('Enter');assert.equal((await read()).index,0);
    await search.fill('没有此人');
    assert(await step(-1).isDisabled());assert(await step(1).isDisabled());
    assert.match(await q('#work .r45StepCount').getAttribute('title'),/没有匹配/);

    await command('ch:2','#chapters').click();
    await search.fill('联社');
    assert.equal(await q('#rows .row').count(),2);
    await step(1).click();assert.equal((await read()).index,2);
    assert.match(await q('#work #pathLabel').getAttribute('data-source'),/^factions\.2/);
    await command('ch:3','#chapters').click();
    await search.fill('东府');
    assert.equal(await q('#rows .row').count(),2);
    await command('tab:1','#work .tabs').click();
    const leaf=await page.locator('#tm-scroll-editor #sheet').getAttribute('data-leaf');
    assert.equal(leaf,'1');
    await step(1).click();
    assert.equal((await read()).index,2);
    assert.equal(await page.locator('#tm-scroll-editor #sheet').getAttribute('data-leaf'),leaf);
    assert.match(await q('#work #pathLabel').getAttribute('data-source'),/^officeTree\.2/);
    assert.equal(await request.inputValue(),brief);
    assert.equal(await page.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief?.binding.path),'overview');
    assert(!(await page.evaluate(()=>!!TM_AuthoringAgentUI._ui.running)));
    assert.equal((await read()).project,null);
    console.log('PASS 人物、势力、官署按筛选翻档，保留分栏/同类输入焦点；同名、输入法、无效输入和国师未发委托都受保护');
  } finally {await context.close();}
}
async function exerciseExportRepair(page,{baseline=false,shot=async()=>{},realTitle=false}={}) {
  const q=sel=>page.locator('#tm-scroll-editor #sheet').locator(sel);
  const act=(action,where='#modal')=>q(where+' [data-act="'+action+'"]');
  if(!realTitle)await page.evaluate(()=>{
    const app=TM_SCENARIO_EDITOR_RESET_APP, book=app.buildStarterScenario('blank');
    book.id='dry-export-repair';book.name='只供导出验收的本机稿';
    book.globalRules='核对粮簿。';book.variables=[];
    app.openScrollDocument(book,{kind:'new',label:book.name});
  });
  const text=page.locator('#tm-aa-req');
  const overview=q('#work textarea.r10Text');
  const edited='本卷修改尚未入库，修复期间保留这段。';
  await overview.fill(edited);
  await act('manuscriptCounsel','#work').click();
  await act('stageHandoff').click();
  await page.waitForFunction(()=>!!TM_AuthoringAgentUI._ui._deskBrief);
  const brief=await text.inputValue();assert.match(brief,/只读审阅本篇/);
  const snapshot=()=>page.evaluate(()=>{
    const {state}=TM_SCENARIO_EDITOR_RESET_APP;
    return {rules:state.scenario.globalRules,vars:state.scenario.variables,id:state.scenario.id,name:state.scenario.name,
      overview:state.scenario.overview,project:state.currentProjectId,undo:state.undoStack.length};
  });
  // 通过本机测试夹具带入已有旧卷坏结构；正常按钮不生产这类坏数据。
  await page.evaluate(()=>{
    const {state}=TM_SCENARIO_EDITOR_RESET_APP;
    // 等同既有损坏稿的历史快照：可撤销回原状，有效原档独立保存。
    state.scenario={...state.scenario,globalRules:781,variables:false};
    state.historyCheckpoint={...state.historyCheckpoint,globalRules:781,variables:false};
  });
  const bad=await snapshot();assert.equal(bad.overview,edited);
  await act('export','#bar').click();
  const version=q('#exportVersion'), download=act('download'), rules=act('exportFormat:globalRules'), vars=act('exportFormat:variables');
  await version.selectOption('original');
  const report=q('.r22ExportBlocked');assert.match(await report.innerText(),/全局规则/);
  assert.match(await report.innerText(),/推演变量/);assert(await download.isDisabled());
  await report.scrollIntoViewIfNeeded();await shot('01-导出遇到两栏格式问题');
  if (baseline) {
    assert.equal(await report.locator('button').count(),0);
    await act('checkFromExport').click();
    await q('#modal.r18Check .r22FormatSection').waitFor();
    await q('#modal.r18Check .r22FormatRow').filter({hasText:'全局规则'}).click();
    await q('#modal.r22FormatFix').waitFor();
    assert.deepEqual(await snapshot(),bad);
    return;
  }
  await rules.click();assert.match(await q('#modal.r22FormatFix h3').textContent(),/全局规则/);
  await page.keyboard.press('Escape');
  assert(await rules.evaluate(el=>el.getRootNode().activeElement===el),'取消应回到原问题');
  assert.equal(await version.inputValue(),'original');
  assert.deepEqual(await snapshot(),bad);assert.equal(await text.inputValue(),brief);
  await rules.click();
  const known=act('formatUseKnown');
  if(await known.count())await known.click();
  else {
    await q('#formatInput').fill('核对粮簿，不改其他栏目。');
    await act('formatUseManual').click();
  }
  await q('#modal.r22FormatProof').waitFor();
  await shot('02-原有逐栏预览与确认');
  assert.deepEqual(await snapshot(),bad,'预览不写入');
  await act('formatApply').click();
  await q('#modal.r18Export').waitFor();
  const fixed=await snapshot();assert.notEqual(fixed.rules,781);assert.deepEqual({...fixed,rules:781,undo:bad.undo},bad);
  assert.equal(fixed.undo,bad.undo+1);assert.equal(await version.inputValue(),'original');
  assert(await download.isDisabled());assert.equal(await rules.count(),0);assert(await vars.isVisible());
  assert.match(await q('.r22ExportReceipt').innerText(),/已修正「全局规则」/);
  await vars.click();
  await act('formatReturn').click();assert.equal(await version.inputValue(),'original');
  assert.deepEqual(await snapshot(),fixed);
  await vars.click();
  if(await known.count())await known.click();
  else {
    await q('#formatInput').fill('[]');
    await act('formatUseManual').click();
  }
  await act('formatApply').click();
  assert.equal(await report.count(),0);
  assert.equal(await version.inputValue(),'original');
  assert.equal(await text.inputValue(),brief);
  assert.equal(await page.evaluate(()=>TM_AuthoringAgentUI._ui._deskBrief.binding.path),'overview');
  assert.equal(await overview.inputValue(),edited);
  const exported=await snapshot();
  assert.equal(exported.project,bad.project);
  assert.equal(exported.undo,bad.undo+2);
  const permitted=q('#modal :is([data-act=download],[data-act=prepareExport])');assert(await permitted.isEnabled());
  if(!realTitle){
    const [file]=await Promise.all([page.waitForEvent('download'),permitted.click()]);
    const json=JSON.parse(fs.readFileSync(await file.path(),'utf8'));
    assert.equal(json.id,bad.id);
    assert.equal(json.overview,edited);
    assert.deepEqual(json.globalRules,exported.rules);assert.deepEqual(json.variables,exported.vars);
    assert(!JSON.stringify(json).includes(brief));
  }
  await shot('03-修完自动回到同一导出用途');
  await page.keyboard.press('Escape');await act('undo','#bar').click();
  assert.equal((await snapshot()).vars,false);
  assert.equal(await text.inputValue(),brief);
}
async function testExportRepair(browser) {
  const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1060,height:650},serviceWorkers:'block'});
  await context.route('**/*',routeAsset);
  const page=await context.newPage();page.setDefaultTimeout(14000);
  page.on('pageerror',e=>faults.push(e.message));
  try {
    await page.goto(url,{timeout:70000});
    await page.locator('#tm-scroll-editor #sheet[data-ready=true]').waitFor({timeout:60000});
    const shot=async name=>{if(output)await page.screenshot({path:path.join(output,'export-'+name+'.png'),animations:'disabled'});};
    await exerciseExportRepair(page,{shot});
    console.log('PASS 导出直达逐栏修复；取消不改、预览不改、每次只改一栏、原编号下载、未发送国师不入文件，修复可撤销');
  }finally{await context.close();}
}

async function exerciseRelationLeaf(page,{baseline=false,shot=async()=>{}}={}) {
  const q=sel=>page.locator('#tm-scroll-editor #sheet').locator(sel);
  const act=(action,where='#modal')=>q(where+' [data-act="'+action+'"]');
  const key=cmd=>page.keyboard.press(cmd);
  const book='仅供关系空页验收';
  await act('new:desk','#bar').click();
  await q('#starter').selectOption('blank');
  await q('#newName').fill(book);
  await act('create').click();
  await page.waitForFunction(name=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.name===name,book);
  await q('#modal[open]').waitFor({state:'hidden'});
  const overview='这是正在写的本地剧本，不会送出。';
  await q('#work textarea.r10Text').fill(overview);
  await act('manuscriptCounsel','#work').click();
  await act('stageHandoff').click();
  await page.waitForFunction(()=>!!TM_AuthoringAgentUI._ui._deskBrief);
  const request=page.locator('#tm-aa-req'), brief=await request.inputValue();
  assert.match(brief,/只读审阅本篇/);
  const state=()=>page.evaluate(()=>{
    const {state}=TM_SCENARIO_EDITOR_RESET_APP, s=state.scenario;
    return {id:s.id,project:state.currentProjectId,overview:s.overview,undo:state.undoStack.length,
      people:(s.characters||[]).map(p=>[p.id,p.name]),sides:(s.factions||[]).map(p=>[p.id,p.name]),
      relations:s.relations||[],treaties:s.factionRelations||[]};
  });
  const sub=async(chapter,key)=>{
    await act('ch:'+chapter,'#chapters').click();
    const bucket=q('#catalog #bucket');
    const index=await bucket.locator('option').evaluateAll((list,text)=>list.find(n=>n.textContent.includes(text))?.value,key);
    assert(index!=null,'应有关系分册');
    const quick=act('subbook:'+index,'#catalog');
    if(await quick.isVisible())await quick.click();
    else await bucket.selectOption(index);
    await page.locator('#tm-scroll-editor #sheet').evaluate((el,expected)=>{if(el.dataset.genre!==expected)throw Error('关系分册未打开 '+el.dataset.genre);},chapter===1?'relations':'factionRelations');
  };
  const add=async name=>{
    await q('#itemName').fill(name);await act('createItem').click();
    await q('#modal[open]').waitFor({state:'hidden'});
  };
  const before=await state();assert.equal(before.overview,overview);assert.equal(before.project,null);
  if(baseline){
    await act('ch:1','#chapters').click();
    await act('add','#work').click();await add('案卷测试甲');
    await sub(1,'关系');
    const blank=q('#work .blankInner');
    assert.match(await blank.textContent(),/先把双方录入/);
    assert(await act('register:1','#work').isVisible());assert.equal(await act('relationSeed','#work').count(),0);
    await shot('01-已有一人但旧页仍要求先录入双方');
    return;
  }
  await sub(1,'关系');
  const bookLeaf=q('#work .relationLeaf'), stage=act('relationSeed','#work');
  assert.match(await bookLeaf.textContent(),/已录 0位人物.*还缺 2位/);
  await stage.click();await q('#itemName').fill('取消项不可入卷');
  await key('Escape');assert(await stage.evaluate(el=>el.getRootNode().activeElement===el));
  assert.deepEqual(await state(),before);
  await stage.click();assert.match(await q('#modal .enrollOrigin').textContent(),/不会自动建立关系/);
  await add('案卷测试甲');
  assert.match(await bookLeaf.textContent(),/已录 1位人物.*还缺 1位/);
  assert(await q('#catalog .listHeading h2').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&getComputedStyle(el).whiteSpace==='nowrap'),'窄空页册名不折行或截字');
  await shot('01-已录一人只需补另一方');
  const first=await state();assert.equal(first.people.length,1);assert.equal(first.relations.length,0);
  assert.equal(first.undo,before.undo+1);assert.equal(await request.inputValue(),brief);
  await stage.click();await shot('02-原有补录表单');
  await add('案卷测试乙');
  assert.match(await bookLeaf.textContent(),/可以登记第一条关系.*已录 2位人物/);
  assert.equal((await state()).relations.length,0,'不能自动建立关系');
  await shot('03-可登记但尚未创建关系');
  await act('add','#work').click();
  for(const [end,name] of [['from','案卷测试甲'],['to','案卷测试乙']]){
    await act('endpoint:'+end).click();
    await q('#modal button[data-act^="linkPick:"]').filter({hasText:name}).click();
    await act('linkApply').click();
  }
  await q('#relationKind').fill('同窗');
  await act('addRelation').click();
  const people=await state();
  assert.equal(people.relations.length,1);assert.match(JSON.stringify(people.relations[0]),/同窗/);
  await sub(2,'关系');
  assert.match(await bookLeaf.textContent(),/已录 0方势力.*还缺 2方/);
  await stage.click();await add('案卷试验甲方');
  assert.match(await bookLeaf.textContent(),/还缺 1方/);
  await stage.click();await add('案卷试验乙方');
  assert.match(await bookLeaf.textContent(),/已录 2方势力.*可登记/);
  await act('add','#work').click();await key('Escape');
  assert.deepEqual((await state()).treaties,[]);
  assert.equal((await state()).project,null);assert.equal((await state()).overview,overview);
  assert.equal(await request.inputValue(),brief);
}
async function testRelationLeaf(browser){
  const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1060,height:650},serviceWorkers:'block'});
  await context.route('**/*',routeAsset);
  const page=await context.newPage();page.setDefaultTimeout(14000);
  page.on('pageerror',e=>faults.push(e.message));
  try{
    await page.goto(url,{timeout:70000});
    await page.locator('#tm-scroll-editor #sheet[data-ready=true]').waitFor({timeout:60000});
    const shot=async name=>{if(output)await page.screenshot({path:path.join(output,'relation-'+name+'.png'),animations:'disabled'});};
    await exerciseRelationLeaf(page,{shot});
    console.log('PASS 人物/势力关系空页补录与回位，取消不写，补齐不连关系，确认后可按原方式建关系；未发国师不丢');
  }finally{await context.close();}
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.TM_WORKSHOP_CHROMIUM});
  try{
    await test(browser);
    await testFolio(browser);
    await testExpandedManuscript(browser);
    await testDocketSlip(browser);
    await testDeskBookmark(browser);
    await testRosterStepper(browser);
    await testExportRepair(browser);
    await testRelationLeaf(browser);
    assert.deepEqual(faults,[]);
    console.log('PASS 无脚本错误、无模型请求。已有未跟踪的字体路径：', [...oldFonts]);
  }finally{await browser.close();}
})().catch(err=>{console.error(err);console.error(faults);process.exitCode=1;});
