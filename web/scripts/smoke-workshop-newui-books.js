#!/usr/bin/env node
// 新界面剧本工坊 · 案头资料：收进来（web/ui/workshop/model/intake.js 及底下的 encoding、unpack、tome、jsonlens、hanzi），给国师翻（library.js）。
//   哪种编码写的都读得出；Word、Excel、电子书、网页只取文字，章目认得出；收不了的说得出缘故；
//   长到几兆的不整份读进来，字位、行号、章目都对得上原文，断在两截之间的字、词也不丢；
//   国师翻得到：看目录、按章读、按字位接着读、一份里找、几份一起找（繁简通认、断行也认）、JSON 一层层看、整块取；没有的、写错名字的，说得出有哪些。
// 样子都在这里现做：国标、大五码拿解码器倒过来编，docx、xlsx、epub 自己打包。
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const { copyModules } = require('./lib/workshop-fake-dom.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-books] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v), same = (a, b, msg) => check(J(a) === J(b), msg + '：' + J(a) + ' ≠ ' + J(b));

// ———— 做样子 ————
function bytesIn(label, text) {
  const dec = new TextDecoder(label), back = new Map();
  for (let a = 0x81; a < 0xFF; a++) for (let b = 0x40; b < 0xFF; b++) { const c = dec.decode(Uint8Array.of(a, b)); if (c.length === 1 && c !== '\uFFFD' && !back.has(c)) back.set(c, [a, b]); }
  return Uint8Array.from([...text].flatMap((c) => (c < '\x80' ? [c.charCodeAt(0)] : back.get(c))));
}
const wide = (text, big, mark) => { const b = Buffer.from((mark ? '\uFEFF' : '') + text, 'utf16le'); return big ? b.swap16() : b; };
// 一个 zip：[名, 字]，偶数件压着、奇数件不压
function zip(files) {
  const parts = [], dir = [];
  let at = 0;
  files.forEach(([name, text], i) => {
    const n = Buffer.from(name), raw = Buffer.from(text), way = i % 2 ? 0 : 8, body = way ? zlib.deflateRawSync(raw) : raw;
    const head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(way, 8); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26); head.writeUInt16LE(4, 28);
    row.writeUInt32LE(0x02014b50); row.writeUInt16LE(way, 10); row.writeUInt32LE(body.length, 20); row.writeUInt32LE(raw.length, 24); row.writeUInt16LE(n.length, 28); row.writeUInt32LE(at, 42);
    parts.push(head, n, Buffer.alloc(4), body);
    dir.push(row, n);
    at += 34 + n.length + body.length;
  });
  const toc = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(toc.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, toc, end]);
}
const p = (text, more = '') => '<w:p>' + more + '<w:r><w:t>' + text + '</w:t></w:r></w:p>', styled = (id) => '<w:pPr><w:pStyle w:val="' + id + '"/></w:pPr>';
const DOCX = [
  ['word/document.xml', '<?xml version="1.0"?><w:document><w:body>' + p('绍兴旧事', styled('a1')) + p('第一章 南渡', styled('a2')) + '<w:p><w:r><w:t>建炎元年五月，</w:t></w:r><w:r><w:t>康王即位 &amp; 改元。</w:t></w:r><w:del><w:r><w:delText>删了的</w:delText></w:r></w:del></w:p>'
    + p('诸将', '<w:pPr><w:outlineLvl w:val="1"/></w:pPr>') + '<w:tbl><w:tr><w:tc>' + p('姓名') + '</w:tc><w:tc>' + p('官职') + '</w:tc></w:tr><w:tr><w:tc>' + p('岳飞') + '</w:tc><w:tc>' + p('清远军') + p('节度使') + '</w:tc></w:tr></w:tbl>' + p('末了。') + '</w:body></w:document>'],
  ['word/styles.xml', '<w:styles><w:style w:styleId="a1"><w:name w:val="Title"/></w:style><w:style w:styleId="a2"><w:name w:val="heading 1"/></w:style></w:styles>'],
  ['word/footnotes.xml', '<w:footnotes><w:footnote>' + p('见《要录》。') + '</w:footnote></w:footnotes>']
];
const XLSX = [
  ['xl/workbook.xml', '<workbook><sheets><sheet name="人物" r:id="r1"/><sheet name="空表" r:id="r2"/><sheet name="州县" r:id="r3"/></sheets></workbook>'],
  ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/><Relationship Id="r2" Target="worksheets/sheet2.xml"/><Relationship Id="r3" Target="/xl/worksheets/sheet3.xml"/></Relationships>'],
  ['xl/sharedStrings.xml', '<sst><si><t>姓名</t></si><si><r><t>岳</t></r><r><t>飞</t></r><rPh><t>yuefei</t></rPh></si></sst>'],
  ['xl/worksheets/sheet1.xml', '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>在世</t></is></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>1103</v></c><c r="C2" t="b"><v>1</v></c></row></sheetData></worksheet>'],
  ['xl/worksheets/sheet2.xml', '<worksheet><sheetData/></worksheet>'],
  ['xl/worksheets/sheet3.xml', '<worksheet><sheetData><row r="2"><c r="B2" t="inlineStr"><is><t>应天府</t></is></c></row></sheetData></worksheet>']
];
const EPUB = [
  ['META-INF/container.xml', '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'],
  ['OEBPS/content.opf', '<package><manifest><item id="n" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="c1" href="Text/ch%201.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="Text/ch2.xhtml" media-type="application/xhtml+xml"/><item id="pic" href="a.png" media-type="image/png"/></manifest><spine><itemref idref="c1"/><itemref idref="pic"/><itemref idref="c2"/></spine></package>'],
  ['OEBPS/toc.ncx', '<ncx><navMap><navPoint><navLabel><text>卷一 太祖</text></navLabel><content src="Text/ch%201.xhtml#a"/></navPoint></navMap></ncx>'],
  ['OEBPS/Text/ch 1.xhtml', '<!DOCTYPE html><html><head><title>页眉</title><style>p > a { color: red }</style></head><body><p>元末，<ruby>群雄<rt>qúnxióng</rt></ruby>并起。</p>\n<p>太祖起&#20853;，&ldquo;高筑墙&rdquo;。</p></body></html>'],
  ['OEBPS/Text/ch2.xhtml', '<html><body><script>document.write("<script src=x></scr" + "ipt>")</script><h1>卷二 成祖</h1><div>靖难<br/>之役</div><script>if (a<b) alert("x")</script><table><tr><td>甲</td><td>乙</td></tr></table></body></html>']
];

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-books-'));
  try {
    const load = copyModules(dir, ['ui/workshop/model/intake.js', 'ui/workshop/model/library.js']);
    const { takeIn, isJunk } = await load('ui/workshop/model/intake.js'), T = await load('ui/workshop/model/tome.js'), L = await load('ui/workshop/model/library.js');
    const file = (name, body) => new File([body], name), all = (r) => T.read(r.body, r, 0, r.chars);
    const take = async (name, body) => { const r = await takeIn(file(name, body)); check(r && !r.why, name + ' 收下了：' + (r && r.why)); return r; };

    // ———— 哪种编码写的都读得出 ————
    const JIAN = '卷一 太祖本纪\n太祖开天行道，讳元璋，字国瑞，姓朱氏。先世家沛，徙句容，再徙泗州。\n父世珍，始徙濠州之钟离。', FAN = '卷一 太祖本紀\n太祖開天行道，諱元璋，字國瑞，姓朱氏。先世家沛，徙句容，再徙泗州。\n父世珍，始徙濠州之鍾離。';
    for (const [name, text, body, enc] of [['不带记号的', JIAN, JIAN, 'utf-8'], ['国标的', JIAN, bytesIn('gb18030', JIAN), 'gb18030'], ['大五码的', FAN, bytesIn('big5', FAN), 'big5'], ['宽字的', JIAN, wide(JIAN, false, true), 'utf-16le'], ['宽字倒着、不带记号的', FAN, wide(FAN, true, false), 'utf-16be']]) {
      const r = await take(name + '.txt', body);
      check(r.enc === enc && r.kind === 'text' && (await all(r)).replace('\uFEFF', '') === text && r.toc.length === 1 && r.toc[0][0] === '卷一 太祖本纪'.replace('纪', text === FAN ? '紀' : '纪') && r.lines === 3, name + '：' + r.enc + ' ' + J(r.toc));
      check(r.script === (text === FAN ? '繁' : '简'), name + '：看得出是繁体还是简体');
    }
    const late = await take('兵册.csv', Buffer.concat([Buffer.from('id,name\n' + '1,abc\n'.repeat(200000)), bytesIn('gb18030', '2,岳飞\n')]));
    check(late.enc === 'gb18030' && late.kind === 'table' && (await all(late)).endsWith('2,岳飞\n'), '前头一兆全是英文、末了才有汉字的国标表格，也认得');
    const pair = bytesIn('gb18030', '岳飞'), much = Buffer.alloc(1 + 4 * 300000, 'x');
    for (let i = 0; i < 300000; i++) much.set(pair, 1 + 4 * i);
    check((await all(await take('国标长编.txt', much))) === 'x' + '岳飞'.repeat(300000), '国标的一份长过一兆，断在半个字上，换过来一字不差');

    // ———— 几兆的一份 ————
    const long = 'ab' + '甲乙丙丁'.repeat(300000) + '\n第一章 起兵\n' + '戊己庚辛'.repeat(9) + '\n第二节 渡江\n江南\r\n第二章 北伐\n末了';
    const b = await take('长编.txt', long);
    check(b.size > 3 * 1048576 && b.marks.length === 4 && b.chars === long.length && b.lines === 7, '一行长过一兆，断在半个字上：字数、行数都不差：' + b.chars + ' ' + b.lines);
    for (const at of [0, 349520, 699045, 1048500, long.length - 30]) check(await T.read(b.body, b, at, 60) === long.slice(at, at + 60), '从第 ' + at + ' 个字读起，与原文一样');
    check(b.toc.every(([t, at]) => long.startsWith(t, at)), '章目的字位对得上原文');
    same(b.toc.map((x) => [x[0], x[2]]), [['第一章 起兵', 2], ['第二节 渡江', 3], ['第二章 北伐', 2]], '章目分得出层');
    const seam = await T.seek(b.body, b, T.patternOf('丁甲乙丙丁甲乙丙'), { from: 340000, most: 5000 }), stop = await T.seek(b.body, b, T.patternOf('丁甲乙丙丁甲乙丙'), { most: 5 });
    check(seam.hits.length === 5000 && seam.hits[0].at >= 340000 && seam.hits.every((x, i) => long.startsWith('丁甲乙丙丁甲乙丙', x.at) && (!i || x.at === seam.hits[i - 1].at + 8)), '满篇都是的，一处挨一处，跨过两截也不重不漏');
    check(stop.total === 10000 && stop.hits.length === 5 && stop.next === stop.hits[4].at + 8, '数到上万处就不往下数');
    same((await T.seek(b.body, b, T.patternOf('第二节|末了|江南'))).hits.map((x) => [long.slice(x.at, x.at + x.len), x.line]), [['第二节', 4], ['江南', 5], ['末了', 7]], '找到的几处，行号对得上');
    // 头一截（一兆）收在「崇」字后头
    const edge = '一\n二\n' + 'x'.repeat(1048576 - 14 - 29) + '祖大寿' + 'x'.repeat(20) + '袁崇焕守宁远' + 'y'.repeat(20) + '\n名字断在行末的袁崇\n煥也算', e = await take('缝.txt', edge), seekIn = (q) => T.seek(e.body, e, T.patternOf(q)), found = await seekIn('袁崇焕');
    check(e.marks.length === 2 && edge.slice(0, e.marks[1][1]).endsWith('袁崇'), '缝正在名字当中');
    same(found.hits.map((x) => [x.at, x.len, x.line]), [[edge.indexOf('袁崇焕'), 3, 3], [edge.lastIndexOf('袁崇'), 4, 4]], '跨在两截之间的、断在两行又是繁体的，都找得到，行号不差');
    check((await seekIn('祖大寿')).total === 1 && (await seekIn('袁崇煥')).total === 2, '挨着缝的不数两回；拿繁体去找，简体的也认');
    const onSeam = await take('缝里的章.txt', 'x'.repeat(1048576 - 4) + '\n第三章 末了一章');
    same(onSeam.toc.map((x) => [x[0], x[1]]), [['第三章 末了一章', 1048573]], '章名写在缝上、又没有换行收尾，也认得');
    const list = '目录\n第一章 甲\n第二章 乙\n\n第一章 甲\n正文甲，说了一大篇话，长到二十几个字以上才算是正文。\n第二章 乙\n正文乙';
    same((await take('有总目.txt', list)).toc.map((x) => x[1]), [list.lastIndexOf('第一章'), list.lastIndexOf('第二章')], '书前的总目不算两遍');

    // ———— 拆包 ————
    const w = await take('设定.docx', zip(DOCX));
    same([w.kind, await all(w)], ['word', '# 绍兴旧事\n# 第一章 南渡\n建炎元年五月，康王即位 & 改元。\n## 诸将\n姓名\t官职\n岳飞\t清远军 节度使\n\n末了。\n\n# 脚注\n见《要录》。'], 'Word：标题、段落、表格、脚注，删掉的不算');
    const x = await take('名单.xlsx', zip(XLSX));
    same([x.kind, await all(x), x.toc.map((t) => t[0])], ['table', '# 人物\n姓名\t\t在世\n岳飞\t1103\t是\n\n# 州县\n\t应天府', ['人物', '州县']], 'Excel：一张表一章，空格占着位，注音不算，空表不列');
    const k = await take('明纪.epub', zip(EPUB));
    same([k.kind, await all(k)], ['book', '# 卷一 太祖\n元末，群雄并起。\n太祖起兵，“高筑墙”。\n\n# 卷二 成祖\n靖难\n之役\n甲\t乙'], '电子书：照书脊的次第，正文没标题的拿目录里的章名顶上，注音、脚本不算');
    const page = await take('存档.html', bytesIn('gb18030', '<!DOCTYPE html><html><head><title>题</title></head><body><h2>东林</h2><p>始末 a &lt; b</p></body></html>'));
    same([page.kind, await all(page)], ['page', '## 东林\n始末 a < b'], '存下来的网页，国标的也成');

    // ———— JSON ————
    const regions = Array.from({ length: 1500 }, (_, i) => ({ id: 'r' + i, name: '某州' + i, note: '界在"河\\' })), big = { name: '大图', map: { regions, tail: { value: 31415 } }, 说明: '甲'.repeat(13000), list: regions.map((r) => r.id), 空: null };
    const j = await take('图.json', '\uFEFF' + J(big));
    check(j.kind === 'json' && /^name："大图"；map：object \d+KB；说明：string 38KB；list：array \d+KB；空：null$/.test(j.opening) && !j.toc.length, 'JSON：开头报的是最外一层有哪些：' + j.opening);
    check((await take('小.json', '{"a":1}')).opening === '{"a":1}' && (await take('没写后缀的', '  [1, 2]')).kind === 'json', '小的照原样；没写后缀的也认得');
    for (const s of ['{"a": [1,', '[旧事] 某年', '[旧事] 某年。' + '说来话长。'.repeat(2000), '[true story]', '{a: 1}']) check((await take('记事.txt', s)).kind === 'text', '没写完整的、只是括号开头的，当文字读：' + s.slice(0, 20));

    // ———— 收不了的 ————
    for (const [name, body, why] of [['扫描.pdf', '%PDF', /另存成 Word（\.docx）或纯文本再附/], ['旧稿.doc', 'x', /另存成 \.docx 再附/], ['一包.zip', 'x', /先解开/], ['空.txt', '', /是空的/], ['空白.txt', ' \n ', /是空的/], ['程序.dat', Buffer.from(Array.from({ length: 5120 }, (_, i) => (i * 37) % 256)), /不是文字/], ['坏的.docx', 'not a zip', /不完整/], ['假的.docx', zip([['a.txt', 'x']]), /不是 Word 文档/]]) {
      const r = await takeIn(file(name, body));
      check(why.test(r.why), name + '：说得出缘故：' + J(r));
    }
    check((await takeIn(file('长编.txt', long), { gone: () => true })) === null, '半路不要了，就停下');
    check(isJunk('明史/.DS_Store') && isJunk('明史/Thumbs.db') && !isJunk('明史/卷一.txt'), '文件夹里的杂碎不收');

    // ———— 随话交出去 ————
    const books = [], put = async (name, body, folder = '') => { const { body: at, ...card } = await take(name, body); books.push(Object.assign(card, { name, dir: folder, body: async () => at })); };
    await put('短札.txt', '【旧制】\n宰相三员。\r\n不设平章。');
    await put('长编.txt', long);
    await put('明史/卷一.txt', FAN, '明史');
    await put('明史/列传/卷二五九.txt', '袁崇煥，字元素，東莞人。\n萬曆四十七年進士。袁崇煥慷慨負膽略。'.repeat(3), '明史');
    await put('图.json', '\uFEFF' + J(big));
    const by = (n) => books.filter((q) => q.name.startsWith(n));
    const said = L.introduce('照这些改', [...by('短札'), ...by('长编'), ...by('明史')], by('图'));
    check(said.startsWith('照这些改\n\n【附件 · 短札.txt（共 17 字）】\n【旧制】\n宰相三员。\n不设平章。'), '短的附全文：' + said.slice(0, 80));
    check(said.includes('【附件 · 长编.txt（共 ' + long.length + ' 字，3 个章目）】\n章目（@ 后是字位）：第一章 起兵 @') && said.includes('开头：\nab甲乙丙丁') && said.length < 4000, '长的附章目与开头，不整篇塞进话里');
    check(said.includes('【附件 · 文件夹「明史」（2 份，共 ') && said.includes('，繁体）】\n卷一.txt ' + FAN.length + ' 字；列传/卷二五九.txt '), '文件夹报里头有哪几份：' + said.slice(-500));
    check(/【案头资料】图\.json（JSON，\d+KB）\n/.test(said) && !said.includes('某州'), '早在案头的只报名目');
    check(L.introduce('只说话', [], []) === '只说话', '没有资料，话照原样');
    const many = Array.from({ length: 4 }, (_, i) => Object.assign({}, books[0], { name: '第' + i + '份.txt', chars: 7000, opening: '字'.repeat(7000) })), four = L.introduce('看看', many, []);
    check(four.split('字'.repeat(7000)).length === 3 && four.includes('【附件 · 第3份.txt') && four.length < 16000, '几份短的一齐来，也不撑破一句话：装不下的只报名目');
    same(L.shelves(books).map((s) => [s.name, s.folder, s.books.length]), [['短札.txt', false, 1], ['长编.txt', false, 1], ['明史', true, 2], ['图.json', false, 1]], '案头一样一样数，文件夹算一样');

    // ———— 国师来翻 ————
    let shelf = books;
    const lib = L.createLibrary(() => shelf), ask = (what, input) => lib[what](input, {});
    const ls = await ask('list');
    check(ls.ok && ls.total === 4 && ls.items[2].startsWith('文件夹「明史」（2 份'), '看案头有哪几样');
    check(J((await ask('list', { name: '明史' })).items.map((s) => s.split('（')[0])) === J(['明史/卷一.txt', '明史/列传/卷二五九.txt']), '看一个文件夹里有哪些');
    const heads = await ask('list', { name: '《长编》' });
    check(heads.name === '长编.txt' && heads.total === 3 && heads.chapters[1].startsWith('第二节 渡江 @'), '名字写个大概也认，看它的章目');
    check(/没认出章目/.test((await ask('list', { name: '卷二五九' })).note), '没有章目的，说怎么读');
    const sec = await ask('read', { name: '长编.txt', section: '起兵' });
    check(sec.ok && sec.section === '第一章 起兵' && sec.content.startsWith('第一章 起兵\n戊己') && sec.content.endsWith('江南\n') && sec.done && !sec.content.includes('北伐') && long.startsWith('第二章', sec.nextOffset), '按章读：到下一章为止，底下的几节都在里头：' + J(sec).slice(-160));
    const rest = await ask('read', { name: '长编.txt', section: '起兵', offset: sec.from + 10, limit: 5 });
    check(rest.from === sec.from + 10 && rest.content === long.slice(rest.from, rest.from + 5) && !rest.done && rest.nextOffset === rest.from + 5, '一章太长，接着往下读');
    check((await ask('read', { name: '卷一', section: '太祖本纪' })).content === FAN, '简体的章名认得繁体的章');
    const first = await ask('read', { name: '长编.txt' }), tail = await ask('read', { name: '长编.txt', offset: long.length - 2, limit: 9e9 });
    check(first.content.length === 12000 && first.nextOffset === 12000 && first.totalChars === long.length && tail.content === '末了' && tail.done && !('nextOffset' in JSON.parse(J(tail))), '不说多少就读一万二，读到底说到底了');
    const dup = [Object.assign({}, books[0], { name: '两见.txt', toc: [['志一', 0, 1], ['志二 食货', 5, 1], ['志二 食货下', 9, 1]] })];
    shelf = dup;
    check((await ask('read', { name: '两见.txt', section: '食货' })).others[0] === '志二 食货下 @9' && (await ask('read', { name: '两见.txt', section: '志二 食货' })).others === undefined, '章名对得上几章的，说还有哪几章；写全了就是那一章');
    shelf = books;
    const no = await ask('read', { name: '长编.txt', section: '外戚' }), lost = await ask('read', { name: '宋史' }), vague = await ask('read', { name: '明史' });
    check(!no.ok && no.chapters.length === 3 && !lost.ok && lost.names.length === 4 && !vague.ok && vague.names.length === 2, '没有那一章、没有那一份、只写了文件夹：说得出有哪些');
    const hit = await ask('search', { query: '袁崇焕|岳飞' });
    check(hit.ok && hit.total === 6 && J(hit.files) === J(['明史/列传/卷二五九.txt：6 处']) && hit.hits[0].name === '明史/列传/卷二五九.txt' && hit.hits[0].offset === 0 && hit.hits[0].snippet.startsWith('袁崇煥，字元素'), '几份一起找，简体找得到繁体：' + J(hit).slice(0, 200));
    check(J((await ask('search', { query: '宰相|袁崇焕' })).files) === J(['明史/列传/卷二五九.txt：6 处', '短札.txt：1 处']), '哪一份里最多，排在前头');
    const two = await ask('search', { name: '长编', query: '甲乙|渡江', limit: 2, offset: 1200000 });
    check(two.hits.length === 1 && two.hits[0].section === '第二节 渡江' && two.hits[0].line === 4 && two.nextOffset === undefined, '从某处往后找，说得出在哪一章、哪一行：' + J(two).slice(0, 300));
    const more = await ask('search', { name: '长编', query: '戊己', limit: 3 }), next = await ask('search', { name: '长编', query: '戊己', limit: 9, offset: more.nextOffset });
    check(more.total === 9 && more.hits.length === 3 && next.hits.length === 6 && next.hits[0].offset === more.nextOffset, '一回列不完，接着列');
    check((await ask('search', { query: '子虚乌有' })).total === 0 && !(await ask('search', { query: ' | ' })).ok, '没有就说没有，空着不找');
    const inJson = await ask('search', { name: '图.json', query: '某州1234' });
    check(inJson.hits.length === 1 && inJson.hits[0].path === 'map.regions.1234.name' && (await ask('search', { name: '图.json', query: '31415' })).hits[0].path === 'map.tail.value', 'JSON 里找到的，说得出是哪个字段：' + J(inJson.hits));
    const layer = await ask('json', { name: '图.json' }), deep = await ask('json', { name: '图.json', path: 'map.regions', offset: 1480 });
    check(layer.type === 'object' && layer.count === 5 && layer.items[0] === 'name："大图"', 'JSON 看最外一层');
    check(deep.count === 1500 && deep.items.length === 20 && deep.items[0].startsWith('1480 某州1480 ') && deep.next === undefined, '条目多的，从某一条往后列，叫得出名字：' + J(deep.items[0]));
    same((await ask('json', { name: '图.json', path: 'map.regions.某州7' })).value, regions[7], '写名字也走得到，小的给原值');
    same([(await ask('json', { name: '图.json', path: 'map.regions[3].note' })).value, (await ask('json', { name: '图', path: 'map.tail.value' })).value], ['界在"河\\', 31415], '带引号、反斜杠的，一字不差');
    const words = await ask('json', { name: '图.json', path: '说明' }), onward = await ask('json', { name: '图.json', path: '说明', offset: words.next });
    check(words.value.length === 12000 && onward.value.length === 1000 && onward.next === undefined, '长的一段话，分两回读完');
    const wrong = await ask('json', { name: '图.json', path: 'map.region' });
    check(!wrong.ok && /那一层有 regions、tail/.test(wrong.reason) && !(await ask('json', { name: '短札.txt' })).ok, '路径写错了，说那一层有什么；不是 JSON 的不这么看');
    const block = await ask('take', { name: '图.json', path: 'map.regions' });
    check(block.ok && J(block.value) === J(regions) && block.type === 'array' && !(await ask('take', { name: '图.json', path: '没有' })).ok, '整块取出来，一字不差');
    const jl = await take('流水.jsonl', '{"id":"a","v":1}\n{"id":"b","v":[2]}\n');
    shelf = [Object.assign({}, jl, { name: '流水.jsonl', dir: '', body: async () => jl.body })];
    same((await ask('json', { name: '流水', path: 'b.v' })).value, [2], '一行一份的，当一串条目看');
    shelf = [Object.assign({}, books[0], { body: async () => { throw Object.assign(new Error('gone'), { name: 'NotReadableError' }); } })];
    check(/重新附上/.test((await ask('read', { name: '短札.txt' })).reason), '原来的文件不在了，说得明白');
    shelf = [];
    check(/请作者附上/.test((await ask('search', { query: '甲' })).reason), '案头空着，叫作者附');
    let looked = 0;
    shelf = [Object.assign({}, books[1])];
    const halt = { get aborted() { looked++; return true; } }, stopped = await lib.search({ query: '北伐' }, { signal: halt });
    check(looked > 0 && stopped.total === 0, '按了停，不再往下找');

    console.log('[smoke-workshop-newui-books] PASS ' + passed + ' 项');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
