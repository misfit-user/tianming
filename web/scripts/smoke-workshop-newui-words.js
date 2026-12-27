'use strict';
// 新界面剧本工坊 · 称呼（web/ui/workshop/model/words.js、codes.js、known.js、naming.js，经 catalog.labelAt、entitySub 用到界面上）：
//  · 三卷官方剧本的每个字段名都有中文名，每个顶层键都有一句用途，用途里不夹程序的写法；
//  · 下拉的几种各有各的名，三卷里写的英文代号都称得出；
//  · 凭编号认名：区划、库、税目、分区改设的键；工作本就地改名、添一条以后跟得上。
const fs = require('fs');
const os = require('os');
const path = require('path');
const { copyModules } = require('./lib/workshop-fake-dom.js');
const ROOT = path.resolve(__dirname, '..', '..');
let passed = 0;
function check(cond, name) { if (!cond) throw new Error('[smoke-workshop-newui-words] FAIL ' + name); passed++; console.log('  ✓ ' + name); }

const HAN = /[㐀-鿿]/;
const isPlain = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
// 程序自记的（下划线起头）与几处绑定、版本，界面折在「编号与注记」里或不逐项铺开
const PROGRAM = new Set(['map', 'mapData', 'mapRuntimeContract', '_buildStatus', 'fiscalDetail', 'mapLocationBinding', 'wuchangAssessment', 'mapAccounting', 'renliSeed']);
const NOT_A_WORD = /^(id|sid|stableId|uid|key|schema|source|sourceName|color|aliases|郡望|historicalSources|sourceRefs|refFiles|tags|recommendedModels|_version)$|Ids?$|Key$|Version$/;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-words-'));
  try {
    const load = copyModules(dir, ['ui/workshop/model/catalog.js', 'ui/workshop/model/naming.js', 'ui/workshop/model/doc.js']);
    const { labelAt, topTitle, topNote, entityTitle, entitySub, pathLabel } = await load('ui/workshop/model/catalog.js');
    const { valueName, choicesAt } = await load('ui/workshop/model/naming.js');
    const { CHOICES } = await load('ui/workshop/model/codes.js');
    const { nameOfId } = await load('ui/workshop/model/known.js');
    const { FIELD_SURFACES } = await load('ui/adapter/workshop-fields.js');
    const { createDoc } = await load('ui/workshop/model/doc.js');

    const twice = Object.entries(CHOICES).filter(([, list]) => new Set(list.map(([v]) => v)).size !== list.length || new Set(list.map(([, n]) => n)).size !== list.length || list.some(([, n]) => !HAN.test(n)));
    check(!twice.length, '下拉的几种：值不重、名不重、都是中文' + (twice.length ? '：' + twice.map(([k]) => k).join('、') : '（' + Object.keys(CHOICES).length + ' 处）'));

    const books = path.join(ROOT, 'scenarios');
    let shaosong = null;
    for (const file of fs.readdirSync(books).filter((f) => f.endsWith('（官方）.json')).sort()) {
      const sc = JSON.parse(fs.readFileSync(path.join(books, file), 'utf8'));
      const tag = file.replace('（官方）.json', '');
      if (file.includes('绍宋')) shaosong = sc;
      const unnamed = new Set(), codes = new Map();
      let fields = 0, named = 0;
      (function walk(v, segs) {
        if (Array.isArray(v)) { if (typeof v[0] !== 'number') v.forEach((x, i) => walk(x, segs.concat(i))); return; }
        if (isPlain(v)) {
          for (const k of Object.keys(v)) {
            if (PROGRAM.has(k) || k.startsWith('_')) continue;
            const at = segs.concat(k);
            if (!HAN.test(k)) { fields++; if (!HAN.test(labelAt(sc, at))) unnamed.add(at.filter((s) => typeof s === 'string').join('.')); }
            walk(v[k], at);
          }
          return;
        }
        // 代号：小写起头、只有字母与连字符的一个词。人名、地名的西文写法与整句不在内
        if (typeof v !== 'string' || !/^[a-z][A-Za-z]*([_-][A-Za-z]+)*$/.test(v) || /^(fac|char|office|dept)_/.test(v)) return;   // 指着卷里没有的编号，照原样露着才看得出
        const names = segs.filter((s) => typeof s === 'string'), key = names[names.length - 1];
        if (NOT_A_WORD.test(key)) return;
        if (valueName(sc, segs, v)) named++; else codes.set(names.slice(-2).join('.') + '=' + v, names.slice(-2).join('.'));
      })(sc, []);
      check(!unnamed.size, tag + '：' + fields + ' 处字段名都有中文' + (unnamed.size ? '，还缺 ' + [...unnamed].slice(0, 8).join('；') : ''));
      const kinds = [...codes].filter(([, p]) => !/^events\.(type|category)$|productionTax\.sources$/.test(p)).map(([t]) => t);   // 事件的五类另由 help.js 给；取数的式名是程序写的
      check(!kinds.length, tag + '：' + named + ' 处英文代号都称得出' + (kinds.length ? '，还缺 ' + kinds.slice(0, 20).join('；') : ''));
      const noUse = Object.keys(sc).filter((k) => !/^_\w*Note\d*$/.test(k) && (!HAN.test(topTitle(k)) || !topNote(k)));
      check(!noUse.length, tag + '：顶层各键都有名目与用途' + (noUse.length ? '，还缺 ' + noUse.join('、') : ''));
      const rows = ['parties', 'classes', 'factionRelations', 'openingLetters', 'memorials', 'officeTree'].flatMap((k) => (Array.isArray(sc[k]) ? sc[k] : []).map((it, i) => [k, entityTitle(k, it, i, sc) + ' ' + entitySub(k, it, sc)]));
      const raw = rows.filter(([, t]) => /(^|\s)(fac|char|office|dept|party|cls)[-_]\w+/.test(t));
      check(!raw.length, tag + '：名录上不露编号（看了 ' + rows.length + ' 条）' + (raw.length ? '：' + raw.slice(0, 3).map((r) => r.join(' ')).join('；') : ''));
    }
    const dev = FIELD_SURFACES.map((s) => s.field).filter((k) => !HAN.test(topTitle(k)) || !topNote(k) || /\b(GM|P|TM)\.|runtime|structured/.test(topNote(k)));
    check(!dev.length, '运行时要读的字段都有用途，不夹程序写法' + (dev.length ? '：' + dev.join('、') : ''));

    // 编号认名：就地改名、添一条都跟得上
    const doc = createDoc(shaosong);
    const jin = shaosong.factions.findIndex((f) => f.id === 'fac_jin');
    check(jin >= 0 && nameOfId(doc.scenario, 'fac_jin') === shaosong.factions[jin].name, '势力编号认得出：' + nameOfId(doc.scenario, 'fac_jin'));
    doc.set(['factions', jin, 'name'], '改名国', '改名');
    check(nameOfId(doc.scenario, 'fac_jin') === '改名国' && entityTitle('factionRelations', { from: 'fac_jin', to: 'fac_jin' }, 0, doc.scenario) === '改名国 — 改名国', '工作本里改了名，跟着称新名');
    doc.insert(['factions'], 0, { id: 'fac_new_one', name: '新添国' }, '添');
    check(nameOfId(doc.scenario, 'fac_new_one') === '新添国' && nameOfId(doc.scenario, 'fac_no_such') === '', '新添的一方认得出；查无此号的不乱认');

    // 税目：一方势力自己的税目表先于顶层；写了而查不到的注明
    const taxed = { fiscalConfig: { taxList: [{ id: 'land', name: '田赋' }] }, factions: [{ fiscalConfig: { taxList: [{ id: 'land', name: '贡纳' }], centralLocalRules: { regionOverrides: { 'xr-a': { perTax: { land: {}, gone: {} } } } } } }],
      adminHierarchy: { player: { divisions: [{ id: 'xr-a', name: '甲州' }] } } };
    const at = ['factions', 0, 'fiscalConfig', 'centralLocalRules', 'regionOverrides', 'xr-a'];
    check(labelAt(taxed, at) === '甲州' && labelAt(taxed, at.concat('perTax', 'land')) === '贡纳' && labelAt(taxed, ['fiscalConfig', 'centralLocalRules', 'defaultPerTax', 'land']) === '田赋'
      && labelAt(taxed, at.concat('perTax', 'gone')).startsWith('gone（'), '分区改设的键称那一处的名；各方照自家的税目表称，查不到的注明');
    check(pathLabel(taxed, at.concat('perTax', 'land')).endsWith('甲州 · ' + labelAt(taxed, at.concat('perTax')) + ' · 贡纳'), '整条路径也这样称：' + pathLabel(taxed, at.concat('perTax', 'land')));

    // 带类头的编号（region:同州）照它指着的那一处称；名下的小字不把名目再写一遍
    const tang = JSON.parse(fs.readFileSync(path.join(books, '晚唐·开成五年（官方）.json'), 'utf8')), pools = tang.publicTreasuryConfig.accounts;
    const pool = pools.findIndex((a) => (a.members || []).some((m) => /^region:[㐀-鿿]/.test(m))), member = pools[pool].members[0], home = pools.find((a) => a.id === member);
    check(valueName(tang, ['publicTreasuryConfig', 'accounts', pool, 'members', 0], member) === home.name, member + ' 称作 ' + home.name);
    check(entitySub('militarySystems', { name: '神策禁军', type: '神策禁军' }, tang) === '' && entitySub('militarySystems', { name: '神策禁军', type: '募兵' }, tang) === '募兵', '类别与名目一字不差的，小字不重写');
    check(entitySub('initialTroops', { name: '甲营', faction: '某朝', garrison: '河东·某城', soldiers: 30000 }, tang).startsWith('30000 人'), '兵数写在小字最前：名录窄，截去的不会是数目的尾巴');

    // 更细的位置说「不成定数」的，不给下拉
    check(choicesAt(['officeTree', 0, 'positions', 0, 'authority']).length === 4 && choicesAt(['events', 0, 'importance']) === null && valueName(null, ['events', 0, 'importance'], 'high') === '高', '有定数的给下拉；多半写中文的只给代号配名');
    console.log('[smoke-workshop-newui-words] PASS ' + passed);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err); process.exit(1); });
