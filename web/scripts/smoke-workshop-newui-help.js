#!/usr/bin/env node
// 新界面剧本工坊 · 字段说人话（web/ui/workshop/model/help.js、web/ui/adapter/workshop-schema.js、catalog.groupFields）：
//   人物一类的提示、下拉选项与取值范围照内核的人物字段规格（web/tm-char-full-schema.js，原样载入）；
//   下拉给的几种正是运行时认的：事件五类照开局契约 eventRows 收得到、回合单位照 normalizeTimeConfigFromGameSettings 各算出不同的天数
//   （两支函数从内核源码原样取出来跑）；原卷的别写（「君主」、male）照同义项称；
//   三卷官方剧本的人物数值都落在给的范围里（品级 0 是不入品级，不算超出），开卷不会满屏报超出；
//   编号与程序自记的键归末一组折起，别的组里不再有。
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

// 从内核源码里按名取出函数（套在 IIFE 里的也找；function 声明与 var x = function 两种写法都认），放进一个沙箱里跑
function kernelFunctions(file, names) {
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
  const box = {};
  vm.createContext(box);
  vm.runInContext(names.map((n) => found.get(n)).join('\n'), box);
  return box;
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
    const { groupFields, isMetaKey, entitySub } = await load('ui/workshop/model/catalog.js');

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
    const flat = groupFields('', { name: '某事', type: 'story', id: 'e1', _src: 'x' });
    check(J(flat.map((g) => [g.id, g.fields])) === J([['all', ['name', 'type']], ['meta', ['id', '_src']]]), '没有分组的条目：编号与注记也单列末尾');
    check(J(groupFields('', { id: 'only' }).map((g) => g.id)) === J(['meta']), '只有编号的条目不出空组');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-help] PASS ' + passed);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
