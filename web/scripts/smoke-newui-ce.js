#!/usr/bin/env node
// 新界面的册（web/ui/kit/components/ce.js，右缘书目点开的十二本共用）：Esc 一次只收最上面的一样——可为单、卷、册依次；
// 卷一合上（还在收拢的那 0.8 秒里）再按 Esc 就收册，不必等它收完；正忙着的册合不上；光标在册里的输入格时先离开那一格。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-newui-ce] FAIL ' + msg);
  passed++;
}

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ce-'));
  try {
    const load = copyModules(dir, ['ui/kit/components/ce.js', 'ui/kit/components/kewei.js']);
    const { ce, openBooks } = await load('ui/kit/components/ce.js');
    const { juan, openScrolls } = await load('ui/kit/components/juan.js');
    const { kewei } = await load('ui/kit/components/kewei.js');
    const root = document.createElement('div'), field = document.createElement('input'), shut = [];
    let below = 0;   // 底下还开着的窗（志窗、势力窗也在窗口上抢先听）听见了几回 Esc
    window.addEventListener('keydown', () => { below++; }, true);
    document.body.append(root);
    const a = ce({ root, id: 'a', label: '甲册', left: [field], onclose: (why) => shut.push(['甲', why]) });
    let busy = false;
    const b = ce({ root, id: 'b', busy: () => busy, onclose: (why) => shut.push(['乙', why]) });
    const esc = () => (document.activeElement || document.body).send('keydown', { key: 'Escape' });
    const open = () => (a.opened ? '甲' : '') + (b.opened ? '乙' : '');

    a.open(); b.open();
    check(open() === '甲乙' && a.el.has('on') && b.el.has('on'), '两册同开');
    esc();
    check(open() === '甲' && !b.el.has('on'), 'Esc 只收后开的一册');
    b.open(); a.open();
    esc();
    check(open() === '乙', '翻回先开的一册，它就在最上面');
    esc();
    check(open() === '' && shut.map((x) => x[0]).join('') === '乙甲乙', '再按，收余下的一册');
    b.close('again');
    check(shut.length === 3, '已合上的不再合一遍');
    check(below === 0, '收册的那几下，底下的窗听不见');
    esc();
    check(below === 1, '没有册了，才轮到底下的窗');

    a.open();
    const j = juan({ title: '卷' });
    esc();
    check(j.closing && open() === '甲', '册上展着卷：先收卷');
    check(openScrolls() === 0 && document.body.contains(j.el) && openBooks() === 1, '正收拢的卷不算开着（幕还在），册照数');
    esc();
    check(open() === '', '卷还在收拢，再按 Esc 就收册');
    a.open();
    const must = juan({ title: '非答不可的卷', closable: false });
    esc();
    check(!must.closing && open() === '甲', '卷要人回话、收不得：册也不动');
    must.close();
    const read = juan({ title: '靠边读的卷', side: true });
    check(openScrolls() === 1 && openScrolls({ asking: true }) === 0, '靠边的阅读卷：算开着，不算要人回话');
    read.close();
    esc();

    a.open();
    kewei({ x: 0, y: 0, title: '某人', groups: [{ label: '见', items: [{ label: '召对', onclick() {} }] }] });
    esc();
    check(open() === '甲', '开着可为单：先收单子');
    field.focus();
    esc();
    check(open() === '甲' && document.activeElement !== field, '光标在册里的输入格：先离开那一格');
    esc();
    check(open() === '', '再按收册');

    b.open(); busy = true;
    esc();
    b.el.fire('pointerdown');
    b.el.find((e) => e.has('ce-close')).click();
    check(open() === '乙', '正忙着：Esc、点册外、牙牌都合不上');
    b.close('done');
    check(open() === '' && shut.pop().join() === '乙,done', '事毕由它自己合上，缘由带出来');
    console.log('[smoke-newui-ce] PASS ' + passed + ' 项');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
})().catch((e) => { console.error(String((e && e.stack) || e)); process.exit(1); });
