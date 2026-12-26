#!/usr/bin/env node
// 新界面剧本工坊 · 画案（web/ui/workshop/agent/pictures.js）：国师画图、看图、照着改、摆给你挑、放到该放的地方。
// 国师席、内核、画师那一层都是真的；对话的模型照本子念，生图的那一家是替身。
//   没接生图模型：就地问一声，接上就接着画，说不画就一张也不画；要画的多了先问，准画几张就几张，至多三张一齐画；
//   画好的写进草稿、落笔才进稿子；画几张给你挑的不写稿，点哪张用哪张、撤得回，用了哪张国师知道；再画一张不惊动国师；
//   照着改：指得出图几、哪一格，前一件刚画的也行，指空了不花钱；看图：那几张真送到模型眼前，读不了图的说清楚；
//   你附的图编上号，能照原样放进稿子；没画成的说得出缘由；停得下来；交到模型手里的、摆在席上的，都没有那一长串编码。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, installDarkroom, pictureFile, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick, spoken, outline, unlike } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-easel] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const plain = (src) => Buffer.from(String(src).split(',')[1] || '', 'base64').toString();
const own = (word, kind = 'webp') => 'data:image/' + kind + ';base64,' + Buffer.from('600x800 ' + word.repeat(700)).toString('base64');
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, more) => Object.assign({ id, name, title: '尚书', faction: '朝廷', alive: true, age: 40, portrait: '', bio: name + '，江左人，少孤贫，读书不辍；某年登第，累官至尚书，在部三载，百废具举。', wuchangOverride: WC }, more);
const NAMES = '甲乙丙丁戊己庚辛'.split('');
const BOOK = () => ({
  id: 'sc-smoke-easel', name: '试画卷', dynasty: '某朝', era: '某年', startYear: 1000, overview: '某年春，天下初定。',
  characters: NAMES.map((n, i) => person('c' + i, n, i ? {} : { portrait: own('甲的旧像') })), factions: [{ id: 'f1', name: '朝廷', leader: '甲' }]
});
const face = (i) => 'characters.' + i + '.portrait';
const draw = (at, more = {}) => ({ name: 'generateImage', input: Object.assign({ prompt: '一位尚书，绯袍乌纱，半身正面' }, at == null ? {} : { path: typeof at === 'number' ? face(at) : at }, more) });
const see = (...pictures) => ({ name: 'viewImage', input: { pictures, note: '看过了，画法合适。' } });
const DONE = [{ name: 'finish', input: { status: 'completed', summary: '画好了。' } }], PART = [{ name: 'finish', input: { status: 'partial', summary: '只画了一部分。' } }];

(async () => {
  installFakeDom();
  installFakeIdb();
  const model = installFakeModel();
  // 生图的那一家：每一张都不一样；at 是收到的每一回，busy 是同时画着的几张
  const at = [], chat = globalThis.fetch;
  let seq = 0, busy = 0, most = 0, slow = 0, lag = [], house = null, sent = null;
  const good = () => [200, { data: [{ b64_json: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from(' 1024x1536 第' + (++seq) + '张 ' + '画'.repeat(300))]).toString('base64') }] }];
  globalThis.fetch = async (url, init = {}) => {
    if (!String(url).startsWith('https://draw.test/')) { sent = JSON.parse(init.body); return chat(url, init); }
    const form = init.body instanceof FormData ? init.body : null, req = { door: new URL(url).pathname, prompt: form ? form.get('prompt') : JSON.parse(init.body).prompt, pics: form ? form.getAll('image').concat(form.getAll('image[]')).length : 0 };
    at.push(req);
    most = Math.max(most, ++busy);
    try {
      const late = lag.length ? lag.shift() : slow;
      if (late) await new Promise((ok, no) => { const t = setTimeout(ok, late); init.signal?.addEventListener('abort', () => { clearTimeout(t); no(init.signal.reason); }); });
      const [status, said] = (house || good)(req);
      return { ok: status < 400, status, headers: { get: () => null }, text: async () => J(said) };
    } finally { busy--; }
  };
  const { drawn, shelf } = installDarkroom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-easel-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const told = [], { dock, doc, st, say, settled } = await seatDock(load, model, BOOK(), { notice: (text) => told.push(text) });
    const script = (...rounds) => { model.play(rounds); };
    const log = () => st.log, turn = () => all(st.log, (e) => e.has('ag-t')).pop(), card = () => all(turn(), (e) => e.has('hua') && e.has('ag-card')).pop();
    const row = (t = turn()) => t.find((e) => e.has('ag-an')).children[0], figs = (box = row()) => box.children, words = (f) => f.find((e) => e.tagName === 'FIGCAPTION').textContent;
    const imgs = (el) => all(el, (e) => e.tagName === 'IMG').map((e) => e.getAttribute('src')), live = (i) => doc.get(['characters', i, 'portrait']), kept = (i) => st.draft.characters[i].portrait;
    const begin = async (text, what) => { const n = model.asked.length; dock.say(text, { send: true }); await until(() => model.asked.length > n, '话交到模型手里'); await until(what, text); };
    const heard = (n = 1) => model.asked[model.asked.length - n];   // 倒数第几回交到模型手里的话
    const quiet = () => { const bad = []; (function walk(el) { for (const c of el.childNodes) { if (!c.tagName) { if (/base64|5YiY|55S7/.test(c.textContent)) bad.push(c.textContent.slice(0, 80)); } else walk(c); } })(dock.el); return bad; };
    // 交给模型的话里，编码只许在图里，不许混在字里
    const leak = (body) => body.messages.some((m) => [].concat(typeof m.content === 'string' ? [m.content] : (m.content || []).map((p) => p.text || ''), (m.tool_calls || []).map((c) => c.function.arguments)).some((s) => /base64,/.test(s)));
    const shown = (body) => body.messages.flatMap((m) => (Array.isArray(m.content) ? m.content.filter((p) => p.type === 'image_url').map((p) => p.image_url.url) : []));
    const big = () => document.body.children.find((e) => e.has('ws-juan'));
    const shut = () => big()?.remove();

    // ———— 还没接生图模型 ————
    script([draw(1), draw(2)], PART);
    await begin('画两位', () => card());
    const sample = /characters 范例(.*?)factions 范例/s.exec(heard());
    check(sample && sample[1].includes('甲，江左人') && !leak(sent), '给国师看的范例里不带图：人物的小传没被编码挤掉');
    check(turn().find((e) => e.has('ag-pend')).textContent.includes('画 人物「乙」') && turn().textContent.includes('一位尚书，绯袍乌纱'), '正画着谁、怎么画，摆得出来');
    check(card().textContent.includes('还没接生图模型') && all(turn(), (e) => e.has('hua') && e.has('ag-card')).length === 1 && !at.length, '没接：就地问一声，两张只问一回');
    button(card(), '这回不画').click();
    await settled();
    check(!at.length && card().has('settled') && card().textContent.includes('这回不画') && !card().find((e) => e.tagName === 'INPUT'), '说不画：一张也没画，那张卡收成一行');
    check(heard().includes('玩家这回不接生图模型') && !turn().find((e) => e.has('ag-an')) && !turn().textContent.includes('没写成'), '国师听到了缘由；不算它没写成');

    script([draw(1)], DONE);
    await begin('还是画吧', () => card());
    const [url, key, name] = all(card(), (e) => e.tagName === 'INPUT');
    Object.assign(url, { value: 'https://draw.test/v1' });
    Object.assign(key, { value: 'sk-draw' });
    Object.assign(name, { value: 'gpt-image-x' });
    button(card(), '接上').click();
    await settled();
    check(at.length === 1 && card().textContent.includes('接上了 gpt-image-x') && !card().find((e) => e.tagName === 'INPUT'), '接上就接着画');
    check(kept(1).startsWith('data:image/webp') && !live(1) && st.work.entries.length === 1, '画好的写进草稿，稿子没动');
    const fold = turn().find((e) => e.has('ag-tu-fold')), folio = turn().find((e) => e.has('ag-folio'));
    check(fold.textContent.includes('画了 1 张') && row().hidden && J(imgs(fold)) === J([kept(1)]) && words(figs(fold.children[1])[0]) === '图1乙' && imgs(folio).includes(kept(1)), '折子上摆着的，席上折成一行');
    check(heard().includes('图1') && !leak(sent) && !quiet().length, '交给国师的是图几，不是那串编码：' + quiet());
    check(turn().find((e) => e.has('ag-steps')).textContent.includes('画 人物「乙」 · 立绘'), '步子里写着画了谁');
    button(folio, '落笔').click();
    await until(() => !st.folio, '落笔');
    check(live(1).startsWith('data:image/webp'), '落了笔才进稿子');

    // ———— 要画的多了 ————
    slow = 15;
    most = 0;
    let n = at.length;
    script(NAMES.slice(1, 7).map((_x, i) => draw(i + 1)), PART);
    await begin('给六位画像', () => card());
    check(card().textContent.includes('画 6 张') && card().textContent.includes('乙、丙、丁、戊、己、庚') && card().textContent.includes('gpt-image-x') && at.length === n, '六张：先问一声，说清是谁、用哪个');
    button(card(), '先画 4 张').click();
    await settled();
    check(at.length === n + 4 && most === 3, '准画四张就四张，至多三张一齐画：' + most);
    check(all(turn(), (e) => e.has('hua') && e.has('ag-card')).length === 1 && heard().includes('只画到这里') && kept(4) && !kept(5) && !kept(6), '余下的不再问，国师知道哪几位没画');
    check(turn().find((e) => e.has('ag-tu-fold')).textContent.includes('画了 4 张'), '四张折成一行');
    button(turn(), '放弃').click();
    n = at.length;
    script(NAMES.slice(1, 6).map((_x, i) => draw(i + 1)), [draw(6), draw(7)], DONE);
    await begin('都画了吧', () => card());
    button(card(), '都画').click();
    await settled();
    check(at.length === n + 7 && all(turn(), (e) => e.has('hua') && e.has('ag-card')).length === 1 && kept(7), '说了都画，这一轮再添也不问');
    button(turn(), '放弃').click();
    st.mode = 'auto';
    n = at.length;
    script(NAMES.slice(1, 7).map((_x, i) => draw(i + 1)), DONE);
    await say('放行着画六张');
    await until(() => !st.folio, '放行落笔');
    check(at.length === n + 6 && !card() && live(6) && !st.folio, '放行：六张不问，画完落了笔');
    check(!turn().find((e) => e.has('ag-tu-fold')) && figs().length === 6 && !row().hidden, '没有折子要看的，图就挂着');
    st.mode = 'ask';
    slow = 0;

    // ———— 画几张给你挑 ————
    n = at.length;
    const was = live(2), edits = doc.editCount();
    lag = [60, 5, 30];
    script([draw(2, { count: 3 })], DONE);
    await say('画三张我挑');
    check(at.length === n + 3 && !st.folio && live(2) === was && figs().length === 3, '三张都摆着，没写稿子，也没有折子');
    const ids = figs().map((f) => Number(/图(\d+)/.exec(words(f))[1]));
    check(J(ids) === J([...ids].sort((a, b) => a - b)) && figs().every((f) => words(f).endsWith('丙用这张')), '先画好的挂前头，照号排着，各有「用这张」：' + J(figs().map(words)));
    check(turn().textContent.includes('点一下就放进稿子') && !turn().textContent.includes('稿子不用动') && heard().includes('摆给玩家挑'), '说清楚怎么用；国师也知道是摆给你挑的');
    const src = (i) => imgs(figs()[i])[0];
    button(figs()[1], '用这张').click();
    check(live(2) === src(1) && doc.editCount() === edits + 1 && told[told.length - 1].startsWith('图' + ids[1] + '放进了人物「丙」'), '点哪张用哪张，是你自己的一笔');
    check(words(figs()[1]).endsWith('用上了') && words(figs()[0]).endsWith('用这张'), '用上的那张写明了');
    doc.undo();
    check(live(2) === was && words(figs()[1]).endsWith('用这张'), '撤得回，那一张又变回可挑的');
    script(DONE);
    await say('接着说');
    check(!heard().includes('放进了人物「丙」'), '挑了又撤回的，不告诉国师');
    const pick = all(st.log, (e) => e.has('ag-an')).filter((e) => e.children[0].children.length === 3).pop().children[0];
    button(figs(pick)[2], '用这张').click();
    script([{ name: 'submitExplanation', input: { summary: '讲过了。', points: [] } }]);
    const before = model.asked.length;
    dock.explain('');
    await until(() => model.asked.length > before, '讲解');
    await settled();
    check(turn().textContent.includes('讲过了') && !heard().includes('放进了人物「丙」'), '讲解只管讲，用了哪张留到下一句说');
    script(DONE);
    await say('再说一句');
    check(heard().includes('把图' + ids[2] + '放进了人物「丙」'), '挑中的那张，国师下一句就知道；中间插一段讲解也不丢');
    script(DONE);
    await say('又说一句');
    check(sent.messages.filter((m) => J(m.content).includes('把图' + ids[2] + '放进了')).length === 1, '只说一回');

    // 并着看大的，再画一张
    figs(pick)[0].find((e) => e.tagName === 'BUTTON').click();
    let sheets = all(big(), (e) => e.tagName === 'FIGURE');
    check(sheets.length === 3 && big().textContent.includes('丙') && J(sheets.map((f) => !!button(f, '用这张'))) === J([true, true, false]) && sheets[2].textContent.includes('用上了'), '给同一位画的几张并着看，底下各有各的钮');
    const talk = model.asked.length;
    n = at.length;
    button(big(), '再画一张').click();
    await until(() => figs(pick).length === 4 && figs(pick).every((f) => imgs(f).length), '又一张');
    check(at.length === n + 1 && model.asked.length === talk && at[n].prompt === at[n - 1].prompt, '照原来的画法再画一张，不惊动国师');
    shut();

    // ———— 没说给谁的 ————
    script([draw(null)], DONE);
    await say('画一位老臣');
    check(!st.folio && words(figs()[0]).includes('给谁用'), '没说放哪儿的，等你点给谁');
    button(figs()[0], '给谁用').click();
    const list = turn().find((e) => e.has('ws-pick')), rows = all(list, (e) => e.has('ws-pick-row'));
    check(rows.length === NAMES.length, '列出这一卷的人物：' + rows.length);
    rows[7].click();
    check(live(7) === src(0) && words(figs()[0]).endsWith('辛用上了'), '点了谁就放到谁名下，图下写上名字');

    // ———— 照着改 ————
    const lastBase = (k = 0) => drawn.filter((d) => d.some((x) => x[0] === 'image/jpeg')).map((d) => d[0][3]).slice(-1 - k)[0];
    n = at.length;
    script([draw(3, { from: [face(0)] })], DONE);
    await say('照甲的像画丁');
    check(at.length === n + 1 && at[n].door.endsWith('/images/edits') && at[n].pics === 1 && lastBase() === live(0), '照着某一格改：那一格眼下的图送过去了');
    check(turn().find((e) => e.has('ag-steps')).textContent.includes('照人物「甲」'), '步子里写着照谁的改');
    script([draw(3, { from: ['图' + ids[0]] })], DONE);
    await say('照先前那张改');
    check(lastBase() === src0(ids[0]), '指着图几改');
    button(turn(), '放弃').click();
    n = at.length;
    script([draw(4, { from: ['图99'] })], [draw(4, { from: ['characters.5.name'] })], PART);
    await say('照没有的改');
    check(at.length === n && heard(2).includes('照着改的「图99」没有图') && heard().includes('照着改的「characters.5.name」没有图'), '指空了的一张也不画，国师知道是哪个');
    const old = live(4);
    script([draw(4), draw(5, { from: [face(4)] })], DONE);
    await say('先画戊，再照戊画己');
    check(at.length === n + 2 && lastBase() === kept(4) && kept(4) !== old, '照着同一回里刚画的那张改，不是照旧的');
    button(turn(), '放弃').click();

    // ———— 看图 ————
    shelf.set('https://pic.test/a.png', async () => ({ ok: true, blob: async () => pictureFile(2000, 3000) }));
    shelf.set('https://pic.test/none.png', async () => ({ ok: false, status: 404 }));
    doc.set(['characters', 5, 'portrait'], 'https://pic.test/a.png', '己');
    doc.set(['characters', 6, 'portrait'], 'https://pic.test/none.png', '庚');
    script([see('图' + ids[0], face(5), face(6), '图97')], DONE);
    await say('看看这几张');
    check(shown(sent).length === 2 && shown(sent).every((u) => u.startsWith('data:image/jpeg')) && plain(shown(sent)[1]).includes('683x1024'), '取得到的两张送到模型眼前，缩到看得清就好：' + shown(sent).map((u) => plain(u).slice(0, 24)));
    const back = JSON.parse([...sent.messages].reverse().find((m) => m.role === 'tool').content);
    check(/依次是 图\d+（丙）、图\d+（己））/.test(heard()) && back.unseen.length === 1 && back.unseen[0].includes('404') && J(back.missing) === J(['图97']) && !leak(sent), '哪张是谁说得清，取不到的、没有的也说了');
    check(figs().length === 3 && turn().textContent.includes('画法合适') && !st.folio && turn().textContent.includes('稿子不用动'), '也摆给你看，写着国师看出什么');
    check(turn().find((e) => e.has('ag-steps')).textContent.includes('看图：图' + ids[0] + '、人物「己」'), '步子里写着看了哪几张');
    script([see('图98')], DONE);
    await say('看没有的');
    check(heard().includes('没有图可看') && !turn().find((e) => e.has('ag-an')), '指空了的不摆空架子');
    script([see(face(5))], [{ fail: 400, message: 'This model does not support image input' }], DONE, [see(face(5))], DONE);
    await say('换个不认图的模型');
    script([see(face(1))], DONE);
    await say('再看一张');
    check(heard().includes('你的模型读不了图') && !shown(sent).length && figs().length === 1, '模型读不了图：照样摆给你看，它知道自己没看见');

    // ———— 你附的图 ————
    const { createPictures } = await load('ui/workshop/agent/pictures.js');
    check(createPictures().book.list.length === 0, '图册是一段话一本');
    localStorage.setItem('tm_api', J({ url: 'http://model.test/v1', key: 'k', model: 'eyes' }));
    const input = dock.el.find((e) => e.tagName === 'INPUT' && e.getAttribute('type') === 'file');
    input.files = [Object.assign(pictureFile(3000, 2000), { name: '山水.png' })];
    input.fire('change');
    await until(() => st.att.images.length && !st.att.images[0].loading, '附图洗好');
    const mine = st.pics.book.list.length + 1;
    script([{ name: 'copyField', input: { from: '图' + mine, to: face(4), reason: '你附的' } }], DONE);
    await say('把附的图给戊');
    check(plain(shown({ messages: JSON.parse(heard(2)) }).pop()).includes('1536x1024'), '附的图缩过再送给模型');
    check(heard(2).includes('【附图】依次是 图' + mine + '「山水」') && all(st.log, (e) => e.has('ag-u')).pop().textContent.includes('图' + mine), '附的图编了号，笺上也写着');
    check(plain(kept(4)).includes('image/webp 768x512') && st.work.entries.length === 1, '放进稿子的是缩好的那一份');
    check(turn().find((e) => e.has('ag-steps')).textContent.includes('把图' + mine + '放到 人物「戊」'), '步子里写着放到了哪儿');
    button(turn(), '放弃').click();

    // ———— 没画成 ————
    house = (q) => (q.prompt.includes('犯忌') ? [400, { error: { message: 'Rejected by our safety system.' } }] : good());
    script([draw(4, { prompt: '犯忌的画面' }), draw(5)], PART);
    await say('画两张，一张犯忌');
    const part = turn().find((e) => e.has('ag-an'));
    check(part.textContent.includes('戊没画成') && part.textContent.includes('不合它的规矩') && heard().includes('没画成') && kept(5).startsWith('data:'), '不肯画的说清缘由，另一张照画');
    check(!all(part, (e) => e.tagName === 'FIGURE').some((f) => f.textContent.includes('戊')), '空着的那一幅收掉');
    button(turn(), '放弃').click();
    house = () => [200, { data: [{ url: 'https://cdn.test/x.png' }] }];
    shelf.set('https://cdn.test/x.png', async () => { throw new TypeError('Failed to fetch'); });
    script([draw(4)], PART);
    await say('画好了却取不回来');
    const link = turn().find((e) => e.tagName === 'A');
    check(link && link.getAttribute('href') === 'https://cdn.test/x.png', '画好了取不回来的，给一条去看的路');
    house = null;

    // ———— 折子上正等着的那一处，你另挑了一张 ————
    script([draw(4)], DONE);
    await say('给戊画一张');
    const first = turn();
    first.find((e) => e.has('ag-tu-fold')).find((e) => e.tagName === 'BUTTON').click();
    check(big().textContent.includes('在折子上') && !button(big(), '用这张'), '还在折子上的，等你落笔：这里不另摆「用这张」');
    button(big(), '再画一张').click();
    await until(() => first.find((e) => e.has('ag-tu-fold')).textContent.includes('画了 2 张') && button(first, '用这张'), '又一张，紧挨着原来那张');
    shut();
    button(first, '用这张').click();
    check(!st.folio && live(4) === imgs(first.find((e) => e.has('ag-tu-fold')))[1] && first.textContent.includes('换用了图'), '折子上只有这一处：换用了另一张，折子就收起');
    script([draw(4), { name: 'applyEdit', input: { path: 'characters.4.age', value: 51, reason: '试' } }], DONE);
    await say('再画一张，顺带改年纪');
    const second = turn();
    second.find((e) => e.has('ag-tu-fold')).find((e) => e.tagName === 'BUTTON').click();
    button(big(), '再画一张').click();
    await until(() => button(second, '用这张'), '又一张');
    shut();
    button(second, '用这张').click();
    const chosen = live(4);
    check(st.folio && second.find((e) => e.has('stick')).textContent.includes('落笔 1 处'), '还有别处要落的：只舍掉这一处');
    button(second, '落笔').click();
    await until(() => !st.folio, '落笔');
    check(live(4) === chosen && doc.get(['characters', 4, 'age']) === 51, '落了笔，你挑的那张还在');

    // 人还只在折子上
    script([{ name: 'applyPush', input: { path: 'characters', value: person('c9', '壬'), reason: '添' } }, draw('characters.壬.portrait', { count: 2 })], DONE);
    await say('添一位，画两张我挑');
    button(figs()[0], '用这张').click();
    check(told[told.length - 1].includes('还在折子上') && doc.scenario.characters.length === NAMES.length, '人还没进稿子：说明白，不乱写');
    button(turn(), '落笔').click();
    await until(() => !st.folio, '落笔');
    button(figs(all(st.log, (e) => e.has('ag-an')).pop().children[0])[0], '用这张').click();
    check(live(8).startsWith('data:image/webp'), '落了笔，再点就放进去');

    // ———— 停 ————
    slow = 4000;
    n = at.length;
    script([1, 2, 3, 5].map((i) => draw(i)), DONE);
    await begin('画四张，中途停', () => at.length === n + 3);
    dock.el.find((e) => e.has('stop')).click();
    await settled();
    await tick(30);
    check(at.length === n + 3 && busy === 0, '停了：画着的断开，候着的不再画');
    check(!turn().textContent.includes('没画成') && !turn().find((e) => e.has('ag-an')).children[0].children.length, '你叫停的不算没画成，空轴收掉');
    slow = 0;
    if (st.folio) button(turn(), '放弃').click();
    script([draw(1)], DONE);
    await say('停过以后再画');
    check(at.length === n + 4 && kept(1).startsWith('data:'), '停过以后照样能画');

    // ———— 旧话：挂过的图照记着的再挂一遍 ————
    {
      if (st.folio) button(turn(), '放弃').click();   // 等人取舍的那份折子另有去处，这里只看定了的
      await until(() => st.rows.every((r) => (r.res || []).every((x) => x.k !== 'landed' || x.id)), '落了的几笔都上了账');
      const looks = () => spoken(st.log).map((e) => outline(e)), backs = () => all(st.log, (e) => e.has('ag-back') && !e.hidden).length, had = backs(), before = looks(), rows = JSON.parse(J(st.rows)), pics = st.pics;
      const hung = (list) => list.flatMap((r) => (r.res || []).filter((x) => x.k === 'tus'));
      check(hung(rows).length > 8 && !J(hung(rows)).includes('base64'), '记着的只有图几，没有那一长串编码');
      button(dock.el, '新话').click();
      await until(() => !st.rows.length, '新话');
      st.pics = pics;
      dock.recall(rows);
      spoken(st.log);
      await until(() => backs() === had, '账读回来了');
      await tick(20);
      looks().forEach((a, i) => { const no = unlike(before[i], a); check(!no, '第 ' + (i + 1) + ' 样重挂得不一样，' + no); });
      const three = all(st.log, (e) => e.has('ag-an')).filter((e) => e.children[0].children.length === 3).pop().children[0];
      n = at.length;
      figs(three)[0].find((e) => e.has('ws-tu')).click();
      button(big(), '再画一张').click();
      await until(() => at.length > n && figs(three).length === 4 && !three.find((e) => e.has('wet')), '旧话里再画一张');
      check(hung(st.rows).some((x) => x.leaves.length === 4), '旧话里还能再画一张，挂上去也记着');
    }

    // ———— 新话 ————
    check(!quiet().length, '席上没有一处摆着编码：' + quiet());
    button(dock.el, '新话').click();
    await until(() => !st.conversation && !st.folio, '新话');
    script([draw(2)], DONE);
    await say('新起一段');
    check(heard().includes('图1') && words(figs(turn().find((e) => e.has('ag-tu-fold')).children[1])[0]).startsWith('图1'), '另起一段话，图从头编号');
    script([{ name: 'getFields', input: { paths: [face(0), 'characters.0.name'] } }], DONE);
    await say('查一查甲');
    check(/〔图\d+·webp·约\d+ KB〕/.test(heard()) && !leak(sent), '国师查到的也是图几');

    function src0(id) { return st.pics.book.list[id - 1]; }
    void log;
    console.log('[smoke-workshop-newui-easel] PASS ' + passed + ' checks');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
