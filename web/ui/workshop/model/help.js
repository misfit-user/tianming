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
  if (top === 'officeTree') return officeSlot(segs, 0);
  if (top === 'adminHierarchy') return divisionSlot(segs);
  if (top === 'factions' && typeof segs[1] === 'number' && segs[2] === 'officeTree' && n > 3) return officeSlot(segs, 2);
  if (n === 2 && BLOCK[top]) return { kind: BLOCK[top], key };
  const kind = ENTRY[top];
  if (!kind) return null;
  if (n === 3 && typeof segs[1] === 'number') return { kind, key };
  if (n === 4 && typeof segs[1] === 'string' && typeof segs[2] === 'number') return { kind, key };
  return null;
}

// 官署树（顶层的，或某一方势力自己的；at 是 officeTree 那一节）：官署一层层套着（subs），职位挂在官署上（positions），
// 职位里的公库、俸、私入、权限、公库经手各是一小块
const OFFICE_PARTS = Object.freeze({ publicTreasuryInit: 'officeFund', monthlyPay: 'officeFund', privateIncome: 'officePrivate', powers: 'officePowers', treasuryBinding: 'officeBinding' });
function officeSlot(segs, at) {
  const n = segs.length, key = segs[n - 1];
  let i = at + 1;
  if (typeof segs[i] !== 'number') return null;
  i++;
  while (segs[i] === 'subs' && typeof segs[i + 1] === 'number' && i + 2 < n) i += 2;
  if (i === n - 1) return { kind: 'officeNode', key };
  if (segs[i] !== 'positions' || typeof segs[i + 1] !== 'number') return null;
  if (i + 2 === n - 1) return { kind: 'officePos', key };
  if (i + 3 === n - 1 && OFFICE_PARTS[segs[i + 2]]) return { kind: OFFICE_PARTS[segs[i + 2]], key };
  return null;
}

// 行政区划：adminHierarchy.<一方>.divisions[i].children[j]… 上的一处区划（下辖写 divisions、children、prefectures 都认，
// 同方志 ui/adapter/fangzhi.js）；再深的套层（人口明细之类）不认
const NEST = new Set(['divisions', 'children', 'prefectures']);
function divisionSlot(segs) {
  const n = segs.length, key = segs[n - 1];
  if (typeof segs[1] !== 'string') return null;
  let i = 2;
  while (NEST.has(segs[i]) && typeof segs[i + 1] === 'number' && i + 2 < n) i += 2;
  return i > 2 && i === n - 1 ? { kind: 'division', key } : null;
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
  }),
  officeNode: Object.freeze({
    desc: '官制屏上官署名下的一段说明',                                           // ui/screens/offices.js p.of-desc
    functions: '这一署管的几样事',
    custodyNote: '这一署收掌库藏的说明；方志里「掌藏记」照它'                    // ui/adapter/fangzhi.js
  }),
  officePos: Object.freeze({
    desc: '官制屏上指着职名时显示这一项；空着就显示「职责」',                     // ui/adapter/offices.js duties: desc || duties
    duties: '这一职管什么；推演交代官制时先读这一项',                             // tm-office-powermap.js：先 duties 后 desc
    rank: '写成「正三品」之类；推演按它排高下',                                   // tm-office-authority.js _rankLvl → getRankLevel(p.rank)
    holderId: '写了编号就只认编号，名字一格只作显示',                             // tm-office-holder-state.js identity：有编号只认编号
    establishedCount: '这一职额定几人；在岗 = 员额 − 缺员',                       // tm-office-system.js _offMigratePosition
    vacancyCount: '员额里空着几个',
    vacantByRule: '按当时制度不除人：空着的员额不算缺官',                         // tm-office-system.js、ui/adapter/offices.js「按制不除」
    occupancyStatus: '「在岗而姓名未详」开局按员额满员算；「空缺」的不发俸',      // _offMigratePosition；tm-public-treasury.js payrollItems
    unrecordedCount: '在岗而史无其名的有几人',                                    // tm-office-holder-state.js 的匿名在岗数
    salary: '每人每月的俸，写数',                                                 // tm-fiscal-engine.js calcSalary、payrollItems 都当月俸乘人数
    perPersonSalary: '俸禄的史料写法；「月俸」空着时才拿它当数读（写成文字读不出数）', // 两处都先读 salary，空着才读这一项；读成数不成的算 0
    monthlyPay: '每人每月的钱、粮、布帛各几何',
    salaryKind: '「月俸」那个数发的是钱、粮还是布帛',                             // payrollItems pay[salaryKind]；calcSalary total[salaryKind]
    salaryPriority: '一人兼几职时，先发这个数大的那一职的俸',                      // payrollItems：同一人只取 salaryPriority 最大的一职
    fiscalFunding: '俸从中央、地方还是内帑出；地方出的记到「所在区划编号」那一处',   // payrollItems funding、regionId；tm-fiscal-engine.js 分三处出账
    partyStandingWeight: '任职者所属党派算声势时，这一职算几分（不写算 1）',       // tm-three-systems-ext.js
    authority: '「决策」之位算握实权；推演认权臣时看谁握着实权',                   // tm-authority-engines.js readPowerMinisterEligibility
    powerMinisterEligible: '写「是」：任职者可成权臣，不看权限',
    bindingHint: '党人被罢时：地方官本人损忠诚，部司则整署震荡',                   // tm-office-runtime.js _officeApplyBindingHint
    powers: '推演凭这几项判定任职者能否行相应的事；握调兵或辟署的，也算握实权',   // tm-office-system.js canPerformAction、tm-political-actions.js
    rankLevel: '1 为最高，18 为最低；0 是不入品级'
  }),
  officePrivate: Object.freeze({
    illicitRisk: '清要之职低，肥缺高'
  }),
  // 外交一线的权能照 tm-power-lines.js 的说法
  officePowers: Object.freeze({
    diplomacy: '收对方的书、见对方的使、递条款；谈出来的只是草约，不算本方答应',
    treatySign: '以本方名义署外交文书，并定本方答不答应'
  }),
  officeBinding: Object.freeze({
    role: '这一职对公库是收掌、承办支给，还是监临核议',                            // tm-char-economy-ui.js 的叫法
    accountRefs: '经手哪几个库（库的编号）',
    allowUnbudgetedInternalTransfer: '库里没定年额时，也许这一职在本方库间调拨'     // tm-public-treasury.js transfer：quota 空着时看这一项
  }),
  division: Object.freeze({
    level: '省道一级当一道看（所掌读通志），其下读方志；科举照它逐级扣地方考费，下级出不起的往上一级回落',  // ui/adapter/standing.js；tm-keju.js
    regionType: '方志照它称这一处；认不得的英文写法只称「政区」，中文写法照写；推演给 AI 的区划摘要也带着它'     // phase8-formal-map.js regionLevel；tm-endturn-ai.js
  })
});

// 有定数的：运行时认得的几种（值, 名）
const OPTIONS = Object.freeze({
  event: Object.freeze({ type: EVENT_KINDS }),
  // tm-utils.js 的 unitDays：日 1、周 7、月 30、季 90、年 365
  gameSettings: Object.freeze({ turnUnit: Object.freeze([['日', '日'], ['周', '周'], ['月', '月'], ['季', '季'], ['年', '年']]) }),
  playerInfo: Object.freeze({ playerRole: Object.freeze(PLAYER_ROLES.filter(([k]) => k)) }),
  officePos: Object.freeze({
    // 权力图的叫法（tm-office-powermap.js AUTH_LABEL）
    authority: Object.freeze([['decision', '决策'], ['execution', '执行'], ['advisory', '咨询'], ['supervision', '纠察']]),
    // 旧工坊官制表单的几种
    succession: Object.freeze([['appointment', '任命'], ['hereditary', '世袭'], ['examination', '科举'], ['military', '军功'], ['recommendation', '举荐']]),
    // 推演只分地方（region）、部司（ministry）两类起作用；军旅、内廷照记
    bindingHint: Object.freeze([['region', '地方'], ['ministry', '部司'], ['military', '军旅'], ['imperial', '内廷']]),
    occupancyStatus: Object.freeze([['occupied', '有人在任'], ['unrecorded', '在岗而姓名未详'], ['vacant', '空缺']]),
    salaryKind: Object.freeze([['money', '钱'], ['grain', '粮'], ['cloth', '布帛']]),
    fiscalFunding: Object.freeze([['central', '中央'], ['local', '地方'], ['internal', '内帑']])
  }),
  officePrivate: Object.freeze({ illicitRisk: Object.freeze([['low', '低'], ['medium', '中'], ['high', '高']]) }),
  division: Object.freeze({
    // 推演舆图称这一级的叫法（phase8-formal-map.js cleanDisplayValue）
    level: Object.freeze(['province', 'prefecture', 'county'].map((v) => Object.freeze([v, valueLabel(v)]))),
    // 方志称这一处的叫法（phase8-formal-map.js regionLevel 的 TYPE_CN；其中 province 是没写类型时拿级别垫的，归级别）；
    // 卷里写的别的类型照原值留着
    regionType: Object.freeze([['normal', '直辖政区'], ['jimi', '羁縻之地'], ['tusi', '土司辖地'], ['fanbang', '藩属之邦'], ['fanguo', '藩国'],
      ['imperial_clan', '宗藩封地'], ['military', '军镇'], ['capital', '京畿']])
  }),
  officeBinding: Object.freeze({ role: Object.freeze([['none', '不经手'], ['custodian', '收掌'], ['disburser', '承办支给'], ['oversight', '监临核议']]) })
});
// 原卷里的别写：官方卷写「君主」，与 emperor 同义（总览也这么认）
// 职类的别写：推演把 local、province 与 region 一样算地方，dept、central 与 ministry 一样算部司（_officeApplyBindingHint）
const ALIAS = Object.freeze({
  playerInfo: Object.freeze({ playerRole: Object.freeze({ 君主: 'emperor' }) }),
  officePos: Object.freeze({ bindingHint: Object.freeze({ local: 'region', province: 'region', dept: 'ministry', central: 'ministry' }) })
});
// 内核规格写品级 1–18，官方卷与内核的人物表都拿 0 记「不入品级」：0 不算超出
const RANGES = Object.freeze({
  character: Object.freeze({ rankLevel: Object.freeze([0, 18]) }),
  gameSettings: Object.freeze({ startMonth: Object.freeze([1, 12]) }),
  officePos: Object.freeze({ rankLevel: Object.freeze([0, 18]), establishedCount: Object.freeze([0, null]), vacancyCount: Object.freeze([0, null]),
    unrecordedCount: Object.freeze([0, null]), salaryHeadcount: Object.freeze([0, null]), partyStandingWeight: Object.freeze([0, null]) })
});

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
