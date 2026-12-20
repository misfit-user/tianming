// 剧本工坊 · 字段说人话：一个字段做什么用、能填什么。说明写在落笔处下面；有定数的给下拉选；有范围的注明范围。
// 来源按此先后，查不到的不编（留白）：
//  ① 内核的人物字段规格（经 adapter/workshop-schema.js 交来：提示、选项、取值范围）；
//  ② 下面几张表：只记查实过运行时怎么读的，各条注了出处，改动时照出处复核；
//  ③ 顶层键的「中文名 · 用途」与运行时规格（catalog.topNote）。
import { topNote, valueLabel, EVENT_KINDS } from './catalog.js';
import { PLAYER_ROLES } from './glance.js';

// 某列一条的字段归哪一类（events 分了五类的，events.historical.2.type 也认）
const ENTRY = { characters: 'character', factions: 'faction', events: 'event' };
// 一块配置里的字段
const BLOCK = { gameSettings: 'gameSettings', playerInfo: 'playerInfo' };

// 一条路径落在哪一类的哪个字段；再深的套层不认（同名的键在那里多半另有所指）
export function slotOf(segs) {
  const n = Array.isArray(segs) ? segs.length : 0;
  const key = n ? segs[n - 1] : null;
  if (!n || typeof key !== 'string') return null;
  if (n === 1) return { kind: 'top', key };
  const top = segs[0];
  if (n === 2 && BLOCK[top]) return { kind: BLOCK[top], key };
  const kind = ENTRY[top];
  if (!kind) return null;
  if (n === 3 && typeof segs[1] === 'number') return { kind, key };
  if (n === 4 && typeof segs[1] === 'string' && typeof segs[2] === 'number') return { kind, key };
  return null;
}

const NOTES = Object.freeze({
  character: Object.freeze({
    id: '编号：开局认主角、官职认任职者都凭它；已有引用时别改',                 // tm-start-contracts.js inspect；officeTree positions[].holderId
    name: '名字：势力首领、部队统帅等处按名字找这个人',                          // factions[].leader、military.initialTroops[].commander 写的是名
    faction: '所属势力的名字，须与某一方势力的名字一字不差',                     // 国师的硬约束②；tm-start-contracts.js 无编号时按名认
    factionId: '所属势力的编号；与名字对不上时，以编号为准',                     // tm-start-contracts.js 先认编号；预检 canonical-fields
    isPlayer: '由玩家扮演；全卷只该有一人（总览里「定主角」会一并改好）',          // tm-start-contracts.js：唯一的 isPlayer
    alive: '在世与否：填「否」，开局时此人已故',                                 // tm-start-contracts.js alive()
    officialTitle: '官职：开局仪典称呼主角，先读这一项',                         // _tmOpeningCeremonyData：characterTitle → officialTitle → title
    title: '头衔或称谓：没填官职时，开局仪典读这一项',
    portrait: '立绘图片：网址，或 assets/ 起头的站内路径',                       // adapter/workshop-start.js portrait()
    rankLevel: '1 为最高，18 为最低；0 是不入品级（君主、白身之类）'             // tm-ai-infra.js：1–18 之外按缺省；官方卷的君主与白身写 0
  }),
  faction: Object.freeze({
    id: '编号：人物的「所属势力编号」、玩家入口凭它认这一方；已有引用时别改',   // tm-start-contracts.js 先认编号
    name: '名字：人物、部队按这个名字归到这一方',
    leader: '首领的名字：主角若是首领，开局便是一方之主',                        // tm-start-contracts.js roleKind headOfState
    color: '舆图上这一方的底色；空着就自动配色'                                  // tm-map-system.js：势力自带 color 最权威
  }),
  event: Object.freeze({
    type: '运行时按这五类分拣事件'                                               // tm-start-contracts.js / tm-launch.js / tm-world.js
  }),
  gameSettings: Object.freeze({
    startYear: '开局之年，写公元纪年；公元前写负数（如 -221）',                  // tm-patches-start.js 以 gameSettings 覆盖 P.time
    eraNames: '年号表：每个年号自哪年起算；开局显示「某某几年」照它推',          // tm-ai-infra.js getEraDisplay
    turnUnit: '回合的单位；已填「每回合天数」时以天数为准'                       // tm-utils.js normalizeTimeConfigFromGameSettings
  }),
  playerInfo: Object.freeze({
    characterName: '主角的名字；换主角请到「总览」，那里会把相关几处一并改好',
    characterId: '主角的编号：认主角先认它，再认人物的「由玩家扮演」，最后认名字', // tm-start-contracts.js inspect
    characterTitle: '主角的头衔：开局仪典先读这一项，空着才读人物的官职',        // _tmOpeningCeremonyData
    factionName: '主角一方的名字',
    playerRole: '玩家身份：回合推演按它写主角的身份',                            // tm-endturn-prompt.js 主角·双重身份
    playerRoleCustom: '玩家身份选「自定」时，写在这里'
  })
});

// 有定数的：运行时认得的几种（值, 名）
const OPTIONS = Object.freeze({
  event: Object.freeze({ type: EVENT_KINDS }),
  // tm-utils.js 的 unitDays：日 1、周 7、月 30、季 90、年 365
  gameSettings: Object.freeze({ turnUnit: Object.freeze([['日', '日'], ['周', '周'], ['月', '月'], ['季', '季'], ['年', '年']]) }),
  playerInfo: Object.freeze({ playerRole: Object.freeze(PLAYER_ROLES.filter(([k]) => k)) })
});
// 原卷里的别写：官方卷写「君主」，与 emperor 同义（总览也这么认）
const ALIAS = Object.freeze({ playerInfo: Object.freeze({ playerRole: Object.freeze({ 君主: 'emperor' }) }) });
// 内核规格写品级 1–18，官方卷与内核的人物表都拿 0 记「不入品级」：0 不算超出
const RANGES = Object.freeze({ character: Object.freeze({ rankLevel: Object.freeze([0, 18]) }), gameSettings: Object.freeze({ startMonth: Object.freeze([1, 12]) }) });

const EMPTY = Object.freeze({ note: '', options: null, min: null, max: null, alias: null });
const byKey = new WeakMap();
function kernelEntry(kernel, key) {
  if (!Array.isArray(kernel) || !kernel.length) return null;
  let map = byKey.get(kernel);
  if (!map) { map = new Map(kernel.map((f) => [f.key, f])); byKey.set(kernel, map); }
  return map.get(key) || null;
}

// 一个字段的说明、选项与范围。kernel：内核的人物字段规格（adapter/workshop-schema.js characterFields()）
export function fieldHelp(segs, { kernel = [] } = {}) {
  const slot = slotOf(segs);
  if (!slot) return EMPTY;
  const { kind, key } = slot;
  if (kind === 'top') {
    const note = topNote(key);
    return note ? Object.freeze(Object.assign({}, EMPTY, { note })) : EMPTY;
  }
  const k = kind === 'character' ? kernelEntry(kernel, key) : null;
  const note = [NOTES[kind] && NOTES[kind][key], k && k.hint].filter(Boolean).join('；');
  const options = (OPTIONS[kind] && OPTIONS[kind][key]) || (k && k.options && k.options.length ? k.options : null);
  const range = (RANGES[kind] && RANGES[kind][key]) || (k && (k.min != null || k.max != null) ? [k.min, k.max] : null);
  const alias = (ALIAS[kind] && ALIAS[kind][key]) || null;
  if (!note && !options && !range) return EMPTY;
  return Object.freeze({ note, options, min: range ? range[0] : null, max: range ? range[1] : null, alias });
}

// 下拉里眼下这个值怎么称：在选项里的给名；别写的照它同义的那一项称；常见的英文值给中文；都不是的原样，注「原值」
export function choiceLabel(help, v) {
  const s = v == null ? '' : String(v);
  if (!s) return '（未填）';
  const hit = help.options && help.options.find(([x]) => x === s);
  if (hit) return hit[1];
  const to = help.alias && help.alias[s];
  const same = to && help.options && help.options.find(([x]) => x === to);
  if (same) return same[1] + '（原写「' + s + '」）';
  const zh = valueLabel(s);
  return zh ? zh + '（原写「' + s + '」）' : s + '（原值）';
}

// 范围的人话：0–100、1 起、至多 18
export function rangeText(help) {
  const { min, max } = help;
  if (min != null && max != null) return min + '–' + max;
  if (min != null) return min + ' 起';
  if (max != null) return '至多 ' + max;
  return '';
}

export function outOfRange(help, n) {
  return Number.isFinite(n) && ((help.min != null && n < help.min) || (help.max != null && n > help.max));
}
