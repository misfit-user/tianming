#!/usr/bin/env node
// 新界面剧本工坊 · 缘由与出处（web/ui/workshop/model/why.js；折子、稿上、改动账上的「按」一行在 agent/items.js）：真的国师内核、真的国师席、真的案头资料，照本子念的模型。
//   记：每写一笔，他说的为什么记在写到的那几处上；其间增删过别的条目也跟着走，退回去了照退回去的算；
//   挂：折子上逐处写明，新添的整条说清是里头的哪一项；只说「照你的要求」「补充履历」的不写；
//   出处：书名、卷名、章名，繁简、汉字数阿拉伯数都认；碰巧同字的、别的书、不在案头的不认；
//   相合：写进稿子的字句，书上有的一处处找出来；
//   席上：几处同一个缘由只写一遍，挨着的注「下同」；点了出处翻到书上那几句；旧话翻出来、落了笔，都还在；舆图的几笔、会审的单子也写着。
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-why] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v), five = { 仁: 50, 义: 50, 礼: 50, 智: 50, 信: 50 };
const man = (n, name, more) => Object.assign({ id: 'c' + n, name, faction: '甲朝', factionId: 'f1', loyalty: 60, title: '卿', isHistorical: false, wuchangOverride: five }, more);
const BOOK = (id = 'sc-why') => ({ id, name: '甲朝', overview: '甲朝初年，边事未宁。', playerInfo: { characterName: '甲君', factionId: 'f1', factionName: '甲朝' }, factions: [{ id: 'f1', name: '甲朝' }, { id: 'f2', name: '乙部' }],
  characters: ['甲君', '乙生', '丙生', '丁生', '戊生', '己生'].map((name, i) => man(i + 1, name)), events: [{ id: 'e1', name: '边警', description: '烽火起于北山。' }] });
// 旧史一函两卷：卷一有乙生、丙生两传，卷十一另记别人
const YI = '乙生，字子安，東山人。少孤，好讀書，年十九舉於鄉。\n後守北山，曰：「予我軍馬錢穀，我一人足守此。」', BING = '丙生，西河人。以力聞，能挽強弓。';
const JUAN = '卷一　列傳第一\n\n【乙生】\n' + YI + '\n\n【丙生】\n' + BING + '\n', OTHER = '卷十一　列傳第十一\n\n【序】\n記南方事。\n\n【庚生傳】\n庚生，南海人。\n';
const finish = (summary = '办完了。') => ({ name: 'finish', input: { status: 'completed', summary } });
const edit = (p, value, reason) => ({ name: 'applyEdit', input: { path: p, value, ...(reason ? { reason } : null) } }), readIn = (section) => ({ name: 'readAttachment', input: { name: '旧史/卷一.txt', section } });

(async () => {
  installFakeDom();
  const hand = installFakeIdb();
  document.addEventListener = () => {};
  const model = installFakeModel(), net = globalThis.fetch, M = require('../workshop-atlas/scroll-atlas-model.js'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-why-'));
  Object.assign(window.TM, { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {}, ScrollAtlasView: {} });
  window.TMMapRealmLayout = {};
  window.TMAtlasTitleCore = {};
  let given = [];   // 末一问带去的工具
  globalThis.fetch = (url, init) => { given = JSON.parse(init.body).tools || []; return net(url, init); };
  const warn = console.warn;
  console.warn = (...a) => { if (!/人物字段规格没载入|目录/.test(a.join(' '))) warn(...a); };
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const { noteWhys, annotate, whysOn, tracesIn, citer, wordsOf, echoes } = await load('ui/workshop/model/why.js'), { snapshot } = await load('ui/workshop/model/settle.js'), { layOut, groupsOf } = await load('ui/workshop/agent/mapwork.js'), { chaptersOf } = await load('ui/workshop/model/bundles.js'), { changesOf } = await load('ui/workshop/model/critique.js'), { takeIn } = await load('ui/workshop/model/intake.js');

    // ———— 相合 ————
    const same = (text, words) => echoes(text, words).map(([at, n]) => text.slice(at, at + n));
    check(J(same(YI, '乙生字子安，东山人。少孤，好读书；年十九，举于乡')) === J(['乙生，字子安，東山人。少孤，好讀書，年十九舉於鄉']), '繁简通认，标点不论：' + J(same(YI, '乙生字子安，东山人。少孤，好读书；年十九，举于乡')));
    check(!same(YI, '東山好書').length && !same(YI, '子安東').length && J(same(YI, '子安東山')) === J(['子安，東山']), '连着四个字相同才算');
    check(J(same(YI, '少孤，好读书，年十九。少孤好读史')) === J(['少孤，好讀書，年十九']), '同几个字写进去两回的，照接得长的那一回');
    check(!same(YI, '守北\n\n山曰').length && J(same(YI, '守北\n山曰')) === J(['守北山，曰']), '两段文字前后不相连；一段里换行的还是连着');
    const long = '零星戊己庚辛，过好一会儿。日月星辰，乃，甲乙丙丁戊己庚辛壬癸子丑天地玄黄，寅，卯辰巳午。又隔着好几个字，才是未申酉戌。', words = '日月星辰某甲乙丙丁戊己庚辛壬癸子丑天地玄黄某卯辰巳午，未申酉戌';
    check(J(same(long, words)) === J(['日月星辰', '甲乙丙丁戊己庚辛壬癸子丑天地玄黄', '卯辰巳午']), '有长长一句相同的，零碎的不算；紧挨着它前后、中间换了个字的还算：' + J(same(long, words)));
    check(wordsOf({ bio: '甲', n: 3, list: ['乙', { t: '丙' }], pic: 'data:image/png;base64,AAAA', none: null }) === '甲\n\n乙\n\n丙' && wordsOf('data:image/png;base64,AAAA') === '' && wordsOf(7) === '', '一样值里的文字：图不算，数不算');

    // ———— 认出处 ————
    const shelf = [];
    for (const [name, body] of [['旧史/卷一.txt', JUAN], ['旧史/卷十一.txt', OTHER], ['旧史/卷二十　雜志.txt', '雜志。\n記風土。'], ['中兴以来系年要录.txt', '紹興舊事一則。'], ['note.txt', 'about the north.'], ['名册.csv', '姓名,官\n乙生,尚书\n'], ['小样.json', J({ characters: [{ name: '乙生', bio: '東山人。' }] })]]) shelf.push({ name, dir: name.includes('/') ? name.split('/')[0] : '', ...await takeIn(new File([body], name.split('/').pop()), {}) });
    const [one, other] = shelf, head = (b, t) => b.toc.find(([x]) => x === t)[1], yi = head(one, '乙生'), bing = head(one, '丙生');
    const seen = tracesIn([{ t: 'u' }, { steps: [{ at: { name: one.name, from: yi, to: yi + 30 } }, { at: { name: one.name, from: yi + 20, to: bing } }, {}] }, { steps: [{ at: { name: '小样.json', path: 'characters.0' } }, { at: { name: '名册.csv', query: '乙生' } }] }]);
    check(J(seen.get(one.name).spans) === J([[yi, bing]]) && seen.get('小样.json').path === 'characters.0' && seen.get('名册.csv').query === '乙生' && !seen.has(other.name), '翻过哪几段：挨着的并作一段');
    const both = (a, b) => { const t = tracesIn([{ steps: [{ at: { name: 'x', ...a } }, { at: { name: 'x', ...b } }] }]).get('x'); return t.path + '|' + t.query; };
    check(both({ path: 'a.0' }, { query: '乙' }) === 'a.0|乙' && both({ query: '乙' }, { path: 'a.0' }) === 'a.0|乙', '看过哪一处、找过什么，各记各的，后来的不冲掉先前的');
    const cite = citer(shelf, seen), cold = citer(shelf, new Map()), to = (said, by = cite) => by(said).map((x) => said.slice(x.a, x.z) + ' → ' + J(x.spot)).join(' ; ');
    const passage = J({ name: one.name, spans: [[yi, bing]] }), spot = (name, more) => J({ name, ...more });
    for (const [said, part] of [['据《旧史·卷一》乙生传，字子安', '《旧史·卷一》乙生传'], ['依舊史卷1，改字', '舊史卷1'], ['据《旧史》卷第一', '《旧史》卷第一'], ['据《旧史》第一卷', '《旧史》第一卷'], ['见 旧史/卷一.txt', '旧史/卷一.txt'], ['《旧史·乙生传》载其字', '《旧史·乙生传》'], ['照旧史，乙生已去职', '旧史'], ['据本传，年十九举于乡', '本传'], ['旧史所记不详', '旧史'], ['据《廿四史·旧史·卷一》', '《廿四史·旧史·卷一》'], ['据《旧史列传》', '《旧史列传》'],
      ['「北山失守以后，旧史所记的几件大事都没有下文，边将又各怀心思，谁也不肯先动，这是开局的难处」', '旧史'], ['《边略》之外，旧史所记的也并进来，与《北行记》对看', '旧史']]) check(to(said) === part + ' → ' + passage, '认得「' + said + '」：' + to(said));
    check(to('据《旧史·卷一》丙生传') === '《旧史·卷一》丙生传 → ' + spot(one.name, { spans: [[bing, one.chars]] }), '说了是哪一章、那一章却没读过：翻到章首：' + to('据《旧史·卷一》丙生传'));
    check(to('《旧史》卷十一载其事') === '《旧史》卷十一 → ' + spot(other.name) && to('《旧史》卷十一：庚生，南海人') === '《旧史》卷十一：庚生 → ' + spot(other.name, { spans: [[head(other, '庚生傳'), other.chars]] }) && to('据《旧史·卷一十一》') === '《旧史·卷一十一》 → ' + spot(other.name), '卷十一不是卷一：' + to('《旧史》卷十一：庚生，南海人'));
    check(to('据《旧史·卷二十》，山在北') === '《旧史·卷二十》 → ' + spot('旧史/卷二十　雜志.txt') && to('《旧史》卷一一，其事始见') === '《旧史》卷一一 → ' + spot(other.name), '卷名后头还有字的，只说卷数也认；一一就是十一：' + to('《旧史》卷一一，其事始见'));
    check(to('《旧史》卷三十载') === '《旧史》 → ' + spot('旧史') && to('据《旧史》', cold) === '《旧史》 → ' + spot('旧史'), '那一卷不在案头、或一卷也没读过：翻到那一函的目录');
    check(to('据《系年要录》与《旧史·乙生传》，兼照名册') === '《系年要录》 → ' + spot('中兴以来系年要录.txt') + ' ; 《旧史·乙生传》 → ' + passage + ' ; 名册 → ' + spot('名册.csv', { query: '乙生' }), '一句里说了几份的，各认各的；书名只写了一截也认：' + to('据《系年要录》与《旧史·乙生传》，兼照名册'));
    check(to('据旧史卷二十杂志所记') === '旧史卷二十杂志 → ' + spot('旧史/卷二十　雜志.txt') && to('《旧史》卷十一，循其次序') === '《旧史》卷十一 → ' + spot(other.name), '卷名写全了的照全的认；一个字的章名（序）碰巧同字，不认：' + to('据旧史卷二十杂志所记') + to('《旧史》卷十一，循其次序'));
    check(to('据《旧史》列传第一，乙生附见', cold) === '《旧史》列传第一 → ' + spot(one.name, { spans: [[one.toc[0][1], one.chars]] }), '说到几章的，照对得最全的那一章：' + to('据《旧史》列传第一，乙生附见', cold));
    check(to('旧史所记不详，据《卷一》乙生传') === '旧史 → ' + spot('旧史') + ' ; 《卷一》乙生传 → ' + passage, '隔着别的话的，不连作一处：' + to('旧史所记不详，据《卷一》乙生传'));
    check(to('名册载其官') === '名册 → ' + spot('名册.csv', { query: '乙生' }) && to('中兴以来系年要录的说法') === '中兴以来系年要录 → ' + spot('中兴以来系年要录.txt'), '后头跟着「载」的、整个书名写全了的，不说「据」也认：' + to('名册载其官') + to('中兴以来系年要录的说法'));
    const later = citer(shelf, tracesIn([{ steps: [{ at: { name: one.name, from: 0, to: 9 } }, { at: { name: other.name, from: 0, to: 9 } }] }]));
    check(to('据《旧史》', later) === '《旧史》 → ' + spot(other.name, { spans: [[0, 9]] }), '只说了是哪一函的，算在末了读的那一卷上');
    check(to('按小样里的写法') === '小样 → ' + spot('小样.json', { path: 'characters.0' }) && to('据所附资料，官居尚书') === '所附资料 → ' + spot('小样.json', { path: 'characters.0' }), 'JSON 翻到看过的那一处；只说「所附资料」的，是末了翻的那一份');
    for (const said of ['据史实，此时已去职', '据《清史稿》，此人未降', '依旧史纪事', '《旧史纪事本末》载', '乙生已去职，改为闲居', '补上卷一字样', '补齐名册', 'notes 里提过', 'footnote载其事', '中兴以来，边事日繁', '据《续旧史》', '据庚生传，其人善守']) check(to(said) === '', '不是案头的、碰巧同字的，不认：「' + said + '」 ' + to(said));
    check(to('据本传', cold) === '' && to('据《清史稿》本传') === '' && to('据《旧史》乙生传', cold) === '《旧史》乙生传 → ' + spot(one.name, { spans: [[yi, bing]] }), '没读过的不猜「本传」是哪一份；说的是别的书的本传，也不认');

    // ———— 记在哪几处上，折子上怎么说 ————
    const base = snapshot(BOOK()), on = (sc, fn) => { const n = structuredClone(sc); fn(n); return snapshot(n); };
    // 照步子走一遍：[工具, 入参, 稿怎么变, 回执] → 折子上各处的缘由
    function walked(steps, { asked: said = '照旧史补齐', atlas = [] } = {}) {
      const note = noteWhys([], base, said);
      let sc = base, list = [];
      for (const [name, input, fn, result = { ok: true }] of steps) list = note({ name, input, result }, sc = on(sc, fn));
      return annotate(layOut(base, sc, atlas), list, { cite, asked: said }).entries;
    }
    function walk(steps, o) {
      return walked(steps, o).map((d) => (d.type === 'added' ? '＋' : d.type === 'removed' ? '－' : '') + (d.to.segs.slice(1).join('.') || d.at.segs.slice(1).join('.')) + '：' + d.why.map((w) => (w.label ? w.label + '|' : '') + w.text + (w.cites.length ? '〔' + w.cites.length + '〕' : '')).join('；'));
    }
    const C = (sc) => sc.characters, said1 = '据《旧史·卷一》乙生传', bio = ['applyEdit', { path: 'characters.乙生.bio', reason: said1 }, (s) => { C(s)[1].bio = '新传'; }], join = ['applyPush', { reason: '北山缺守将' }, (s) => { C(s).push(man(9, '壬生')); }];
    const told = (steps, want, msg, o) => { const got = walk(steps, o); check(J(got) === J(want), msg + '：' + J(got)); };
    told([bio, ['applyPush', { reason: '北山缺守将' }, (s) => { C(s).unshift(man(9, '壬生')); }], ['removeEntity', { reason: '其人早卒' }, (s) => { C(s).splice(6, 1); }]],
      ['＋2.bio：' + said1 + '〔1〕', '－5：其人早卒', '＋0：北山缺守将'], '其间添了、删了别人，缘由还在原来那一位名下');
    told([join, ['applyEdit', { reason: said1 }, (s) => { C(s)[6].bio = '壬生，字子安。'; }], ['applyEdit', { reason: '资望尚浅' }, (s) => { C(s)[6].loyalty = 50; }], ['applyEdit', { reason: '资望尚浅' }, (s) => { C(s)[6].title = '校尉'; }], ['applyEdit', { reason: '资望尚浅' }, (s) => { C(s)[6].loyalty = 45; }]],
      ['＋6：北山缺守将；小传|' + said1 + '〔1〕；忠诚、头衔|资望尚浅'], '新添的一位，里头又改过的，说清是哪一项');
    told([join, ...['bio', 'loyalty', 'title', 'age'].map((k) => ['applyEdit', { reason: '照边将写' }, (s) => { C(s)[6][k] = '新'; }])], ['＋6：北山缺守将；小传、忠诚、头衔 等|照边将写'], '改了好几项的，点三个名');
    told([join, ['applyEdit', { reason: '北山缺守将' }, (s) => { C(s)[6].loyalty = 50; }]], ['＋6：北山缺守将'], '添他、改他是同一个缘由的，不点名');
    told([['removeEntity', {}, (s) => { C(s).splice(1, 1); }], ['applyPush', { reason: '其人通体重写' }, (s) => { C(s).splice(1, 0, man(2, '乙生', { title: '侍郎', age: 30 })); }]], ['1.title：其人通体重写', '＋1.age：其人通体重写'], '删了重写的，缘由落在改了的几处上');
    told([bio, ['applyEdit', { reason: '还是照旧' }, (s) => { delete C(s)[1].bio; }]], [], '改了又改回去的，折子上没有，缘由也没有');
    told([bio, join, ['removeEntity', { reason: '此人不必有' }, (s) => { C(s).pop(); }]], ['＋1.bio：' + said1 + '〔1〕'], '添了又删去的，缘由不落到别人头上');
    told([['multiEdit', { reason: '一并订正', edits: [{ path: 'characters.丙生.title', value: '尚书', reason: '先改作尚书' }, { path: 'characters.丙生.title', value: '侍郎', reason: '丙生以力闻，不该居卿位' }, { path: 'characters.丁生.title', value: '侍郎' }, { path: 'characters.戊生.name', value: '戊叟', reason: '年高，众人呼为叟' }, { path: 'overview', value: '改', reason: '' }] }, (s) => { C(s)[2].title = C(s)[3].title = '侍郎'; C(s)[4].name = '戊叟'; s.overview = '改'; }]],
      ['：一并订正', '2.title：丙生以力闻，不该居卿位', '3.title：一并订正', '4.name：年高，众人呼为叟'], '一回改几处的，各说各的（一处说了两回，照后一回；照旧名字给人改名的也认得），没说的照外头那一句');
    told([['applyAttachmentField', { attachmentPath: 'characters.0.bio', draftPath: 'characters.乙生.bio' }, (s) => { C(s)[1].bio = '東山人。'; }, { ok: true, name: '小样.json' }], ['applyAttachmentField', { reason: '小样里写得简', attachmentPath: 'characters.0.name' }, (s) => { C(s)[2].zi = '乙生'; }, { ok: true, name: '小样.json' }]],
      ['＋1.bio：搬自《小样》〔1〕', '＋2.zi：小样里写得简〔1〕'], '从资料里搬来的，不说也写明；说过书名的不重说');
    const lift = (reason) => { const [d] = walked([['applyAttachmentField', { ...(reason ? { reason } : null), attachmentPath: 'characters.0.bio' }, (s) => { C(s)[1].bio = '東山人。'; }, { ok: true, name: '小样.json' }]]); return d.why.map((w) => w.text + '→' + w.cites.map((c) => w.text.slice(c.a, c.z) + ' ' + (c.spot.path || c.spot.name)).join('；')).join('／'); };
    check(lift() === '搬自《小样》→《小样》 characters.0.bio' && lift('原文更准') === '原文更准，搬自《小样》→《小样》 characters.0.bio' && lift('按用户要求') === lift(), '搬来的，翻得到搬的那一处；没说书名的替他补上：' + lift('原文更准') + lift('按用户要求'));
    check(lift('小样里写得简，《旧史·卷一》乙生传太繁') === '小样里写得简，《旧史·卷一》乙生传太繁→小样 characters.0.bio；《旧史·卷一》乙生传 旧史/卷一.txt', '又说到别的书的，依先后各认各的：' + lift('小样里写得简，《旧史·卷一》乙生传太繁'));
    const before = snapshot(on(base, bio[2])), note = noteWhys([], base), one1 = note({ name: 'applyEdit', input: bio[1], result: { ok: true } }, before), two = note({ name: 'applyPush', input: join[1], result: { ok: true } }, on(before, join[2]));
    check(note({ name: 'applyEdit', input: { reason: '再改一处' }, result: { ok: true } }, on(on(before, join[2]), (s) => { C(s)[2].title = '侍郎'; })).length === 3 && !noteWhys([], base)({ name: 'applyEdit', input: {}, result: { ok: true } }, before).length, '一步一步记下去；没说缘由的不记');
    check(one1.length === 1 && two.length === 2 && note({ name: 'rollbackCheckpoint', input: {}, result: { ok: true } }, before) === one1 && !note({ name: 'rollbackCheckpoint', input: {}, result: { ok: true } }, base).length, '退回去了，照退回去的那一步算');
    check(!noteWhys(two, before)({ name: 'rollbackCheckpoint', input: {}, result: { ok: true } }, base).length, '退到了记账以前：一条不留');
    check(noteWhys(two, before)({ name: 'editAtlas', input: { reason: '旧地重归' }, result: { ok: true } }, on(before, (s) => { s.map = { regions: [] }; })) === two, '舆图的几笔不记在这里：跟着引擎的那一批走');
    told([['applyEdit', { reason: '按用户要求' }, bio[2]], ['applyEdit', { reason: '边将一律降一等' }, (s) => { C(s)[2].title = '侍郎'; }], ['applyEdit', { reason: '补充乙生的履历' }, (s) => { C(s)[1].title = '侍郎'; }], ['applyEdit', { reason: '按用户要求，其人本是西河一介武夫' }, (s) => { C(s)[3].title = '校尉'; }], ['applyEdit', {}, (s) => { C(s)[4].title = '校尉'; }], ['applyEdit', { reason: '依用户所附《旧史》乙生传补齐' }, (s) => { C(s)[5].bio = '己生。'; }]],
      ['1.title：', '＋1.bio：', '2.title：', '3.title：其人本是西河一介武夫', '4.title：', '＋5.bio：依用户所附《旧史》乙生传补齐〔1〕'], '说了等于没说的（照你的要求、你说过的话、名目上看得见的）不写；说了出处的总要写', { asked: '边将一律降一等，别的你看着办' });
    told([['applyEdit', { reason: '照作者的设定，其人好饮' }, bio[2]], ['removeEntity', { reason: '删去己生' }, (s) => { C(s).splice(5, 1); }], join, ['applyEdit', { reason: '补上个人志向' }, (s) => { C(s)[5].personalGoal = '守土。'; }]],
      ['＋1.bio：照作者的设定，其人好饮', '－5：', '＋5：北山缺守将'], '照着设定写的不是空话；「删去某人」「补上个人志向」是空话');
    told([['applyEdit', { reason: '北山之役后归附乙部' }, (s) => { C(s)[1].factionId = 'f2'; }], ['applyEdit', {}, (s) => { C(s)[1].faction = '乙部'; }]], ['1.faction：北山之役后归附乙部', '1.factionId：北山之役后归附乙部'], '编号跟着名走的，缘由写在名那一处');
    told([['applyEdit', { reason: '北山之役后归附乙部' }, (s) => { C(s)[1].faction = '乙部'; }], ['applyEdit', {}, (s) => { C(s)[1].factionId = 'f2'; }]], ['1.faction：北山之役后归附乙部', '1.factionId：'], '名那一处自己有缘由的，照自己的');
    check(J(whysOn([{ hunk: walked([join, bio.with(2, (s) => { C(s)[6].bio = '壬生，字子安。'; })])[0] }]).map((x) => x.whose + '|' + x.w.text)) === J(['|北山缺守将', '小传|' + said1]), '折子上的一行：说的是里头哪一项，写在前头');

    const crowd = snapshot({ ...BOOK(), characters: Array.from({ length: 30 }, (_x, i) => man(i + 1, '某' + i)) }), bulky = on(crowd, (s) => C(s).slice(0, 28).forEach((c, i) => { c.bio = i + '言'.repeat(i < 27 ? 479 : 99); }));
    const last = on(bulky, (s) => { C(s)[28].bio = '传' + '言'.repeat(479); C(s)[29].title = '校尉'; }), list = noteWhys([], bulky)({ name: 'multiEdit', input: { reason: '边将资望都浅' }, result: { ok: true } }, last);
    const sheet = changesOf(chaptersOf(groupsOf(annotate(layOut(crowd, last, []), list))), { take: () => true, at: () => '', sign: (i) => i }).text.split('\n').slice(-3);
    check(/^29\. .*细处自己查/.test(sheet[0]) && sheet[2] === '   缘由：边将资望都浅', '会审的单子写不下了：前一件的缘由没写进去，后一件说到同一句，照样写全：' + J(sheet));

    // ———— 席上：折子 ————
    const shown = (p) => p.children.filter((e) => !e.hidden).map((e) => e.textContent).join(''), whysOf = (el) => all(el, (e) => e.has('ag-why')).map(shown), jus = (el) => all(el, (e) => e.has('ag-ju'));
    let d = null, t = null;
    const open = async (sc) => { const seat = await seatDock(load, model, sc, { keep() {} }); await until(() => !seat.st.waking, '翻开'); await tick(20); return seat; };
    const find = (cls) => d.dock.el.find((e) => e.has(cls)), tally = () => find('ag-sj-hits').find((e) => e.tagName === 'SMALL').textContent, marked = () => all(find('ag-sj-xi'), (e) => e.tagName === 'MARK').map((e) => e.textContent), box = () => d.st.folio.box, acts = (label) => button(box(), label);
    const flip = async (el, how = (x) => x.click()) => { how(el); await until(() => !find('ag-sj').hidden && (marked().length || find('ag-zhi')), '翻到'); await tick(30); };
    const stow = async () => { find('ag-sj-xi').send('keydown', { key: 'Escape' }); await until(() => find('ag-sj').hidden, '卷起'); };
    d = await open(BOOK());
    await d.folder(['旧史/卷一.txt', JUAN], ['旧史/卷十一.txt', OTHER]);
    await d.attach(['小样.json', J({ characters: [{ name: '乙生', bio: '東山人。' }] })]);
    model.play([[readIn('乙生')], [edit('characters.乙生.bio', '乙生，字子安，东山人。少孤，好读书。守北山时说：「我一人足守此。」', said1), edit('characters.乙生.title', '北山守将', '补充履历')], [finish()]]);
    await d.say('照旧史补乙生');
    check(/写明哪一份、哪一章/.test(J(given.find((x) => x.function.name === 'applyPush'))), '动稿子的工具，都请国师写明为什么');
    check(J(whysOf(box())) === J(['按' + said1]), '折子上写着缘由，空话不写：' + J(whysOf(box())));
    const [ju] = jus(box());
    check(ju.textContent === '《旧史·卷一》乙生传' && ju.getAttribute('role') === 'button' && ju.tabIndex === 0, '书名点得开，键盘也到得了：' + ju.textContent);
    await flip(ju);
    check(tally() === '相合 1/2' && J(marked()) === J(['乙生，字子安，東山人。少孤，好讀書', '我一人足守此']) && find('ag-sj-at').textContent.startsWith('乙生'), '翻到那一章，写进稿子的字句点着朱，停在最长的一处：' + tally() + J(marked()) + find('ag-sj-at').textContent);
    await stow();
    ju.send('keydown', { key: 'a' });
    check(find('ag-sj').hidden, '按别的键不翻');
    for (const key of ['Enter', ' ']) {
      let ev = null;
      await flip(ju, (x) => { ev = x.send('keydown', { key }); });
      check(!find('ag-sj').hidden && ev.prevented && ev.stopped, '回车、空格也翻得开');
      await stow();
    }

    // 同一份草稿上接着改：先前的缘由还在；几处同一个缘由只写一遍，挨着的几件注「下同」，点那儿的出处，几件的字句一并比对
    const said2 = '据《旧史》卷一，旧人一并补上', far = '北山失守之后，边将人人自危，朝廷又屡次克扣粮饷，军心早就散了，开局就该看得出这一层来，忠诚一齐压低，日后哗变才有来由';
    const down = { name: 'bulkUpdate', input: { collection: 'characters', where: { faction: '甲朝' }, field: 'loyalty', op: 'add', value: -20, reason: far } };
    model.play([[readIn('丙生')], [down, { name: 'bulkAdd', input: { collection: 'characters', reason: said2, items: [man(7, '庚生', { bio: '守北山，得军马钱谷之助，一人足守。' }), man(8, '辛生', { bio: '以力闻，能挽强弓。' }), man(9, '壬生')] } }],
      [{ name: 'multiEdit', input: { reason: '边功未录，先降一等', edits: [{ path: 'characters.丙生.title', value: '校尉' }, { path: 'characters.丙生.rank', value: 5 }, { path: 'characters.丙生.zi', value: '子刚' }, { path: 'characters.丙生.stance', value: '主战' }, { path: 'characters.丙生.age', value: 41, reason: '生年不详，约略言之' }] } }],
      [edit('events.边警.description', '烽火起于北山，三日不熄。', '北山是边防要地，头一件事该写得重些'), edit('events.边警.importance', '高', '边警也写重些'), { name: 'removeEntity', input: { path: 'characters.5', reason: '己生其人无考，旧史不载' } }], [finish()]]);
    t = await d.say('旧人一并补上，忠诚压低，边警也写重些');
    check(t.textContent.includes('按条件批改人物 6 条'), '步子上写明批改了几条');
    const lines = whysOf(box()), whyWith = (s, el = box()) => all(el, (e) => e.has('ag-why')).filter((e) => shown(e).includes(s));
    check(lines.filter((x) => x.includes('旧人一并补上')).length === 1 && lines.includes('按' + said2 + '（下同）') && lines.includes('按' + said1), '一批添的三位，头一位写明「下同」，后头的不再写；上一轮的缘由还在：' + J(lines));
    check(lines.some((x) => /^按(头衔|品级|表字|字|立场|、)+ 等 4 处：边功未录，先降一等$/.test(x)) && lines.includes('按生年不详，约略言之') && lines.filter((x) => x.includes('先降一等')).length === 1, '一个人的几处，共有的写在底下，说明是哪几处；独有的写在那一处');
    check(lines.includes('按北山是边防要地，头一件事该写得重些') && !lines.some((x) => x.includes('也写重些')), '把你交代的话又说一遍的，不写：' + J(lines));
    const [first, ...more] = whyWith('北山失守之后');
    check(shown(first) === '按' + far && more.length === 2 && more.every((e) => shown(e) === '按' + far.slice(0, 20) + '……全文'), '写过的长话，再说到只写开头');
    button(more[0], '全文').click();
    check(shown(more[0]) === '按' + far + '收起', '点开看得全');
    button(more[0], '收起').click();
    check(shown(more[0]) === '按' + far.slice(0, 20) + '……全文', '看完收起');
    await flip(jus(whyWith('旧人一并补上')[0])[0]);
    check(tally() === '相合 3/3' && marked().pop() === '以力聞，能挽強弓', '「下同」的几位，字句一并比对：' + tally() + J(marked()));
    find('ag-sj-hits').children[2].click();
    await until(() => tally() === '相合 2/3' && marked().includes('一人足守'), '往前翻一处');
    check(J(marked().slice(0, 2)) === J(['軍馬錢穀', '一人足守']), '前一章里，另一位的几句也点着：' + J(marked()));
    await stow();

    // 关了再开：折子上的缘由、出处都在，照旧点得开
    const still = async () => { for (let n = -1; n !== hand.wrote.length;) { n = hand.wrote.length; await tick(40); } };
    const reopen = async (sc) => { document.body.send('pagehide'); await still(); await d.dock.forget(); d.dock.el.remove(); d = await open(sc); await until(() => !d.st.owed && d.st.folio, '折子翻出来'); };
    hand.lag = (db) => (/books/.test(db) ? 40 : 0);   // 资料那个库慢半拍
    await reopen(BOOK());
    hand.lag = null;
    check(J(whysOf(box())) === J(lines) && jus(box()).length === 2, '再开，缘由一条不少：' + J(whysOf(box())));
    await flip(jus(box())[0]);
    check(tally() === '相合 1/2', '再开，出处照旧翻得到');
    await stow();

    // 稿上：朱字底下也写着
    const face = d.session.yi.face(), red = face.line(face.at(['characters', 1, 'bio']));
    check(J(whysOf(red)) === J(['按' + said1]) && jus(red).length === 1, '稿上的朱字底下也写着缘由');
    check(shown(face.why(face.adds(['characters'])[0])) === '按' + said2, '拟添的一位，稿上打开也看得见为什么添');

    // 会审：两位都看得见国师怎么说的、出自哪里；要史官翻到那一处对一对
    const review = async () => {   // 请两位看一遍 → 各交到他们手里的话
      const got = {}, who = (ms) => (/【史官】/.test(J(ms[0])) ? '史官' : '谏官');
      model.play((ms) => { got[who(ms)] ||= ms[ms.length - 1].content; return [{ name: 'submitReview', input: { summary: '无碍', findings: [] } }]; });
      button(d.st.folio.acts, '会审').click();
      await until(() => got.史官 && got.谏官, '两位都请到');
      await d.settled();
      return got;
    };
    const told2 = await review(), paper = told2.谏官, at = '（出处在案头：旧史/卷一.txt，offset ' + yi + ' 起 ';
    check(paper.includes('\n   缘由：忠诚 同第 2 条；小传 ' + said1 + at + (bing - yi) + ' 字）\n') && /\n   缘由：忠诚 同第 2 条；\S+ 等 4 处 边功未录，先降一等；年龄 生年不详，约略言之\n/.test(paper) && /^1\. 删去 [^\n]*\n   缘由：己生其人无考，旧史不载$/m.test(paper), '批的人知道哪一处为的什么、出自案头哪一处：' + paper);
    check(paper.includes('\n   缘由：' + said2 + at + (one.chars - yi) + ' 字）\n6.') && paper.split('缘由：同第 5 条').length === 3 && paper.split(far).length === 2, '说过的缘由不重抄，指明在第几条：' + paper);
    check(/国师写明了出处的/.test(J(told2.史官)) && !/国师写明了出处的/.test(J(told2.谏官)), '对原文是史官的事');

    const ledger = async () => {
      button(d.dock.el, '改动账').click();
      await until(() => find('ag-lg').find((e) => e.tagName === 'LI'), '改动账');
      const past = find('ag-lg').find((e) => e.tagName === 'DETAILS');
      past.open = true;
      past.fire('toggle');
    };
    // 落了笔：改动账上都还在，出处照旧点得开
    button(d.st.folio.acts, '落笔').click();
    await until(() => all(d.st.log, (e) => e.has('ag-landed')).length, '落笔');
    await ledger();
    check(J(whysOf(find('ag-lg'))) === J(lines), '改动账上缘由一条不少：' + J(whysOf(find('ag-lg'))));
    await flip(jus(find('ag-lg'))[0]);
    check(tally() === '相合 1/2', '从改动账翻过去，也是书上那几句');
    await stow();
    check(!find('ag-lg').hidden, '卷起书来，账还摊着');

    // ———— 翻过去以后 ————
    const lit = () => all(find('ag-sj-xi'), (e) => e.has('liang')).map((e) => e.textContent), at0 = () => find('ag-sj-at').textContent;
    model.play([[{ name: 'readAttachmentJson', input: { name: '小样.json', path: 'characters.0' } }], [edit('characters.丁生.bio', '丁生，其人其事无考。', '据《旧史·卷一》丙生传推想'), edit('characters.戊生.bio', '戊生生于西河。', '照小样里的写法'), edit('characters.甲君.bio', '甲君，北人。', '《旧史》卷三十未收，姑记于此'), edit('events.边警.name', '乙部來攻', '《旧史·卷一》丙生传說他能挽强弓，故有此警')], [finish()]]);
    await d.say('丁生以下各添几句');
    const [toMu, toBing, toJson, toBow] = jus(box());
    await flip(toBing);
    check(!tally() && at0().startsWith('丙生') && lit().join('').includes('以力聞') && !lit().join('').includes('安'), '书上没有相同的字句：翻到那一章，那几行亮一亮：' + at0() + J(lit()));
    await flip(toJson);
    check(find('ag-sj').dataset.view === 'shu' && find('ag-sj-shu').textContent.includes('東山人'), 'JSON 的出处，翻到看过的那一处');
    toMu.click();
    await until(() => find('ag-sj').dataset.view === 'mu', '翻到目录');
    check(find('ag-sj-mu').textContent.includes('丙生') && !find('ag-sj').hidden, '那一卷不在案头：翻到那一函的目录');
    await stow();
    await flip(toBow);
    check(tally() === '相合 1/1' && J(marked()) === J(['能挽強弓']), '缘由里引的字句，也拿去比对：' + tally() + J(marked()));
    await stow();
    const yi1 = d.st.books.find((b) => b.name === one.name), whole = yi1.body, moan = console.warn, tale = [];
    let asks = 0;
    yi1.body = () => (asks++ ? whole() : Promise.reject(new Error('盘不在')));
    console.warn = (...a) => tale.push(a.join(' '));
    const toYi1 = jus(all(d.st.log, (e) => e.has('ag-landed')).pop())[0];   // 落了的那份折着的折子上
    await flip(toBing);
    console.warn = moan;
    check(tale.length === 1 && /出处没比对成/.test(tale[0]) && at0().startsWith('丙生'), '比对时读不出来，照样翻到那一章：' + tale + at0());
    // 头一回翻得慢，其间又点了另一处：以后点的为准
    asks = 0;
    yi1.body = () => (asks++ ? whole() : tick(60).then(whole));
    await stow();
    toBing.click();
    await flip(toYi1, (x) => x.click());
    await tick(120);
    check(tally() === '相合 1/2' && at0().startsWith('乙生'), '先点的那一处后到，不把眼前的挤掉：' + tally() + at0());
    yi1.body = whole;
    const seek = find('ag-sj-xun').find((e) => e.tagName === 'INPUT');
    seek.value = '北山';
    seek.fire('input');
    await until(() => tally() === '1/1', '另找字');
    check(J(marked()) === J(['北山']), '在书上另找字，照找字的来');
    await stow();
    acts('放弃').click();
    await until(() => !d.st.folio, '放弃');
    model.play([[edit('characters.乙生.title', '北山守将'), edit('characters.丙生.title', '侍郎', '丙生以力闻，未尝领兵')], [finish()]]);
    await d.say('再改两处');
    check(J(whysOf(box())) === J(['按丙生以力闻，未尝领兵']), '落过了的，缘由不带到下一份折子上：' + J(whysOf(box())));
    const plainAsk = await review();
    check(plainAsk.史官.includes('缘由：丙生以力闻，未尝领兵') && !/国师写明了出处的/.test(plainAsk.史官), '没说出处的，不提对原文');
    acts('放弃').click();
    await until(() => !d.st.folio, '放弃');
    model.play([[edit('characters.丙生.title', '侍郎')], [finish()]]);
    await d.say('还是改丙生');
    check(!whysOf(box()).length, '放弃了的，缘由也不带过来');

    // 件数多的折子：缘由只先摆开头。隔着一件没说缘由的，不写「下同」；换了一章，也从头写
    const long1 = '北山一带自先帝时就缺粮，守将换了又换，没有一个待得满两年，边民逃亡过半，开局的困局都从这里来，写实些才压得住场面', why1 = (n, r) => edit('characters.' + n + '.title', '北山' + n, r);
    model.play([[why1('乙生', long1), why1('丙生'), why1('丁生', long1), ...[7, 8, 9, 10].map((n) => ({ name: 'applyPush', input: { path: 'characters', value: man(n + 10, '新丁' + n), reason: n > 8 ? '边民自保，举以为长' : '第 ' + n + ' 处屯堡的头目' } })), edit('characters.新丁8.bio', '边民。', '屯堡的事旧史不载，只好照风土推想，日后寻着了边志再来改'), edit('characters.新丁8.age', 30, '头目多是壮年，太老了压不住人，太少了边民不服'), edit('events.边警.name', '北山警', '边民自保，举以为长'), edit('overview', '甲朝中叶，边事日亟。', '开局的年份挪后了二十年')], [finish()]]);
    await d.say('北山诸将都写实些');
    const much = whysOf(box());
    check(J(much.filter((x) => x.includes('北山一带'))) === J(['按' + long1.slice(0, 40) + '……全文', '按' + long1.slice(0, 20) + '……全文']) && !much.some((x) => /北山一带.*下同/.test(x)), '件数多：长的先摆开头；隔着一件，不算挨着：' + J(much));
    check(much.includes('按第 8 处屯堡的头目；小传：屯堡的事旧史不载，只好照风土推想，日后寻着了边志再来……全文'), '一件里几条缘由的，合起来只摆开头这么多字：' + J(much));
    check(J(much.filter((x) => x.includes('举以为长'))) === J(['按边民自保，举以为长（下同）', '按边民自保，举以为长']), '换了一章，从头写：' + J(much));
    acts('放弃').click();
    await until(() => !d.st.folio, '放弃');

    // 删去的两位只落后一位，等着的工夫你又在前头添了一位：改动账上写的是他的缘由，不是前一位的
    model.play([[{ name: 'removeEntity', input: { path: 'characters.丙生', reason: '丙生其人两见，删去重出' } }, { name: 'removeEntity', input: { path: 'characters.戊生', reason: '戊生早卒于边' } }], [finish()]]);
    await d.say('去掉两位');
    d.st.folio.sheet.take([d.st.work.entries.findIndex((x) => x.before.name === '丙生')], false);
    d.doc.insert(['characters'], 0, man(40, '寅生'), '添一位');
    button(d.st.folio.acts, '落笔').click();
    await until(() => !d.st.folio && !d.st.draft, '落笔');
    await ledger();
    check(whysOf(find('ag-lg'))[0] === '按戊生早卒于边' && !find('ag-lg').textContent.includes('其人两见'), '只落了一位的，改动账上写的是他的缘由：' + J(whysOf(find('ag-lg'))));

    // ———— 舆图的几笔 ————
    let land = Object.assign(BOOK('sc-why-map'), { map: { width: 400, height: 300, regions: [] } });
    for (const [name, x] of [['甲州', 0], ['乙州', 1], ['丙州', 2], ['丁州', 3]]) {
      const known = M.index(land).slices ? [...M.index(land).slices.values()][0] : null;
      land = M.plan(land, Object.assign({ kind: 'draw', id: '', name, ownerId: 'f1', points: [[0, 0], [80, 0], [80, 60], [0, 60]].map(([a, b]) => [40 + x * 80 + a, 40 + b]) }, known ? { circuitId: known.id } : { circuitName: '北道' })).next;
    }
    const cells = (names, reason) => ({ name: 'editAtlas', input: { operations: names.map((id) => ({ kind: 'cell', id, ownerId: '乙部' })), ...(reason ? { reason } : null) } });
    d.dock.el.remove();
    d = await open(structuredClone(land));
    await d.folder(['旧史/卷一.txt', JUAN]);
    model.play([[readIn('乙生'), { name: 'requestTools', input: { names: ['editAtlas'] } }], [cells(['甲州', '乙州'], '据《旧史·卷一》，北山以东久陷'), cells(['丙州'], '丙州改归乙部'), cells(['丁州'], '北山以东划给乙部')], [finish()]]);
    await d.say('北山以东划给乙部');
    const onMap = whysOf(box());
    check(J(onMap) === J(['按甲州、乙州：据《旧史·卷一》，北山以东久陷']), '图上的几笔也写着缘由；四处并作一捆，说的只是其中两处的，点着名；空话、你说过的话不写：' + J(onMap));
    const about = (await review()).谏官;
    check(about.includes('\n   缘由：甲州、乙州 据《旧史·卷一》'), '交给两位官的单子上，也说明是哪两处：' + about);
    await flip(jus(box())[0]);
    await stow();
    await reopen(structuredClone(land));
    check(J(whysOf(box())) === J(onMap), '再开，图上的缘由也在：' + J(whysOf(box())));
    button(d.st.folio.acts, '落笔').click();
    await until(() => all(d.st.log, (e) => e.has('ag-landed')).length, '落笔');
    await ledger();
    check(J(whysOf(find('ag-lg'))) === J(onMap), '改动账上，图上的缘由也在：' + J(whysOf(find('ag-lg'))));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-why] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
