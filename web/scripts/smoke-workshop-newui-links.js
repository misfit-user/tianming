#!/usr/bin/env node
// 新界面剧本工坊 · 关联选择（web/ui/workshop/model/links.js）：
//   认得认不得，照运行时自己的找法逐条比对三卷官方剧本——
//     任职者 ↔ TM.OfficeHolderState.identity，统帅 ↔ TMBattleAdapter.resolveCommander，
//     人物关系的两头 ↔ 开局的 _dispatchScenarioRelations（只认名：写编号的那一头落空），
//     人物的所属势力 ↔ 开局的 _syncCharFactionId（编号为准：标「名与编号不合」的，开局时名被改回编号那一家）；
//     后两支从 tm-patches-start.js 里原样取出来跑。
//   选定落的笔运行时认得：换任职者 OfficeHolderState.read 读出新人；换所属势力开局同步后仍是选的那家；
//   把主角选作本方首领，开局契约认他为元首（currentHead），首领一格只写编号也认；清空了就不认。
//   落在界面上（一个只够这几支编辑器用的假文档）：套着的官职点开、选了任职者、重绘以后那一条照旧开着（原先一重绘就合上）；
//   认不得的那一头标朱字，史上的人（父亲之类）照写不标。
// 工坊的模块是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');
const acorn = require('acorn');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-links] FAIL ' + msg);
  passed++;
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 开局大函数里那种 (function _name(){ … })() 的具名小段：按名取出源码，放进只有 GM、sc 的沙箱里跑
function startBlocks(names) {
  const src = fs.readFileSync(path.join(WEB, 'tm-patches-start.js'), 'utf8');
  const found = new Map();
  (function walk(node) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'FunctionExpression' && node.id && names.includes(node.id.name) && !found.has(node.id.name)) found.set(node.id.name, src.slice(node.start, node.end));
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  })(acorn.parse(src, { ecmaVersion: 'latest' }));
  for (const n of names) if (!found.has(n)) throw new Error('[smoke-workshop-newui-links] tm-patches-start.js 里找不到 ' + n);
  const scripts = new Map(names.map((n) => [n, new vm.Script('(' + found.get(n) + ')();')]));
  return (name, globals) => { scripts.get(name).runInContext(vm.createContext(globals)); return globals; };
}

// 一个只够 h() 与工坊编辑器用的假文档：元素、文字、类名、属性、事件；details 的 open 照属性
function installFakeDom() {
  class Node {}
  class Text extends Node {
    constructor(t) { super(); this.data = String(t); this.parentNode = null; }
    get textContent() { return this.data; }
    remove() { if (this.parentNode) this.parentNode.childNodes = this.parentNode.childNodes.filter((x) => x !== this); this.parentNode = null; }
  }
  class Element extends Node {
    constructor(tag) {
      super();
      Object.assign(this, { tagName: String(tag).toUpperCase(), childNodes: [], parentNode: null, attrs: new Map(), dataset: {}, className: '', listeners: {}, value: '' });
      this.style = { setProperty() {} };
    }
    get classList() {
      const el = this;
      const list = () => el.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { el.className = [...new Set(list().concat(c))].join(' '); },
        remove: (...c) => { el.className = list().filter((x) => !c.includes(x)).join(' '); },
        contains: (c) => list().includes(c),
        toggle(c, on) { const want = on === undefined ? !list().includes(c) : !!on; if (want) this.add(c); else this.remove(c); return want; }
      };
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
    removeAttribute(k) { this.attrs.delete(k); }
    get open() { return this.attrs.has('open'); }
    set open(v) { if (v) this.attrs.set('open', ''); else this.attrs.delete('open'); }
    append(...ns) { for (const n of ns) { const c = n instanceof Node ? n : new Text(n); if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    replaceChildren(...ns) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...ns); }
    remove() { Text.prototype.remove.call(this); }
    get children() { return this.childNodes.filter((c) => c instanceof Element); }
    get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(t) { this.replaceChildren(String(t)); }
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
    removeEventListener() {}
    fire(t) { for (const fn of this.listeners[t] || []) fn({ type: t, target: this, preventDefault() {}, stopPropagation() {} }); }
    has(cls) { return this.className.split(/\s+/).includes(cls); }
    find(fn) { for (const c of this.children) { if (fn(c)) return c; const d = c.find(fn); if (d) return d; } return null; }
  }
  globalThis.Node = Node;
  globalThis.document = { createElement: (t) => new Element(t), createTextNode: (t) => new Text(t), addEventListener() {}, removeEventListener() {} };
}

// 官署树里每个职位，连同它在剧本里的路径
function eachPosition(tree, fn, segs = ['officeTree']) {
  (Array.isArray(tree) ? tree : []).forEach((dept, i) => {
    if (!dept || typeof dept !== 'object') return;
    (Array.isArray(dept.positions) ? dept.positions : []).forEach((p, j) => { if (p && typeof p === 'object') fn(p, segs.concat(i, 'positions', j)); });
    eachPosition(dept.subs, fn, segs.concat(i, 'subs'));
  });
}

(async () => {
  globalThis.window = globalThis;
  const OHS = require(path.join(WEB, 'tm-office-holder-state.js'));
  const BA = require(path.join(WEB, 'tm-battle-adapter.js'));
  const SC = require(path.join(WEB, 'tm-start-contracts.js'));
  const run = startBlocks(['_dispatchScenarioRelations', '_syncCharFactionId']);
  check(typeof OHS.identity === 'function' && typeof BA.resolveCommander === 'function' && typeof SC.inspect === 'function', '运行时的几支找法都装上了');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-links-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    const files = ['path', 'labels', 'catalog', 'doc', 'links', 'glance', 'help', 'asks'].map((f) => 'ui/workshop/model/' + f + '.js')
      .concat(['ui/adapter/workshop-fields.js', 'ui/adapter/workshop-schema.js', 'ui/core/dom.js', 'ui/workshop/views/fields.js']);
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const load = (rel) => import(pathToFileURL(path.join(dir, rel)).href);
    const L = await load('ui/workshop/model/links.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const apply = (doc, ops, label) => doc.transact(label, (tx) => { for (const o of ops) tx.set(o.segs, o.value); });
    const pick = (doc, segs, entry) => apply(doc, L.pickOps(segs, L.linkOf(segs), doc.get(segs.slice(0, -1)), entry), '选');

    // ---- 哪些格是关联 ----
    check(L.linkOf(['officeTree', 0, 'subs', 1, 'positions', 2, 'holder']).idKey === 'holderId' && L.linkOf(['officeTree', 0, 'positions', 2, 'additionalHolders']).multi,
      '套在下级官署里的任职者也认得；兼任的几位是成串的');
    check(L.linkOf(['factions', 3, 'officeTree', 0, 'subs', 1, 'positions', 2, 'holder']).idKey === 'holderId' && !L.linkOf(['factions', 3, 'officeTree', 0, 'holder'])
      && !L.linkOf(['factions', 'x', 'officeTree', 0, 'positions', 2, 'holder']), '一方势力自己官署里的任职者也是关联；官署本身的、路径不成形的不是');
    check(L.linkOf(['events', 'historical', 2, 'linkedChars']).multi && L.linkOf(['events', 2, 'linkedFactions']).kind === 'faction', '事件分桶不分桶，牵涉的人与势力都是成串的关联');
    check(!L.linkOf(['characters', 0, 'career', 0, 'title']) && !L.linkOf(['characters', 'faction']) && !L.linkOf(['playerInfo', 'characterName']), '更深的、不是条目里的、玩家档案（总览里换主角）都不当关联');
    check(L.linkOf(['characters', 0, 'faction']).strict && !L.linkOf(['characters', 0, 'father']).strict && !L.linkOf(['characters', 0, 'party']).strict,
      '所属势力认不出要标；父亲、党派只给名录可选（史上的人、各部同名的党派都不算错）');

    const officialFiles = fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json')).sort();
    check(officialFiles.length >= 3, '官方剧本在（' + officialFiles.length + ' 卷）');
    for (const file of officialFiles) {
      const tag = file.split('（')[0];
      const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
      const chars = sc.characters;

      // 任职者：我们说认得的，运行时认的正是这一位；说认不得的，运行时也认不得（同一种认不得）。
      // 顶层的官署树之外，各方势力自己的官署树（factions.2.officeTree…）也一样认
      const holderSame = { ok: 'resolved', badId: 'invalid-id', missing: 'unrecorded', ambiguous: 'ambiguous' };
      const bad = [];
      let n = 0, nFac = 0;
      const trees = [[sc.officeTree, ['officeTree']]].concat((sc.factions || []).map((f, i) => [f && f.officeTree, ['factions', i, 'officeTree']]));
      for (const [tree, base] of trees) {
        eachPosition(tree, (p, segs) => {
          if (!p.holder && !p.holderId) return;
          n++;
          if (base[0] === 'factions') nFac++;
          const st = L.linkAt(sc, segs.concat('holder'));
          const rt = OHS.identity({ chars }, p.holderId, p.holder);
          if (!st) { bad.push(p.name + '：不当关联'); return; }
          if (rt.status !== holderSame[st.res.status] || (st.res.status === 'ok' && rt.char !== chars[st.res.entry.index])) bad.push(p.name + '：' + st.res.status + '/' + rt.status);
        }, base);
      }
      check(n > 0 && nFac > 0 && !bad.length, tag + '：' + n + ' 个有任职者的职位（各方势力自己官署里的 ' + nFac + ' 个），认得与否都和 OfficeHolderState 一致' + (bad.length ? '；不合：' + bad.slice(0, 5).join('，') : ''));

      // 统帅
      const troops = (sc.military && sc.military.initialTroops) || [];
      const badT = [];
      let nT = 0, offT = 0;
      troops.forEach((t, i) => {
        if (!t || (!t.commander && !t.commanderId)) return;
        nT++;
        const st = L.linkAt(sc, ['military', 'initialTroops', i, 'commander']);
        const rt = BA.resolveCommander(t.commander, { chars }, t.commanderId).character;
        if (st.res.status !== 'ok') offT++;
        if (st.res.status === 'ok' ? rt !== chars[st.res.entry.index] : rt != null) badT.push(t.name + '：' + st.res.status);
      });
      check(!badT.length, tag + '：' + nT + ' 支部队的统帅（' + offT + ' 位认不得、标出）和 resolveCommander 一致' + (badT.length ? '；不合：' + badT.slice(0, 5).join('，') : ''));

      // 人物关系：开局只按名挂到人物身上
      const G = { chars: chars.map((c) => Object.assign({}, c, { relations: undefined })) };
      run('_dispatchScenarioRelations', { sc, GM: G });
      const badR = [];
      let missR = 0;
      (sc.relations || []).forEach((r, i) => {
        for (const [side, other] of [['from', 'to'], ['to', 'from']]) {
          const st = L.linkAt(sc, ['relations', i, side]);
          if (st.res.status === 'ok' && !(G.chars[st.res.entry.index].relations || {})[r[other]]) badR.push(r[side] + '→' + r[other]);
          if (st.res.status === 'missing') { missR++; if (G.chars.some((c) => c.name === r[side] && c.relations && c.relations[r[other]])) badR.push(r[side] + '（认不得却挂上了）'); }
        }
      });
      check(!badR.length, tag + '：' + (sc.relations || []).length + ' 条人物关系，认得的那头开局都挂上了，' + missR + ' 头认不得、开局落空' + (badR.length ? '；不合：' + badR.slice(0, 5).join('，') : ''));

      // 人物的所属势力：开局同步以编号为准，认得的那家正是同步后的那家
      const F = { chars: clone(chars), facs: clone(sc.factions) };
      run('_syncCharFactionId', { GM: F });
      const badF = [];
      chars.forEach((c, i) => {
        if (!c || (!c.faction && !c.factionId)) return;
        const st = L.linkAt(sc, ['characters', i, 'faction']);
        if (st.res.status === 'ok' && (F.chars[i].faction !== st.res.entry.name || F.chars[i].factionId !== st.res.entry.id)) badF.push(c.name);
      });
      check(!badF.length, tag + '：人物的所属势力认得的，开局同步后仍是那一家' + (badF.length ? '；不合：' + badF.slice(0, 5).join('，') : ''));
    }

    // ---- 选定落的笔，运行时认得 ----
    const file = officialFiles.find((f) => f.startsWith('天启')) || officialFiles[0];
    const doc = createDoc(JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8')));
    const sc = doc.scenario;
    const people = L.rosterOf(sc, 'person');
    const summary = () => (SC.inspect(sc).profiles[0] || {}).summary || {};
    const hero = summary();
    const pc = sc.characters.find((c) => c.id === hero.characterId);
    const fi = sc.factions.findIndex((f) => f.id === hero.factionId);
    check(pc && fi >= 0 && hero.roleKind === 'headOfState', '原卷：' + pc.name + ' 是 ' + hero.factionName + ' 的元首');

    // 首领：清空就不认，从名录里选回主角就认；只写编号也认（运行时 currentHead 这样认）
    const leader = ['factions', fi, 'leader'];
    pick(doc, leader, null);
    check(summary().roleKind === 'legacyRole' && L.linkAt(sc, leader).res.status === 'empty' && sc.factions[fi].leaderId === '', '首领清空：名与编号一并清，开局契约不再认他为元首');
    const me = L.searchRoster(people, pc.name).find((r) => r.name === pc.name);
    pick(doc, leader, me);
    check(summary().roleKind === 'headOfState' && sc.factions[fi].leader === pc.name && sc.factions[fi].leaderId === pc.id, '从名录里选回主角：名与编号都写上，又认他为元首');
    doc.remove(['factions', fi, 'leaderId'], '去编号');
    doc.set(leader, pc.id, '只写编号');
    const byId = L.linkAt(sc, leader);
    check(byId.res.status === 'ok' && byId.res.entry.id === pc.id && summary().roleKind === 'headOfState', '首领一格只写人物编号：工坊认得，开局契约也认');
    const rel = L.resolveLink(people, { name: pc.id }, L.linkOf(['relations', 0, 'from']));
    const R = { chars: sc.characters.map((c) => Object.assign({}, c, { relations: undefined })) };
    const other = sc.characters.find((c) => c !== pc && c.name);
    run('_dispatchScenarioRelations', { sc: { relations: [{ from: pc.id, to: other.name, value: 10 }] }, GM: R });
    check(rel.status === 'missing' && !(R.chars[sc.characters.indexOf(pc)].relations || {})[other.name], '人物关系一头写编号：工坊标认不得，开局也挂不上（只认名）');

    // 所属势力：名照手改了、编号没跟上——标「名与编号不合」，开局同步会把名改回编号那家；从名录里选则两处一起换
    const k = sc.characters.findIndex((c, i) => i !== sc.characters.indexOf(pc) && c && c.factionId && c.alive !== false);
    const was = sc.factions.find((f) => f.id === sc.characters[k].factionId);
    const next = sc.factions.find((f) => f.id && f !== was && f.name);
    doc.set(['characters', k, 'faction'], next.name, '手改势力名');
    const typed = L.linkAt(sc, ['characters', k, 'faction']);
    const sync = () => { const S = { chars: clone(sc.characters), facs: clone(sc.factions) }; run('_syncCharFactionId', { GM: S }); return S.chars[k]; };
    check(typed.res.renamed && typed.res.entry.name === was.name && typed.word.includes(was.name) && sync().faction === was.name,
      '只改了名：标「' + typed.word + '」，开局同步果然改回「' + was.name + '」');
    pick(doc, ['characters', k, 'faction'], L.rosterOf(sc, 'faction').find((r) => r.id === next.id));
    const fixed = L.linkAt(sc, ['characters', k, 'faction']);
    check(fixed.res.status === 'ok' && !fixed.res.renamed && !fixed.word && sc.characters[k].factionId === next.id && sync().faction === next.name,
      '从名录里选「' + next.name + '」：名与编号一起换，开局同步后仍是它');

    // 任职者：选了谁，OfficeHolderState 读出的就是谁；清空了不再读出人
    let seat = null;
    eachPosition(sc.officeTree, (p, segs) => { if (!seat && p.holder && p.holderId) seat = { p, segs: segs.concat('holder') }; });
    const holderNow = seat.p.holder;
    const cand = people.find((r) => r.id && !r.dead && r.name !== holderNow && r.index !== sc.characters.indexOf(pc) && sc.characters[r.index].alive !== false);
    pick(doc, seat.segs, cand);
    const read = OHS.read({ chars: sc.characters }, seat.p);
    check(read.primary === sc.characters[cand.index] && read.label === cand.name && seat.p.holderId === cand.id, '「' + seat.p.name + '」改任「' + cand.name + '」：官制读出的正是他');
    doc.set(seat.segs.slice(0, -1).concat('holderId'), 'no-such-id', '编号写坏');
    const stale = L.linkAt(sc, seat.segs);
    const rt = OHS.read({ chars: sc.characters }, seat.p);
    check(stale.res.status === 'badId' && stale.word.startsWith('未匹配') && rt.primary === null && rt.status === 'unresolved',
      '名对、编号写坏：工坊标「' + stale.word + '」——官制也不退回认名（' + rt.label + '）');
    pick(doc, seat.segs, null);
    check(OHS.read({ chars: sc.characters }, seat.p).primary === null && seat.p.holder === '' && seat.p.holderId === '', '任职者清空：名与编号一并清，官制不再读出人');

    // 名录里寻：名起头的排前，编号、头衔也寻得到
    const zhu = L.searchRoster(people, pc.name.slice(0, 1));
    const lead = zhu.findIndex((r) => !r.name.startsWith(pc.name.slice(0, 1)));
    check(zhu.length > 1 && (lead < 0 || zhu.slice(lead).every((r) => !r.name.startsWith(pc.name.slice(0, 1)))), '按字寻：名起头的排在前面');
    check(L.searchRoster(people, pc.id).some((r) => r.index === sc.characters.indexOf(pc)), '按编号寻得到');

    // 撤销：选一次是一笔，撤一次回到原样
    const before = JSON.stringify(sc.factions[fi]);
    pick(doc, leader, people.find((r) => r.name === other.name));
    doc.undo();
    check(JSON.stringify(sc.factions[fi]) === before, '选一次是一笔：撤一次，名与编号一起回到原样');

    // ---- 落在界面上 ----
    installFakeDom();
    const V = await load('ui/workshop/views/fields.js');
    const vdoc = createDoc(JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8')));
    const vsc = vdoc.scenario;
    const ui = { open: new Set(), keys: false };
    const row = (top, segs) => V.fieldRow({ doc: vdoc, top, ui, depth: 0 }, segs, segs[segs.length - 1], vdoc.get(segs));
    const cell = (root, p) => root.find((e) => e.has('ws-f') && e.dataset.path === p);
    const posSegs = ['officeTree', 0, 'positions'];
    const firstSub = (root) => root.find((e) => e.tagName === 'DETAILS' && e.has('ws-sub'));
    let det = firstSub(row('officeTree', posSegs));
    check(det && !det.open && !cell(det, 'officeTree.0.positions.0.holder'), '官职一条条折着，没点开不铺字段');
    det.open = true;
    det.fire('toggle');
    const holderPath = 'officeTree.0.positions.0.holder';
    check(cell(det, holderPath) && cell(det, holderPath).find((e) => e.has('ws-link')), '点开那一条，任职者是一格从名录里选的');
    const newcomer = L.rosterOf(vsc, 'person').find((r) => r.id && !r.dead && r.name !== vsc.officeTree[0].positions[0].holder && r.index > 0);
    const hs = posSegs.concat(0, 'holder');
    apply(vdoc, L.pickOps(hs, L.linkOf(hs), vdoc.get(posSegs.concat(0)), newcomer), '选');
    det = firstSub(row('officeTree', posSegs));
    const face = det && det.open && cell(det, holderPath) && cell(det, holderPath).find((e) => e.has('ws-link'));
    check(face && face.textContent.startsWith(newcomer.name), '选定以后重绘：那一条照旧开着，格子里是「' + newcomer.name + '」');

    const ri = vsc.relations.findIndex((r) => r && !vsc.characters.some((c) => c.name === r.to));
    const relTo = row('relations', ['relations', ri, 'to']);
    const relFace = relTo.find((e) => e.has('ws-link'));
    const relWord = relTo.find((e) => e.has('ws-hint'));
    check(relFace.has('warn') && relWord && relWord.has('bad') && relWord.textContent === '未匹配：人物名录里没有', '关系的一头认不得：朱字标「' + (relWord && relWord.textContent) + '」');
    vdoc.set(['characters', 0, 'father'], '某甲乙丙', '照写');
    const dad = row('characters', ['characters', 0, 'father']);
    check(dad.find((e) => e.has('ws-link')).textContent === '某甲乙丙' && !dad.find((e) => e.has('ws-hint')), '父亲写名录外的人：照写，不标');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-links] PASS ' + passed);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
