// 从启幕走进一局：各走查工具都从这里进，启幕、选卷改了样子只改这一处。
//   const { ready, enter, hush } = require('./start.cjs');
//   await ready(p, 'http://127.0.0.1:8794/index.html?ui=new');   开页，等到启幕
//   await enter(p, 2);  或  await enter(p, '晚唐');              第几卷（1 天启 2 绍宋 3 晚唐）或卷名里的字；走到主画面
//   await hush(p);                                              把开局弹出来的卷一一收了
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function ready(p, url, settle = 2000) {
  if (url) await p.goto(url, { timeout: 180000 });
  await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 240000 });
  await wait(settle);
}

// at：走到「pick」（选卷，那一卷已展开）、「opening」（开场白，接在那一卷的画后头，已展到位）时叫一声，拍照用
async function enter(p, which, { timeout = 300000, settle = 6000, at = async () => {} } = {}) {
  const click = (sel) => p.evaluate((s) => document.querySelector(s)?.click(), sel);
  await click('.board button.primary');
  await p.waitForSelector('.jz.on .jz-juan.kai');
  const name = await p.evaluate((w) => {
    const all = [...document.querySelectorAll('.jz-gun')], roll = all[Number(w) - 1] || all.find((x) => x.ariaLabel.includes(w));
    if (roll && !roll.closest('.kai')) roll.click();
    return roll?.ariaLabel;
  }, String(which));
  if (!name) throw new Error(`案上没有这一卷：${which}`);
  await wait(1500);
  await at('pick');
  await click('.aj-zi');                                      // 入卷
  await p.waitForSelector('.jz[data-step="open"]', { timeout: 120000 });
  await wait(4500);
  await at('opening');
  await click('.aj-zi');                                      // 臨朝、视事……字随身份，钮还是那一个
  await p.waitForFunction(() => document.querySelector('.scr-desk.on:is(:not(.home-map), .inmap:not(.lai))') && !document.querySelector('.cj.on'), null, { timeout });      // 案面撤了；舆图为家的，俯身落定、诸件也到齐了
  await wait(settle);
}

// 开局卷来得有早有晚：连着 rounds 回都没有卷才算收干净（卷没收，底下的窗一个也开不了，量出来全是假绿）；最多点四十轮，页面崩了也不在这里干等
async function hush(p, rounds = 10, beat = 1000) {
  for (let quiet = 0, n = 0; quiet < rounds && n < 40; n++) {
    const some = await p.evaluate(() => { const v = document.querySelector('.q-juan-veil'); [...document.querySelectorAll('.q-juan-veil footer .q-yapai')].pop()?.click(); return !!v; });
    quiet = some ? 0 : quiet + 1;
    await wait(some ? 1200 : beat);
  }
}

module.exports = { ready, enter, hush };
