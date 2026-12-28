#!/usr/bin/env node
// 新界面剧本工坊 · 差事的验收（web/ui/workshop/model/{proof,charges}.js 与国师席）：一件差事办没办成，照稿子上的实数看，不凭国师自己说。
//   数得清：新添几位、指名几条、条条都要、一条不留；整卷的一样改没改过；官职、区划、州县各照各的数法（州县是真的舆图引擎）；写着名的、写着编号的认得是同一位；
//   写得不成样的不算进去，说得出错在哪；开工前就合着的说一声；读成的条目存得下来，离了开工时的稿子照样核得了；
//   席上真跑一轮（国师核心是真的，只有模型是照本子念的）：说办讫了、稿子上没到的当场退回，差在哪告诉国师，也写在步子里；办成了又改坏的，收不了尾；
//   照稿子核过的盖「讫」，没有可核的只打勾；停一回接着办，多几条还从头一回开工时算起；
//   折子上舍掉几处，哪件差事因此办不足当场说；落下以后照落下的稿子再核，差着的一点就接着补。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock, all, button, until, tick } = require('./lib/workshop-fake-model.js');
const M = require('../workshop-atlas/scroll-atlas-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-proof] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v), clone = (v) => JSON.parse(J(v));
const WC = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, more) => Object.assign({ id, name, title: '郎中', faction: '朝廷', alive: true, loyalty: 60, bio: name + '，河东人，累官至郎中。', wuchangOverride: Object.assign({}, WC) }, more);
const BOOK = () => ({
  id: 'sc-smoke-proof', name: '冒烟卷', dynasty: '某朝', era: '某年', startYear: 1000, overview: '旧的概述。', playerInfo: { factionName: '朝廷', factionId: 'f1', characterName: '甲', coreContradictions: [{ title: '国用不足' }] },
  characters: [person('c1', '甲', { party: '清议', traits: ['刚直', '好学'] }), person('c2', '乙', { faction: 'f2', bio: '待补', loyalty: 20 }), person('c3', '丙', { party: '清议', bio: '短' })],
  factions: [{ id: 'f1', name: '朝廷', leader: '甲', type: 'vassal' }, { id: 'f2', name: '北国', officeTree: [{ name: '南院', positions: [{ name: '大王', holder: '乙' }] }] }], parties: [{ id: 'p1', name: '清议' }],
  events: [{ id: 'e1', name: '大旱', type: 'historical', choices: [{ text: '赈' }, { text: '不赈' }] }],
  officeTree: [{ name: '中书', positions: [{ name: '中书令', holder: '甲' }], subs: [{ name: '制敕房', positions: [{ name: '舍人' }] }] }],
  adminHierarchy: { player: { factionId: 'f1', factionName: '朝廷', divisions: [{ id: 'd1', name: '河东', level: 'province', population: 5000, children: [{ id: 'd2', name: '晋阳', level: 'prefecture', population: { mouths: 1000, households: 200 } }] }] } },
  military: { initialTroops: [{ id: 't1', name: '禁军', faction: '朝廷', soldiers: 3000, commander: '丙' }, { id: 't2', name: '边军', faction: '朝廷', soldiers: 800 }] }
});
const BIO = (n) => '字某，河东人，举进士，历官州县，所至有声，今在籍待起用，时论惜之。'.repeat(4).slice(0, n);

(async () => {
  installFakeDom();
  const model = installFakeModel(), { asked } = model;
  Object.assign(window.TM, { ScrollAtlasModel: M });
  window.TMMapRealmLayout = {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-proof-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js']);
    const P = await load('ui/workshop/model/proof.js'), C = await load('ui/workshop/model/charges.js'), atlas = await load('ui/adapter/workshop-atlas.js');
    const on = (sc) => P.scale(sc, atlas), read = (raw, sc = BOOK()) => P.read([raw], on(sc));
    // 照一份稿子核一条。读成的条目存一回、取一回再用
    const look = (p, sc) => { const s = on(sc), w = s.weigh(clone(p)); return { ok: w.ok, say: P.say(p, s), gap: P.gap(p, w, s), lazy: P.gap(p, w, s, false), tell: P.tell(p, w, s) }; };
    const turn = (fn, sc = BOOK()) => { fn(sc); return sc; };
    // 一条验收走一遍：怎么说；一步步改下去，每一步合没合、眼下到哪了
    function walk(name, raw, say, steps, base = BOOK()) {
      const { proofs, notes } = read(raw, base), sc = clone(base);
      check(proofs.length === 1 && !notes.length, name + '：读得成，没有要说的：' + J(notes));
      const got = [look(proofs[0], sc)].concat(steps.map(([fn]) => look(proofs[0], turn(fn, sc))));
      check(got[0].say === say, name + '：说的是「' + got[0].say + '」');
      check(!got[0].ok, name + '：开工前不合');
      steps.forEach(([, ok, gap], i) => check(got[i + 1].ok === ok && got[i + 1].gap === gap, name + '：第 ' + (i + 1) + ' 步 ' + J([got[i + 1].ok, got[i + 1].gap])));
      return Object.assign(got, { p: proofs[0] });
    }

    // ———— 数得清 ————
    const push = (...a) => (sc) => { sc.characters.push(...a); };
    let got = walk('新添几位', { in: 'characters', where: { faction: 'f1', party: '清议' }, have: { bio: { min: 20 }, title: true }, more: 2 }, '朝廷、清议的人物多 2 位，位位小传满 20 字、有头衔', [
      [push(person('n1', '丁', { party: '清议', bio: BIO(30) })), false, '多了 1 位，还差 1 位'],
      [push(person('n2', '戊', { party: '清议', bio: BIO(9) })), false, '多了 1 位，戊小传才 9 字'],
      [push(person('n3', '己', { party: '清议', title: ' ', bio: BIO(30) })), false, '多了 1 位，另 2 位不合'],
      [(sc) => { sc.characters[4].bio = BIO(25); }, true, '多了 2 位']
    ]);
    check(got[0].gap === '还没多' && got[0].lazy === '', '没动手的，不必说「还没多」');
    check(/开工 0，眼下 1/.test(got[2].tell) && /「戊」bio 眼下 9，要≥20/.test(got[2].tell) && !/「丙」/.test(got[2].tell), '告诉国师：开工几条、眼下几条、新添的差什么；老的那几位不合的不提：' + got[2].tell);
    walk('减了', { in: '人物', where: { party: '清议' }, more: 1 }, '清议的人物多 1 位', [[(sc) => { sc.characters.shift(); }, false, '反倒少了 1 位'], [push(person('n1', '丁', { party: '清议' }), person('n2', '戊', { party: '清议' })), true, '多了 1 位']]);
    got = walk('指名几位', { in: 'characters', names: ['甲', 'c2', '庚'], where: { alive: true }, have: { bio: true, loyalty: { min: 50, max: 90 } } }, '甲、乙、庚：在世、有小传、忠诚 50～90', [
      [(sc) => { sc.characters[1].bio = BIO(20); sc.characters[1].loyalty = 55; }, false, '还没有庚'],
      [push(person('n1', '庚', { loyalty: 95 })), false, '庚忠诚 95'],
      [push(person('n2', '庚')), true, '']      // 同名的两位，有一位合就算
    ]);
    check(got[0].gap === '还差 乙、庚' && /「庚」不在里头/.test(got[0].tell) && /「c2」bio 是「待补」|「c2」bio 空着/.test(got[0].tell), '占位的话不算填了：' + got[0].tell);
    walk('条条都要', { in: 'troops', where: { faction: '朝廷' }, all: true, have: { commander: true, soldiers: { min: 1000 } } }, '朝廷的兵马，支支有统帅、兵员 1000 以上', [
      [(sc) => { sc.military.initialTroops[1].commander = '乙'; }, false, '边军兵员 800'],
      [(sc) => { sc.military.initialTroops[1].soldiers = '1200'; }, true, '']
    ]);
    walk('至少几条', { in: 'characters', where: { loyalty: '>=60' }, least: 4 }, '忠诚 60 以上的人物不少于 4 位', [[push(person('n1', '丁')), false, '眼下 3 位，还差 1 位'], [push(person('n2', '戊')), true, '眼下 4 位']]);
    walk('一条不留', { in: 'characters', where: { loyalty: { op: '<', value: 30 } }, none: true }, '没有忠诚不过 29 的人物', [[(sc) => { sc.characters[1].loyalty = 30; }, true, '']]);
    walk('去掉几位', { in: 'characters', names: ['乙', '丙'], none: true }, '不再有乙、丙', [[(sc) => { sc.characters.splice(1, 1); }, false, '还有 丙'], [(sc) => { sc.characters.pop(); }, true, '']]);
    got = walk('改过几条', { in: 'characters', names: ['甲', '丙'], have: { bio: { changed: true, min: 20 } } }, '甲、丙：小传改过、满 20 字', [
      [(sc) => { sc.characters[0].bio = BIO(30); }, false, '丙小传没动'], [(sc) => { sc.characters[2].bio = BIO(12); }, false, '丙小传才 12 字'], [(sc) => { sc.characters[2].bio = BIO(22); }, true, '']
    ]);
    check(got[0].gap === '还差 甲、丙' && got[0].lazy === '' && /bio 与开工前一样/.test(got[1].tell), '还没动的说得出是没动');

    walk('只要改过', { in: 'characters', names: ['甲'], have: { title: { changed: true } } }, '甲：头衔改过', [[(sc) => { sc.characters[0].bio = BIO(30); }, false, '甲头衔没动'], [(sc) => { sc.characters[0].title = '侍郎'; }, true, '']]);
    walk('长短与内容各说各的', { in: 'characters', names: ['甲'], have: { bio: { min: 5, max: 15, contains: '晋阳' }, traits: { max: 1 } } }, '甲：小传 5～15 字、里有「晋阳」、特质不过 1 条', [
      [(sc) => { sc.characters[0].traits.pop(); }, false, '甲小传不合'], [(sc) => { sc.characters[0].bio = '晋阳人。' + BIO(20); }, false, '甲小传有 24 字'], [(sc) => { sc.characters[0].bio = '晋阳人也，素寒。'; }, true, '']
    ]);
    walk('一条也没有的，谈不上条条都合', { in: 'characters', where: { faction: '北国', party: '清议' }, all: true, have: { bio: true } }, '北国、清议的人物，位位有小传', [[(sc) => { Object.assign(sc.characters[2], { faction: '北国' }); }, true, '']]);

    // ———— 整卷的一样 ————
    got = walk('重写概述', { have: { overview: { changed: true, min: 20 } } }, '剧本概述改过、满 20 字', [[(sc) => { sc.overview = '新的，'; }, false, '眼下 3 字'], [(sc) => { sc.overview = BIO(22); }, true, '']]);
    check(got[0].gap === '还没动' && got[0].lazy === '', '还没动');
    check(J(read({ in: 'overview', have: { min: 20, changed: true } }).proofs[0].have) === J([['overview', { min: 20, changed: true }]]), '把字段写在 in 里的，算整卷的那一样');
    for (const raw of [{ have: { 'playerInfo.characterName': '丙' } }, { in: 'playerInfo', have: { characterName: '丙' } }]) walk('换主角', raw, '主角是丙', [[(sc) => { sc.playerInfo.characterName = '乙'; }, false, '还没到'], [(sc) => { sc.playerInfo.characterName = '丙'; }, true, '']]);
    walk('路径里写着人名的', { have: { 'characters.丙.bio': { min: 20 } } }, '人物「丙」 · 小传满 20 字', [[(sc) => { sc.characters.unshift(person('n0', '零')); sc.characters[3].bio = BIO(21); }, true, '']]);
    walk('原先没有的一样', { have: { opening: { min: 5 } } }, '开场白满 5 字', [[(sc) => { sc.opening = '新君继位。'; }, true, '']]);

    // ———— 官职、区划、州县 ————
    walk('官职：各级官署的都算', { in: 'officeTree', where: { dept: '中书' }, all: true, have: { holder: true } }, '中书的官职，个个有任职者', [[(sc) => { sc.officeTree[0].subs[0].positions[0].holder = '丙'; }, true, '']]);
    walk('官职：别家的也在', { in: 'positions', where: { faction: 'f2', dept: '南院' }, more: 1 }, '北国、南院的官职多 1 个', [[(sc) => { sc.factions[1].officeTree[0].positions.push({ name: '枢密' }); }, true, '多了 1 个']]);
    walk('任职者写名、写编号都认', { in: 'positions', names: ['中书令'], have: { holder: 'c3' } }, '中书令：任职者是丙', [[(sc) => { sc.officeTree[0].positions[0].holder = '乙'; }, false, '中书令任职者是乙'], [(sc) => { sc.officeTree[0].positions[0].holder = ''; }, false, '中书令没有任职者'], [(sc) => { sc.officeTree[0].positions[0].holder = '丙'; }, true, '']]);
    walk('区划', { in: '区划', where: { faction: '朝廷', level: '省道' }, more: 1 }, '朝廷的省道多 1 处', [[(sc) => { sc.adminHierarchy.player.divisions.push({ id: 'd3', name: '河西', level: 'province' }); }, true, '多了 1 处']]);
    let land = { id: 'm', name: '图卷', factions: [{ id: 'n', name: '北朝' }, { id: 's', name: '南朝' }], map: { width: 400, height: 300, regions: [] } };
    for (const [name, x, ownerId, circuitName] of [['同州', 0, 'n', '北道'], ['华州', 1, 'n', '北道'], ['杭州', 2, 's', '南道']]) {
      const known = [...M.index(land).slices.values()].find((s) => s.label === circuitName);
      land = M.plan(land, Object.assign({ kind: 'draw', id: '', name, ownerId, points: [[0, 0], [80, 0], [80, 60], [0, 60]].map(([a, b]) => [40 + x * 80 + a, 40 + b]) }, known ? { circuitId: known.id } : { circuitName })).next;
    }
    const cede = (name, to) => (sc) => { Object.assign(sc, M.plan(sc, { kind: 'cell', id: M.index(sc).cells.find((c) => c.label === name).id, values: { ownerId: to } }).next); };
    got = walk('州县归谁', { in: 'cells', names: ['同州', '华州'], have: { owner: '南朝' } }, '同州、华州归南朝', [[cede('同州', 's'), false, '华州还归北朝'], [cede('华州', 's'), true, '']], land);
    check(got[0].gap === '还差 同州、华州' && /「华州」owner 是「北朝」，要「南朝」/.test(got[1].tell), '归谁说得出名：' + got[1].tell);
    walk('写势力编号也认', { in: 'map.regions', where: { owner: 's' }, more: 1 }, '南朝的州县多 1 处', [[cede('华州', 's'), true, '多了 1 处']], land);
    walk('一道里的', { in: '地块', where: { circuit: '北道' }, all: true, have: { terrain: '山地' } }, '北道的州县，处处地形是山地', [[(sc) => { sc.map.regions[0].terrain = '山地'; }, false, '华州地形是平原'], [(sc) => { sc.map.regions[1].terrain = 'mountains'; }, true, '']], land);   // 写代号的也认
    check(P.read([{ in: 'cells', where: { owner: '朝廷', circuit: '河东道' }, least: 1 }], on(BOOK())).proofs.length === 1, '还没有舆图的卷，也能说「铺好了该有几处」');
    // 引擎还没装上（开卷就翻开先前记着的单子）：数不出来，不说合，也不说差
    const none = { ...atlas, hasData: () => false }, unseen = P.scale(land, none), w = unseen.weigh(got.p);
    check(/没法核/.test(P.read([{ in: 'cells', least: 1 }], P.scale(land)).notes[0]) && !w.ok && P.say(got.p, unseen) === '同州、华州归南朝' && P.gap(got.p, w, unseen) === '', '引擎没装上：不收新的，记着的也不乱说');
    const held = [{ id: 'g1', text: '两州易手', state: 'now', proofs: [got.p] }], lone = C.report(held, [{ content: '两州易手', status: 'completed' }], unseen, unseen);
    check(lone.list[0].state === 'done' && !lone.list[0].proven && !lone.back.length, '没核成的，不冒充核过');

    // ———— 认得是同一样 ————
    const hits = (where, sc = BOOK(), kind = 'characters') => { const s = on(sc); return s.rows(kind).filter((r) => s.weigh({ in: kind, way: 'each', names: [r.name || r.node.name], where: Object.entries(where) }).ok).map((r) => r.node.name).join(''); };
    check(hits({ faction: '北国' }) === '乙' && hits({ faction: 'f1' }) === '甲丙', '稿子上写编号的、写名的，国师怎么说都认');
    check(hits({ traits: '好学' }) === '甲' && hits({ traits: ['刚直', '好学'] }) === '甲' && hits({ traits: ['刚直', '贪'] }) === '' && hits({ name: ['甲', '乙', '癸'] }) === '甲乙', '成串的：有这一样就算，说了几样要样样有；单样的：是其中一个就算');
    check(hits({ type: '附庸' }, BOOK(), 'factions') === '朝廷' && hits({ loyalty: '20' }) === '乙' && hits({ alive: false }) === '', '写着代号的认得中文；数写成字也认；是否不当字比');
    check(hits({ bio: { contains: '河东' } }) === '甲' && hits({ faction: { not: '朝廷' } }) === '乙' && hits({ bio: { is: '短' } }) === '丙', '含、不是、就是');
    const forms = [{ min: 60 }, '>=60', ' ≥ 60 字', { op: '>=', value: 60 }, { gte: 60 }, { minLength: 60 }, { min: '60' }].map((w) => J(read({ in: 'characters', names: ['甲'], have: { bio: w } }).proofs));
    check(new Set(forms).size === 1 && forms[0].includes('"min":60'), '同一个意思的几种写法，读成一样：' + forms.find((s) => s !== forms[0]));
    check(J(read({ in: 'characters', have: { abilities: { military: { min: 90 }, admin: true } }, more: 1 }, turn((sc) => { sc.characters[0].abilities = { military: 3, admin: 4 }; })).proofs[0].have) === J([['abilities.military', { min: 90 }], ['abilities.admin', true]]), '套着写的，一层层拆开');
    const split = turn((sc) => { sc.events = { base: [{ id: 'a', name: '甲事' }], other: [{ id: 'b', name: '乙事' }] }; }), more = read({ in: 'events', more: 1 }, split).proofs[0];
    check(!look(more, split).ok && look(more, turn((sc) => { sc.events.other.push({ id: 'c', name: '丙事' }); }, clone(split))).ok, '分着几张表放的，合起来数');

    // ———— 写得不成样的 ————
    const no = (raw, re, what, sc) => { const r = read(raw, sc); check(!r.proofs.length && r.notes.length === 1 && re.test(r.notes[0]), what + '：' + J(r)); };
    no('新添三位', /数得出来/, '一句话的');
    no({ in: '不知道', more: 1 }, /没有「不知道」这一类/, '没有这一类');
    no({ in: 'characters', have: { biography: true }, more: 1 }, /「biography」不是 characters 的字段.*bio/, '没有这个字段，说得出有哪些');
    no({ have: { 概述: { min: 9 } } }, /卷里没有「概述」/, '卷里没有这一处');
    no({ in: 'divisions', names: ['晋阳'], have: { population: { min: 9 } } }, /population\.mouths/, '写着一组数的，要指明哪一样');
    no({ in: 'characters', names: ['甲'], have: { bio: { atLeast: 3 } } }, /不是 characters 的字段|认不得/, '认不得的讲究');
    no({ in: 'characters', names: ['甲'], have: { bio: null } }, /认不得/, '空着的要求');
    for (const v of ['许多', '', null]) no({ in: 'characters', names: ['甲'], have: { bio: { min: v } } }, /认不得/, '上下限不是数：' + J(v));
    no({ in: 'characters', all: true }, /have/, '条条都要什么没说');
    no({ in: 'characters', none: true }, /names 或 where/, '一条不留，没说哪几条');
    no({ have: {} }, /什么也没写明/, '什么都没说');
    no({ in: 'characters', all: true, have: { bio: { changed: true } } }, /太多.*names/, '要看改没改过的太多', turn((sc) => { for (let i = 0; i < 70; i++) sc.characters.push(person('m' + i, '民' + i)); }));
    let r = read({ in: 'characters', where: { party: '清议' }, least: 1 });
    check(r.proofs[0].idle && /开工前就合着/.test(r.notes[0]), '开工前就合着的，告诉国师证明不了什么');
    check(P.read(Array(9).fill({ in: 'characters', more: 1 }), on(BOOK())).proofs.length === P.MOST, '至多收几条');
    got = look(read({ in: 'characters', where: { faction: '大朝廷' }, more: 1 }).proofs[0], BOOK());
    check(/势力里没有「大朝廷」/.test(got.tell), '一条也没对上，多半是名写错了，说出来：' + got.tell);
    const odd = [null, undefined, 0, '', '甲', [], {}, [[]], [null], { a: { b: { c: 1 } } }, true, NaN, 1e9, -3, { op: '??' }, { min: null }, { min: '许多' }, { changed: false }], keys = ['in', 'names', 'where', 'have', 'more', 'least', 'all', 'none'];
    for (const base of [{ in: 'characters', where: { party: '清议' }, have: { bio: true }, more: 1 }, { have: { overview: true } }, { in: 'cells', names: ['同州'], have: { owner: 'n' } }]) {
      for (const k of keys) for (const v of odd) {
        const { proofs } = P.read([Object.assign({}, base, { [k]: v }), v], on(base.in === 'cells' ? land : BOOK()));
        for (const p of proofs) { const s = look(p, base.in === 'cells' ? land : BOOK()); if (![s.say, s.gap, s.tell].every((x) => typeof x === 'string' && !/undefined|NaN|\[object/.test(x))) throw new Error('[smoke-workshop-newui-proof] FAIL 怪写法说得不成话：' + J([k, v, s])); }
      }
    }
    check(true, '再怪的写法也不出错');

    // ———— 国师报一回：对进单子，照草稿核过再算 ————
    const A = [{ in: 'characters', where: { party: '清议' }, have: { bio: { min: 20 } }, more: 1 }], IDLE = [{ in: 'characters', least: 1 }];
    const DONE = 'completed', NOW = 'in_progress', WAIT = 'pending', rows = (...a) => a.map(([content, status, accept]) => Object.assign({ content, status }, accept === undefined ? null : { accept }));
    const base = BOOK(), one = turn(push(person('n1', '丁', { party: '清议', bio: BIO(30) })), clone(base)), sees = (l) => J(l.map((x) => C.nameOf(x) + (x.proven ? '讫' : x.state === 'done' ? '勾' : x.state === 'now' ? '正' : '待') + (x.proofs ? x.proofs.length : '')));
    r = C.report([], rows(['补一位', NOW, A], ['核年号', WAIT], ['看一眼', WAIT, []], ['数人物', WAIT, IDLE]), on(base), on(base));
    check(sees(r.list) === J(['补一位正1', '核年号待', '看一眼待', '数人物待1']) && J(r.bare) === J(['核年号']) && r.notes.length === 1, '验收记下了；没写的点出来，写明不验的不算：' + sees(r.list) + J(r.bare));
    r = C.report(r.list, rows(['补一位', DONE], ['核年号', DONE], ['看一眼', WAIT], ['数人物', DONE]), on(base), on(base));
    check(sees(r.list) === J(['补一位正1', '核年号勾', '看一眼待', '数人物勾1']) && J(r.done.map(C.nameOf)) === J(['核年号', '数人物']) && r.todos[0].status === NOW, '没到的退回在办；没有可核的、开工前就合着的只算国师说的：' + sees(r.list));
    check(r.back.length === 1 && r.back[0].gap === '还没多' && /bio ≥20/.test(r.back[0].lack), '差什么，说给国师的、说给人的各一句：' + J(r.back));
    let s = C.report(r.list, rows(['补一位', DONE], ['核年号', DONE], ['看一眼', DONE], ['数人物', DONE]), on(one), on(one));
    check(sees(s.list) === J(['补一位讫1', '核年号勾', '看一眼勾', '数人物勾1']) && s.done.find((x) => x.proven).how === '多了 1 位' && !s.back.length, '后几回不必重写，照头一回记着的核，从那时候算起：' + sees(s.list));
    check(sees(C.unpack(clone(C.pack(s.list.concat(C.add([], ['还有一件'])))))) === J(['补一位讫1', '核年号勾', '看一眼勾', '数人物勾1', '还有一件待']), '存一回、取一回，验收还在，核没核过分得清');
    check(sees(C.redo(C.again(s.list), ['补一位', '核年号'])).startsWith(J(['补一位讫1', '核年号勾']).slice(0, -1)) && sees(C.again(s.list)).startsWith('["补一位待1"'), '折子扔了重算；翻回来，核过的还是核过的');
    let t = C.recheck(s.list, on(base), (x) => x.state === 'done');
    check(sees(t.list) === J(['补一位正1', '核年号勾', '看一眼勾', '数人物勾1']) && t.back.length === 1, '又改坏了的退回在办');
    check(C.recheck(s.list, on(base), () => false).list === s.list && C.report(C.sure(s.list), rows(['补一位', DONE]), on(base), on(base)).back.length === 0, '没叫核的不动；落过笔的不再核');
    const own1 = C.sure(s.list, 7), gone = C.stand(own1, (by) => by === 7);
    check(C.stand(own1, () => undefined) === own1 && C.stand(own1, () => false) === own1 && gone.every((x) => x.state === 'wait' && !x.sure) && sees(C.stand(gone, () => false)) === sees(own1), '落成的那一笔撤了，跟着退回；落回去，跟着算；不认得那一笔的不动');
    check(J(C.sure(own1, 9)) === J(own1) && C.stand(C.report(own1, rows(['补一位', NOW]), on(base), on(base)).list, () => false)[0].state === 'now', '落过的不改记到后一笔名下；国师重又办起来的，也不跟着走');
    check(C.stand(C.takeUp(gone), () => false).filter((x) => x.state === 'done').length === 0, '又开工办它了，就不再跟着那一笔走');
    // 先前那一条重抄一遍，还从先前算起；改了、去掉了，说得出原先是什么
    s = C.report(r.list, rows(['补一位', NOW, clone(A)]), on(one), on(one));
    check(!s.turned.length && J(s.list[0].proofs) === J(r.list[0].proofs), '下一回重抄同一条：不重新起算');
    s = C.report(r.list, rows(['补一位', NOW, [Object.assign({}, A[0], { more: 2 })]]), on(base), on(base));
    check(s.turned.length === 1 && /多 1 位/.test(s.turned[0].was) && /多 2 位/.test(s.turned[0].now), '改了验收，说得出从什么改成什么：' + J(s.turned));
    check(C.report(r.list, rows(['补一位', NOW, []]), on(base), on(base)).list[0].proofs === undefined && J(C.report(r.list, rows(['补一位', NOW, ['随便']]), on(base), on(base)).list[0].proofs) === J(r.list[0].proofs), '写空了是不验；写得不成样的，照先前记着的');
    const mine = C.report(C.takeUp(C.add([], ['补一位'])), rows(['补一位', NOW, A]), on(base), on(base)).list;
    check(mine[0].mine && !C.rewrite(mine, mine[0].id, '补十位')[0].proofs && C.rewrite(mine, mine[0].id, '补一位')[0].proofs, '你改了要办的，验收也得重说');
    check(/「补一位」characters\{party=清议\}/.test(C.orderNote(mine)) && !/头一回报时/.test(C.orderNote(mine)) && /头一回报时/.test(C.orderNote(C.add([], ['补一位']))), '再交代时把记着的验收也说上；没写过的请它写：' + C.orderNote(mine));

    // ———— 席上真跑一轮 ————
    const seat = await seatDock(load, model, BOOK()), { doc, st, dock, say, settled } = seat, strip = (el = dock.el) => el.find((e) => e.has('ag-job'));
    const T = (...a) => ({ name: 'todoWrite', input: { todos: rows(...a) } }), add = (id, name, n) => ({ name: 'applyPush', input: { path: 'characters', value: person(id, name, { party: '清议', bio: BIO(n) }) } }), end = (status) => ({ name: 'finish', input: { status, summary: '办好了。' } });
    const two = [Object.assign({}, A[0], { more: 2 })], OV = [{ have: { overview: { changed: true, min: 20 } } }], write = (n) => ({ name: 'applyEdit', input: { path: 'overview', value: BIO(n) } });
    // 每一回话交到模型手里时，单子什么样
    const views = [], send = globalThis.fetch;
    const rowsNow = (el) => all(strip(el), (e) => e.tagName === 'LI' && ['now', 'wait', 'done'].some((k) => e.has(k))).map((e) => ({ name: ((x) => x.value || x.textContent)(e.find((x) => x.tagName === 'TEXTAREA' || (x.tagName === 'SPAN' && !x.has('ag-yin')))), is: ['now', 'wait', 'done', 'word', 'sent'].filter((k) => e.has(k)).join(), seal: !!e.find((x) => x.has('ag-yin')), yan: all(e, (x) => x.tagName === 'LI').map((x) => (x.has('ok') ? '✓' : '·') + x.children.filter((y) => y.tagName !== 'svg').map((y) => y.textContent).join('｜')), title: e.title || e.dataset.tiao || '' }));
    globalThis.fetch = async (...a) => { views.push(rowsNow()); return send(...a); };
    const N = ['补两位清议的人', '重写概述', '核一遍年号'], table = (a, b, c, x = [], y) => T([N[0], a, x[0]], [N[1], b, y], [N[2], c]);
    model.play([
      [table(NOW, WAIT, WAIT, [two], OV)],
      [add('n1', '丁', 30)],
      [table(DONE, NOW, WAIT)],
      [add('n2', '戊', 9), table(DONE, NOW, WAIT)],
      [{ name: 'applyEdit', input: { path: 'characters.戊.bio', value: BIO(30) } }, table(DONE, NOW, WAIT)],
      [write(22), table(DONE, DONE, NOW)],
      [table(DONE, DONE, DONE), { name: 'removeEntity', input: { path: 'characters.戊' } }, end(DONE)],
      [add('n3', '己', 30), table(DONE, DONE, DONE), end(DONE)]
    ]);
    const first = asked.length;
    let turnEl = await say('把这几件办了');
    const heard = (i) => asked[first + i], trailOf = (el) => all(el, (e) => e.has('job') || e.has('yan')).map((e) => (e.has('job') ? '〔' : '') + e.textContent + (e.find((x) => x.has('ag-yin')) ? '讫' : '')), lines = trailOf(turnEl);
    check(/核一遍年号/.test(heard(1)) && heard(6).split('还没写 accept').length === 2, '没写验收的请它补，只提一回');
    check(/notYet/.test(heard(3)) && /眼下多 1 条（开工 0，眼下 1）/.test(heard(3)) && /「戊」bio 眼下 9，要≥20/.test(heard(4)), '退回时差什么，国师听得到');
    const at = (i) => views[i].map((x) => x.name.replace(/(?:朝廷|清议|剧本概述).*$/, '') + ':' + x.is + (x.seal ? '讫' : ''));
    check(J(views[2][0].yan) === J(['·清议的人物多 2 位，位位小传满 20 字｜多了 1 位，还差 1 位']) && J(views[2][1].yan) === J(['·剧本概述改过、满 20 字']), '正办着的，眼下到哪了跟着数；没动手的只写要什么：' + J(views[2]));
    check(views[3][0].is === 'now,sent' && !views[3][0].seal && views[3][1].is === 'now', '说办讫了、稿子上没到：退回在办：' + J(views[3]));
    check(views[5][0].is === 'done' && views[5][0].seal && !views[5][0].yan.length && /照稿子核过：清议的人物多 2 位/.test(views[5][0].title), '核过的盖「讫」，收成一行，凭什么算办讫悬停看得到：' + J(views[5][0]));
    check(/todos-pending/.test(heard(7)) && /又不合了/.test(heard(7)) && views[7][0].is === 'now,sent', '办成了又改坏的，收不了尾：' + J(at(7)));
    check(lines.includes('〔' + N[0] + '多了 2 位讫') && lines.includes('〔' + N[1] + '讫') && lines.includes('〔' + N[2]) && all(turnEl, (e) => e.has('job')).every((e) => e.has('done')), '步子里：核过的盖「讫」、写上数；只是国师说的不盖：' + J(lines));
    check(lines.filter((x) => /还没办成/.test(x)).length >= 2 && lines.some((x) => x.includes('照稿子核过，「' + N[0] + '」还没办成：多了 1 位，戊小传才 9 字')), '没核到的也写在步子里：' + J(lines));
    check(st.work.entries.length === 3 && !st.charges.length, '折子上三处，单子销了');
    const sum = (el) => el.find((e) => e.has('ag-trail')).find((e) => e.tagName === 'SUMMARY').textContent, head = (el) => strip(el).find((e) => e.has('ag-jh')).textContent;
    check(/办了 3 件/.test(sum(turnEl)) && /^都办了/.test(head()), '有一件只是国师说的，不说「件件办讫」：' + sum(turnEl) + '｜' + head());

    // ———— 停在半道，接着办：多几条还从头一回算起；换了说法的条目不认作原来那条 ————
    button(turnEl, '放弃').click();
    model.play([[add('n1', '丁', 30), table(NOW, WAIT, WAIT, [two], OV)], [table(DONE, NOW, WAIT), end('partial')]]);   // 先动了手才列单子：照样从开工时那份稿子算起
    await say('从头再办一回');
    strip().find((e) => e.has('ag-jh')).click();
    check(J(rowsNow()[0].yan) === J(['·清议的人物多 2 位，位位小传满 20 字｜多了 1 位，还差 1 位']) && !rowsNow()[1].yan[0].includes('｜'), '停下以后翻开单子，眼下到哪了还在：' + J(rowsNow()));
    strip().find((e) => e.has('ag-jh')).click();
    model.play([[table(NOW, WAIT, WAIT, [clone(two)], [{ have: { overview: { changed: true, min: 9 } } }]), add('n2', '戊', 30), table(DONE, DONE, WAIT)], [write(10), table(DONE, DONE, DONE), end(DONE)]]);
    const cont = asked.length;
    button(strip(), '接着办').click();
    await until(() => asked.length > cont, '接着办');
    await settled();
    turnEl = all(st.log, (e) => e.has('ag-t')).pop();
    const again = trailOf(turnEl);
    check(again.includes('〔' + N[0] + '多了 2 位讫') && !st.charges.length, '停过一回，多几位还从头一回开工算起：' + J(again));
    check(again.some((x) => x.includes('「' + N[1] + '」改了验收') && x.includes('满 9 字')) && again.some((x) => x.includes('「' + N[1] + '」还没办成：还没动')), '国师半道改了验收，步子里写着；概述还没动就说办讫，照样退回：' + J(again));

    // ———— 你自己点了办讫的，你说了算 ————
    const own = await seatDock(load, model, Object.assign(BOOK(), { id: 'sc-smoke-proof-2' })), el = own.dock.el;
    own.st.charges = C.report([], rows([N[0], NOW, two], [N[2], DONE]), on(BOOK()), on(BOOK())).list;
    strip(el).find((e) => e.has('ag-jh')).click();
    check(!rowsNow(el)[1].seal && /没有照稿子可核的/.test(all(strip(el), (e) => e.tagName === 'BUTTON' && e.has('ag-jm'))[1].title), '只是国师说的，悬停说得明白');
    strip(el).find((e) => e.tagName === 'BUTTON' && e.has('ag-jm')).click();
    check(rowsNow(el)[0].is === 'done' && rowsNow(el)[0].seal && !own.st.charges.some((x) => x.state !== 'done'), '你点的办讫，盖「讫」：' + J(rowsNow(el)));

    // ———— 空报 ————
    model.play([[T([N[0], DONE, two], [N[1], WAIT, OV])], [T([N[0], DONE], [N[1], WAIT])], [T([N[0], DONE], [N[1], WAIT])], [end('partial')]]);   // 一上来就说办讫了
    const idle = asked.length, empty = await own.say('把这两件办了');
    check(!/回没核到/.test(asked[idle + 2]) && /已经 3 回没核到/.test(asked[idle + 3]), '连着三回空报，提醒它别空转');
    check(J(trailOf(empty)) === J(['照稿子核过，「' + N[0] + '」还没办成：还没多 ×3']), '一样的话只写一行，后面标几回：' + J(trailOf(empty)));
    model.play([[T([N[0], NOW], [N[1], WAIT]), add('n1', '丁', 30), add('n2', '戊', 30), T([N[0], DONE], [N[1], NOW]), write(22), T([N[0], DONE], [N[1], DONE]), end(DONE)]]);
    const live = asked.length;
    button(strip(el), '接着办').click();
    await until(() => asked.length > live, '接着办');
    await own.settled();
    const lastly = all(own.st.log, (e) => e.has('ag-t')).pop();
    check(/办讫 2 件/.test(sum(lastly)) && /^件件办讫/.test(head(el)), '件件核过，才说「件件办讫」：' + sum(lastly) + '｜' + head(el));

    // ———— 折子上舍掉一处 ————
    button(lastly, '放弃').click();
    const val = () => { const v = own.st.folio.verdict.el.find((e) => e.has('due')); return v ? v.textContent : ''; }, off = (i, on) => own.st.folio.sheet.take([i], on);
    model.play([[T([N[0], NOW, two], [N[1], WAIT, OV], ['看一眼官制', WAIT, []])], [add('n1', '丁', 30), add('n2', '戊', 30), T([N[0], DONE], [N[1], NOW], ['看一眼官制', WAIT]), write(22), T([N[0], DONE], [N[1], DONE], ['看一眼官制', NOW]), { name: 'getField', input: { path: 'officeTree' } }], [T([N[0], DONE], [N[1], DONE], ['看一眼官制', DONE]), end(DONE)]]);
    let el3 = await own.say('重新说一件：三样都办了');
    check(trailOf(el3).includes('〔看一眼官制没动稿子') && trailOf(el3).includes('〔' + N[0] + '多了 2 位讫'), '没有可核的，写明其间动没动过稿子：' + J(trailOf(el3)));
    check(!own.st.charges.length && own.st.met.length === 3 && val() === '', '都取着：没有办不足的');
    off(1, false);
    await until(() => val(), '说出哪件办不足');
    check(val() === '照这样落，1 件差事办不足「' + N[0] + '」多了 1 位，还差 1 位', '舍掉一位，折子当场说哪件差事办不足：' + val());
    off(1, true);
    await until(() => !val(), '取回来');
    check(!!own.st.folio.verdict.el.find((e) => e.has('ok')), '取回来，就不说了');
    off(1, false);
    button(el3, '落笔').click();
    await until(() => own.doc.scenario.characters.some((c) => c.name === '戊'), '落笔');
    const card = el3.find((e) => e.has('ag-landed')), chip = button(card, '补足差着的 1 件');
    check(card.textContent.includes('差事没办足：「' + N[0] + '」多了 1 位，还差 1 位') && chip && !own.st.charges.length, '落下以后再说一遍，给一枚接着补的；单子不自己冒出来：' + card.textContent);
    model.play([[add('n4', '辛', 30), T([N[0], DONE]), end(DONE)]]);
    const mend = asked.length;
    chip.click();
    await until(() => asked.length > mend, '接着补');
    check(/1\. 补两位清议的人/.test(asked[mend]) && /验收已记着的/.test(asked[mend]) && /眼下多 1 条（开工 0，眼下 1）/.test(asked[mend]), '接着补的，交代清楚眼下到哪了');
    await own.settled();
    el3 = all(own.st.log, (e) => e.has('ag-t')).pop();
    check(trailOf(el3).includes('〔' + N[0] + '多了 2 位讫') && own.st.work.entries.length === 1, '补一位就够，还从头一回开工时算起：' + J(trailOf(el3)));
    button(el3, '落笔').click();
    await until(() => own.doc.scenario.characters.some((c) => c.name === '辛'), '再落笔');
    check(!/没办足/.test(el3.find((e) => e.has('ag-landed')).textContent) && !own.st.met.length, '办足了，不提');

    // ———— 单子没办完的，落了一半：办不足的退回待办，办足的坐实 ————
    const three = [{ in: 'troops', more: 1 }], army = { name: 'applyPush', input: { path: 'military.initialTroops', value: { id: 't9', name: '新军', faction: '朝廷', soldiers: 900, commander: '甲' } } };
    model.play([[T(['添一支新军', NOW, three], ['改名头', WAIT, [{ in: 'characters', names: ['甲'], have: { title: '侍郎' } }]], ['核一遍年号', WAIT, []]), army, T(['添一支新军', DONE], ['改名头', NOW], ['核一遍年号', WAIT]), { name: 'applyEdit', input: { path: 'characters.甲.title', value: '侍郎' } }, T(['添一支新军', DONE], ['改名头', DONE], ['核一遍年号', WAIT]), end('partial')]]);
    el3 = await own.say('再说一件：添一支新军，给甲改名头');
    const spot = own.st.work.entries.findIndex((d) => /新军/.test(J(d.after)));
    off(spot, false);
    await until(() => val(), '说出哪件办不足');
    button(el3, '只落已有的').click();
    await until(() => own.doc.scenario.characters.some((c) => c.name === '甲' && c.title === '侍郎'), '落一半');
    check(J(own.st.charges.map((x) => [C.nameOf(x), x.state, !!x.sure])) === J([['添一支新军', 'wait', false], ['改名头', 'done', true], ['核一遍年号', 'wait', false]]), '没落下的那件退回待办，落下的坐实：' + J(own.st.charges));
    check(!button(el3.find((e) => e.has('ag-landed')), '补足差着的'), '已在单子上写着的，不另给一枚');
    // 那一笔撤了，靠它办讫的又算没办；落回去，又算办讫。你自己点的不跟着变
    const marks = () => own.st.charges.map((x) => x.state).join();
    own.doc.undo();
    check(marks() === 'wait,wait,wait' && !own.st.charges[1].sure, '撤回那一笔，办讫的退回待办：' + marks());
    own.doc.redo();
    check(marks() === 'wait,done,wait' && own.st.charges[1].sure, '又落回去，照旧算办讫：' + marks());
    strip(el).find((e) => e.has('ag-jh')).click();
    const circle = (i) => all(strip(el), (e) => e.tagName === 'BUTTON' && e.has('ag-jm'))[i];
    circle(1).click(); circle(1).click();
    own.doc.undo();
    check(marks() === 'wait,done,wait', '你自己点成办讫的，撤哪一笔都不变');
    own.doc.redo();
    strip(el).find((e) => e.has('ag-jh')).click();

    // ———— 单子没办完，又说了别的：办讫的不在单子上了，草稿里还是它办的 ————
    model.play([[T(['添一支新军', NOW, three], ['核一遍年号', WAIT, []]), army, T(['添一支新军', DONE], ['核一遍年号', WAIT]), end('partial')]]);
    button(strip(el), '接着办').click();
    await until(() => own.st.folio, '折子上来');
    await own.settled();
    model.play([[{ name: 'applyEdit', input: { path: 'characters.丙.title', value: '主事' } }, end(DONE)]]);
    await own.say('先不管单子：把丙的头衔改成主事');
    check(J(own.st.met.map(C.nameOf)) === J(['添一支新军']) && J(own.st.charges.map((x) => [C.nameOf(x), x.held])) === J([['核一遍年号', true]]), '没办完的搁着，办讫的另记着：' + J(own.st.met));
    off(own.st.work.entries.findIndex((d) => /新军/.test(J(d.after))), false);
    await until(() => val(), '说出哪件办不足');
    check(/「添一支新军」还没多/.test(val()), '落笔前照旧核它：' + val());
    model.play([[{ name: 'removeEntity', input: { path: 'military.initialTroops.新军' } }, end(DONE)]]);
    await own.say('新军不要了，去掉');
    check(!own.st.met.length && !val(), '后来照你的话又改掉的，是改了主意，不算差着');
    button(all(own.st.log, (e) => e.has('ag-t')).pop(), '放弃').click();
    // 拟计划从现在的稿子看起：没落笔的折子作废，里头办讫的几件不算数了
    const halfway = () => [[T(['添一支新军', NOW, three], ['核一遍年号', WAIT, []]), army, T(['添一支新军', DONE], ['核一遍年号', WAIT]), end('partial')]];
    model.play(halfway());
    await own.say('1. 添一支新军\n2. 核一遍年号');
    check(marks() === 'done,wait', '办了一件：' + marks());
    own.st.mode = 'plan';
    model.play([[{ name: 'proposePlan', input: { summary: '一步。', steps: ['改乙的头衔'] } }]]);
    const drawn = await own.say('先拟个计划');
    own.st.mode = 'review';
    check(marks() === 'wait,wait', '草稿作废了，办讫的退回待办：' + marks());
    button(drawn, '不要了').click();
    // 单子没办完，又列了一张新的：办讫的那件照旧要核
    model.play(halfway());
    button(strip(el), '照单办').click();
    await until(() => own.st.folio, '折子上来');
    await own.settled();
    model.play([[T(['改丙的头衔', NOW, []], ['改乙的头衔', WAIT, []]), { name: 'applyEdit', input: { path: 'characters.丙.title', value: '主事' } }, { name: 'applyEdit', input: { path: 'characters.乙.title', value: '主事' } }, T(['改丙的头衔', DONE], ['改乙的头衔', DONE]), end(DONE)]]);
    await own.say('1. 改丙的头衔\n2. 改乙的头衔');
    check(J(own.st.met.map(C.nameOf)) === J(['添一支新军', '改丙的头衔', '改乙的头衔']), '新单子办完了，先前那件也还记着：' + J(own.st.met.map(C.nameOf)));
    own.st.mode = 'plan';
    model.play([[{ name: 'proposePlan', input: { summary: '一步。', steps: ['改丁的头衔'] } }]]);
    const redrawn = await own.say('再拟个计划');
    own.st.mode = 'review';
    check(!own.st.met.length, '草稿作废了，它办成的那几件也不再记着：' + J(own.st.met.map(C.nameOf)));
    button(redrawn, '不要了').click();

    // ———— 单子收了、折子还没落，又说了别的：落笔时照旧核先前那几件 ————
    model.play([[T([N[1], NOW, OV], ['添一支再新军', WAIT, three]), write(24), { name: 'applyPush', input: { path: 'military.initialTroops', value: { id: 't10', name: '再新军', faction: '朝廷', soldiers: 900, commander: '甲' } } }, T([N[1], DONE], ['添一支再新军', DONE]), end(DONE)]]);
    await own.say('这回说的是别的：重写概述，再添一支');
    model.play([[{ name: 'applyEdit', input: { path: 'characters.丙.title', value: '郎中' } }, end(DONE)]]);
    await own.say('顺手把丙的头衔改成郎中');
    off(own.st.work.entries.findIndex((d) => /再新军/.test(J(d.after))), false);
    await until(() => val(), '说出哪件办不足');
    check(/「添一支再新军」还没多/.test(val()), '前一轮办的，后一轮的折子上还认：' + val());

    // ———— 正办着，换了一卷：前一卷的回报不落到这一卷的单子上 ————
    const { createDoc } = await load('ui/workshop/model/doc.js'), other = createDoc(Object.assign(BOOK(), { id: 'sc-smoke-proof-3' })), late = await seatDock(load, model, Object.assign(BOOK(), { id: 'sc-smoke-proof-4' }));
    globalThis.fetch = async (...a) => { const reply = send(...a); late.dock.setDoc(other); return reply; };
    model.play([[T([N[0], NOW, two], [N[1], WAIT, OV])]]);
    late.dock.say('再办两件', { send: true });
    await until(() => late.st.doc === other, '换卷');
    for (let i = 0; i < 20; i++) await tick();
    check(!late.st.charges.length && !late.st.run, '换了一卷，单子是这一卷的：' + sees(late.st.charges));

    console.log('[smoke-workshop-newui-proof] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().then(() => process.exit(0), (err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
