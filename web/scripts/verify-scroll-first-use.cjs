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
const url = origin + '/web/preview/scenario-editor-reset-preview.html?tmWorkshop=scroll';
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
  await key('Escape');
  assert(await focused(bar('new:desk')),'取消新建返回发起按钮');
  await bar('new:desk').press('Enter');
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
  await f('#starter').selectOption('imperial');
  await f('#modal [data-act=create]').click();
  await f('#modal.docketReplace .actions [data-act=close]').click();
  assert.equal(await f('#newName').inputValue(),'新朝');
  await p.keyboard.press('Escape');
  assert.equal(await f('.r10Text').inputValue(),'旧卷新增未保存的独立内容');
  await f('#bar [data-act=switch]').click();
  await f('#modal [data-act=new]').click();
  const longTitle='新朝纪事'.repeat(24);
  await f('#newName').fill(longTitle);
  await f('#starter').selectOption('imperial');
  await f('#modal [data-act=create]').click();
  await f('#modal.docketReplace [data-act=discard]').click();
  await p.waitForFunction(title=>TM_SCENARIO_EDITOR_RESET_APP.state.scenario.name===title,longTitle);
  const template=await p.evaluate(()=>TM_SCENARIO_EDITOR_RESET_APP.buildStarterScenario('imperial'));
  assert.equal(await f('.r10Text').inputValue(),template.overview);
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
  await second.close();
  console.log('PASS 导入预检取消、同文旧稿不清理、离卷确认保护、案卷库非空模板、长卷名');
}
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.TM_WORKSHOP_CHROMIUM});
  try{
    await test(browser);
    assert.deepEqual(faults,[]);
    console.log('PASS 无脚本错误、无模型请求。已有未跟踪的字体路径：', [...oldFonts]);
  }finally{await browser.close();}
})().catch(err=>{console.error(err);console.error(faults);process.exitCode=1;});
