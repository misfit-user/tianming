#!/usr/bin/env node
// 新界面的职官志（web/ui/screens/offices.js）：左叶按类分节，右叶品级相同的并作一班、一人一席；
// 牌子只给办得成的事——编制外的一堆没有可除授的席位；一职多人时内核换人只认头一位，补旁边的空席便不直接除授，录入议事清册。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-offices] FAIL ' + msg);
  passed++;
}
const man = (name, o = {}) => ({ name, age: 50, loyalty: 60, int: 61, adm: 62, mil: 63, party: '', location: '京师', portrait: name + '.png', travel: false, dead: false, ...o });
let serial = 0;
const post = (name, rank, level, o = {}) => {
  const p = { path: [0, 'p', serial++], dept: '', dyn: false, name, rank, level, duties: name + '之职', head: 1, vacant: 0, byRule: false, unnamed: 0, holders: [], pending: null, ...o };
  p.actual = p.holders.length + p.unnamed;
  return p;
};
const dept = (i, group, name, positions, o = {}) => {
  const sum = (k) => positions.reduce((n, p) => n + p[k], 0);
  for (const p of positions) p.dept = name;
  return { path: [i], group, dyn: false, name, desc: '', positions, subs: [], total: { head: sum('head'), actual: sum('actual'), vacant: sum('vacant') }, ...o };
};

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-of-'));
  try {
    const load = copyModules(dir, ['ui/screens/offices.js']);
    const { createOffices } = await load('ui/screens/offices.js');
    const { openScrolls } = await load('ui/kit/components/juan.js');
    const tree = [
      dept(0, 'bu', '吏部', [post('吏部尚书', '正二品(加太子少保)', 4, { holders: [man('甲', { loyalty: 25, party: '北党 (旧人)' })] }),
        post('左侍郎', '正三品', 6, { head: 2, holders: [man('乙')], vacant: 1 }), post('右侍郎', '正三品', 6, { vacant: 1 })]),
      dept(1, 'bu', '吏部·考功司', [post('郎中', '正五品', 10, { head: 2, holders: [man('丙'), man('丁')] })]),
      dept(2, 'tai', '都察院 (风宪)', [post('监察御史', '正七品', 14, { head: 110, unnamed: 90, vacant: 20 })]),
      dept(3, 'tai', '（编制外）台谏杂职', [post('某地举人', '—', 99, { dyn: true, holders: [man('戊')] })], { dyn: true })
    ];
    const did = [];
    const offices = {
      COURTS: [['central', '外朝'], ['region', '地方']],
      groups: () => [{ key: 'all', name: '全部' }, { key: 'bu', name: '部司' }, { key: 'tai', name: '台谏' }],
      departments: (court) => (court === 'central' ? tree : []),
      department: ([i]) => tree[i] || null,
      candidates: () => ({ need: { primary: '政务', secondary: '智力', loyalty: 60 }, list: [
        man('己', { title: '某地知县', holdsPost: '某地知县', match: 80, primary: 82, secondary: 70, loyalty: 45, tags: ['civil'], warnings: ['忠诚不足'], travelDays: 20, location: '某地' }),
        man('庚', { title: '', match: 70, primary: 71, secondary: 66, tags: ['military'], warnings: [], holdsPost: '' }),
        ...Array.from({ length: 60 }, (_, i) => man('辛' + i, { title: '', match: 50, primary: 50, secondary: 50, tags: [], warnings: [], holdsPost: '' }))] }),
      tingtui: () => [man('壬', { title: '', votes: 6, from: ['甲', '乙', '丙', '丁', '戊', '癸'] }), man('己', { title: '某地知县', holdsPost: '某地知县', votes: 1, from: ['子'] })],
      impeachOdds: () => 56,
      appoint: (p, name, mode) => did.push(['除授', p.name, name, mode]), nominate: (p, name) => did.push(['入册', p.name, name]),
      dismiss: (p, name) => did.push(['罢免', p.name, name])
    };
    let role = { sovereign: true, ro: '', off: '', acts: {}, self: '' }, docked = true;
    const looked = [];
    const root = document.createElement('div');
    document.body.append(root);
    const book = createOffices({ root, game: { offices, on() {} }, profile: () => ({ annals: { decree: '诏书' } }), role: () => role, beside: () => docked, onPerson: (n) => looked.push(n) });
    const all = (cls, from = root) => { const out = []; (function walk(el) { for (const c of el.children) { if (c.has(cls)) out.push(c); walk(c); } })(from); return out; };
    const text = (cls, from) => all(cls, from).map((x) => x.textContent);
    const plaques = () => text('q-yapai', all('of-foot')[0]).join(' ');
    const press = (label, from = all('of-foot')[0]) => all('q-yapai', from).find((b) => b.textContent === label).click();
    // 择人卷：刚合上的卷还没撤，都取最后展开的那张
    const rx = () => all('q-rx', document.body).pop(), tail = () => all('q-rx-foot', document.body).pop();
    const men = () => all('q-rx-ren', rx()), ring = (name) => men().find((x) => x.getAttribute('data-person') === name).click();
    const lot = (label) => all('q-qianzi', rx())[0].children.find((b) => b.textContent === label).click();
    const says = () => tail().textContent, order = (label) => press(label, tail());

    book.show('吏部');
    const left = all('of-mu')[0];
    check(left.children.map((s) => s.children[0].textContent).join() === '部司,台谏', '目录按类分节');
    check(text('of-dept', left).join('|') === '吏部缺二|考功司二员|都察院缺二十|台谏杂职一员', '一署一行，行末写缺额；「吏部·考功司」列在吏部之下只写「考功司」');
    check(all('of-dept', left).filter((x) => x.has('under')).length === 1 && all('of-dept', left)[0].has('on'), '下属缩进一格，所看的一署有记号');
    check(text('of-shan').join() === '正二品,正三品', '品级相同的并作一班');
    const seats = all('of-xi');
    check(seats.length === 4 && seats.filter((x) => x.has('empty')).length === 2 && seats[0].find((x) => x.tagName === 'IMG').getAttribute('src') === '甲.png', '有人的写像，缺的留空框');
    check(all('q-tie', seats[0])[0].textContent === '尚书' && seats[0].textContent.includes('北党') && !seats[0].textContent.includes('旧人'), '官名省去本衙门名，党名不带括注');
    check(plaques() === '改换 廷推 罢免 弹劾 荫子 荐贤', '叶脚写着头一席能办的事');

    seats[0].click();
    check(looked.join() === '甲' && seats[0].has('on'), '左边放得下人物窗，点像便把此人摊开');
    docked = false;
    seats[1].click();
    check(looked.length === 1 && seats[1].has('on') && !seats[0].has('on'), '册子居中时点像只选这一席');
    press('罢免');
    check(did.pop().join() === '罢免,左侍郎,乙', '叶脚的牌子办的是选中的这一席');

    all('of-xi')[2].click();
    check(openScrolls() === 1 && says().includes('乙仍在任') && says().includes('先录入议事清册'), '点左侍郎空着的那一席，直接择人，并说明旁边有人在任');
    order('录入清册');
    check(did.pop().join() === '入册,左侍郎,己' && openScrolls() === 0, '旁边有人在任的空席：录入议事清册，不直接除授（一授便把在任的换下）');
    all('of-xi')[3].click();
    check(men()[0].getAttribute('data-person') === '己' && men()[0].has('on') && men()[0].textContent.includes('首推') && !men()[1].textContent.includes('首推'), '最宜的站在头里，先圈着');
    check(text('low', men()[0]).join() === '忠诚四十五' && says().includes('忠诚四十五，不足六十') && says().includes('赴任约二十日'), '不足的一项朱书，卷尾说明白');
    check(text('q-yapai', tail()).join() === '辞旧就新,兼任两职', '原有官职的，问辞旧就新还是兼任');
    ring('庚');
    check(!men()[0].has('on') && men()[1].has('on') && says().startsWith('以庚为右侍郎') && text('q-yapai', tail()).join() === '任命', '另圈一人，卷尾跟着换');
    check(men().length === 40, '人多的先画四十人');
    all('q-rx-row', rx())[0].fire('keydown', { key: 'ArrowRight' });
    for (let i = 0; i < 45; i++) all('q-rx-row', rx())[0].fire('keydown', { key: 'ArrowLeft' });
    check(men().length === 62 && men()[45].has('on') && document.activeElement === men()[45], '左右键一个个往下看，看到哪里添到哪里');
    const find = (word) => { const box = all('ce-search', rx())[0]; box.value = word; box.fire('input'); };
    find('辛5');
    check(men().length === 11 && men()[0].getAttribute('data-person') === '辛5', '按姓名检');
    ring('辛52');
    find('辛');
    check(men().length === 60 && men()[52].has('on') && !men()[0].has('on') && says().startsWith('以辛52为'), '换个字再检，圈着的那人还圈着，站在后头的也添到他');
    find('某地知縣');
    check(men().length === 1 && men()[0].getAttribute('data-person') === '己', '按官名检，写繁体也找得着');
    find('没有这人');
    check(men().length === 0 && all('q-rx-row', rx())[0].textContent === '无人合此' && says() === '', '检不着的，卷上写明，卷尾不留令');
    find('');
    lot('文');
    check(men().length === 1 && men()[0].has('on') && !men()[0].textContent.includes('首推'), '挑一类来看：圈到这一类的头一个');
    order('兼任两职');
    check(did.pop().join() === '除授,右侍郎,己,concurrent', '整职空着的：直接除授');

    all('of-xi')[0].click();
    press('廷推');
    check(men().map((x) => x.getAttribute('data-person')).join() === '壬,己' && says().startsWith('以壬代甲为吏部尚书') && says().includes('甲、乙、丙、丁等六人所举'), '廷推：得票多的站在头里，写明谁举的');
    order('录入清册');
    check(did.pop().join() === '入册,吏部尚书,壬', '廷推所举录入议事清册，下旨方定');

    all('of-dept')[1].click();
    all('of-xi')[1].click();
    check(plaques() === '罢免 弹劾', '一职两人的后一位：不给改换（内核只认头一位）');
    all('of-dept')[2].click();
    const heads = all('of-men')[0].children;
    check(heads.length === 110 && heads.filter((x) => x.has('que')).length === 20 && all('of-xi').length === 0 && all('of-qun')[0].textContent.includes('在任九十人，姓名未详缺二十'), '员额多的一职画成一群：一人一形，缺的另记');
    check(plaques() === '任命', '在任者姓名未详的，可以任命有名有姓的人');
    all('of-dept')[3].click();
    check(all('of-shan').length === 0 && plaques() === '罢免 弹劾', '编制外的不给任命、改换、廷推');

    role = { sovereign: false, ro: '', off: '尚未接上', acts: { office: [['劾奏', '具本参劾']] }, self: '乙' };
    book.show('吏部');
    check(!all('of-xi')[0].textContent.includes('忠') && all('of-xi')[1].textContent.includes('忠六十'), '忠诚是人心：只有元首与本人看得见');
    check(plaques() === '劾奏' && all('q-yapai', all('of-foot')[0])[0].has('off'), '余者只列身份相符的事，灰着写缘由');
    all('of-xi')[2].click();
    check(plaques() === '' && openScrolls() === 0, '无权除授的，点空席不择人');
    console.log('[smoke-newui-offices] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  process.exit(0);
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
