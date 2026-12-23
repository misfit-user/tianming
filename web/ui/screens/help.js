// 帮助册：前三卷按身份档现写（这一档的须知、案前诸物——五渠道、书目、器物、顶栏，回合与推演，键位），
// 后几卷照用内核帮助里与界面无关的（概览与模式、诏书问对、游戏系统、技巧、AI 密钥、历代典范；adapter/help.js）。
import { h, replaceChildren } from '../core/dom.js';
import { num } from '../core/numerals.js';
import { homeMode } from '../core/settings.js';
import { guideOf } from '../model/identity.js';

const BOOK_NOTE = { satchel: '在手的文书与实物可在问对时逐件出示。曾阅来书只供回看。', people: '人人一卷，可读列传', offices: '衙署职官，任免补缺', fiscal: '帑廪户口，收支借贷', army: '诸军名册，战事民变',
  realm: '势力、党派、阶层', charge: '所掌辖区、本部或本衙门，点开翻方志、军务或官制', wenyuan: '诗文总集，品评查禁', keju: '开科取士，读卷放榜', gongwei: '后妃、皇嗣、宫苑', annals: '史记、起居、纪事、编年四库',
  gazette: '四方消息', registry: '辖区册籍', family: '尊长、配偶、子女、同辈', estate: '田宅产业' };
// 通用一套的「史」是本人年谱（人物窗履历页），不是史馆

export function createHelp({ root, game, profile }) {
  let key = 'guide';
  let opened = false;
  const title = h('h2', '帮助');
  const list = h('nav.hp-list');
  const left = h('section.ce-leaf.left.hp-left', h('header.ce-head', title, h('small', '须知与说明')), list);
  const right = h('section.ce-leaf.right.hp-right');
  const shut = h('button.ce-close.q-yapai', { type: 'button', onclick: () => hide() }, '合册');
  const book = h('div.ce-book', h('div.ce-ling'), left, h('div.ce-gutter'), right, shut);
  const ov = h('div.ce-ov.hp-ov', { role: 'dialog', 'aria-label': '帮助' }, book);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) hide(); });
  root.append(ov);

  // 前三卷按主画面分写：舆图为家说立像旁圆钮、四角、左右两扇窗；书案为家说案底五牌、案上器物、顶栏
  function own() {
    const p = profile();
    const map = homeMode() === 'map';
    const ch = Object.fromEntries(p.channels.map((c) => [c.key, c]));
    const tags = p.tags || {};
    const dl = (rows) => h('dl.hp-dl', rows.map(([k, v]) => [h('dt', k), h('dd', v)]));
    const tools = [['存', '案卷目录：存档读档'], ['典', '典章：AI 连接、玩法开关、主画面、字号、音量'], ['问', '问天：局外与推演 AI 直言'], ['三横', '暂停卷（Esc 亦开）：案卷、典章、实录、诸般数目（全部变量）、帮助、回启幕。与调速的「停」不同：「停」只管时间走不走']];
    return [
      { key: 'guide', title: p.guideTitle || '入局须知', body: () => [
        h('ol.hp-guide', guideOf(p, map ? 'map' : 'desk').map(([t, s]) => h('li', h('b', t), h('p', s)))),
        h('h4', map ? '立像旁圆钮' : '案底五牌'), h('dl.hp-dl', p.channels.map((c) => [h('dt', c.title), h('dd', c.sub)]),
          map ? [h('dt', `回${p.desk}`), h('dd', '起身看案上器物；在案前时这一枚是「入图」')] : null),
        h('h4', map ? '右缘书目' : '右列书目'), h('dl.hp-dl', p.books.map(([g, name, k]) => [h('dt', h('i.hp-g', g), name), h('dd', (k === 'annals' && p.tier !== 'sovereign' ? '本人履历与近事' : BOOK_NOTE[k]) || '')])),
        map ? [
          h('h4', '四角'), dl([['左上', '待办菱章（待批之数、警讯）与邸报，邸报可收'], ['右上', '账簿与读数，悬停见来由，点开见细账'],
            ['右侧', '提纲：钉选之人、所掌、左近或告急行军，可收'], ['右下', '看法名牌：大字是当前看法，点它在上头展开七法、再点收起；天、省、府三枚方印换层级，放大镜检府州。其下存、典、问、三横（暂停卷）与调速；推演大印钤在历牌左下角，按它过此一回合'], ...tools]),
          h('h4', '窗'), dl([['左边一扇', '人物窗、方志通志、势力窗，开一扇收另两扇'], ['右边一扇', '寻人、诸册、邸报，开一样收其余，书目再点即收'],
            ['两扇并看', '册里点人名，左边开人物窗，册不收；舆图露在中间，册外照常点图'], ['Esc', '先收册与卷，再收人物窗，再按即暂停']])
        ] : [
          h('h4', '案上器物'), h('dl.hp-dl', [['memorials', ch.pi && ch.pi.title], ['tray', '此刻待决的要务'], ['letterbox', ch.shu && ch.shu.title], ['writing', ch.ling && ch.ling.title], ['books', p.annals.archive], ['seal', p.seal.note]]
            .filter(([k]) => tags[k]).map(([k, v]) => [h('dt', tags[k]), h('dd', v || '')])),
          h('h4', '顶栏'), dl([['年月', '今日几何；「推演」过此一回合'], ['账簿', '钱粮户口，点开即见细账'], ['四品', '九品刻度看大势，点开见详'], ...tools])
        ]
      ] },
      { key: 'turn', title: '回合与推演', body: () => [
        h('p', `一回合之内：${map ? '看左上菱章' : `看${tags.tray || '案头要事'}`}知此刻要务，${ch.pi ? `批阅${p.docket.name}，` : ''}${p.meet || '与人相见'}，拟定${p.annals.decree}；${p.seal.title}即把本回所拟交出，推演 AI 据之演绎天下。`),
        h('p', `推演毕，${p.annals.title}记下本回，邸报传来四方消息。所拟之事未必如愿——各方各有打算，天下也有它自己的惯性。`),
        h('p', '许多举措（钱粮、军务、文事、宫中之事……）点了不会立刻生效，而是写进议事清册，待拟入正文颁行后由推演落地，并在下回合回报执行情形。'),
        h('p', '严格史实模式下，许多数字只是据奏之数：实情须厂卫、推问、查案方得掀见，册中以封记标出。')
      ] },
      { key: 'keys', title: '键位', body: () => [h('dl.hp-dl', [
        ['Esc', map ? '收卷、合册；先收人物窗、再收寻人；都收了再按即暂停' : '收卷、合册；先收人物窗、再收寻人；书案上按则暂停；舆图里起身离图'], ['Ctrl+Enter', '问对、朝议、密问、科议里递话；问天里问天'],
        ['← →', `批阅${p.docket.name}时翻折；史官实录里翻回`], ['PageUp / PageDown', `批阅${p.docket.name}时换一件`],
        ['Home', '舆图上移回本人所在或所掌之地'], ['1～9、0', '依次打开行囊、人物等书目。启用时钟后，数字键 1 至 5 用于调速。'], ['F1', '开此帮助册']].map(([k, v]) => [h('dt', h('kbd', k)), h('dd', v)]))] }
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
    ov.classList.add('on');
    opened = true;
  }
  function hide() { ov.classList.remove('on'); opened = false; }
  window.addEventListener('keydown', (e) => {
    if (!opened || document.querySelector('.q-juan-veil')) return;
    if (e.key === 'Escape') { e.stopPropagation(); hide(); }
  }, true);
  return { show, hide, get opened() { return opened; } };
}
