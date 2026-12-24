#!/usr/bin/env node
// 新界面剧本工坊 · 国师随处（web/ui/workshop/model/asks.js、agent/kinds.js）：
//   起手建议照稿子说话——三卷官方兵事「认清 N 支的统领」的 N 就是运行时 resolveCommander 认不出的那几支；
//   照建议把统领改好（写名录里的人、本不归一人的留空），这一条就不再提，运行时也都认得了；
//   势力首领只数真空着的（开局契约先认的 headOfStateIds、leaderCharacterId 写了就不算），诸部一类的话里交代留空；
//   空卷劝「拟」、齐全的卷劝「核」；卷首有开场白劝润色、空着劝拟（连同圈定的那一格）。
//   条目头「请国师」：补全都给，核史实只给史书说得上话的表，润色只给有成段文字的；长文旁空着给拟、有字给润色与续写；
//   折子「全文」：改前改后逐字对照（一段里改几处标几处，生僻字不劈开，巧合的零碎并掉），预览截短了才给。
//   问、讲解、审阅三种只读跑法用的开关名，真国师内核认：脚本化的模型交回答话、讲解、审阅，稿子一字不动；
//   问的时候模型想动手，内核不让，稿子照旧。
// 模块是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import；内核按浏览器写（window.TM），这里把 window 指向全局。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-asks] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const clone = (v) => JSON.parse(J(v));
const official = (name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', name + '（官方）.json'), 'utf8'));

(async () => {
  globalThis.window = globalThis;
  const BA = require(path.join(WEB, 'tm-battle-adapter.js'));
  require(path.join(WEB, 'editor-authoring-agent.js'));
  check(typeof BA.resolveCommander === 'function' && globalThis.TM.AuthoringAgent, '运行时的统领找法、国师内核都装上了');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-asks-'));
  try {
    const load = copyModules(dir, ['ui/workshop/model/asks.js', 'ui/workshop/model/links.js', 'ui/workshop/model/doc.js', 'ui/workshop/model/folio.js', 'ui/workshop/agent/kinds.js', 'ui/adapter/workshop-agent.js']);
    const A = await load('ui/workshop/model/asks.js');
    const L = await load('ui/workshop/model/links.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const K = await load('ui/workshop/agent/kinds.js');
    const F = await load('ui/workshop/model/folio.js');
    const agent = await load('ui/adapter/workshop-agent.js');
    const labels = (sc, ch) => A.chapterAsks(sc, ch).map((a) => a.label);
    const find = (sc, ch, re) => A.chapterAsks(sc, ch).find((a) => re.test(a.label));

    // ---- 兵事：认不出的统领，数目与运行时一致；照建议改好，这一条就不提了 ----
    const unresolved = (sc) => (sc.military.initialTroops || []).filter((t) => t && String(t.commander || '').trim() && !BA.resolveCommander(t.commander, { chars: sc.characters }, t.commanderId).character);
    for (const name of ['天启七年·九月', '绍宋·建炎元年八月', '晚唐·开成五年']) {
      const sc = official(name);
      const n = unresolved(sc).length;
      const ask = find(sc, 'militaryFrontier', /统领/);
      check(n ? ask && ask.label === '认清 ' + n + ' 支的统领' && ask.text.includes(n + ' 支') : !ask, name + '：建议里的数就是运行时认不出统领的兵马数（' + n + '）：' + J(labels(sc, 'militaryFrontier')));
    }
    const tq = official('天启七年·九月');
    const doc = createDoc(clone(tq));
    const roster = L.rosterOf(doc.scenario, 'person');
    const fixed = [];
    doc.transact('照建议改统领', (tx) => {
      doc.scenario.military.initialTroops.forEach((t, i) => {
        if (!t || !String(t.commander || '').trim() || BA.resolveCommander(t.commander, { chars: doc.scenario.characters }, t.commanderId).character) return;
        const segs = ['military', 'initialTroops', i, 'commander'];
        const who = roster.find((r) => r.name.length > 1 && String(t.commander).includes(r.name));   // 注里点了名录里的人：写那人；诸部一类：留空
        for (const op of L.pickOps(segs, L.linkOf(segs), t, who || null)) tx.set(op.segs, op.value);
        fixed.push(who ? who.name : '（留空）');
      });
    });
    check(J(fixed.filter((x) => x !== '（留空）').sort()) === J(['毛文龙', '崔呈秀'].sort()) && fixed.length === 5, '天启五支：两支落到名录里的人（毛文龙、崔呈秀），三支本不归一人、留空：' + J(fixed));
    check(unresolved(doc.scenario).length === 0 && !find(doc.scenario, 'militaryFrontier', /统领/) && labels(doc.scenario, 'militaryFrontier').includes('核兵数与驻地'),
      '改好以后运行时都认得，建议不再提统领，换成核兵数：' + J(labels(doc.scenario, 'militaryFrontier')));
    const east = doc.scenario.military.initialTroops.find((t) => t.name === '东江水师');
    check(BA.resolveCommander(east.commander, { chars: doc.scenario.characters }, east.commanderId).character.name === '毛文龙', '东江水师打仗时用上的是毛文龙本人');

    // ---- 势力首领：只数真空着的 ----
    const wt = official('晚唐·开成五年');
    const blank = wt.factions.filter((f) => !String(f.leader || '').trim());
    const lead = find(wt, 'factionsSociety', /首领/);
    check(blank.length && lead && lead.label === '核 ' + blank.length + ' 方首领' && /留空不补/.test(lead.text), '晚唐首领空着的几方（多是诸部）：劝核不劝补，话里交代本无首领的留空：' + (lead && lead.label));
    const wt2 = clone(wt);
    const i0 = wt2.factions.indexOf(wt2.factions.find((f) => !String(f.leader || '').trim()));
    wt2.factions[i0].headOfStateIds = [];
    check(find(wt2, 'factionsSociety', /首领/).label === '核 ' + (blank.length - 1) + ' 方首领', '写了 headOfStateIds（开局契约先认它）的那一方不算缺');
    const i1 = wt2.factions.findIndex((f, i) => i !== i0 && !String(f.leader || '').trim());
    wt2.factions[i1].leader = wt2.characters[0].name;
    check(find(wt2, 'factionsSociety', /首领/).label === '核 ' + (blank.length - 2) + ' 方首领', '填上名录里的人，又少一方');
    wt2.factions[i1].leader = '查无此人';
    check(find(wt2, 'factionsSociety', /首领/).label === '核 ' + (blank.length - 1) + ' 方首领', '填了名录里没有的人，照样算缺');

    // ---- 人物：所属认不出、小传薄 ----
    const small = { name: '小卷', factions: [{ id: 'f1', name: '甲方', leader: '甲' }],
      characters: [{ id: 'c1', name: '甲', faction: '甲方', bio: '' }, { id: 'c2', name: '乙', faction: '乙方', bio: '寥寥数字' }, { id: 'c3', name: '丙', faction: '甲方', bio: '丙'.repeat(30) }] };
    check(J(labels(small, 'peopleLineages')) === J(['给 2 位补小传', '理清 1 处所属', '添几位要角']), '小卷：两位小传空着或太短、一位所属认不出、人少劝添：' + J(labels(small, 'peopleLineages')));
    small.characters[1].faction = '甲方';
    small.characters.forEach((c) => { c.bio = c.name.repeat(25); });
    check(J(labels(small, 'peopleLineages')) === J(['添几位要角', '给 3 位补立绘']), '小传、所属补齐了就不再提；还没有立绘的，提一句：' + J(labels(small, 'peopleLineages')));
    small.characters.forEach((c) => { c.portrait = 'a.png'; });
    check(J(labels(small, 'peopleLineages')) === J(['添几位要角', '看看还缺什么']), '立绘也齐了：' + J(labels(small, 'peopleLineages')));
    check(J(labels(tq, 'peopleLineages')) === J(['核生死与官职', '看看还缺什么']), '天启人物齐全：劝核开局那年的生死与官职');

    // ---- 空卷劝拟、齐全的劝核；卷首连同圈定的格 ----
    const empty = { name: '白纸' };
    const want = { factionsSociety: '立几方势力', courtInstitutions: '拟一套官制', adminMap: '铺一幅舆图', economyPopulation: '定钱粮大数', militaryFrontier: '拟开局兵马', eventsChronicle: '添开局事件' };
    for (const [ch, l] of Object.entries(want)) check(labels(empty, ch)[0] === l, '空卷 ' + ch + ' 劝「' + l + '」：' + J(labels(empty, ch)));
    const rich = { courtInstitutions: '核任职者', adminMap: '核区划归属', economyPopulation: '核钱粮大数', eventsChronicle: '核事件时序' };
    for (const [ch, l] of Object.entries(rich)) check(labels(tq, ch).includes(l), '天启 ' + ch + ' 劝「' + l + '」：' + J(labels(tq, ch)));
    // 空图劝铺图：势力、虚构、已写着的区划，各有各的说法；有图没区划的才劝拟区划
    const lay = (more) => A.chapterAsks({ name: '白纸', factions: [{ name: '甲' }, { name: '乙' }], ...more }, 'adminMap')[0];
    check(lay().key === 'no-map' && lay().text === A.layAsk({ factions: [{ name: '甲' }, { name: '乙' }] }).text && /经纬/.test(lay().text) && !/先立起|先补足/.test(lay().text), '空图：劝请国师照开局那年开名单、铺整幅图');
    check(/先立起开局时的各方势力/.test(lay({ factions: [] }).text) && /先补足开局时并立的几方势力/.test(lay({ factions: [{ name: '甲' }] }).text), '势力还没立齐：先立势力');
    check(/借一片山川形势相近的真地/.test(lay({ worldKind: 'fictional' }).text) && !/经纬/.test(lay({ worldKind: 'fictional' }).text), '虚构的世道：借真山水，地名自拟');
    check(/区划里已写着的州县照用原名/.test(lay({ adminHierarchy: { 甲: { divisions: [{ name: '某州' }] } } }).text), '区划先写着的：照用原名');
    check(A.chapterAsks({ name: '白纸', factions: [{ id: 'a', name: '甲' }], map: { regions: [{ id: 'r', name: '某地', owner: 'a' }] } }, 'adminMap')[0].label === '拟行政区划', '有图、没有区划：劝拟行政区划');
    const op = A.chapterAsks(tq, 'scenarioOpening')[0];
    check(op.label === '润色开场白' && J(op.pin) === J(['opening']) && op.text.includes('开场白'), '天启有开场白：劝润色，圈定 opening');
    const op0 = A.chapterAsks({ name: '白纸', playerInfo: { characterName: '某甲' } }, 'scenarioOpening');
    check(op0[0].label === '拟开场白' && op0[0].text === A.openingBrief({ playerInfo: { characterName: '某甲' } }) && op0[0].text.includes('「某甲」') && J(labels({ name: '白纸' }, 'scenarioOpening')) === J(['拟开场白', '补时代背景', '补剧本概述']),
      '空着：劝拟，以主角起笔；时代背景、剧本概述一并劝补');
    check(!A.chapterAsks({ name: '卷', background: { era: '某' } }, 'scenarioOpening').some((a) => a.label === '补时代背景'), '时代背景写成了别的样子（不是文字）：不劝补，免得一段话盖掉它');
    check(labels(tq, 'glance')[0] === '讲讲这一卷' && A.chapterAsks(tq, 'glance')[0].kind === 'explain', '总览头一条请国师讲解（只读，不拟话）');
    for (const name of ['天启七年·九月', '晚唐·开成五年', '绍宋·建炎元年八月']) {
      const sc = official(name);
      for (const ch of ['glance', 'scenarioOpening', 'peopleLineages', 'factionsSociety', 'courtInstitutions', 'adminMap', 'economyPopulation', 'militaryFrontier', 'eventsChronicle', 'misc']) {
        const asks = A.chapterAsks(sc, ch);
        check(asks.length >= 1 && asks.length <= 3 && asks.every((a) => a.label && (a.kind === 'explain' || a.text)), name + ' ' + ch + '：一到三条，条条有话');
      }
    }

    // ---- 条目头「请国师」：补全都给；核史实只给史书说得上话的表；润色只给有成段文字的 ----
    const ids = (sc, segs) => A.entryAsks(sc, segs).map((a) => a.id);
    const c0 = tq.characters[0];
    const ch0 = A.entryAsks(tq, ['characters', 0]);
    check(J(ch0.map((a) => a.id)) === J(['fill', 'verify', 'polish']) && ch0.every((a) => J(a.pin) === J(['characters', 0]) && a.hint && a.text.includes('「' + c0.name + '」')),
      '天启人物头一位：补全、核史实、润色三条，都圈定这一条、话里点名：' + J(ch0.map((a) => a.label)));
    check(String(c0.bio || '').trim() && /小传/.test(ch0[2].hint) && /小传/.test(ch0[2].text), '润色那条点出要润的是哪几段（小传在内）：' + ch0[2].hint);
    check(J(ids(tq, ['variables', 0])) === J(['fill', 'polish']), '变量不是史事：不给核史实：' + J(ids(tq, ['variables', 0])));
    const bare = { name: '卷', characters: [{ id: 'c1', name: '丁' }], factions: [{ id: 'f1', name: '某方', description: '   ' }] };
    check(J(ids(bare, ['characters', 0])) === J(['fill', 'verify']) && J(ids(bare, ['factions', 0])) === J(['fill', 'verify']), '没有成段文字（空白不算）：不给润色');
    check(!ids(tq, []).length && !ids(tq, ['characters', 0, 'name']).length && !ids(tq, ['characters', 99999]).length, '整卷、单个字、不存在的条：不给');
    // ---- 舆图上的一处：整幅图、一方、一道、一处各有核、有讲，话里点名；区划那一条缺着的才给补 ----
    const lack = { name: '卷', adminHierarchy: { player: { divisions: [{ name: '甲州' }] } } }, plot = ['adminHierarchy', 'player', 'divisions', 0];
    const spot = (at, admin) => A.mapAsks(lack, at, ['map', 'regions', 3], '甲州', admin);
    check(['world', 'realm', 'slice', 'cell'].every((at) => J(spot(at).map((a) => a.id)) === J(['check', 'tell']) && spot(at).every((a) => J(a.pin) === J(['map', 'regions', 3]) && a.label && a.hint && (at === 'world' || a.text.includes('「甲州」')))), '每一层：核一回、讲一回，圈定这一处');
    check(J(spot('cell', plot).map((a) => a.id)) === J(['check', 'fill', 'tell']) && J(spot('cell', plot)[1].pin) === J(plot) && !spot('blank').length, '一处州县的区划还缺着：另给一条补区划，圈的是区划那一条；空图不给');
    const laid = (more) => A.mapAsks({ ...lack, map: { ground: '晚唐·开成五年——山海诸邦' }, ...more }, 'world', ['map'], '天下'), [turn, ...rest] = laid();
    check(turn.id === 'names' && turn.label === '照年代改地名' && turn.hint.includes('《晚唐·开成五年》') && turn.text.includes('《晚唐·开成五年——山海诸邦》') && /当时的名字/.test(turn.text) && /边界、口数都不动/.test(turn.text) && J(rest.map((a) => a.id)) === J(['check', 'tell']), '借旧地铺出来的图：头一条是照年代改地名，点明借的是哪一卷');
    check(laid({ worldKind: 'fictional' })[0].label === '照本卷改地名' && !/开局那年/.test(laid({ worldKind: 'fictional' })[0].text), '虚构的卷不照年代，照本卷的设定改');
    // ---- 长文旁：空着给拟，有字给润色、续写；不是长文的不给 ----
    const bioSegs = ['characters', 0, 'bio'];
    const pa = A.proseAsks(tq, bioSegs, c0.bio);
    check(J(pa.map((a) => a.id)) === J(['polish', 'extend']) && pa.every((a) => J(a.pin) === J(bioSegs) && /小传/.test(a.text)), '有字的小传：润色、续写，圈定这一格：' + J(pa.map((a) => a.label)));
    const pd = A.proseAsks(tq, bioSegs, '');
    check(pd.length === 1 && pd[0].id === 'draft' && pd[0].label === '请国师拟' && J(pd[0].pin) === J(bioSegs), '空着的小传：请国师拟');
    check(!A.proseAsks(tq, ['openingText'], tq.openingText).length && !A.proseAsks(tq, ['characters', 0, 'name'], c0.name).length && !A.proseAsks(tq, ['background'], { era: '某' }).length,
      '开场白的镜像、名字、写成别的样子的背景：都不给');

    // ---- 折子「全文」：逐字对照 ----
    const side = (d, op) => d.filter((x) => x.op === '=' || x.op === op).map((x) => x.s).join('');
    const shape = (d) => d.map((x) => x.op + x.s).join('|');
    const bio = String(c0.bio);
    const k = bio.indexOf('，', Math.floor(bio.length / 3));
    const polished = bio.slice(0, k) + '；' + bio.slice(k + 1);
    const pairs = [[bio, polished], [bio, bio + '\n后来的事，又添一段。'], [bio, bio], ['', bio], [bio, ''], [null, '新写的'], ['𠀀甲', '𠀁甲'], ['aa', 'aaa'], ['好好', '好'],
      ['天启七年八月入继大统，年十七，性格刚烈', '天启七年八月即位，年方十七，性格刚烈'], ['甲乙丙丁戊', '子丑丙寅卯'], ['字'.repeat(2100) + '甲', '乙' + '字'.repeat(2100) + '丙'], ['A'.repeat(2100), 'B'.repeat(2100)]];
    check(k > 0 && pairs.every(([b, a]) => { const d = F.textDiff(b, a); return side(d, '-') === (b || '') && side(d, '+') === a && d.every((x) => x.s); }), '删的连上相同的正是改前，添的连上相同的正是改后');
    check(shape(F.textDiff(bio, polished)) === shape([{ op: '=', s: bio.slice(0, k) }, { op: '-', s: '，' }, { op: '+', s: '；' }, { op: '=', s: bio.slice(k + 1) }]), '润色改了一个标点：只标那一个');
    check(shape(F.textDiff('天启七年八月入继大统，年十七，性格刚烈', '天启七年八月即位，年方十七，性格刚烈')) === '=天启七年八月|-入继大统|+即位|=，年|+方|=十七，性格刚烈', '一段里改了两处：两处各标各的，中间没改的照常');
    check(shape(F.textDiff('甲乙丙丁戊', '子丑丙寅卯')) === '-甲乙丙丁戊|+子丑丙寅卯', '整句换了、只巧合剩一个相同字：并成一处，不碎');
    check(shape(F.textDiff(bio, bio + '\n后来的事，又添一段。')) === shape([{ op: '=', s: bio }, { op: '+', s: '\n后来的事，又添一段。' }]), '续写：只标尾上添的');
    check(shape(F.textDiff('𠀀甲', '𠀁甲')) === '-𠀀|+𠀁|=甲', '生僻字（两个码元）整字标出，不劈开');
    // 折子上先看的那一截：改动处一字不少，没动的长段略去几字说几字；大半换了的不逐字对照
    const cmp = F.compareText(bio, polished), text = (ops, op) => ops.filter((x) => x.op === op).map((x) => x.s).join('');
    check(cmp.kind === 'edit' && cmp.cut && text(cmp.brief, '-') === '，' && text(cmp.brief, '+') === '；' && cmp.brief.reduce((n, x) => n + (x.op === '…' ? x.n : Array.from(x.s).length), 0) === Array.from(bio).length + 1,
      '改了一个标点：两边各留几个字，略去的字数加得回来：' + shape(cmp.brief).slice(0, 120));
    check(F.compareText('', bio).kind === 'new' && F.compareText(bio, '').kind === 'gone' && F.compareText('甲乙丙丁戊己庚辛', '子丑寅卯辰巳午未申').kind === 'rewrite', '空着的是新写，清空的是删去，大半换了的算重写');
    const two = '一句到这儿完。' + '字'.repeat(30) + '。余下的不必看了，' + '尾'.repeat(40), cl = F.clipText(two, 42);
    check(cl.cut && cl.text === '一句到这儿完。' + '字'.repeat(30) + '。' && J(F.clipText('甲\n乙', 42)) === J({ text: '甲\n乙', cut: false }), '截短断在句末；不必截的原样分段');

    // ---- 三种只读跑法：开关名真内核认，稿子一字不动 ----
    const base = { id: 'sc-asks', name: '冒烟卷', characters: [{ id: 'c1', name: '甲', title: '尚书' }], factions: [{ id: 'f1', name: '朝廷', leader: '甲' }] };
    const script = (rounds) => { let i = 0; return () => Promise.resolve({ toolCalls: rounds[Math.min(i++, rounds.length - 1)] }); };
    const runRO = async (kind, rounds) => {
      const draft = agent.makeDraft(base);
      const before = J(draft);
      const res = await agent.run(draft, '冒烟', Object.assign(K.runFlags(kind), { noMemoryRecall: true, maxIterations: 4, caller: script(rounds) }));
      return { res, same: J(draft) === before, draft };
    };
    const qa = await runRO('qa', [[{ name: 'getField', input: { path: 'factions.0.leader' } }], [{ name: 'submitAnswer', input: { answer: '朝廷的首领是甲。' } }]]);
    check(K.answerOf(qa.res) === '朝廷的首领是甲。' && qa.same, '问：内核交回答话，稿子不动：' + (qa.res && qa.res.stopReason));
    const ex = await runRO('explain', [[{ name: 'submitExplanation', input: { summary: '一卷小剧本。', points: [{ topic: '玩家处境', detail: '扮演甲。' }, { topic: '', detail: '只有一方。' }, { topic: '空', detail: '' }, null] } }]]);
    const e = K.explanationOf(ex.res);
    check(e && e.summary === '一卷小剧本。' && J(e.points) === J([{ topic: '玩家处境', detail: '扮演甲。' }, { topic: '另', detail: '只有一方。' }, { topic: '空', detail: '' }]) && ex.same,
      '讲解：总览一段、逐题；没题的题作「另」、空的去掉；稿子不动：' + J(e));
    const rv = await runRO('review', [[{ name: 'submitReview', input: { summary: '大体可用', findings: [] } }]]);
    check(rv.res && rv.res.review && rv.res.review.summary === '大体可用' && rv.same, '审阅：内核交回审阅报告');
    const sneaky = await runRO('qa', [[{ name: 'applyEdit', input: { path: 'factions.0.leader', value: '乙' } }], [{ name: 'submitAnswer', input: { answer: '答了。' } }]]);
    check(sneaky.same && sneaky.draft.factions[0].leader === '甲' && K.answerOf(sneaky.res) === '答了。', '问的时候模型想改稿，内核不让：稿子照旧');
    check(J(K.runFlags('edit')) === J({ planOnly: false, reviewOnly: false, qaOnly: false, explainOnly: false }) && K.runFlags('plan').planOnly, '动手不开只读的开关；问策开 planOnly');
    check(K.answerOf({ stopReason: 'maxIterations' }) === '' && K.explanationOf({ explanation: { points: [] } }) === null, '没答上来、没讲出东西：空');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-asks] PASS ' + passed);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
