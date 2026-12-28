#!/usr/bin/env node
'use strict';
// 新界面剧本工坊 · 寻字：拿繁体写的寻得到简体的稿子，倒过来也一样，不分大小写
//   （web/ui/core/hanzi.js、web/ui/workshop/model/{register,links,glance,names,talk}.js、views/hits.js）。
//   寻着的几个字照位置点朱：点的是稿子上原来的字，不替人改写。
const fs = require('fs'), os = require('os'), path = require('path');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
const check = (ok, name) => { if (!ok) throw new Error('[smoke-workshop-newui-seek] FAIL ' + name); passed++; };
const SC = { id: 'k', name: '甲朝', overview: '甲朝初年，寧遠孤懸關外，督师袁崇焕领兵守之。',
  factions: [{ id: 'f1', name: '后金' }, { id: 'f2', name: 'Oirat 卫拉特' }],
  characters: [{ id: 'c1', name: '袁崇焕', faction: '甲朝', title: '督师', bio: '广东东莞人，守宁远，炮伤敌酋，关外诸城赖以保全。' }, { id: 'c2', name: '趙率教', faction: '甲朝', title: '总兵' }, { id: 'c3', name: '满桂', faction: '甲朝', title: '總兵' }],
  events: [{ id: 'e1', name: '关宁饷饥' }] };

(async () => {
  installFakeDom();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-seek-'));
  try {
    const load = copyModules(dir, ['register', 'links', 'glance', 'names', 'talk'].map((f) => 'ui/workshop/model/' + f + '.js').concat('ui/workshop/views/hits.js', 'ui/core/hanzi.js'));
    const [{ register, seek, inText }, { rosterOf, searchRoster }, { findPeople }, { nameBook, suggest }, { quoteOf }, { lit }, { fold, wordsOf }] =
      await Promise.all(['workshop/model/register', 'workshop/model/links', 'workshop/model/glance', 'workshop/model/names', 'workshop/model/talk', 'workshop/views/hits', 'core/hanzi'].map((f) => load('ui/' + f + '.js')));
    const rows = register(SC), first = (q) => { const g = seek(rows, q)[0]; return g ? g.rows[0].text : ''; };

    check(first('袁崇煥') === '袁崇焕' && first('赵率教') === '趙率教' && first('後金') === '后金' && first('oirat 衛拉特') === 'Oirat 卫拉特', '底册：繁简互寻，不分大小写');
    check(seek(rows, '總兵')[0].rows.map((r) => r.text).join() === '趙率教,满桂', '头衔写着哪一体的都寻得到');
    const said = inText(SC, '宁远');
    check(said.length === 2 && said.some((r) => r.sub.includes('寧遠孤懸')) && inText(SC, '寧遠').length === 2, '文中：两处都寻得到，摆的是稿子上原来的字');
    check(searchRoster(rosterOf(SC, 'person'), '滿桂')[0].name === '满桂' && findPeople(SC, '督師').join() === '0', '名录、定主角');

    const hit = nameBook(SC).find('讓袁崇煥與赵率教同守關寧餉饑');
    check(hit.map((f) => f.at + f.text + f.places[0].rows[0].segs.join('.')).join() === '1袁崇煥characters.0,5赵率教characters.1,10關寧餉饑events.0', '笺上拿繁体写的名字认得出，照人写的摆：' + JSON.stringify(hit.map((f) => [f.at, f.text])));
    check(suggest(nameBook(SC), '袁崇煥')[0].places[0].text === '袁崇焕', '「@」的单子');

    const marks = (text, q) => lit(text, wordsOf(q)).map((x) => (x && x.textContent != null ? '[' + x.textContent + ']' : x)).join('');
    check(marks('寧遠孤懸關外', '宁远 关') === '[寧遠]孤懸[關]外' && marks('守宁远', '寧遠') === '守[宁远]', '点朱点在原来的字上');
    check(quoteOf('先看军饷\n再说寧遠的軍餉', wordsOf('宁远 军饷')) === '再说寧遠的軍餉', '旧话里寻着的那一截：几个字都有的那一行优先');
    check(fold('皇后與後金ABC') === '皇后与后金abc' && fold('𠀾后') === '𠀾后' && fold('') === '', '长短不变');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-seek] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
