// 帮助册：前三卷按身份档现写（这一档的须知、案前诸物——五渠道、书目、器物、顶栏，回合与推演，键位），
// 后几卷照用内核帮助里与界面无关的（概览与模式、诏书问对、游戏系统、技巧、AI 密钥、历代典范；adapter/help.js）。
import { h, replaceChildren } from '../core/dom.js';
import { num } from '../core/numerals.js';
import { homeMode } from '../core/settings.js';
import { guideOf } from '../model/identity.js';
import { ce } from '../kit/index.js';

export function createHelp({ root, game, profile }) {
  let key = 'guide';
  const title = h('h2', '帮助');
  const list = h('nav.ce-mu.hp-list');
  const bk = ce({ root, id: 'hp', label: '帮助', kou: '帮助', left: [h('header.ce-head', title, h('small', '须知与说明')), list] });
  const right = bk.right;

  // 前三卷按主画面分写：舆图为家说立像旁五点墨、四角、左右两扇窗；书案为家说案底五牌、案上器物、顶栏
  function own() {
    const p = profile();
    const map = homeMode() === 'map';
    const ch = Object.fromEntries(p.channels.map((c) => [c.key, c]));
    const tags = p.tags || {};
    const dl = (rows) => h('dl.hp-dl', rows.map(([k, v]) => [h('dt', k), h('dd', v)]));
    const ask = ['问', '问天：局外与推演 AI 直言'], menu = ['三横', '暂停卷（Esc 亦开）：案卷目录（存档读档）、典章（AI 连接、玩法开关、主画面、字号、音量）、实录、诸般数目（全部变量）、帮助、回启幕。与调速的「停」不同：「停」只管时间走不走'];
    return [
      { key: 'guide', title: p.guideTitle || '入局须知', body: () => [
        h('ol.hp-guide', guideOf(p, map ? 'map' : 'desk').map(([t, s]) => h('li', h('b', t), h('p', s)))),
        h('h4', map ? '立像旁五点墨' : '案底五牌'), h('dl.hp-dl', p.channels.map((c) => [h('dt', c.title), h('dd', c.sub)])),
        h('h4', '右缘书目'), dl(p.books.map((b) => [b.name, b.note])),
        map ? [
          h('h4', '四角'), dl([['左上', '邸报，可收'], ['右上', '账簿与读数，悬停见来由，点开见细账。左边露出的黄签是待办（待批、待断、来函、警讯），点一枚就去办那一件；右边一摞书是书目，翻开的那一册抽出半截'],
            ['右侧', '提纲：告急、行军之军与钉选之人（或所掌、所统、左近），一事一笔；点题头收起，指着一支军，舆图上圈出它的旗'], ['右下', '看法名牌：大字是当前看法，点它在上头展开七法、再点收起；天、省、府三个字换层级，放大镜检府州。推演大印钤在历牌左下角，按它过此一回合'],
            ['更筹', '名牌之下那一架竹筹管时速：抽出几支就是几速，前头的「停」让时间停住'], ask, menu]),
          h('h4', '窗'), dl([['左边一扇', '人物窗、方志通志、势力窗，开一扇收另两扇'], ['右边一扇', '寻人、诸册、邸报，开一样收其余，书目再点即收'],
            ['两扇并看', '册里点人名，左边开人物窗，册不收；舆图露在中间，册外照常点图'], ['Esc', '先收册与卷，再收人物窗，再按即暂停']])
        ] : [
          h('h4', '案上器物'), h('dl.hp-dl', [['memorials', ch.pi && ch.pi.title], ['tray', '此刻待决的要务'], ['letterbox', ch.shu && ch.shu.title], ['writing', ch.ling && ch.ling.title], ['books', p.annals.archive], ['seal', p.seal.note]]
            .filter(([k]) => tags[k]).map(([k, v]) => [h('dt', tags[k]), h('dd', v || '')])),
          h('h4', '顶栏'), dl([['年月', '今日几何；「推演」过此一回合'], ['账簿', '钱粮户口，点开即见细账'], ['四品', '九品刻度看大势，点开见详'], ['存', '案卷目录：存档读档'], ['典', '典章：AI 连接、玩法开关、主画面、字号、音量'], ask, menu])
        ]
      ] },
      { key: 'turn', title: '回合与推演', body: () => [
        h('p', `一回合之内：${map ? '看账簿边的黄签' : `看${tags.tray || '案头要事'}`}知此刻要务，${ch.pi ? `批阅${p.docket.name}，` : ''}${p.meet || '与人相见'}，拟定${p.annals.decree}；${p.seal.title}即把本回所拟交出，推演 AI 据之演绎天下。`),
        h('p', `推演毕，${p.annals.title}记下本回，邸报传来四方消息。所拟之事未必如愿——各方各有打算，天下也有它自己的惯性。`),
        h('p', '许多举措（钱粮、军务、文事、宫中之事……）点了不会立刻生效，而是写进议事清册，待拟入正文颁行后由推演落地，并在下回合回报执行情形。'),
        h('p', '严格史实模式下，许多数字只是据奏之数：实情须厂卫、推问、查案方得掀见，册中以封记标出。')
      ] },
      { key: 'keys', title: '键位', body: () => [h('dl.hp-dl', [
        ['Esc', map ? '收卷、合册；先收人物窗、再收寻人；都收了再按即暂停' : '收卷、合册；先收人物窗、再收寻人；书案上按则暂停；舆图里起身离图'], ['Ctrl+Enter', '问对、朝议、密问、科议里递话；问天里问天'],
        ['← →', `批阅${p.docket.name}时翻折；史官实录里翻回`], ['PageUp / PageDown', `批阅${p.docket.name}时换一件`],
        ['Home', '舆图上移回本人所在或所掌之地'], ['1～5', '调时速（空格暂停、继续）'], ['Ctrl+S', '案卷目录：封存这一局'], ['Shift＋1～9、0', '翻开书目自上而下的第几册，再按一次合上'], ['F1', '开此帮助册']].map(([k, v]) => [h('dt', h('kbd', k)), h('dd', v)]))] }
    ];
  }
  function all() {
    let kernel = [];
    try { kernel = game.help.topics(); } catch (_e) { kernel = []; }
    return own().concat(kernel.map((t) => ({ key: t.key, title: t.title, html: t.html })));
  }
  function render() {
    const topics = all();
    if (!topics.some((t) => t.key === key)) key = topics[0].key;
    replaceChildren(list, topics.map((t, i) => h('button' + (t.key === key ? '.on' : ''), { type: 'button', onclick: () => { key = t.key; render(); } }, h('i', num(i + 1)), t.title)));
    const t = topics.find((x) => x.key === key);
    const body = h('div.hp-body');
    if (t.body) replaceChildren(body, t.body());
    else body.innerHTML = t.html || '';           // 内核帮助卷：写死的 HTML，已去行内样式
    replaceChildren(right, h('h3.hp-title', t.title), body);
    right.scrollTop = 0;
  }
  function show(k) {
    if (k) key = k;
    render();
    bk.open();
  }
  return { show, hide: bk.close, get opened() { return bk.opened; } };
}
