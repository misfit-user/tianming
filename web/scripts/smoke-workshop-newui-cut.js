#!/usr/bin/env node
// 新界面剧本工坊 · 分设、划地、并入的手工具（web/ui/workshop/atlas/cut.js、land.js，开在真的舆图页上；引擎是真的，画幅只记交给它画的是什么）。
//   别处来的图（官方卷那样的）也有这三样；勘界、撤除只在自己起的图上。底下分着几处账的一处，说得出为什么动不得。
//   先看后落：点开就描出一片，起名、点新治所、拉大小、换一面，描的跟着变，稿子一个字没动；落下的正是描着的那一片，一笔撤得回。
//   边写名字界线不跳、那一格不重写；割不成的说缘故，上一回描的褪了色留着；没起名的不落。
//   划地划出、划来都行，点四邻里的一处就是；并入只收同一方的，点了别家的说得出先做什么。
//   开着的时候稿子变了，照新稿重割；动着的那一处没了，手上的作罢。Esc 收起，什么也没留下。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
const { base } = require('./lib/workshop-fake-ground.js');
const M = require('../workshop-atlas/scroll-atlas-model.js'), S = M.shape, V = M.survey;

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-cut] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v), mute = () => {}, near = (a, b, d) => Math.abs(a - b) <= d;

// 六列四行的小图：左三列归旧主的西道，右三列归旧主的东道；卯行右三格另归新主的南道。丑三底下分着两处账
const scroll = () => {
  const b = base(), south = b.map.regions.filter((r) => /^卯[四五六]$/.test(r.name)), ids = south.map((r) => r.id), east = b.adminHierarchy.old.divisions[1];
  for (const r of south) Object.assign(r, { owner: 'new', factionId: 'new', circuitId: '南道', circuitName: '南道', parentId: '南道' });
  b.map.circuitRegistry[1].memberRegionIds = b.map.circuitRegistry[1].memberRegionIds.filter((x) => !ids.includes(x));
  b.map.circuitRegistry.push({ id: '南道', key: '南道', name: '南道', memberRegionIds: ids });
  b.factions.push({ id: 'new', name: '新主', color: '#3f6f8f' });
  b.adminHierarchy.new = { factionId: 'new', factionName: '新主', divisions: [{ id: 'p-南道', name: '南道', level: 'province', mapRegionId: '南道', children: east.children.filter((d) => ids.includes(d.mapRegionId)) }] };
  east.children = east.children.filter((d) => !ids.includes(d.mapRegionId));
  const many = b.adminHierarchy.old.divisions[0].children.find((d) => d.name === '丑三');
  many.children = ['甲城', '乙城'].map((n) => ({ id: 'd-' + n, name: n, population: 50000, children: [] }));
  return Object.assign(b, { id: 'cut-smoke', name: '小图', playerInfo: { factionId: 'old', factionName: '旧主' } });
};

(async () => {
  installFakeDom();
  let view = null;
  window.TM = { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {}, ScrollAtlasView: {
    terrainKey: () => ({ color: '', path: '' }),
    create: (_canvas, api) => (view = { api, framed: [], set(idx, scene) { this.idx = idx; this.scene = scene; return false; }, fit(cells, around) { if (cells) this.framed.push([cells.length, (around || []).length]); }, readCamera: () => null, restoreCamera: mute, look: mute, sight: () => null,
      cover: mute, zoom: mute, flyTier: mute, reveal: mute, light: mute, nudge: mute, repaint: mute, dispose: mute, realmPaint: (c) => c, circuitPaint: () => '', hasShape: () => true, selection: () => ({ step: 0 }), clearPoint: mute })
  } };
  window.TMMapRealmLayout = {};
  window.TMAtlasTitleCore = {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-cut-'));
  try {
    const load = copyModules(dir, ['ui/workshop/atlas/atlas.js', 'ui/workshop/views/shell.js']);
    const { createDoc } = await load('ui/workshop/model/doc.js'), { createAtlas } = await load('ui/workshop/atlas/atlas.js'), { newUiState } = await load('ui/workshop/views/shell.js');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const each = (root, fn, out = []) => { for (const c of root.children) { if (fn(c)) out.push(c); each(c, fn, out); } return out; };
    const open = async (sc, name) => {
      const doc = createDoc(JSON.parse(J(sc))), slot = document.createElement('div'), notes = [], ui = Object.assign(newUiState(), { chapter: 'adminMap' });
      document.body.append(slot);
      ui.sel.set('map.regions', M.index(doc.scenario).cells.find((c) => c.label === name).i);
      const atlas = await createAtlas({ session: { book: 'mine' }, navigate: mute, notice: mute });
      const mount = () => atlas.mount(slot, 'map', { doc, ui, notice: (...x) => notes.push(x), focus: mute, leaf: () => ({ at: 1, of: 1, prev: '', next: '', turn: mute }) });
      mount();
      const by = (cls) => slot.find((e) => e.has(cls)), input = (fk) => slot.find((e) => e.dataset.fk === fk), button = (label) => each(by('wa-foot'), (e) => e.tagName === 'BUTTON').find((e) => e.textContent === label);
      const slip = (face) => each(slot, (e) => e.has('ws-pick')).find((e) => e.parentNode.children.includes(face));
      const tools = () => each(slot, (e) => e.tagName === 'BUTTON' && String(e.dataset.fk).startsWith('tool-')).map((e) => e.textContent + (e.has('on') ? '○' : '')).join(' ');
      return { doc, atlas, slot, notes, by, input, button, tools, see: () => by('wa-ti').textContent + ' / ' + by('wa-qian').children[1].textContent, body: () => by('wa-body').textContent, err: () => by('wa-err').textContent, hint: () => by('wa-mode').textContent,
        // 签上那一行话：[语气, 说什么]
        say: () => { const e = each(by('wa-body'), (x) => x.has('wa-say')).pop(); return [['ok', 'bad'].find((c) => e.has(c)) || '', e.textContent]; },
        press: (key, init) => by('wa').fire('keydown', Object.assign({ key, target: by('wa-canvas') }, init)),
        tap: (name, spot = null) => view.api.choose(view.idx.byName.get(name)[0], spot),
        type: (text, init) => { const el = input('cut-name'); el.value = text; el.fire('input', init); },
        pull: (n) => { const el = input('cut-size'); el.value = String(n); el.fire('input'); },
        // 点开一格，挑写着 word 的那一样
        pick: (fk, word) => { const face = input(fk); face.click(); each(slip(face), (e) => e.tagName === 'BUTTON').find((e) => e.textContent.startsWith(word)).click(); },
        // 名录里没有的，照写
        write: (fk, word) => { const face = input(fk); face.click(); const box = each(slip(face), (e) => e.tagName === 'INPUT')[0]; box.value = word; box.fire('input'); box.fire('keydown', { key: 'Enter' }); },
        // 指着图上一处，边上那张小签写什么；从别处点一处州县过来
        tip: (name) => { view.api.hover(null); view.api.hover(view.idx.byName.get(name)[0], [10, 10]); return by('wa-tip').textContent; },
        visit: (name) => { ui.sel.set('map.regions', view.idx.byName.get(name)[0].i); mount(); } };
    };
    // 一处的地界，写进稿子的一圈首尾相接，这里去掉末了重的那一点，好与描着的比
    const ground = (sc, name) => S.polygons(M.index(sc).byName.get(name)[0].r).map((p) => p.map((r) => (J(r[0]) === J(r[r.length - 1]) ? r.slice(0, -1) : r))), patch = () => view.scene.patch, seat = (fresh) => view.scene.seats.find((s) => !!s.fresh === fresh), middle = (polys) => V.heart(polys), size = (polys) => V.area(polys) / 1e4;   // 一格算一

    // 那一行话：哪一面几成、大约多少万口（一格十万口，照地分）、归谁
    const said = (p, head, folk, tail) => { const [a, n, b] = p.say()[1].split('，'); return p.say()[0] === 'ok' && a === head && n.endsWith('万口') && near(parseFloat(n), folk, .15) && b === tail; };

    // ———— 分设 ————
    const p = await open(scroll(), '丑二'), was = J(p.doc.scenario);
    check(p.see() === '丑二 / 州县' && p.tools() === '分设 划地 并入', '别处来的图：分得、划得、并得；勘界、撤除不开（' + p.tools() + '）');
    p.input('tool-split').click();
    check(p.tools() === '分设○ 划地 并入' && p.see() === '丑二 / 分设' && document.activeElement === p.input('cut-name') && J(view.framed.pop()) === '[1,0]', '点开分设：整张签都是它的，光标等着起名，镜头收到这一处');
    const first = patch();
    check(!first.faint && near(size(first.polys), .4, .02) && J(p.doc.scenario) === was, '还没起名就先描出一片，占四成；稿子一个字没动');
    check(seat(true).name === '未名' && V.inside(first.polys, seat(true).at) && seat(false).name === '丑二' && !V.inside(first.polys, seat(false).at) && V.inside(ground(p.doc.scenario, '丑二'), seat(false).at) && view.idx.cells[seat(false).i].label === '丑二', '新旧两处治所都标着：新的在割出的一片里，旧的在留下的一片里');
    check(p.say()[0] === 'ok' && /面四成，4万口。$/.test(p.say()[1]) && p.input('cut-size').value === '40' && p.hint().includes('四成'), '签上写着哪一面、几成、多少口：' + p.say()[1]);

    p.atlas.turn(1);
    check(p.see() === '丑二 / 分设' && p.by('wa-bi').disabled && p.tip('丑二').includes('新治所设在这里') && !p.tip('寅二').includes('点一下'), '割着的时候不翻页、不点染；指着它自己，说点一下就把新治所设在这里');
    // 起名：边写边看，界线不动，那一格也不重写
    const box = p.input('cut-name');
    for (const t of ['新', '新丰', '新丰县']) p.type(t);
    await wait(320);
    check(seat(true).name === '新丰县' && J(patch().polys) === J(first.polys) && p.input('cut-name') === box, '写上「新丰县」：图上的名字跟着写，界线一点没跳，正写着的那一格还是原来那一格');
    const held = view.scene;
    p.type('新丰县x', { isComposing: true });
    await wait(320);
    check(view.scene === held, '拼音还没拼完，不拿半截字去割');
    box.value = '丑三';
    box.fire('compositionend');
    await wait(320);
    check(p.say()[0] === 'bad' && p.say()[1].includes('已经有「丑三」') && p.button('分设').disabled && patch().faint, '拼完是个用着的名字：说得出重名，落不了笔，描的褪了色');
    // 刚写上个用着的名字，不等描出来就回车：没落成，手上的都还在
    p.type('丑三');
    p.input('cut-name').fire('keydown', { key: 'Enter' });
    check(p.doc.editCount() === 0 && p.see() === '丑二 / 分设' && p.err().includes('已经有「丑三」') && p.input('cut-name').value === '丑三' && p.button('分设').disabled, '抢着回车也落不进重名的：手上的都还在，说得出缘故');
    p.type('新丰县');
    await wait(320);

    // 点图：新治所落在哪儿
    p.tap('丑二', [180, 180]);
    check(J(seat(true).at) === '[180,180]' && middle(patch().polys)[0] > 150 && middle(patch().polys)[1] > 150 && p.input('cut-side').textContent === '图上点的那一处', '在它里头点东南角：新治所就在那一点，割的是那一角');
    const spot = J([patch(), seat(true)]);
    p.tap('寅二', [150, 250]);
    check(J([patch(), seat(true)]) === spot && p.notes.pop()[0] === '点在「丑二」里头，才是给新治所定地方', '点到外头：描的没动，说该点哪儿');
    // 大小：拉着尺子
    p.pull(30); p.pull(25);
    await wait(130);
    check(near(size(patch().polys), .25, .02) && /二成半/.test(p.say()[1]) && !p.button('分设').disabled, '尺子拉到二成半，描的也是二成半：' + size(patch().polys));
    const small = J(patch().polys);
    p.pull(80);
    await wait(130);
    const told = p.say();
    check(told[0] === 'bad' && /圈不进「新丰县」又留得住「丑二」的治所：最多割得出.+。/.test(told[1]) && p.button('分设').disabled && J(patch().polys) === small && patch().faint && p.hint().includes('割不成'), '八成割不出：说最多几成，上一回描的褪了色留着：' + told[1]);
    // 换一面
    p.pick('cut-side', '北面');
    check(patch() === null && p.say()[0] === 'bad', '还照八成往北割，割不出，不拿旧的一片充数：' + p.say()[1]);
    p.pull(35);
    await wait(130);
    check(middle(patch().polys)[1] < 135 && J(seat(true).at) !== '[180,180]' && p.input('cut-side').textContent === '北面' && /^北面三成半/.test(p.say()[1]), '指明往北割三成半：点过的那一点作罢');
    p.tap('丑二', [180, 180]);
    check(middle(patch().polys)[1] > 150 && !patch().faint && p.input('cut-side').textContent === '图上点的那一处', '又点了东南角：照点的割，不再管往北');
    p.pick('cut-side', '北面');
    // 隶属：另立一道
    p.pick('cut-circuit', '东道');
    check(p.input('cut-circuit').textContent === '东道', '可以改隶本方别的一道');
    const seen = J(patch().polys);
    p.press('Enter', { ctrlKey: true });
    p.press('Enter', { target: p.button('收起') });
    check(J(p.doc.scenario) === was && p.doc.editCount() === 0, '看了半天，稿子一个字没动；Ctrl 回车、在别的钮上回车都不算落笔');
    p.press('Enter');
    const now = p.doc.scenario, cut = M.index(now).byName.get('新丰县')[0];
    check(p.doc.editCount() === 1 && J(ground(now, '新丰县')) === seen && cut.slice.label === '东道' && !M.audit(now).problems.length, '回车落笔：写进去的正是描着的那一片，隶属东道');
    check(p.see() === '新丰县 / 州县' && !patch() && p.notes.pop().slice(1).map(J).join() === '"ok",{"back":true}', '签停在新立的一处，告示上就能撤回');
    p.doc.undo();
    p.atlas.light();
    check(J(p.doc.scenario) === was && !M.index(p.doc.scenario).byName.has('新丰县'), '撤销：一字不差');

    // 没起名不落；Esc 收起什么也不留
    const q = await open(scroll(), '丑二');
    q.input('tool-split').click();
    q.press('Enter');
    check(q.doc.editCount() === 0 && q.err().includes('起个名') && document.activeElement === q.input('cut-name'), '没起名不落笔，光标回到名字那一格：' + q.err());
    q.press('Escape');
    check(q.see() === '丑二 / 州县' && !patch() && !q.err() && q.doc.editCount() === 0, 'Esc 收起：回到那一处的签，图上不留痕');

    q.input('tool-split').click();
    q.tap('丑二', [130, 170]);
    check(document.activeElement === q.input('cut-name') && J(seat(true).at) === '[130,170]', '先点了地方、还没起名：光标去名字那一格等着');
    q.type('未名');
    q.write('cut-circuit', '新道');
    q.button('分设').click();
    const plain = M.index(q.doc.scenario).byName.get('未名')[0];
    check(plain.slice.label === '新道' && q.see() === '未名 / 州县', '名录里没有的道，照写就新设一道');
    q.input('tool-split').click();
    check(patch() && !patch().faint && seat(true).name === '未名', '图上真有一处叫「未名」的：没起名照样描得出');
    q.input('tool-split').click();
    check(q.see() === '未名 / 州县' && !patch() && q.tools() === '分设 划地 并入', '再点一下那个词，就收起来');
    q.input('tool-split').click();
    q.visit('丑二');
    check(q.see() === '丑二 / 州县' && !patch(), '从别处点了另一处过来：手上的作罢');
    q.doc.undo();
    q.atlas.light();

    // ———— 划地 ————
    q.input('tool-annex').click();
    const kin = [...view.scene.marks.named].map((i) => view.idx.cells[i].label).sort().join();
    check(kin === ['丑一', '丑三', '子二', '寅二'].sort().join() && !patch() && q.button('划地').disabled && J(view.framed.pop()) === '[1,4]', '点开划地：四邻都写着名字、框进镜头，还没说划给谁就没得落');
    q.tap('卯五');
    check(q.notes.pop()[0] === '「卯五」不挨着「丑二」' && !patch(), '点一处不挨着的：说明白，不当真');
    q.tap('寅二', [150, 250]);
    const give = patch();
    check(q.tip('丑一').includes('点一下，划给它') && !q.tip('卯五').includes('点一下') && seat(false).name === '丑二', '指着邻州，说点一下就划给它；割的是丑二，它的治所标着');
    check(view.scene.marks.on.has(view.idx.byName.get('寅二')[0].i) && near(size(give.polys), .3, .02) && middle(give.polys)[1] > 160 && said(q, '南面三成', 3, '归「寅二」。'), '点寅二：把丑二南面的三成划给它（' + q.say()[1] + '）');
    q.input('cut-take').click();
    const take = patch();
    check(middle(take.polys)[1] < 235 && seat(false).name === '寅二' && said(q, '「寅二」北面三成', 3, '归「丑二」。') && q.hint().includes('划来「寅二」'), '改作划来：割的是寅二北面（' + q.say()[1] + '）');
    q.pull(20);
    await wait(130);
    const fifth = patch().polys, before = J(q.doc.scenario);
    check(near(size(fifth), .2, .02) && J(q.doc.scenario) === before, '划来两成');
    q.button('划地').click();
    check(q.doc.editCount() === 1 && near(size(ground(q.doc.scenario, '丑二')), 1.2, .02) && near(size(ground(q.doc.scenario, '寅二')), .8, .02) && q.see() === '丑二 / 州县', '落笔：丑二大了两成，寅二小了两成，签还停在丑二');
    q.doc.undo();
    q.atlas.light();

    // ———— 并入 ————
    const r = await open(scroll(), '寅四');
    r.input('tool-merge').click();
    r.tap('卯四');
    check(r.notes.pop()[0] === '「卯四」属新主：先改归一方，再并' && !patch() && r.doc.editCount() === 0, '点了别家的：说先改归一方');
    r.tap('丑四');
    check(near(size(patch().polys), 1, 1e-6) && !view.scene.seats.length && r.say()[1] === '「寅四」10万口并过去，合起来20万口。' && r.hint().includes('并进「丑四」'), '点丑四：整块描着，说得出合起来多少口（' + r.say()[1] + '）');
    r.pick('cut-into', '寅三');
    check(r.hint().includes('并进「寅三」') && document.activeElement === r.by('wa-canvas'), '从名录里挑也行；挑完光标回到图上，回车就落笔');
    r.tap('丑四');
    r.press('Enter');
    check(r.doc.editCount() === 1 && !M.index(r.doc.scenario).byName.has('寅四') && near(size(ground(r.doc.scenario, '丑四')), 2, 1e-6) && r.see() === '丑四 / 州县', '回车并过去：两块合成一块，签停在丑四');
    r.doc.undo();
    r.atlas.light();

    // 只挨着一处的不必再点；隔着水的并得，划不得
    const isle = await open(scroll(), '岛');
    isle.input('tool-merge').click();
    check(isle.say()[1] === '「岛」10万口并过去，合起来20万口。' && isle.hint().includes('并进「丑六」'), '只挨着一处：点开就描好了，隔着水也并得');
    isle.input('tool-annex').click();
    check(!patch() && /「岛」四面都没有共界的州县/.test(isle.body()) && !isle.button('划地'), '隔着水的划不过去，说一句就够');
    // 图上挨着、名单里没登记作邻州的：不列，点了说得出缘故。丑二的治所挪到西北，图上记着的「旧县」还在它外头
    const far = scroll(), row = (n) => far.map.regions.find((x) => x.name === n), cross = (a, b) => { row(a).neighbors = row(a).neighbors.filter((x) => x !== 'old-' + b); };
    cross('丑二', '子二');
    cross('子二', '丑二');
    row('丑二').referenceSeat = [125, 125];
    far.map.geographicReferences = [{ name: '旧县', xy: [108, 108] }];
    const u = await open(far, '丑二');
    u.input('tool-annex').click();
    u.tap('子二');
    check(!view.scene.marks.named.has(view.idx.byName.get('子二')[0].i) && u.notes.pop()[0] === '「子二」没登记作「丑二」的邻州', '没登记作邻州的：不列在里头，点了说明白');
    // 名字是图上记着的旧址：新治所就落在那儿，割得出多大随地势，尺子跟着走
    u.input('tool-split').click();
    const full = u.input('cut-size').value;
    u.type('旧县');
    await wait(320);
    check(J(seat(true).at) === '[108,108]' && J(seat(false).at) === '[125,125]' && u.say()[1].endsWith('。「旧县」图上记着，新治所就落在旧址。') && full === '40' && u.input('cut-size').value === '15' && near(size(patch().polys), .15, .03), '写上「旧县」：图上记着它，新治所落在旧址，尺子跟到引擎割的那么大（' + u.say()[1] + '；尺子 ' + u.input('cut-size').value + '）');

    // 划给别方的，说得出归了哪一家
    const t = await open(scroll(), '寅五');
    t.input('tool-annex').click();
    t.tap('卯五');
    check(/，归「卯五」（新主）。$/.test(t.say()[1]), '划给别家的，写明是哪一家：' + t.say()[1]);
    // 开着的时候稿子变了：照新稿重割
    const old = J(patch().polys);
    t.doc.applyPaths(...((x) => [x.next, x.paths, '国师落笔', {}])(M.plan(t.doc.scenario, { kind: 'annex', id: 'old-寅五', into: 'old-寅六', share: .3 })));
    t.atlas.light();
    check(t.tools() === '分设 划地○ 并入' && J(patch().polys) !== old && near(size(patch().polys), .3 * .7, .02), '开着时那一处被国师划小了：照小了的重割三成');
    // 指着的邻州没了：重挑
    t.doc.applyPaths(...((x) => [x.next, x.paths, '国师落笔', {}])(M.plan(t.doc.scenario, { kind: 'merge', id: 'old-卯五', into: 'old-卯六' })));
    t.atlas.light();
    check(!patch() && t.hint().includes('点一处邻州') && !t.say()[1] && t.tools() === '分设 划地○ 并入', '指着的那处邻州并走了：等着另点一处');
    // 动着的那一处没了：手上的作罢
    t.doc.applyPaths(...((x) => [x.next, x.paths, '国师落笔', {}])(M.plan(t.doc.scenario, { kind: 'merge', id: 'old-寅五', into: 'old-丑五' })));
    t.atlas.light();
    check(!patch() && !/划地/.test(t.see()), '那一处并走了：手上的作罢，签退到它原先的道（' + t.see() + '）');

    // 分着几处账的
    const m = await open(scroll(), '丑三');
    check(m.tools() === '' && /「丑三」图上画作一块，底下却分着几处的账（甲城、乙城），/.test(m.body()), '底下分着几处账的，不给这几样，说清缘故');
    for (const x of [p, q, r, isle, u, t, m]) x.atlas.dispose();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-cut] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
