#!/usr/bin/env node
// 新界面右缘书目（web/ui/screens/shumu.js）：哪一册开着，那一册就抽出半截——从哪里点开的、怎么收的都算（点别处开的、Esc 收的、让位收的）；
// 换了身份换一架书；科举有事待定，那一册里夹一枚朱签，办了就撤。册用真的（kit/components/ce.js），哪几本用真的身份档（model/identity.js）。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-shumu] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-shumu-'));
  try {
    const load = copyModules(dir, ['ui/screens/shumu.js', 'ui/model/identity.js']);
    const { juan } = await load('ui/kit/components/juan.js');
    const { createShumu } = await load('ui/screens/shumu.js');
    const { ce } = await load('ui/kit/components/ce.js');
    const { profileOf } = await load('ui/model/identity.js');
    const root = document.createElement('div');
    document.body.append(root);
    const books = { offices: ce({ root, id: 'of' }), army: ce({ root, id: 'ar' }) }, asked = [];
    let bag = null;   // 行囊展的是卷
    const shumu = createShumu({ onOpen: (key) => asked.push(key), isOpen: (key) => (key === 'satchel' ? !!bag && !bag.closing : !!books[key]?.opened) });
    const names = () => shumu.el.children.map((b) => b.childNodes[0].data).join(' ');
    const out = () => shumu.el.children.filter((b) => b.has('on')).map((b) => b.dataset.key).join();
    const row = (key) => shumu.el.children.find((b) => b.dataset.key === key);
    const shown = (key) => row(key)._tiao();

    const mine = profileOf({ tier: 'sovereign' }).books;
    shumu.stock(mine);
    check(names() === '行囊 人物 官制 财计 军务 朝野 文苑 科举 宫闱 史馆', '元首的一架书：' + names());
    check(mine.every((b) => b.name.length === 2 && b.note), '书根上只容两个字；每一册都说得出里头是什么');
    check(out() === '', '一册没开，都摞着');

    row('army').click();
    check(asked.join() === 'army' && out() === '', '点一册：只说点了哪一册，开没开看册');
    books.army.open();
    check(out() === 'army' && row('army').getAttribute('aria-expanded') === 'true', '军务册开了（从舆图上的旗点开的也一样）：抽出军务');
    books.army.close('swap');
    books.offices.open();
    check(out() === 'offices' && row('army').getAttribute('aria-expanded') === 'false', '让位给官制册：军务推回，抽出官制');
    document.body.send('keydown', { key: 'Escape' });
    check(!books.offices.opened && out() === '', 'Esc 收了册：推回');
    bag = juan({ title: '行囊' });
    shumu.look();
    check(out() === 'satchel', '展着行囊卷：抽出行囊');
    document.body.send('keydown', { key: 'Escape' });
    check(out() === '', '卷一开始收就推回，不等它收完');

    check(shown('army').text.endsWith('Shift＋5') && shown('annals').text.endsWith('Shift＋0'), '悬停说得出按哪个键翻开');
    shumu.flag('keju', '');
    check(!row('keju').find((x) => x.tagName === 'I'), '无事不夹签');
    shumu.flag('keju', '钦定三甲');
    shumu.flag('keju', '张榜收科');
    check(row('keju').children.length === 1 && shown('keju').text.startsWith('张榜收科\n'), '有事待定：夹一枚签，悬停先说是什么事，换了事只换话');
    shumu.flag('keju', '');
    check(row('keju').children.length === 0 && !shown('keju').text.includes('张榜'), '办了：撤签');

    books.army.open();
    shumu.stock(profileOf({ tier: 'general', posts: [{ name: '知县' }] }).books);
    check(names() === '行囊 人物 官制 所掌 本家 朝野 邸报 年谱' && out() === '', '换到有官之人：换一架书，没有军务这一册');
    shumu.stock(profileOf({ tier: 'general' }).books);
    check(names() === '行囊 人物 官制 本家 朝野 邸报 年谱', '无官之人没有「所掌」');
    shumu.stock(mine);
    check(out() === 'army', '换回来：开着的那一册仍抽着');
    console.log('[smoke-newui-shumu] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
