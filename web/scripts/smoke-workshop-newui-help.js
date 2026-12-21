#!/usr/bin/env node
// 新界面剧本工坊 · 字段说人话（web/ui/workshop/model/help.js、web/ui/adapter/workshop-schema.js、catalog.groupFields）：
//   人物一类的提示、下拉选项与取值范围照内核的人物字段规格（web/tm-char-full-schema.js，原样载入）；
//   下拉给的几种正是运行时认的：事件五类照开局契约 eventRows 收得到、回合单位照 normalizeTimeConfigFromGameSettings 各算出不同的天数
//   （两支函数从内核源码原样取出来跑）；原卷的别写（「君主」、male）照同义项称；
//   三卷官方剧本的人物数值都落在给的范围里（品级 0 是不入品级，不算超出），开卷不会满屏报超出；
//   编号与程序自记的键归末一组折起，别的组里不再有。
//   官署树（顶层的与各方势力自己的）：三卷里每个键都有中文名；权限、专项权限的称呼与推演的职权舆图（tm-office-powermap.js）一致，
//   下拉不列的权限值舆图也照原样（认不得）；职类的别写在推演里与它同义的那一项起一样的作用（_officeApplyBindingHint，原样取出来跑），
//   不在下拉的推演也不认；在任状态、月俸发什么照发俸（TM.PublicTreasury.payrollItems）的认法。
//   区划：三卷里每个键都有中文名；「分税目改设」底下的税目编号照运行时的税目表（tm-fiscal-engine.js taxPolicyCatalog，原样载入）
//   称名，表里没有的（推演不认的改设）注明。级别的下拉照推演舆图的叫法（phase8-formal-map.js cleanDisplayValue），区划类型的下拉
//   照方志称这一处的叫法（同文件 regionLevel）——两支都原样取出来跑；认不得的英文写法方志只称「政区」，下拉注「原值」；
//   三卷里每一处区划的级别都在下拉里，区划类型不在下拉的注「原值」。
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
  if (!cond) throw new Error('[smoke-workshop-newui-help] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

// 钱粮引擎原样载入（只要它的税目表 taxPolicyCatalog）
function fiscalEngine() {
  const ctx = { console, Math, JSON, Date, Object, Array, String, Number, Boolean, RegExp, isFinite, isNaN, parseInt, parseFloat,
    Promise, Symbol, Map, Set, WeakMap, WeakSet, Error, TypeError, RangeError, setTimeout: () => 0, clearTimeout: () => {} };
  ctx.window = ctx; ctx.global = ctx; ctx.globalThis = ctx;
  ctx.TM = { errors: { capture() {}, captureSilent() {} } };
  ctx.GM = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(WEB, 'tm-fiscal-engine.js'), 'utf8'), ctx, { filename: 'tm-fiscal-engine.js' });
  return ctx.FiscalEngine;
}

// 从内核源码里按名取出函数（套在 IIFE 里的也找；function 声明与 var x = function 两种写法都认），放进一个沙箱里跑；
// globals：它们要用、又不在要取的几支里的（转义之类），垫进沙箱
function kernelFunctions(file, names, globals = {}) {
  const src = fs.readFileSync(path.join(WEB, file), 'utf8');
  const found = new Map();
  (function walk(node) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'FunctionDeclaration' && node.id && names.includes(node.id.name) && !found.has(node.id.name)) found.set(node.id.name, src.slice(node.start, node.end));
    if (node.type === 'VariableDeclarator' && node.id && names.includes(node.id.name) && !found.has(node.id.name) && node.init && /Function/.test(node.init.type)) {
      found.set(node.id.name, 'var ' + node.id.name + ' = ' + src.slice(node.init.start, node.init.end) + ';');
    }
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  })(acorn.parse(src, { ecmaVersion: 'latest' }));
  for (const n of names) if (!found.has(n)) throw new Error('[smoke-workshop-newui-help] 内核里找不到函数 ' + n + '（' + file + '）');
  const box = Object.assign({}, globals);
  vm.createContext(box);
  vm.runInContext(names.map((n) => found.get(n)).join('\n'), box);
  return box;
}

// 内核源码里某个对象字面量（var name = { … }）的键：照它列的那几样逐一去跑
function kernelObjectKeys(file, name) {
  const src = fs.readFileSync(path.join(WEB, file), 'utf8');
  let keys = null;
  (function walk(node) {
    if (keys || !node || typeof node.type !== 'string') return;
    if (node.type === 'VariableDeclarator' && node.id && node.id.name === name && node.init && node.init.type === 'ObjectExpression') {
      keys = node.init.properties.map((p) => p.key.name || p.key.value);
      return;
    }
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v.type === 'string') walk(v);
    }
  })(acorn.parse(src, { ecmaVersion: 'latest' }));
  if (!keys) throw new Error('[smoke-workshop-newui-help] 内核里找不到 ' + name + '（' + file + '）');
  return keys;
}

(async () => {
  globalThis.window = globalThis;
  require(path.join(WEB, 'tm-char-full-schema.js'));
  check(globalThis.CharFullSchema && Array.isArray(globalThis.CharFullSchema.SCHEMA), '内核的人物字段规格装上了');
  const kernelRows = globalThis.CharFullSchema.SCHEMA;
  const kernelOf = (key) => kernelRows.find((f) => f.key === key);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-help-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    const files = ['path', 'labels', 'catalog', 'glance', 'help'].map((f) => 'ui/workshop/model/' + f + '.js')
      .concat(['ui/adapter/workshop-fields.js', 'ui/adapter/workshop-schema.js']);
    for (const rel of files) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const load = (rel) => import(pathToFileURL(path.join(dir, rel)).href);
    const H = await load('ui/workshop/model/help.js');
    const schema = await load('ui/adapter/workshop-schema.js');
    const { groupFields, isMetaKey, entitySub, fieldLabel, contextAt, pathLabel, labelAt } = await load('ui/workshop/model/catalog.js');
    const { OFFICE } = await load('ui/workshop/model/labels.js');

    // ---- 内核规格转成工坊的形 ----
    check(schema.loaded(), '适配层认出内核规格已在');
    const kernel = schema.characterFields();
    check(kernel.length === kernelRows.length && kernel === schema.characterFields(), '人物字段规格逐条转来（' + kernel.length + ' 条），再取是同一份');
    const help = (segs) => H.fieldHelp(segs, { kernel });

    const loyalty = help(['characters', 0, 'loyalty']);
    check(loyalty.min === kernelOf('loyalty').min && loyalty.max === kernelOf('loyalty').max, '忠诚的范围照内核（' + H.rangeText(loyalty) + '）');
    check(H.outOfRange(loyalty, loyalty.max + 1) && H.outOfRange(loyalty, loyalty.min - 1) && !H.outOfRange(loyalty, loyalty.min), '范围外的算超出，界上的不算');

    const gender = help(['characters', 3, 'gender']);
    check(J(gender.options) === J(kernelOf('gender').options.map((o) => [o.v, o.l])), '性别的下拉照内核的选项：' + J(gender.options));
    check(H.choiceLabel(gender, '女') === '女' && /^男（原写「male」）$/.test(H.choiceLabel(gender, 'male')), '原卷写的 male 称作「男（原写「male」）」');
    check(H.choiceLabel(gender, 'xyz') === 'xyz（原值）' && H.choiceLabel(gender, '') === '（未填）', '认不得的照原样注「原值」，空的称「未填」');

    const zi = help(['characters', 0, 'zi']);
    check(zi.note.includes(kernelOf('zi').hint), '表字的说明带着内核的提示：' + zi.note);
    check(help(['characters', 0, 'familyTier']).options.length === kernelOf('familyTier').options.length, '门第的下拉照内核的几等');
    check(H.fieldHelp(['characters', 0, 'zi'], { kernel: [] }).note === '', '内核规格没载入时不编说明');

    // 只认一条人物本身的字段：套在里面的同名键另有所指
    check(help(['characters', 0, 'title']).note !== '' && help(['characters', 0, 'career', 0, 'title']).note === '', '人物的头衔有说明，履历里的 title 没有');
    check(J(H.slotOf(['events', 'historical', 2, 'type'])) === J({ kind: 'event', key: 'type' }), '分了类的事件也认得出是事件的字段');
    check(H.slotOf(['characters', 'x', 'name']) === null && H.slotOf([]) === null, '路径不成形的不认');
    check(help(['name']).note !== '' && help(['name']).options === null, '顶层键照运行时规格说用途');

    // ---- 下拉给的几种，运行时都认 ----
    const kinds = help(['events', 5, 'type']).options.map(([v]) => v);
    const { eventRows } = kernelFunctions('tm-start-contracts.js', ['eventRows', 'arr']);
    const bucketed = {};
    kinds.forEach((k, i) => { bucketed[k] = [{ id: 'e' + i }]; });
    bucketed.military = [{ id: 'stray' }];
    const rows = eventRows({ events: bucketed });
    check(rows.length === kinds.length && kinds.every((k, i) => rows.some((r) => r.id === 'e' + i)), '事件的 ' + kinds.length + ' 类，开局契约分类收事件时一类不落（' + kinds.join('、') + '）');
    check(!rows.some((r) => r.id === 'stray'), '不在这几类里的（military）开局契约不收：下拉不给它');
    const kindName = new Map(help(['events', 0, 'type']).options);
    check(entitySub('events', { type: 'story', importance: '关键' }) === kindName.get('story') + ' · 关键' && entitySub('events', { type: 'military' }) === 'military',
      '事件名录的小字按类称（' + entitySub('events', { type: 'story', importance: '关键' }) + '），认不得的类照原样');

    const units = help(['gameSettings', 'turnUnit']).options.map(([v]) => v);
    const { normalizeTimeConfigFromGameSettings: norm } = kernelFunctions('tm-utils.js', ['normalizeTimeConfigFromGameSettings']);
    const days = units.map((u) => norm({}, { turnUnit: u, turnDuration: 1 }).daysPerTurn);
    check(units.length === 5 && new Set(days).size === units.length, '回合单位 ' + units.join('、') + ' 运行时各算出不同的天数：' + days.join('、'));
    check(norm({}, { turnUnit: units[0], daysPerTurn: 15 }).daysPerTurn === 15, '已写每回合天数时以天数为准（说明照此写）');

    const role = help(['playerInfo', 'playerRole']);
    check(role.options.length > 0 && role.options.every(([v]) => v !== ''), '玩家身份的下拉不含空项');
    check(H.choiceLabel(role, '君主') === role.options.find(([v]) => v === 'emperor')[1] + '（原写「君主」）', '官方卷写的「君主」称作一方之主');
    check(help(['gameSettings', 'startMonth']).max === 12 && H.outOfRange(help(['gameSettings', 'startMonth']), 13), '开局之月 1–12');

    // ---- 三卷官方剧本：人物数值都在范围里；编号归末一组 ----
    for (const file of fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json')).sort()) {
      const tag = file.split('（')[0];
      const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
      const chars = Array.isArray(sc.characters) ? sc.characters : [];
      const out = [];
      chars.forEach((c, i) => {
        for (const [k, v] of Object.entries(c)) {
          if (typeof v !== 'number') continue;
          const hp = help(['characters', i, k]);
          if (H.outOfRange(hp, v)) out.push(c.name + '.' + k + '=' + v);
        }
      });
      check(chars.length > 0 && out.length === 0, tag + '：' + chars.length + ' 人的数值都落在给的范围里' + (out.length ? '（超出：' + out.slice(0, 5).join(' ') + '）' : ''));

      const c0 = chars.find((c) => c && 'id' in c);
      const groups = groupFields('characters', c0);
      const last = groups[groups.length - 1];
      check(last.id === 'meta' && last.fold === true && last.fields.includes('id'), tag + '：「' + c0.name + '」的编号归末一组、折起（' + last.fields.join('、') + '）');
      check(groups.slice(0, -1).every((g) => !g.fields.some(isMetaKey)), tag + '：别的组里没有编号与下划线键');
      check(groups.reduce((n, g) => n + g.fields.length, 0) === Object.keys(c0).length, tag + '：分组前后字段一个不少');
    }
    // ---- 官署树：顶层的，与各方势力自己的（factions.2.officeTree…）----
    check(J(H.slotOf(['officeTree', 0, 'subs', 2, 'subs', 0, 'functions'])) === J({ kind: 'officeNode', key: 'functions' })
      && J(H.slotOf(['factions', 4, 'officeTree', 1, 'positions', 3, 'authority'])) === J({ kind: 'officePos', key: 'authority' })
      && J(H.slotOf(['officeTree', 0, 'positions', 0, 'monthlyPay', 'grain'])) === J({ kind: 'officeFund', key: 'grain' })
      && J(H.slotOf(['factions', 0, 'officeTree', 0, 'subs', 1, 'positions', 0, 'treasuryBinding', 'role'])) === J({ kind: 'officeBinding', key: 'role' }),
    '官署（套几层都认）、职位、职位里的小块：顶层的与一方势力自己的官署树都认得');
    check([['officeTree', 'x', 'name'], ['officeTree', 0, 'positions', 'name'], ['officeTree', 0, 'positions', 0, 'powers', 'x', 'y'],
      ['officeTree', 0, 'positions', 0, 'duties', 'x'], ['factions', 'x', 'officeTree', 0, 'name'], ['officeTree', 0, 'subs', 'name']].every((s) => H.slotOf(s) === null),
    '路径不成形的、套得更深的不认');
    const posHelp = (key, base = ['officeTree', 0, 'subs', 1, 'positions', 2]) => help(base.concat(key));
    check(J(posHelp('authority').options) === J(posHelp('authority', ['factions', 3, 'officeTree', 0, 'positions', 0]).options) && posHelp('authority').options.length > 0,
      '权限的下拉：顶层的、一方势力自己的官署树里一样');
    check(help(['officeTree', 0, 'positions', 0, 'treasuryBinding', 'role']).options && help(['officeTree', 0, 'positions', 0, 'privateIncome', 'illicitRisk']).options
      && !help(['officeTree', 0, 'authority']).options && help(['characters', 0, 'authority']).note === '', '公库经手、贪腐风险有下拉；官署本身、人物身上的同名键没有');
    const pl = pathLabel({ factions: [{ name: '甲方', officeTree: [{ name: '政事堂', positions: [{ name: '相', monthlyPay: { money: 1 } }] }] }] }, 'factions.0.officeTree.0.positions.0.monthlyPay.money');
    check(pl.includes('本方官署') && pl.includes(OFFICE.monthlyPay) && !/[a-z]{3,}/i.test(pl), '一方势力自己官署里的路径称呼全是中文：' + pl);

    // 推演的职权舆图怎么称专项权限与权限：每个键各放一个职位上，看舆图写出什么
    globalThis.TM = globalThis.TM || {};
    require(path.join(WEB, 'tm-office-holder-state.js'));
    const { buildOfficePowerMap } = require(path.join(WEB, 'tm-office-powermap.js'));
    const powerMap = (positions) => buildOfficePowerMap({ officeTree: [{ name: '某署', positions }], chars: [] }, { cap: 999 });
    const mapRows = (positions) => {
      const out = new Map();
      for (const line of powerMap(positions).split('\n')) { const m = /^· 某署·p(\d+) .*?权\[([^\]]*)\]/.exec(line); if (m) out.set(+m[1], m[2]); }
      return out;
    };
    const offKeys = Object.keys(OFFICE);
    const shownPowers = [...mapRows(offKeys.map((k, i) => ({ name: 'p' + i, powers: { [k]: true } })))].map(([i, s]) => [offKeys[i], s.split('·')[0]]);
    const differ = shownPowers.filter(([k, l]) => l !== OFFICE[k]);
    check(shownPowers.length >= 8 && differ.every(([k]) => k === 'drafting'),
      '舆图写出的 ' + shownPowers.length + ' 项专项权限，工坊的称呼都一样（' + shownPowers.map(([, l]) => l).join('、') + '）'
      + (differ.length ? '；不同的：' + differ.map(([k, l]) => '「' + OFFICE[k] + '」舆图作「' + l + '」').join('、') + '（只许草拟一项不同：工坊用朝代中立的词）' : ''));
    const auth = posHelp('authority');
    const officialAuth = new Set(['decision']);
    for (const file of fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json'))) {
      const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
      const walkAuth = (nodes) => (Array.isArray(nodes) ? nodes : []).forEach((n) => { (n && n.positions || []).forEach((p) => { if (p && typeof p.authority === 'string') officialAuth.add(p.authority); }); walkAuth(n && n.subs); });
      walkAuth(sc.officeTree);
      (sc.factions || []).forEach((f) => walkAuth(f && f.officeTree));
    }
    const authVals = [...new Set(auth.options.map(([v]) => v).concat([...officialAuth]))];
    const authShown = mapRows(authVals.map((v, i) => ({ name: 'p' + i, powers: { taxCollect: true }, authority: v })));
    const authBad = authVals.filter((v, i) => {
      const shown = (authShown.get(i) || '').split('·')[1];
      const opt = auth.options.find(([x]) => x === v);
      return opt ? shown !== opt[1] : shown !== v;
    });
    check(authShown.size === authVals.length && !authBad.length, '权限：下拉的几种与舆图的称呼一样；三卷里写的别的值（' + authVals.filter((v) => !auth.options.some(([x]) => x === v)).join('、')
      + '）舆图也认不得、照原样' + (authBad.length ? '；不合：' + authBad.join('、') : ''));

    // 职类：别写在推演里与它同义的那一项一样起作用；推演起作用的两类下拉里都有；官方卷里写的别的值推演也不认
    const { _officeApplyBindingHint: bindHint } = kernelFunctions('tm-office-runtime.js', ['_officeApplyBindingHint', '_officeBindingHintOf', '_officeCharStat']);
    const effect = (v) => {
      const root = { turn: 1 };
      bindHint(root, { name: '甲', loyalty: 60 }, { name: '某署' }, { name: '某职', bindingHint: v }, 1, '某党', { loyalty: 5 });
      return (root._officeBindingLog && root._officeBindingLog[0] && root._officeBindingLog[0].effect) || '';
    };
    const bh = posHelp('bindingHint');
    const aliasBad = Object.entries(bh.alias).filter(([a, to]) => !effect(to) || effect(a) !== effect(to));
    check(Object.keys(bh.alias).length > 0 && !aliasBad.length && Object.entries(bh.alias).every(([a, to]) => H.choiceLabel(bh, a).startsWith(bh.options.find(([x]) => x === to)[1])),
      '职类的别写（' + Object.keys(bh.alias).join('、') + '）推演里与同义的那一项起一样的作用，下拉照那一项称' + (aliasBad.length ? '；不合：' + aliasBad.join(' ') : ''));
    const effects = new Set(bh.options.map(([v]) => effect(v)).filter(Boolean));
    check(effects.has('loyalty') && effects.has('deptShock'), '推演起作用的两类（地方官损忠诚、部司整署震荡）下拉里都有');
    const strayHints = new Set();
    for (const file of fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json'))) {
      const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
      const walkHint = (nodes) => (Array.isArray(nodes) ? nodes : []).forEach((n) => {
        (n && n.positions || []).forEach((p) => { const v = p && p.bindingHint; if (typeof v === 'string' && v && !bh.options.some(([x]) => x === v) && !bh.alias[v]) strayHints.add(v); });
        walkHint(n && n.subs);
      });
      walkHint(sc.officeTree);
      (sc.factions || []).forEach((f) => walkHint(f && f.officeTree));
    }
    check([...strayHints].every((v) => !effect(v) && H.choiceLabel(bh, v) === v + '（原值）'),
      '官方卷里不在下拉、也不是别写的职类（' + ([...strayHints].join('、') || '无') + '）推演也不认，下拉照原值标出');

    // 在任状态、月俸发什么：照发俸的认法
    require(path.join(WEB, 'tm-public-treasury.js'));
    const payroll = (pos) => globalThis.TM.PublicTreasury.payrollItems({ game: { chars: [] }, tree: [{ name: '某署', positions: [Object.assign({ id: 'x', name: '某职' }, pos)] }] });
    const paidHeads = (pos) => payroll(pos).reduce((n, r) => n + r.count, 0);
    const occ = posHelp('occupancyStatus');
    const occName = (v) => (occ.options.find(([x]) => x === v) || [v, v + '（下拉里没有）'])[1];
    check(occ.options.some(([v]) => v === 'unrecorded') && paidHeads({ occupancyStatus: 'unrecorded', establishedCount: 3, salary: 2 }) === 3,
      '「' + occName('unrecorded') + '」按员额发俸（说明照此写）');
    check(occ.options.some(([v]) => v === 'vacant') && paidHeads({ occupancyStatus: 'vacant', salaryHeadcount: 2, salary: 2 }) === 0 && paidHeads({ occupancyStatus: 'occupied', salaryHeadcount: 2, salary: 2 }) === 2,
      '「' + occName('vacant') + '」没有任职者就不发俸，写了发俸人数也不发');
    const kinds2 = posHelp('salaryKind').options.map(([v]) => v);
    check(kinds2.length === 3 && kinds2.every((k) => payroll({ occupancyStatus: 'unrecorded', establishedCount: 1, salary: 7, salaryKind: k })[0].monthly[k] === 7),
      '月俸发什么：' + kinds2.join('、') + ' 各发到那一样');
    check(payroll({ occupancyStatus: 'unrecorded', establishedCount: 1, salary: 5, perPersonSalary: 9 })[0].monthly.money === 5
      && payroll({ occupancyStatus: 'unrecorded', establishedCount: 1, perPersonSalary: 9 })[0].monthly.money === 9, '「月俸」空着才拿「俸禄」当数读（说明照此写）');

    // 三卷官方剧本的官署树：每个键都有中文名；职位的数值落在给的范围里
    for (const file of fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json')).sort()) {
      const tag = file.split('（')[0];
      const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
      const unnamed = new Set(), outOff = [];
      let keys = 0, trees = 0;
      const visit = (v, segs) => {
        if (Array.isArray(v)) { v.forEach((x, i) => visit(x, segs.concat(i))); return; }
        if (!v || typeof v !== 'object') return;
        for (const [k, x] of Object.entries(v)) {
          const at = segs.concat(k);
          keys++;
          if (!fieldLabel(k, contextAt(at))) unnamed.add(k);
          if (typeof x === 'number' && H.outOfRange(help(at), x)) outOff.push(at.join('.') + '=' + x);
          visit(x, at);
        }
      };
      if (Array.isArray(sc.officeTree)) { trees++; visit(sc.officeTree, ['officeTree']); }
      (sc.factions || []).forEach((f, i) => { if (f && Array.isArray(f.officeTree)) { trees++; visit(f.officeTree, ['factions', i, 'officeTree']); } });
      check(keys > 0 && !unnamed.size, tag + '：' + trees + ' 棵官署树里 ' + keys + ' 处键都有中文名' + (unnamed.size ? '（没有的：' + [...unnamed].join('、') + '）' : ''));
      check(!outOff.length, tag + '：官署树里的数值都落在给的范围里' + (outOff.length ? '（超出：' + outOff.slice(0, 5).join(' ') + '）' : ''));
    }

    // 三卷官方剧本的区划：每个键都有中文名；分税目改设底下的键照运行时的税目表称名，表里没有的注明（推演不认这一笔改设）
    const fiscal = fiscalEngine();
    for (const file of fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json')).sort()) {
      const tag = file.split('（')[0];
      const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
      const taxes = new Map(fiscal.taxPolicyCatalog({ fiscalConfig: sc.fiscalConfig, facs: [], _isFreshNewGame: true }).map((t) => [String(t.id), String(t.name || t.id)]));
      const unnamed = new Set(), wrongTax = new Set(), dead = new Set();
      let keys = 0, overrides = 0;
      const visit = (v, segs) => {
        if (Array.isArray(v)) { v.forEach((x, i) => visit(x, segs.concat(i))); return; }
        if (!v || typeof v !== 'object') return;
        for (const [k, x] of Object.entries(v)) {
          const at = segs.concat(k);
          if (!/^\d+$/.test(k) && !/[\u4e00-\u9fff]/.test(k) && !k.startsWith('_')) {   // 数据当键的（族名、信仰名）与程序自记的不算
            keys++;
            const lab = labelAt(sc, at);
            if (segs[segs.length - 1] === 'taxOverrides') {
              overrides++;
              const want = taxes.has(k) ? taxes.get(k) : k + '（钱粮设置里无此税目）';
              if (lab !== want) wrongTax.add(k + '：' + lab + ' ≠ ' + want);
              if (!taxes.has(k)) dead.add(k);
            } else if (!/[\u4e00-\u9fff]/.test(lab)) unnamed.add(k);
          }
          visit(x, at);
        }
      };
      for (const [fk, tree] of Object.entries(sc.adminHierarchy || {})) visit(tree, ['adminHierarchy', fk]);
      check(keys > 0 && !unnamed.size, tag + '：区划里 ' + keys + ' 处键都有中文名' + (unnamed.size ? '（没有的：' + [...unnamed].join('、') + '）' : ''));
      check(!wrongTax.size, tag + '：' + overrides + ' 处分税目改设照运行时的税目表称名' + (dead.size ? '，表里没有的 ' + [...dead].join('、') + ' 注明' : '')
        + (wrongTax.size ? '（不符：' + [...wrongTax].slice(0, 5).join('；') + '）' : ''));
    }

    // 区划的级别、区划类型：下拉给的称呼就是运行时的叫法。级别照推演舆图（cleanDisplayValue），
    // 区划类型照方志称这一处的（regionLevel 原样跑：它认得的几类各有其名，认不得的英文写法只称「政区」，中文写法照写）
    const { cleanDisplayValue } = kernelFunctions('phase8-formal-map.js', ['cleanDisplayValue']);
    const { regionLevel } = kernelFunctions('phase8-formal-map.js', ['regionLevel', 'firstValue'],
      { regionBundle: (r) => ({ data: r }), ownerName: () => '' });
    const nameOf = (regionType) => regionLevel({ regionType });
    const level = help(['adminHierarchy', 'player', 'divisions', 0, 'level']);
    check(level.options && level.options.length === 3 && level.options.every(([v, l]) => l === cleanDisplayValue(v)),
      '区划的级别下拉照推演舆图的叫法：' + J(level.options));
    const rtype = help(['adminHierarchy', 'player', 'divisions', 3, 'children', 1, 'regionType']);
    // regionLevel 的名表里 province 是没写类型时拿级别垫的，归级别那边
    const named = kernelObjectKeys('phase8-formal-map.js', 'TYPE_CN').filter((v) => !level.options.some(([x]) => x === v));
    check(rtype.options && rtype.options.every(([v, l]) => nameOf(v) === l) && named.every((v) => rtype.options.some(([x]) => x === v)),
      '方志认得的 ' + named.length + ' 类区划类型都在下拉里，称呼一样：' + J(rtype.options));
    check(nameOf('frontier_defense') === '政区' && H.choiceLabel(rtype, 'frontier_defense') === 'frontier_defense（原值）'
      && nameOf('府州辖区') === '府州辖区' && H.choiceLabel(rtype, '府州辖区') === '府州辖区（原值）',
      '认不得的英文写法方志只称「政区」、中文写法照写，下拉都注「原值」');
    check(['divisions', 'children', 'prefectures'].every((k) => help(['adminHierarchy', 'player', 'divisions', 0, k, 2, 'level']).options === level.options)
      && help(['adminHierarchy', 'player', 'children', 0, 'level']).options === level.options,
      '下辖写 divisions、children、prefectures 都认（同方志）');
    check(help(['adminHierarchy', 'player', 'divisions', 0, 'population', 'level']) === help(['adminHierarchy', 'player', 'level'])
      && !help(['adminHierarchy', 'player', 'level']).options, '区划里套着的同名键、一方区划本身的键不给区划的下拉');
    for (const file of fs.readdirSync(path.join(ROOT, 'scenarios')).filter((f) => f.endsWith('（官方）.json')).sort()) {
      const tag = file.split('（')[0];
      const sc = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
      let levels = 0, types = 0;
      const offLevel = new Set(), noChoice = new Set(), ownTypes = new Set();
      const walk = (list, segs) => list.forEach((d, i) => {
        if (!d || typeof d !== 'object') return;
        const at = segs.concat(i);
        if (d.level != null) {
          levels++;
          const hp = help(at.concat('level'));
          if (!hp.options || !hp.options.some(([v]) => v === d.level)) offLevel.add(d.level);
        }
        if (d.regionType != null) {
          types++;
          const hp = help(at.concat('regionType'));
          if (!hp.options) noChoice.add(at.join('.'));
          else if (!hp.options.some(([v]) => v === d.regionType)) ownTypes.add(H.choiceLabel(hp, d.regionType));
        }
        for (const k of ['divisions', 'children', 'prefectures']) if (Array.isArray(d[k])) walk(d[k], at.concat(k));
      });
      for (const [fk, tree] of Object.entries(sc.adminHierarchy || {})) if (tree && Array.isArray(tree.divisions)) walk(tree.divisions, ['adminHierarchy', fk, 'divisions']);
      check(levels > 0 && !offLevel.size, tag + '：' + levels + ' 处区划的级别都在下拉里' + (offLevel.size ? '（不在的：' + [...offLevel].join('、') + '）' : ''));
      check(!noChoice.size, tag + '：' + types + ' 处区划类型都给下拉' + (ownTypes.size ? '，不在下拉的照原值标出（' + [...ownTypes].slice(0, 4).join('、') + (ownTypes.size > 4 ? '等 ' + ownTypes.size + ' 种' : '') + '）' : '')
        + (noChoice.size ? '（没给的：' + [...noChoice].slice(0, 3).join('；') + '）' : ''));
    }

    const flat = groupFields('', { name: '某事', type: 'story', id: 'e1', _src: 'x' });
    check(J(flat.map((g) => [g.id, g.fields])) === J([['all', ['name', 'type']], ['meta', ['id', '_src']]]), '没有分组的条目：编号与注记也单列末尾');
    check(J(groupFields('', { id: 'only' }).map((g) => g.id)) === J(['meta']), '只有编号的条目不出空组');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-help] PASS ' + passed);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
