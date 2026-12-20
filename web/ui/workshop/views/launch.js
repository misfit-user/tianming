// 剧本工坊 · 开卷：从哪一卷起手。
// 官方底本（三卷）、工坊卷宗（本机存的稿）、游戏里的自撰剧本、桌面版剧本目录、旧工坊的卷宗；也可新起空白卷或导入文件。
// 官方卷拿来的是深拷贝：改的是自己的一份，官方卷原样不动。
import { h } from '../../core/dom.js';
import * as src from '../../adapter/workshop.js';
import { openIdea } from './idea.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字，窄处也排得下

const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
};
const mb = (bytes) => (bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB');
const short = (name) => String(name || '').replace(/（官方）/g, '').split(/[·—]/)[0].slice(0, 6);

// ctx：{ open(source, loader, opts)，notice(text)，confirm({ title, text, ok }) → Promise<bool>，resume：上回未存的稿（可空），
//        say(text, { send })：交国师席（立意起稿起完稿把铺开的交代呈上，可空） }
export function launchView(ctx) {
  const el = h('div.ws-launch.ws-scroll', { dataset: { sk: 'launch' } });
  const left = h('div');
  const right = h('div');
  el.append(h('header', h('h2', '开卷'), h('p', '择一卷起手。官方三卷取的是副本，改坏了也不伤原卷；稿子存在本机的工坊卷宗里。')),
    h('div.ws-lgrid', left, right));

  // ---- 左：官方底本；右：续写、新起、各处的稿 ----
  if (ctx.resume) {
    const r = ctx.resume;
    right.append(section('续写', '上回没存就掩卷了', h('div.ws-lrows', h('div.ws-lrow.resume',
      h('div', h('b', r.name || '未命名剧本'), h('small', '暂存于 ' + when(r.updatedAt) + (r.source && r.source.label ? ' · 底本 ' + r.source.label : ''))),
      h('span.ws-pbs',
        h('button.ws-pb.solid', { type: 'button', onclick: () => ctx.open({ kind: 'resume', ref: r.id, label: (r.source && r.source.label) || '暂存' }, () => src.loadProject(r.id)) }, '续写'),
        h('button.ws-pb.bare', { type: 'button', onclick: async () => { await src.deleteProject(r.id); ctx.refresh(); } }, '弃之'))))));
  }

  const books = h('div.ws-books', h('div.ws-busy', h('i'), '取目录', h('i')));
  left.append(section('官方底本', '拿一份副本来改', books));
  src.officialList().then((list) => {
    books.replaceChildren(...list.map((e) => {
      const btn = h('button.ws-book', { type: 'button', title: '以「' + e.name + '」为底本起一卷',
        onclick: () => ctx.open({ kind: 'official', ref: e.id, label: e.name }, () => src.openOfficial(e.id), { slow: e.bytes > 8e6 }) },
        h('div.ws-cover', h('b', short(e.name))),
        h('div', h('h4', e.name), h('small', [e.era, e.role].filter(Boolean).join(' · ')),
          h('small', [e.counts.characters ? cnt(e.counts.characters) + ' 人' : '', e.counts.factions ? cnt(e.counts.factions) + ' 方势力' : '', e.counts.events ? cnt(e.counts.events) + ' 事' : '', e.bytes ? mb(e.bytes) : ''].filter(Boolean).join(' · ')),
          e.background ? h('p', e.background) : null));
      return btn;
    }));
    if (!list.length) books.replaceChildren(h('div.ws-none', '没有找到官方剧本目录。'));
  }).catch((err) => books.replaceChildren(h('div.ws-none', '官方剧本目录读不出：' + (err && err.message || err))));

  const fileIn = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const f = fileIn.files && fileIn.files[0];
    if (!f) return;
    fileIn.value = '';
    ctx.open({ kind: 'file', ref: f.name, label: f.name }, async () => src.parseImport(await f.text()));
  } });
  right.append(section('新起', '从零写，或从文件来', h('div.ws-lrows',
    h('div.ws-lrow.idea',
      h('div', h('b', '立意起稿'), h('small', '答几句：朝代、开局年月、主角是谁、归哪一方、想写什么。得一副能开局的骨架；要国师铺开的勾上，起稿后国师接着写。')),
      h('button.ws-pb.solid', { type: 'button', onclick: () => openIdea(ctx) }, '起稿')),
    h('div.ws-lrow',
      h('div', h('b', '空白卷'), h('small', '只有骨架：名目、开局时日、几张空表。人物、势力、区划自己添，或请国师代拟。')),
      h('button.ws-pb', { type: 'button', onclick: () => ctx.open({ kind: 'blank', ref: '', label: '空白卷' }, async () => src.blankScenario()) }, '展纸')),
    h('div.ws-lrow',
      h('div', h('b', '导入剧本文件'), h('small', '.json，旧工坊导出的也认；读进来是一份新稿，原文件不动。')),
      h('button.ws-pb', { type: 'button', onclick: () => fileIn.click() }, '选文件')),
    fileIn)));

  const mine = h('div.ws-lrows', h('div.ws-none', '取卷宗……'));
  right.append(section('工坊卷宗', '存在本机的稿', mine));
  src.listProjects().then((rows) => {
    rows = rows.filter((r) => !String(r.id).startsWith('__'));
    if (!rows.length) { mine.replaceChildren(h('div.ws-none', '还没有存过稿。开一卷改几笔，点「存卷」就在这里。')); return; }
    mine.replaceChildren(...rows.map((r) => h('div.ws-lrow',
      h('div', h('b', r.name || '未命名剧本'), h('small', [when(r.updatedAt), r.era, r.counts ? cnt(r.counts.characters || 0) + ' 人 · ' + cnt(r.counts.factions || 0) + ' 方' : '', r.source && r.source.label ? '底本 ' + r.source.label : ''].filter(Boolean).join(' · '))),
      h('span.ws-pbs',
        h('button.ws-pb.zhu', { type: 'button', onclick: () => ctx.open({ kind: 'project', ref: r.id, label: r.name }, () => src.loadProject(r.id)) }, '开卷'),
        h('button.ws-pb.bare', { type: 'button', title: '从卷宗里删去这一稿', onclick: async () => {
          if (!(await ctx.confirm({ title: '删稿', text: '从工坊卷宗里删去「' + (r.name || '未命名剧本') + '」？删了找不回。', ok: '删去' }))) return;
          await src.deleteProject(r.id);
          ctx.refresh();
        } }, '删')))));
  }).catch((err) => mine.replaceChildren(h('div.ws-none', '卷宗读不出：' + (err && err.message || err))));

  if (src.env.kernel()) {
    const game = h('div.ws-lrows', h('div.ws-none', '……'));
    right.append(section('游戏里的自撰剧本', '开卷目录里非官方的那些', game));
    src.gameList().then((rows) => {
      if (!rows.length) { game.replaceChildren(h('div.ws-none', '开卷目录里没有自撰剧本。')); return; }
      game.replaceChildren(...rows.map((r) => h('div.ws-lrow', h('div', h('b', r.name), h('small', [r.era, r.role].filter(Boolean).join(' · '))),
        h('button.ws-pb', { type: 'button', onclick: () => ctx.open({ kind: 'game', ref: r.id, label: r.name, gameId: r.id }, async () => src.openGame(r.id)) }, '开卷'))));
    }).catch((err) => game.replaceChildren(h('div.ws-none', '开卷目录读不出：' + (err && err.message || err))));
  }

  if (src.env.desktop()) {
    const disk = h('div.ws-lrows', h('div.ws-none', '……'));
    right.append(section('剧本目录', '桌面版本机的剧本文件', disk));
    src.desktopList().then((rows) => {
      if (!rows || !rows.length) { disk.replaceChildren(h('div.ws-none', '剧本目录是空的。')); return; }
      disk.replaceChildren(...rows.map((r) => h('div.ws-lrow', h('div', h('b', r.name), h('small', r.modified)),
        h('button.ws-pb', { type: 'button', onclick: () => ctx.open({ kind: 'desktop', ref: r.name, label: r.name }, () => src.openDesktop(r.name)) }, '开卷'))));
    }).catch((err) => disk.replaceChildren(h('div.ws-none', '剧本目录读不出：' + (err && err.message || err))));
  }

  const legacy = h('div.ws-lrows');
  const legacySec = section('旧工坊的卷宗', '旧版剧本工坊存下的稿，开卷即搬成新稿', legacy);
  legacySec.hidden = true;
  right.append(legacySec);
  src.legacyList().then((rows) => {
    if (!rows.length) return;
    legacySec.hidden = false;
    legacy.replaceChildren(...rows.map((r) => h('div.ws-lrow', h('div', h('b', r.name), h('small', when(r.updatedAt))),
      h('button.ws-pb', { type: 'button', onclick: () => ctx.open({ kind: 'legacy', ref: r.id, label: r.name }, () => src.openLegacy(r.id)) }, '搬来'))));
  }).catch(() => {});

  return { el };
}

function section(title, note, ...body) {
  return h('section.ws-lsec', { style: { marginBottom: '1.75rem' } }, h('h3', title, note ? h('small', note) : null), body);
}
