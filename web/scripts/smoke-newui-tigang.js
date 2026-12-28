#!/usr/bin/env node
// 舆图右缘的提纲（web/ui/screens/tigang.js），军情取自真的 ui/adapter/army.js：轻重怎么排、一行说什么、列不下的归谁、收着的记不记得住；
// 书案日日重画，没变的行原封不动（悬停、焦点才留得住），新到的插在该在的位置。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-tigang] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  const army = (id, name, soldiers, more = {}) => ({ id, name, faction: '大梁', armyType: '边军', commander: '张甲', soldiers, morale: 70, supply: 80, mutinyRisk: 0, location: name[0] + '城', ...more });
  Object.assign(globalThis, {
    P: { conf: {}, time: { daysPerTurn: 30 } }, _getDaysPerTurn: () => 30, TM: { ArmyMarch: { daysLeft: (o) => o.left } },
    GM: { turn: 3, playerInfo: { factionName: '大梁' }, facs: [{ id: 'f1', name: '大梁', isPlayer: true }], chars: [{ name: '张甲', faction: '大梁', alive: true }],
      armies: [army('a1', '子军', 50000, { morale: 40 }), army('a2', '丑军', 30000, { morale: 40, supply: 30 }), army('a3', '寅军', 3000, { mutinyRisk: 60 }), army('a4', '卯军', 6000, { supply: 20, payArrearsMonths: 4 }),
        army('a5', '辰军', 2000, { supply: 20 }), army('a6', '巳军', 8000), army('a7', '午军', 900, { commander: '(某某节制)' }), army('a8', '未军', 700, { commander: '' })],
      marchOrders: [{ armyId: 'a6', status: 'marching', toName: '戌关', regionPath: ['r1', 'r2'], left: 5.4 }, { armyId: 'a7', status: 'marching', to: '亥关', progress: 1, totalTurns: 3 }, { armyId: 'a4', status: 'marching', to: '酉寨', progress: 2, totalTurns: 2 }] }
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-tigang-'));
  try {
    const load = copyModules(dir, ['ui/screens/tigang.js', 'ui/adapter/army.js', 'ui/core/pins.js']);
    const { createTigang } = await load('ui/screens/tigang.js');
    const { roster } = await load('ui/adapter/army.js');
    const { pinnedOf, togglePin } = await load('ui/core/pins.js');
    const did = [];
    const hands = { onArmy: (k) => did.push('军' + k), onArmies: (w) => did.push('筛' + w), onPerson: (n) => did.push('人' + n), onCharge: (c) => did.push('掌' + c.name), point: (k) => did.push('指' + k) };
    const armies = () => roster().groups.flatMap((g) => g.rows);
    const t = createTigang(hands);
    const sec = (key) => t.el.children.find((s) => s.dataset.key === key);
    const say = (key) => sec(key).children.map((b) => b.textContent).join('／');
    const since = () => did.splice(0).join();

    // ---------- 元首：告急、行军、钉选 ----------
    const crowd = ['钱乙', '孙丙', '李丁'].map((name, i) => ({ id: 'p' + i, name, office: ['', '某部尚书', '某地巡抚（已罢归）(印信由旁人署理)'][i], loyalty: 60 + i, states: [['诏狱'], [], ['丁忧']][i] }));
    togglePin(crowd[2]); togglePin(crowd[0]);
    t.paint({ armies: armies(), people: pinnedOf(crowd), hearts: true });
    check(t.el.children.map((s) => s.dataset.key).join() === 'hot,march,pins' && sec('hot').has('zhu') && !sec('march').has('zhu'), '元首看告急、行军、钉选，只告急用朱');
    check(sec('hot').children[0].textContent === '告急五' && sec('march').children[0].textContent === '行军二', '题头记数');
    const names = (key) => sec(key).children.filter((b) => b.has('tg-r')).map((b) => b.children[0].childNodes[b.children[0].childNodes.length - 1].data).join();
    check(names('hot') === '寅军,丑军,卯军,辰军,子军', '兵变在前，粮草次之，只是士气低的在后；一样的看兵多兵少。只多一支就都列上：' + names('hot'));
    const small = (key, i) => sec(key).children[i + 1].children[1].textContent;
    check(sec('hot').children[1].children[0].textContent === '张甲寅军' && sec('march').children[2].children[0].textContent === '某某节制午军', '番号左边写主将，写成说明的去掉括号');
    check(small('hot', 1) === '粮草不继士气低落三万人 · 丑城' && small('hot', 2) === '粮草不继欠饷四月六千人 · 趋酉寨', '由头在前，兵数、驻地（在途的写去处）在后；拖欠过三月也算由头：' + small('hot', 1));
    check(names('march') === '巳军,午军' && small('march', 0) === '趋戌关，还须六日' && small('march', 1) === '趋亥关，余二回合', '行军说去处与还须几日，旧令说余几回合；在途又告急的只在告急里：' + small('march', 0));
    check(names('pins') === '李丁,钱乙' && small('pins', 0) === '丁忧 · 某地巡抚（已罢归） · 忠六十二' && small('pins', 1) === '诏狱忠六十', '钉选照钉的先后：' + small('pins', 0));

    // ---------- 点、指 ----------
    const [, first] = sec('hot').children;
    first.click(); first.fire('pointerenter'); first.fire('pointerleave');
    sec('pins').children[1].click();
    check(since() === '军a3,指a3,指,人李丁' && sec('pins').children[1].dataset.person === '李丁', '点军翻册，指到在图上指旗、离开即撤，点人开窗');

    // ---------- 重画 ----------
    first.fire('pointerenter');
    const kept = first.children[0];
    GM.armies[1].mutinyRisk = 70; GM.armies.push(army('a9', '申军', 9000, { mutinyRisk: 90 }));
    t.paint({ armies: armies(), people: [], hearts: true });
    check(names('hot') === '丑军,申军,寅军,卯军' && sec('hot').children[3] === first && first.children[0] === kept, '轻重变了换位置，没变的那一行原封不动：' + names('hot'));
    check(sec('hot').children[5].textContent === '余二支' && !sec('pins') && since() === '指a3', '列四支，余下的只记数；撤了钉的那一段不写；还指着的不重指');
    sec('hot').children[5].click();
    GM.armies[2].mutinyRisk = 0;
    t.paint({ armies: armies(), people: [] });
    check(since() === '筛hot,指', '余下的到军务册里看；指着的那一支好转、撤了行，图上也不再指');

    // ---------- 收着 ----------
    sec('hot').children[0].click();
    check(say('hot') === '告急五' && sec('hot').children[0].getAttribute('aria-expanded') === 'false', '收着只留题头与数');
    const again = createTigang(hands);
    again.paint({ armies: armies(), people: [] });
    check(again.el.children[0].children.length === 1 && again.el.children[1].children.length === 3, '收着哪几段，下回还收着');

    // ---------- 余者：所掌、所统、钉选、左近 ----------
    const near = ['钱乙', '周戊', '吴己', '郑庚', '王辛', '冯壬', '陈癸'].map((name) => ({ id: name, name, office: '某官', rank: { label: '正五品' }, loyalty: 50 }));
    const band = [{ k: '户口', v: 200000 }, { k: '民心', v: 30, sub: '嗟怨', warn: true }];
    t.paint({ self: '张甲', armies: armies(), people: [near[0]], near, hearts: false, charges: [{ kind: 'circuit', key: 'c1', name: '某道承宣布政使司', band }, { kind: 'household', key: 'h', name: '张氏' }] });
    check(t.el.children.map((s) => s.dataset.key).join() === 'charge,own,pins,near' && say('charge') === '所掌二／某道民心嗟怨户口二十万道／张氏家', '所掌：不妥处在前：' + say('charge'));
    check(names('own') === '丑军,申军,卯军,辰军,子军' && sec('own').children[6].textContent === '余二支', '所统只是自己带的那几支');
    check(small('pins', 0) === '某官' && small('near', 0) === '某官 · 正五品' && sec('pins').children[1] !== sec('near').children[1], '看不见人心的不写忠；一个人可以既钉选又在左近');
    const more = sec('near').children[6];
    check(more.textContent === '余二人', '左近列五人');
    more.click();
    check(names('near').split(',').length === 7 && sec('near').children[8].textContent === '收起' && names('pins') === '钱乙', '余下的人就地展开；重画以后，两段里的同一个人都还在');
    sec('near').children[8].click();
    check(names('near').split(',').length === 5, '再点收回去');
    t.paint({ self: '张甲', armies: armies(), charges: [{ kind: 'army', key: 'a4', name: '卯军', soldiers: 6000 }] });
    check(say('charge') === '所掌一／卯军粮草不继欠饷四月六千人 · 趋酉寨张' && !sec('own'), '所掌就是军：照军来说，不写自己的名字，也不另列所统：' + say('charge'));
    GM.marchOrders[0].blocked = { armyName: '敌营', regionName: '酉寨' };
    sec('charge').children[1].click();
    t.paint({ armies: armies().filter((a) => a.key === 'a6') });
    check(small('march', 0) === '为敌营所阻八千人 · 停在酉寨外' && since() === '掌卯军', '受阻的说为谁所阻、停在哪：' + small('march', 0));
    GM.armies[7].morale = 20;
    t.paint({ armies: armies().filter((a) => a.key === 'a8') });
    sec('hot').children[0].click();
    check(sec('hot').children[1].textContent === '缺帅未军士气低落七百人 · 未城未' && sec('hot').children[1].children[2].has('vacant'), '缺帅的写明，字也褪色');
    GM.armies[7].morale = 80;
    t.paint({ armies: armies().filter((a) => a.key === 'a8') });
    check(t.el.children.length === 0, '无事则不写');
    console.log('[smoke-newui-tigang] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
