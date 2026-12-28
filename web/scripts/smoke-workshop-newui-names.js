#!/usr/bin/env node
// 新界面剧本工坊 · 点名与办事（web/ui/workshop/model/names.js、agent/calling.js、agent/named.js）：席是真的，国师核心是真的，模型照本子念。
//   认名字：全名长的在先；去了括注的、「甲·乙」的半截也认，别人的全名在先；图上一块与它的区划是一处；一类里同名太多的单说不认。
//   笺上：认得的名下画线；「@」挑一个，同名的括上是哪一处；挑过的，稿子前头添了删了也还是它；组着字不翻单子，信箱不算。
//   话交到模型手里：各在哪一处照这一轮的草稿写，插话、差事单里写到的也算。
//   办事：「/」挑一样，后面的字归它；国师忙着，能办的照办、不能办的说清缘由。
//   记事里：国师说到的名字按下去，主案翻到那一条，稿子前头添过人也不错；还没落笔的说还没落笔。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-names] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const copy = (v) => JSON.parse(J(v));

const BOOK = {
  id: 'names-smoke', name: '两朝', startYear: 1127, playerInfo: { factionName: '南朝' },
  factions: [{ id: 'nan', name: '南朝' }, { id: 'bei', name: '北庭' }, { id: 'zhen', name: '北·魏博镇' }],
  characters: [{ id: 'c1', name: '赵甲', title: '左相', faction: '南朝' }, { id: 'c2', name: '钱乙', faction: '南朝' }, { id: 'c3', name: '孙承', faction: '南朝' }, { id: 'c4', name: '孙承宗', faction: '北庭' }],
  events: [{ id: 'e1', name: '白河之战(1126)' }],
  officeTree: ['吏部', '户部', '礼部', '兵部', '刑部'].map((name) => ({ name, positions: [{ name: '左侍郎' }] })),
  military: { initialTroops: [{ name: '魏博镇·牙军', faction: '北庭' }, { name: '魏博镇', faction: '北庭' }] },
  map: { regions: [{ id: 'r1', name: '东太平府', ownerId: 'nan', circuitName: '江东' }, { id: 'r2', name: '西太平府', ownerId: 'nan', circuitName: '广西' }] },
  adminHierarchy: { player: { name: '南朝', divisions: [
    { name: '江东', level: 'province', children: [{ name: '太平府', level: 'prefecture', mapRegionId: 'r1' }] },
    { name: '广西', level: 'province', children: [{ name: '太平府', level: 'prefecture', mapRegionId: 'r2' }] }] } }
};

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-names-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js', 'ui/workshop/model/names.js']);
    const { nameBook, calledNote, pickOf, suggest } = await load('ui/workshop/model/names.js');

    // ———— 认名字 ————
    const book = nameBook(BOOK), hits = (text, picks) => book.find(text, picks).map((f) => f.text + '@' + f.at), paths = (text, picks) => book.find(text, picks).flatMap((f) => f.places.map((p) => p.rows.map((r) => r.segs.join('.')).join('＝')));
    check(J(hits('孙承宗与孙承，赵甲')) === J(['孙承宗@0', '孙承@4', '赵甲@7']), '名字套着名字的，取长的：' + J(hits('孙承宗与孙承，赵甲')));
    check(J(paths('白河之战')) === J(['events.0']) && J(paths('魏博镇')) === J(['military.initialTroops.1']) && J(paths('牙军')) === J(['military.initialTroops.0']),
      '去了括注的认；「北·魏博镇」的半截让给全名就叫这个的；半截没人占的认：' + J(paths('魏博镇')));
    check(!hits('看看人物与规则').length && !hits('左侍郎').length, '章名、字段名不算点名；五部都有的「左侍郎」单说不认');
    const two = book.find('太平府')[0];
    check(two.places.length === 2 && J(paths('太平府')) === J(['map.regions.0＝adminHierarchy.player.divisions.0.children.0', 'map.regions.1＝adminHierarchy.player.divisions.1.children.0']),
      '太平府两处，图上那一块与它的区划（名字不同）并作一处：' + J(paths('太平府')));
    check(J(two.places.map((p) => book.apart(p))) === J(['江东', '广西']), '两处凭哪一路分：' + J(two.places.map((p) => book.apart(p))));
    const told = calledNote(book.find('赵甲去太平府，赵甲'));
    check(told.split('赵甲').length === 2 && told.includes('characters.0') && told.includes('有 2 处') && told.includes('id r1') && told.includes('先问'), '交代：一个名字一行，同名的两处都列、叫他先问：' + told);
    check(calledNote(book.find('天下太平')) === '', '没点到谁，一个字也不多说');
    const li = suggest(book, '左侍郎')[0], hubu = li.places.find((p) => p.sub.includes('户部')), pick = pickOf(BOOK, hubu, book.apart(hubu));
    check(li.places.length === 5 && J(paths('左侍郎（户部）', [pick])) === J(['officeTree.1.positions.0', 'officeTree.1']), '五处「左侍郎」从单子里挑出户部那一处（括着的户部自己也是一处）：' + J(paths('左侍郎（户部）', [pick])));
    const moved = copy(BOOK);
    moved.officeTree.unshift({ name: '枢密院', positions: [] });
    check(J(nameBook(moved).find('左侍郎', [pick])[0].places[0].rows[0].segs) === J(['officeTree', 2, 'positions', 0]), '前头添了一个衙门，挑过的还是户部那一处');
    const west = suggest(book, '太平')[0].places[1], both = [pickOf(BOOK, two.places[0], '江东'), pickOf(BOOK, west, '广西')];
    check(J(book.find('太平府（广西）、太平府（江东）', both).filter((f) => f.text === '太平府').map((f) => f.places[0].rows[0].id)) === J(['r2', 'r1']), '两处都挑过，括着的是哪一处就是哪一处');
    const fresh = suggest(book, '', { recent: ['characters.3', 'factions.1'] });
    check(J(fresh.map((g) => g.kind + '：' + g.places.map((p) => p.text).join('、'))) === J(['近来：孙承宗、北庭', '人物：赵甲、钱乙、孙承', '势力：南朝、北·魏博镇']), '还没写字：近来看过的在前，再是人物、势力，不重出：' + J(fresh.map((g) => g.kind + '：' + g.places.map((p) => p.text).join('、'))));

    // ———— 笺上 ————
    const model = installFakeModel(), went = [];
    const { dock, doc, st, settled } = await seatDock(load, model, copy(BOOK), { navigate: (to) => went.push(to) });
    const letter = dock.el.find((e) => e.has('ag-in')), layer = dock.el.find((e) => e.has('ag-zhu')), pop = dock.el.find((e) => e.has('ag-pop'));
    const type = (text, init) => { for (const ch of text) { const at = letter.selectionStart, v = letter.value; letter.value = v.slice(0, at) + ch + v.slice(letter.selectionEnd); letter.setSelectionRange(at + 1); letter.fire('input', init); } };
    const wipe = () => { letter.value = ''; letter.fire('input'); };
    const press = (key, init) => letter.fire('keydown', Object.assign({ key }, init));
    const lined = () => all(layer, (e) => e.tagName === 'U').map((e) => e.textContent), rows = () => (pop.hidden ? null : all(pop, (e) => e.has('ws-pick-row')).map((e) => e.textContent)), on = () => all(pop, (e) => e.has('on')).map((e) => e.children[0].textContent).join();
    const status = () => dock.el.find((e) => e.has('ag-status')).textContent;
    type('请孙承宗去太平府');
    check(J(lined()) === J(['孙承宗', '太平府']) && pop.hidden, '写到的两个名字下画了线，单子没翻开');
    wipe();
    type('把@');
    check(rows() && on() === '赵甲', '打「@」单子翻开，指着头一行：' + J(rows()));
    type('太', { isComposing: true });
    check(rows().length > 2, '组着字，单子不跟着变');
    letter.fire('compositionend');
    check(J(rows().map((t) => t.slice(0, 3))) === J(['太平府', '太平府']), '字落定了，单子只剩两处太平府：' + J(rows()));
    press('Enter', { isComposing: true });
    check(!pop.hidden && !st.run, '组字时的回车不算');
    press('ArrowDown');
    press('Enter');
    check(letter.value === '把太平府（广西）' && pop.hidden && !st.run, '往下一行、回车：写上「太平府（广西）」，没有当成呈上：' + letter.value);
    type('改名，@没这人');
    check(all(pop, (e) => e.has('ws-pick-none')).length === 1 && !pop.hidden, '寻不着的，说这一卷里没有');
    press('Escape');
    type('某');
    check(pop.hidden, 'Esc 罢了，接着写不再翻开');
    wipe();
    type('写给 a@b');
    check(pop.hidden, '信箱里的「@」不算');

    // ———— 交到模型手里 ————
    wipe();
    type('把@太平');
    press('ArrowDown');
    press('Enter');
    type('改名太和府，请孙承宗去');
    doc.insert(['characters'], 0, { id: 'c0', name: '周先', faction: '南朝' });   // 呈上之前稿子前头添了一人
    press('Enter');
    await until(() => model.asked.length > 0, '话交到模型手里');
    await settled();
    const sent = model.asked[0];
    check(sent.includes('· 太平府：地方 舆图 map.regions.1（id r2）、adminHierarchy.player.divisions.1.children.0') && sent.includes('· 孙承宗：人物 characters.4') && !sent.includes('有 2 处'),
      '国师收到：挑的是广西那一处；孙承宗照添过人以后的序号：' + (/【话里点到的】.{0,360}/.exec(sent) || [''])[0]);
    const slip = all(st.log, (e) => e.has('ag-u')).pop();
    check(J(all(slip, (e) => e.has('ag-ming')).map((e) => e.textContent)) === J(['太平府', '广西', '孙承宗']) && slip.textContent.includes('把太平府（广西）改名太和府，请孙承宗去') && !slip.textContent.includes('characters'), '席上你的话照原样，名下有线，不露那一段交代：' + slip.textContent);
    check(letter.value === '' && !lined().length, '呈上了，笺空着');

    // ———— 国师的话里的名字 ————
    model.play([[{ say: '先看赵甲与新来的吴己。' }, { name: 'applyPush', input: { path: 'characters', value: { id: 'c9', name: '吴己', faction: '南朝', wuchangOverride: { 仁: 50 } }, reason: '添人' } }], [{ name: 'finish', input: { status: 'completed', summary: '添了吴己，与 `赵甲` 同朝；钱乙没动。' } }]]);
    const n = model.asked.length;
    dock.say('添一位吴己', { send: true });
    await until(() => model.asked.length > n, '第二句交到模型手里');
    await settled();
    const turn = all(st.log, (e) => e.has('ag-t')).pop(), names = () => all(turn, (e) => e.has('ag-ming')).map((e) => e.textContent);
    check(st.folio && names().includes('吴己') && names().includes('钱乙'), '国师的话里，旧人、折子上刚添的人名下都有线：' + J(names()));
    check(!all(turn, (e) => e.tagName === 'CODE').some((e) => e.children.length), '代码里的字不画线');
    const hit = (name) => { const u = all(turn, (e) => e.has('ag-ming') && e.textContent === name).pop(); u.fire('click'); };
    went.length = 0;
    hit('吴己');
    check(!went.length && status().includes('落了笔'), '按还没落笔的人：不翻页，说清落了笔才翻得到：' + status());
    doc.insert(['characters'], 0, { id: 'cx', name: '郑元', faction: '南朝' });
    hit('钱乙');
    check(J(went.pop().sel) === J([['characters'], 3]), '说完话稿子前头又添了人，按「钱乙」还是翻到他');

    // ———— 办事 ————
    wipe();
    type('/');
    check(rows().some((t) => t.startsWith('审阅')) && rows().some((t) => t.startsWith('放行')), '打头一个「/」，列出席上会办的：' + J(rows().map((t) => t.slice(0, 3))));
    type('sh');
    check(on() === '审阅', '写拼音也寻得到：' + on());
    press('Tab');
    check(letter.value === '/审阅 ' && pop.hidden, 'Tab 写上名字，等后面的话：' + J(letter.value));
    type('只看赵甲');
    const m = model.asked.length;
    model.play([[{ name: 'submitReview', input: { summary: '赵甲太强', findings: [] } }]]);
    press('Enter');
    await until(() => model.asked.length > m, '审阅交到模型手里');
    await settled();
    check(model.asked[m].includes('只看赵甲') && !model.asked[m].includes('/审阅') && model.asked[m].includes('· 赵甲：人物 characters.2') && all(st.log, (e) => e.has('ag-u')).pop().textContent.includes('审阅：只看赵甲'), '写在后面的字作审阅的侧重，点到的人也交代了');
    type('先查钱乙');
    all(dock.el, (e) => e.tagName === 'BUTTON' && e.textContent === '/办事')[0].click();
    check(letter.value === '/先查钱乙' && rows().length > 6, '笺上已有字时按「办事」：在打头替他添一个「/」，单子列全');
    type('问');
    press('Enter');
    await until(() => model.asked.length > m + 1, '问交到模型手里');
    await settled();
    check(all(st.log, (e) => e.has('ag-u')).pop().textContent.includes('问：先查钱乙'), '挑定「问」，已有的字就是要问的');
    wipe();
    type('/问');
    press('Enter');
    check(letter.value === '/问 ' && !st.run, '「问」还没写要问什么，写全名字等着：' + J(letter.value));
    press('Enter');
    check(letter.value === '/问 ' && !st.run && status().includes('写上要问的'), '再回车也不空问');
    wipe();
    type('/问策 理顺边防');
    model.play([[{ name: 'proposePlan', input: { steps: ['一'], summary: '先查' } }]]);
    press('Enter');
    await until(() => st.pendingPlan, '计划拟好');
    await settled();
    check(st.mode === 'plan' && all(st.log, (e) => e.has('ag-u')).pop().textContent.includes('理顺边防'), '「/问策 …」换到问策，后面的话照办');

    // ———— 照技能办 ————
    st.mode = 'review';
    wipe();
    type('/人物');
    check(on() === '人物塑造章法' && rows()[0].includes('丰满既有人物'), '技能也在单子上，写明什么时候用得着：' + J(rows()));
    press('Enter');
    check(letter.value === '/人物塑造章法 ' && !st.run, '还没写要办什么，等着');
    press('Enter');
    check(!st.run && status().includes('写上要办什么'), '空着不办');
    type('给赵甲补小传');
    const k = model.asked.length;
    model.play([]);
    press('Enter');
    await until(() => model.asked.length > k, '照技能办');
    await settled();
    check(model.asked[k].includes('照技能「人物塑造章法」办：给赵甲补小传') && model.asked[k].includes('· 赵甲：人物 characters.'), '连同后面的话交过去，点到的人也交代了');

    // ———— 国师忙着的时候 ————
    let go;
    const real = globalThis.fetch, gate = new Promise((ok) => { go = ok; });
    globalThis.fetch = async (...a) => { await gate; return real(...a); };
    dock.say('理一理赵甲', { send: true });
    await until(() => st.run, '一轮开工');
    type('/');
    check(on() === '问策', '忙着的时候翻开单子，指着的是眼下办得了的头一样：' + on());
    wipe();
    type('/讲');
    press('Enter');
    check(letter.value === '/讲' && !pop.hidden && !on(), '单子上只剩办不了的「讲解」：回车不办，也不当话送出去');
    wipe();
    type('/审阅');
    press('Escape');
    press('Enter');
    check(st.run && letter.value === '/审阅' && status().includes('国师正忙着'), '忙着的时候不能审阅，说清缘由，字还留着：' + status());
    wipe();
    type('也看看孙承宗');
    press('Enter');
    check(letter.value === '', '忙着时写的是插话');
    go();
    await settled();
    check(model.asked.some((x) => x.includes('也看看孙承宗') && x.includes('· 孙承宗：人物 characters.5')), '插的话里点到的人也交代了是哪一处');
    globalThis.fetch = real;
    await tick(20);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-names] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
