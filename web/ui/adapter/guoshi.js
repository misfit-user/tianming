// 国势四项：吏治、民心、皇权、皇威的详情。内容与次序照老抽屉（tm-var-drawers.js 皇威/皇权/民心三抽屉、tm-lizhi-panel.js 吏治面板），
// 读成统一的结构交屏幕画：总览数行、色谱、分维、源降两账、警示、名目诸列。
// 可见之律：
//   · 奏报失真层（严格史实模式）开着且该项未揭真时（内核 _barFlipToPerceived，与顶栏同一判定），只给朝廷视野，
//     真值与由真值推出的分账（诸源、分阶层、分区、分部门真账、税赋三数等）一概封存——老抽屉在此处会露真值，新界面不露；
//   · 吏治另有监察之律（老面板 getCorrVisibility）：监察不足五十，真浊度与分部门真账不显，只据地方所奏。
// 皇权、皇威内核不设失真，照老抽屉直显。只读，处置去诏令、奏疏、问对、朝议。
// 四项之外另有「时运」一页（朝代阶段、气运警兆、典章祖制），见文末 shiyun。
import { num, turnTag } from '../core/numerals.js';
import { money } from './currency.js';

const w = window;
const G = () => w.GM || {};
const fn = (name) => (typeof w[name] === 'function' ? w[name] : null);
const n0 = (v, fb = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fb; };
const r = (v) => Math.round(n0(v));

// 历代案例库（内核 PhaseG1.HISTORICAL_CASES、PhaseG3.ABDUCTION_12_CASES）的结局写的是英文键名，老抽屉照印；
// 这里译成中文。权臣、暴君、谏臣、民变四类共一张表；未收的键原样留着（多是本来就写中文的）
const CASE_END = {
  natural_death: '善终', usurped: '篡位自立', usurpation_failed: '谋篡未遂', son_usurped: '其子篡位', descendants_usurped: '子孙篡位',
  assassination: '遇刺', executed: '被诛', killed: '被杀', suicide: '自尽', exile: '流放', demoted: '贬黜',
  posthumous_purge: '身后清算', posthumous_demote: '身后追贬', awakened: '晚年悔悟', usurped_by_zhaogao: '为赵高所弑',
  hailed: '为世所称', hailed_model: '传为楷模', executed_10_clans: '诛十族', removed: '罢官', mixed: '毁誉参半',
  later_killed: '后遭杀害', imprisoned_died: '下狱而死',
  suppressed: '被平', suppressed_by_qing: '为清所平', triggered_collapse: '王朝由此崩解', weakened_dynasty: '国势由此中衰',
  founded_han: '终开汉业', founded_tang: '终开唐业', founded_ming: '终开明业'
};
const caseEnd = (k) => CASE_END[k] || String(k || '不详');
const caseWhen = (c) => `${c.dynasty || ''} ${c.year < 0 ? `前${-c.year}` : c.year}年`.trim();
const pct100 = (v) => `${Math.round(n0(v) * 100)}%`;
const fmt = (v) => { const n = n0(v); const a = Math.abs(n); return a >= 1e8 ? `${(n / 1e8).toFixed(2)}亿` : a >= 1e4 ? `${(n / 1e4).toFixed(1)}万` : String(Math.round(n)); };
const signed = (v) => `${v >= 0 ? '+' : ''}${n0(v).toFixed(1)}`;
const seenNote = (seen, truth) => { const d = r(seen) - r(truth); return d > 0 ? `高报${d}` : d < 0 ? `低报${-d}` : ''; };
const toneOf = (v, good = 60, mid = 40) => (v >= good ? 'good' : v >= mid ? 'mid' : 'bad');
const trendSym = (t) => (t === 'rising' || t === 'up' ? '↑' : t === 'falling' || t === 'down' ? '↓' : '');
const flipped = (domain) => { const f = fn('_barFlipToPerceived'); try { return !!(f && f(domain, 'index')); } catch (_e) { return false; } };
const SEALED_NOTE = '据奏之数——实情须厂卫、推问、查案方得掀见';
// 区划号 → 名（民心分区按区划号记；老抽屉截号前六字，显成「div_mp」）
function divisionName(id) {
  const ah = G().adminHierarchy || {};
  let hit = null;
  const walk = (list) => { for (const d of list || []) { if (hit) return; if (d && d.id === id) hit = d; else if (d) walk(d.children || d.divisions); } };
  for (const k of Object.keys(ah)) walk(ah[k] && ah[k].divisions);
  return hit && hit.name ? String(hit.name) : String(id);
}

export const GAUGES = [['lizhi', '吏治', '吏'], ['minxin', '民心', '民'], ['huangquan', '皇权', '权'], ['huangwei', '皇威', '威']];

// ---------- 吏治 ----------
const LZ_PHASE = (v) => (v < 25 ? '清明' : v < 50 ? '尚可' : v < 70 ? '渐弊' : v < 85 ? '颓靡' : '积重');
const inkTrend = (t) => (t === 'rising' || t === 'up' ? '日甚' : t === 'falling' || t === 'down' ? '渐轻' : '');
const inkDots = (v) => { const x = Math.max(0, Math.min(100, n0(v))); return x < 25 ? 0 : x < 50 ? 1 : x < 70 ? 2 : x < 85 ? 3 : 4; };
const DEPTS = [['central', '京察'], ['provincial', '地方'], ['military', '军队'], ['fiscal', '税司'], ['judicial', '司法'], ['imperial', '内廷']];
const SUP_HINT = { accurate: '御史布于郡县，百官无所遁形', moderate: '常设监察，地方尚有粉饰余地', vague: '监察松弛，地方报喜不报忧', blind: '御史缺员，朝廷如盲人摸象' };
const SUP_NAME = { accurate: '洞察', moderate: '略知', vague: '朦胧', blind: '蒙蔽' };
function lizhi() {
  const g = G(), c = g.corruption || {};
  const t = n0(c.trueIndex, n0(c.overall));
  const p = c.perceivedIndex !== undefined ? n0(c.perceivedIndex) : t;
  const sup = n0((c.supervision || {}).level);
  const vis = sup >= 80 ? 'accurate' : sup >= 50 ? 'moderate' : sup >= 20 ? 'vague' : 'blind';
  const flip = flipped('corruption');
  const showTrue = !flip && (vis === 'accurate' || vis === 'moderate');
  const rows = [{ label: '朝廷所见', dots: inkDots(p), value: LZ_PHASE(p) }];
  if (showTrue) {
    rows.push({ label: '真实浊度', dots: inkDots(t), value: LZ_PHASE(t) });
    const gap = Math.abs(Math.round(t - p));
    if (gap > 10) rows.push({ label: '粉饰差距', value: `相差${gap}`, note: '地方粉饰', tone: 'bad' });
  }
  const sd = c.subDepts || {};
  const sections = [
    { kind: 'meter', title: '监察力度', badge: `${r(sup)} / 100`, value: sup, note: SUP_HINT[vis] }
  ];
  const monthly = g.guoku && n0(g.guoku.monthlyIncome);
  if (!flip && monthly > 0 && fn('computeTaxThreeNumber')) {
    try {
      const f = w.computeTaxThreeNumber(monthly);
      const gl = { clerk: '州县吏胥', official: '各级私分', power: f.collectionDeclared ? '豪强截留' : '豪强抵偿', transit: '在途损耗', unallocated: '未分计' };
      const gaps = f.totalLoss > 0 ? ['clerk', 'official', 'power', 'transit'].concat(f.collectionDeclared ? ['unallocated'] : []).map((k) => ({ label: gl[k], value: n0(f.gaps && f.gaps[k]), share: Math.round(n0(f.gaps && f.gaps[k]) / f.totalLoss * 100) })) : [];
      const notes = [];
      if (f.governmentScope === 'central-and-regional') {
        notes.push(`官收合计中央上供与地方留用。民间额外实缴 ${fmt(f.extraCollected)} ${money().unit}。`);
        const nc = f.notCollected;
        if (nc) notes.push(`尚未征到：豪强抗纳 ${fmt(nc.resistance)}，其余欠征 ${fmt(nc.other)} ${money().unit}；另有核减及征前损折 ${fmt(nc.assessmentReduction)} ${money().unit}。未缴之数不列入截留差额。`);
      }
      sections.push({ kind: 'tax', title: '税赋三数', badge: '名义 / 实收 / 民缴', label: '正赋钱粮 · 月入', unit: money().unit, nominal: n0(f.nominal), received: n0(f.actualReceived), paid: n0(f.peasantPaid), loss: n0(f.totalLoss), gaps, notes });
    } catch (_e) { /* 账未齐则不列 */ }
  }
  const DEPT_NAME = Object.fromEntries(DEPTS);
  sections.push({ kind: 'depts', title: '部门污浊分布', badge: '监察越强 · 数字越准', items: DEPTS.map(([k, label]) => {
    const d = sd[k] || {};
    const v = showTrue ? n0(d.true) : n0(d.perceived);
    return { label, dots: inkDots(v), value: LZ_PHASE(v), trend: inkTrend(d.trend), tone: inkDots(v) >= 3 ? 'bad' : inkDots(v) === 2 ? 'mid' : 'good' };
  }) });
  const insts = (c.supervision || {}).institutions || [];
  sections.push({ kind: 'list', title: '监察机构', badge: `${insts.length} 个`, empty: '未设监察机构——可在制度设计中创设御史台/都察院/巡按等',
    items: insts.map((i) => ({ title: i.name || '未命名', meta: `覆盖：${(i.coverage || []).map((k) => DEPT_NAME[k] || k).join('/') || '—'} · 独立 ${n0(i.independence)}`, side: `腐败 ${n0(i.corruption)} · 缺员 ${Math.round(n0(i.vacancies) * 100)}%` })) });
  const mayShow = w.TM?.Timeline?.publicCorruptionSource;
  const cases = (c.activeCases || []).filter(a => !mayShow || mayShow(g, a, 'case')).reverse();
  const caseReview = caseReviewLane(), caseRuling=w.TM?.Referee?.Rehearsal;
  if (cases.length) sections.push({ kind: 'list', title: '待决弹章', badge: `${cases.length} 件 · 超期即有代价`, tone: 'bad', go: 'docket',
    items: cases.map((a) => { const left = n0(a.expireTurn) - n0(g.turn); return { title: String(a.text || ''), meta: `${a.severity === 'major' ? '大案' : a.severity === 'moderate' ? '中案' : '小案'} · ${a.dept || ''}`, side: left > 0 ? `余 ${left} 月` : '已逾期', tone: 'bad',
      ...(caseReview?.canScheduleCaseReview(a.id) ? { review: a.id } : {}),
      ...(caseRuling?.canRuleCase(a.id) ? { ruling: a.id } : {}),
      ...(caseReview?.canRuleDayCase?.(a.id) ? { dayRuling: a.id } : {}) }; }) });
  const rumors = fn('_collectRecentCases') ? w._collectRecentCases() : [];
  const CRED = { high: '可信', medium: '参考', low: '风闻' };
  sections.push({ kind: 'list', title: '近期风闻', badge: `${rumors.length} 条`, empty: '暂无相关风闻——或监察力度不足以察觉', go: rumors.length ? 'docket' : '',
    items: rumors.map((x) => ({ title: String(x.text || ''), meta: x.type || '弹章', side: `${CRED[x.credibility] || '偏颇'} · ${x.time || turnTag(x.turn) || '时日未详'}` })) });
  if (g.juanna && g.juanna.active) sections.push({ kind: 'alert', title: '捐纳', lines: [`捐纳（卖官）已开——月入${Math.round(n0(g.juanna.monthlyIncome) / 1000)}千${money().unit} · 长期腐败`] });
  const facs = c.entrenchedFactions || [];
  if (facs.length) sections.push({ kind: 'list', title: '腐败集团', badge: `${facs.length} 个`, tone: 'bad',
    items: facs.slice().sort((a, b) => n0(b.strength) - n0(a.strength)).map((f) => ({ title: f.name || '某集团', meta: `${DEPT_NAME[f.dept] || f.dept || '—'} · 历时 ${n0(f.years)} 年`, side: `势力 ${n0(f.strength)}`, tone: n0(f.strength) >= 60 ? 'bad' : n0(f.strength) >= 40 ? 'mid' : '' })) });
  sections.push({ kind: 'hints', title: '如何措置', items: [
    ['写诏（派钦差/肃贪/俸禄改革/开罢捐纳/酷吏/特务 皆由诏令发起）', 'edict'], ['看奏疏（御史/监察/科道 的弹劾与建言）', 'docket'],
    ['问对御史大夫/都察院 察朝政风气', 'audience'], ['朝议（设特务机构/肃贪运动 等重大争议）', 'court']
  ], note: '※ AI 按当前腐败/民心/皇权/派系局势推演诏令结果（含党争反噬、冤狱、清流士人心离等副作用）。' });
  return {
    key: 'lizhi', title: '吏治', sub: `监察 ${r(sup)}·${SUP_NAME[vis]}`, rows, sealed: !showTrue, sealedNote: flip ? SEALED_NOTE : '监察不足，实情不详——仅据地方所奏',
    spectrum: null, sections
  };
}

function caseReviewLane() {
  const rehearsal=w.TM?.Referee?.Rehearsal;
  return rehearsal?.partition?.() ? rehearsal : w.TM?.Timeline?.PlayerCaseReview;
}
const reviewTickets=new WeakMap();
export function prepareCaseReview(id) {
  const lane=caseReviewLane(),offer=lane?.prepareCaseReview(id);
  if(offer?.token)reviewTickets.set(offer.token,lane);
  return offer;
}
export function confirmCaseReview(token, days) {
  const lane=reviewTickets.get(token);reviewTickets.delete(token);
  if(!lane||lane!==caseReviewLane()){
    lane?.cancelCaseReview(token);return {ok:false,reason:'已不在原卷，请重阅公开原件。'};
  }
  return lane.confirmCaseReview(token,days);
}
export function cancelCaseReview(token) {
  const lane=reviewTickets.get(token);reviewTickets.delete(token);
  return lane?.cancelCaseReview(token);
}

export const prepareCaseRuling = (id) => w.TM?.Referee?.Rehearsal?.prepareCaseRuling(id);
export const confirmCaseRuling = (token, choice) => w.TM?.Referee?.Rehearsal?.confirmCaseRuling(token, choice);
export const cancelCaseRuling = (token) => w.TM?.Referee?.Rehearsal?.cancelCaseRuling(token);
const ordinaryRuling=()=>w.TM?.Timeline?.PlayerCaseReview;
export const prepareDayCaseRuling=(id)=>ordinaryRuling()?.prepareDayCaseRuling(id);
export const confirmDayCaseRuling=(token,choice,inView)=>ordinaryRuling()?.confirmDayCaseRuling(token,choice,inView);
export const cancelDayCaseRuling=(token)=>ordinaryRuling()?.cancelDayCaseRuling(token);


// ---------- 民心 ----------
const MX_SRC = { taxation: '赋税', corvee: '徭役', disasterRelief: '赈济', judicialFairness: '司法', localOfficial: '官吏', priceStability: '物价', security: '治安', socialMobility: '仕路', culturalPolicy: '文治', heavenSign: '天象', auspicious: '祥瑞', prophecy: '谶纬', warResult: '兵事', imperialVirtue: '帝德', policyBalance: '中道', policyExtreme: '极端' };
const MX_PHASE = { revolt: '揭竿', angry: '窃盗', uneasy: '忍耐', peaceful: '安居', adoring: '颂圣' };
const mxBand = (v) => (v < 20 ? '揭竿' : v < 40 ? '窃盗' : v < 60 ? '忍耐' : v < 80 ? '安居' : '颂圣');
const CLASS_NAMES = { shidafu: '士大夫', shang: '商贾', nong: '农户', gongjiang: '工匠', youmin: '游民', imperial: '皇族', gentry_high: '门阀', gentry_mid: '中小士族', scholar: '寒士', merchant: '商贾', landlord: '地主', peasant_self: '自耕农', peasant_tenant: '佃农', craftsman: '工匠', debased: '贱民', clergy: '僧道', slave: '奴婢' };
function minxin() {
  const g = G(), m = g.minxin || {};
  const t = n0(m.trueIndex, n0(m.index, n0(m.value, 60)));
  const p = m.perceivedIndex !== undefined ? n0(m.perceivedIndex) : t;
  const flip = flipped('minxin');
  const shown = flip ? p : t;
  const rows = flip
    ? [{ label: '朝廷所见', value: `${r(p)} / 100`, tone: toneOf(p), big: true }]
    : [{ label: '真实民心', value: `${r(t)} / 100`, tone: toneOf(t), big: true }, { label: '朝廷所见', value: String(r(p)), note: seenNote(p, t) }];
  rows.push({ label: '其势', value: flip ? mxBand(p) : MX_PHASE[m.phase] || m.phase || mxBand(t), tone: toneOf(shown) });
  if (!flip) {
    if (g._conscriptEffMult !== undefined) rows.push({ label: '征兵效率', value: `${(n0(g._conscriptEffMult) * 100).toFixed(0)}%` });
    if (g._reformToleranceMult !== undefined) rows.push({ label: '改革容忍度', value: `×${n0(g._reformToleranceMult).toFixed(2)}` });
    if (g._scholarRecruitmentMult !== undefined) rows.push({ label: '士人投效', value: `×${n0(g._scholarRecruitmentMult).toFixed(2)}` });
  }
  const sections = [];
  if (!flip && m.sources) sections.push({ kind: 'ledger', title: '十四源 · 民心所由', badge: '累计', items: Object.keys(MX_SRC).filter((k) => m.sources[k] !== undefined).map((k) => ({ label: MX_SRC[k], n: n0(m.sources[k]) })) });
  if (!flip && m.byClass && Object.keys(m.byClass).length) {
    const ledger = Array.isArray(g._classMinxinBridgeLedger) ? g._classMinxinBridgeLedger : [];
    const norm = (v) => String(v || '').replace(/[\s　'"`.,;:!?()[\]{}<>/\\|_-]+/g, '').toLowerCase().trim();
    sections.push({ kind: 'bars', title: '阶层民心', badge: `${Object.keys(m.byClass).length} 层`, items: Object.keys(m.byClass).map((cl) => {
      const cv = m.byClass[cl] || {};
      let v = Number(cv.index != null ? cv.index : cv.true);
      if (!Number.isFinite(v)) v = 60;
      let cause = cv.lastPressure || null;
      if (!cause) for (let i = ledger.length - 1; i >= 0; i -= 1) { const row = ledger[i] || {}; if (norm(row.classKey) === norm(cl) || norm(row.className) === norm(cv.className)) { cause = row; break; } }
      const why = cause ? [cause.sourceSystem || cause.source || '', cause.linkedIssue || '', cause.reason || ''].filter(Boolean).join(' · ').slice(0, 160) : '';
      const regions = cause && Array.isArray(cause.appliedRegions) ? cause.appliedRegions.map((x) => x && (x.region || x.name || x.id || x)).filter(Boolean).slice(0, 3).join(' / ') : '';
      return { label: cv.className || CLASS_NAMES[cl] || cl, value: v, trend: trendSym(cv.trend), tone: toneOf(v), note: why ? `近因 ${why}${regions ? `　牵动 ${regions}` : ''}` : '' };
    }) });
  }
  if (!flip && m.byRegion && Object.keys(m.byRegion).length) {
    sections.push({ kind: 'tiles', title: '天下民情图', badge: `${Object.keys(m.byRegion).length} 区`, items: Object.keys(m.byRegion).slice(0, 40).map((rid) => { const v = n0((m.byRegion[rid] || {}).index, 60); return { label: divisionName(rid), value: r(v), tone: v >= 60 ? 'good' : v >= 40 ? 'mid' : 'bad' }; }) });
  }
  // 民变各股：首领、在哪州、众多少、因何（「五级升级链」11-21 随五级梯删了；剿、抚、赈从诏令进，由推演判）
  const ongoingRevolts = (m.revolts || []).filter((x) => x && x.status === 'ongoing');
  if (ongoingRevolts.length) {
    sections.push({ kind: 'list', title: '民变', badge: `${ongoingRevolts.length} 股`,
      items: ongoingRevolts.map((x) => ({ title: `${x.leaderName ? x.leaderName + ' · ' : ''}${x.province ? x.province + '·' : ''}${x.region || '某地'} · 众 ${fmt(n0(x.followers != null ? x.followers : x.scale))}${x.cause ? ' · 因 ' + x.cause : ''}`, tone: 'bad' })) });
  }
  const signs = (g.heavenSigns || []).filter((s) => n0(g.turn) - n0(s.turn) < 12);
  if (signs.length) sections.push({ kind: 'list', title: '近年天象·祥瑞', badge: String(signs.length), items: signs.slice(-10).map((s) => ({ title: String(s.name || ''), meta: turnTag(s.turn), tone: s.type === 'good' ? 'good' : 'bad' })) });
  if (m.prophecy) {
    const pend = m.prophecy.pendingTriggers || [];
    if (pend.length || n0(m.prophecy.intensity) > 0.05) sections.push({ kind: 'list', title: '谶纬·童谣', badge: String(pend.length), lead: `流传强度 ${pct100(m.prophecy.intensity)}`, items: pend.slice(-6).map((x) => ({ title: `「${x.text}」`, side: `信度 ${pct100(x.credibility != null ? x.credibility : 0.5)}`, tone: 'mid' })) });
  }
  const FLAT = (w.PhaseD && w.PhaseD.FLATTERY_PHRASES) || [];
  if (g.huangwei && g.huangwei.tyrantSyndrome && g.huangwei.tyrantSyndrome.active && FLAT.length) sections.push({ kind: 'quotes', title: '粉饰辞藻 · 暴君段常见', items: FLAT.slice(0, 5) });
  if ((g._fengwenRecord || []).length) sections.push({ kind: 'list', title: '风闻录事', badge: `近${num(15)}条`, items: g._fengwenRecord.slice(-15).reverse().map((f) => ({ title: String(f.text || ''), meta: [f.type, turnTag(f.turn)].filter(Boolean).join(' · ') })) });
  const HC = (w.PhaseG1 && w.PhaseG1.HISTORICAL_CASES) || {};
  if ((HC.rebellion || []).length) sections.push({ kind: 'cases', title: '历代民变 · 鉴古', badge: String(HC.rebellion.length), items: HC.rebellion.slice(0, 15).map((c) => `${c.name}（${caseWhen(c)}）${c.level ? `烈度${'一二三四五'[c.level - 1] || c.level}·` : ''}因${c.cause || '不详'} → ${caseEnd(c.result)}`) });
  return {
    key: 'minxin', title: '民心', sub: flip ? `视 ${r(p)} · ${mxBand(p)}` : `真 ${r(t)} · 视 ${r(p)} · ${MX_PHASE[m.phase] || m.phase || ''}`, rows, sealed: flip, sealedNote: SEALED_NOTE,
    // 封存时只有朝廷所见一枚；真值可见才标出朝廷所见和它的差距
    spectrum: { bands: [['揭竿', 0, 20, 'bad'], ['窃盗', 20, 40, 'warn'], ['忍耐', 40, 60, 'mid'], ['安居', 60, 80, 'good'], ['颂圣', 80, 100, 'gold']], mark: shown, seen: flip ? null : p },
    sections
  };
}

// ---------- 皇权 ----------
const HQ_SRC = { purge: '清洗', secretPolice: '厂卫', personalRule: '亲政', structureReform: '改制', militaryCentral: '收军权', tour: '巡狩', heirDecision: '定储', executePM: '诛权臣' };
const HQ_DRN = { trustedMinister: '托孤臣', eunuchsRelatives: '宦外戚', youngOrIllness: '主幼病', factionConsuming: '党争', idleGovern: '怠政', militaryDefeat: '大败', cabinetization: '票拟制', memorialObjection: '抗疏' };
function huangquan() {
  const g = G(), hq = g.huangquan || {};
  const i = n0(hq.index, 50);
  const phase = i >= 70 ? '专制' : i >= 35 ? '制衡' : '权臣';
  const tone = i >= 70 ? 'warn' : i >= 35 ? 'mid' : 'bad';
  const rows = [{ label: '皇权指数', value: `${r(i)} / 100`, tone, big: true }, { label: '其势', value: `${phase}之局`, tone }];
  if (hq.executionRate) rows.push({ label: '诏令执行率', value: `${(n0(hq.executionRate) * 100).toFixed(0)}%` });
  if (w.AuthorityComplete && typeof w.AuthorityComplete.getAuthorityQuadrant === 'function') {
    try { const q = w.AuthorityComplete.getAuthorityQuadrant(); if (q) rows.push({ label: '四象限', value: q.name, note: /^[—-]*$/.test(q.description || '') || q.name.includes(q.description) ? '' : q.description, tone: 'good' }); } catch (_e) { /* 未齐 */ }
  }
  if (hq.ministerFreedomToSpeak !== undefined) rows.push({ label: '进谏自由', value: pct100(hq.ministerFreedomToSpeak) });
  if (hq.memorialQuality !== undefined) rows.push({ label: '奏疏质量', value: pct100(hq.memorialQuality) });
  if (hq.reformDifficulty !== undefined) rows.push({ label: '改革难度', value: `×${n0(hq.reformDifficulty).toFixed(2)}` });
  const sections = [];
  if (hq.subDims) sections.push({ kind: 'dims', title: '四维 · 纲权所及', items: [['central', '中央'], ['provincial', '地方'], ['military', '军队'], ['imperial', '内廷']].map(([k, label]) => { const v = n0((hq.subDims[k] || {}).value); return { label, value: r(v), tone: toneOf(v, 70, 50) }; }) });
  if (hq.sources) sections.push({ kind: 'ledger', title: '八源 · 权所由立', badge: '累计', items: Object.keys(HQ_SRC).map((k) => ({ label: HQ_SRC[k], n: n0(hq.sources[k]) })) });
  if (hq.drains) sections.push({ kind: 'ledger', title: '八降 · 权所由夺', badge: '累计', items: Object.keys(HQ_DRN).map((k) => ({ label: HQ_DRN[k], n: -Math.abs(n0(hq.drains[k])) })) });
  if (hq.powerMinister) {
    const pm = hq.powerMinister;
    sections.push({ kind: 'alert', title: '权臣坐大', lead: pm.name, lines: [`控制度 ${Math.round(n0(pm.controlLevel) * 100)}% · 党羽 ${(pm.faction || []).length} · 拦截 ${n0(pm.interceptions)} · 自拟 ${n0(pm.counterEdicts)}`,
      (pm.faction || []).length ? `党羽：${pm.faction.slice(0, 8).join('、')}` : ''].filter(Boolean),
    note: '反击诸策（密诏/分党/借兵/清议/等死 等）可通过【诏令】【奏疏朱批】【鸿雁传书】诸渠道进行。' });
  }
  const pend = (g._pendingMemorials || []).filter((x) => x.status === 'drafted');
  if (pend.length) sections.push({ kind: 'list', title: '奏疏待朱批', badge: `${pend.length} 本`, tone: 'mid', go: 'docket', items: pend.slice(0, 6).map((x) => ({ title: `${x.subject || x.typeName || ''} · ${x.drafter || '某官'}`, meta: `${String(x.draftText || '').slice(0, 80)}…` })) });
  const ab = (g._abductions || []).filter((a) => n0(g.turn) - n0(a.turn) < 6 && !a.status);
  if (ab.length) sections.push({ kind: 'list', title: '抗疏', badge: String(ab.length), tone: 'bad', go: 'docket', items: ab.map((a) => ({ title: a.objector || '某官', meta: `${String(a.content || '').slice(0, 80)}…`, tone: 'bad' })) });
  const AB12 = (w.PhaseG3 && w.PhaseG3.ABDUCTION_12_CASES) || [];
  if (AB12.length) sections.push({ kind: 'cases', title: '十二抗疏典范', badge: '历代', items: AB12.map((c) => `${c.name}（${caseWhen(c)}）→ ${caseEnd(c.outcome)}${c.description ? `：${c.description}` : ''}`) });
  const clar = (g._pendingClarifications || []).filter((c) => c.status === 'awaiting_answer');
  if (clar.length) sections.push({ kind: 'list', title: '侍臣问疑', badge: String(clar.length), tone: 'mid', go: 'docket', items: clar.map((c) => ({ title: `诏："${String(c.originalText || '').slice(0, 60)}…"`, meta: (c.questions && c.questions[0]) || '' })) });
  const di = Array.isArray(g.dynamicInstitutions) ? g.dynamicInstitutions : (() => {
    const out = [], src = g.dynamicInstitutions;
    if (src && typeof src === 'object') ['ministries', 'regions', 'militaryUnits'].forEach((pool) => { const p = src[pool]; if (p && typeof p === 'object') Object.keys(p).forEach((k) => { if (p[k]) out.push(p[k]); }); });
    return out;
  })();
  const pendInst = (g._pendingReforms || []).filter((it) => it && it.status === '拟制中');
  if (di.length || pendInst.length) sections.push({ kind: 'list', title: '动态机构 · 制度志', badge: String(di.length + pendInst.length), items: [
    ...di.map((inst) => (inst._migratedToTree
      ? { title: inst.name, meta: '已归官制树·著为定制（员额俸给循官制·详见官制册页）', tone: 'good' }
      : { title: inst.name, meta: `${inst.rank != null ? `品级${inst.rank}` : '品级未定'} · ${INST_STAGE[inst.stage] || inst.stage || '未定'} · 员额${n0(inst.staffSize)} · 岁支${fmt(inst.annualBudget)}${inst.effectiveness !== undefined ? ` · 成效${Math.round(n0(inst.effectiveness) * 100)}% · 腐败${r(inst.corruption)}` : ''}`, tone: inst.stage === 'abolished' ? 'bad' : inst.stage === 'running' ? 'good' : 'mid' })),
    ...pendInst.map((it) => ({ title: `${it.reformDetail || '改制'} ${it.dept || ''}`, meta: ['待廷议裁定', it.reason ? String(it.reason).slice(0, 40) : '',
      it._charter && Array.isArray(it._charter.positions) ? `章程已拟${it._charterRevised ? '·御笔批红改定' : ''}·«${it._charter.name || it.dept || ''}» ${it._charter.positions.map((cp) => `${cp.name}(${cp.rank}×${cp.count})`).join('·')} · 开办 ${fmt(it._charter.setupCost)} ${money().unit}` : ''].filter(Boolean).join(' · '), tone: 'mid' }))
  ] });
  if ((g._permanentReforms || []).length) sections.push({ kind: 'list', title: '永制 · 跨朝遗产', items: g._permanentReforms.map((x) => ({ title: String(x.id), meta: `立于 ${x.enactedDynasty || '某朝'} 第 ${x.enactedTurn} 回合${x.effects && x.effects.memorialBurdenMult ? ` · 奏疏负担 ×${x.effects.memorialBurdenMult}` : ''}` })) });
  const HC = (w.PhaseG1 && w.PhaseG1.HISTORICAL_CASES) || {};
  if ((HC.powerMinister || []).length) sections.push({ kind: 'cases', title: '历代权臣 · 鉴往知来', badge: String(HC.powerMinister.length), items: HC.powerMinister.slice(0, 10).map((c) => `${c.name}（${caseWhen(c)}）控 ${Math.round(n0(c.control) * 100)}%${c.summary ? ` · ${c.summary}` : ''} → ${caseEnd(c.ending)}`) });
  return { key: 'huangquan', title: '皇权', sub: `${r(i)} / 100 · ${phase}`, rows, sealed: false,
    spectrum: { bands: [['权臣', 0, 35, 'warn'], ['制衡', 35, 70, 'good'], ['专制', 70, 100, 'bad']], mark: i }, sections };
}

// ---------- 皇威 ----------
const HW_SRC = { militaryVictory: '军胜', territoryExpansion: '拓疆', grandCeremony: '大典', executeRebelMinister: '诛逆', suppressRevolt: '平乱', auspicious: '祥瑞', benevolence: '德政', selfBlame: '罪己', tribute: '朝贡', imperialFuneral: '国丧', rehabilitation: '昭雪', culturalAchievement: '文治', personalCampaign: '亲征', structuralReform: '新制' };
const HW_DRN = { militaryDefeat: '军败', diplomaticHumiliation: '辱国', idleGovern: '怠政', courtScandal: '宫闱', heavenlySign: '天象', forcedAbdication: '逼禅', brokenPromise: '食言', deposeFailure: '废立挫', imperialFlight: '出奔', capitalFall: '京畿陷', personalCampaignFail: '亲征败', familyScandal: '帝家丑', memorialObjection: '抗疏', lostVirtueRumor: '失德谣' };
// 动态机构的阶段（内核 tm-edict-parser 写英文键；_institutionStageLabel 只认四个）
const INST_STAGE = { running: '在办', proposal: '拟设', underfunded: '经费不继', abolished: '已废', trial: '试行', debate: '廷议中', failed: '未成', pendingReform: '待改制' };
const EXEC_SHARE = { 130: '加三成', 100: '十成', 85: '八成五', 65: '六成五', 35: '三成五' };
const HW_PHASE = { tyrant: '暴君', majesty: '威严', normal: '常望', decline: '衰微', lost: '失威' };
function huangwei() {
  const g = G(), hw = g.huangwei || {};
  const i = n0(hw.index, 50);
  const p = hw.perceivedIndex !== undefined ? n0(hw.perceivedIndex) : i;
  const phase = hw.phase || 'normal';
  const tone = phase === 'tyrant' ? 'bad' : phase === 'majesty' ? 'good' : phase === 'normal' ? 'mid' : phase === 'decline' ? 'warn' : 'bad';
  const exec = phase === 'tyrant' ? 1.3 : phase === 'majesty' ? 1.0 : phase === 'normal' ? 0.85 : phase === 'decline' ? 0.65 : 0.35;
  const rows = [
    { label: '真实威望', value: `${r(i)} / 100`, tone, big: true },
    { label: '朝廷所见', value: String(r(p)), note: seenNote(p, i) },
    { label: '其势', value: HW_PHASE[phase] || phase, tone },
    { label: '诏行之力', value: exec >= 1.2 ? '令出必行' : exec >= 0.9 ? '诏命畅达' : exec >= 0.6 ? '诏行有阻' : '诏不出京', note: `奉行${EXEC_SHARE[Math.round(exec * 100)]}`, tone: exec >= 1 ? 'good' : exec >= 0.7 ? 'mid' : 'bad' }
  ];
  if (g.dynasty && w.PhaseG1 && w.PhaseG1.DYNASTY_AUTHORITY_PRESETS && w.PhaseG1.DYNASTY_AUTHORITY_PRESETS[g.dynasty]) rows.push({ label: '朝代', value: String(g.dynasty) });
  const sections = [];
  if (hw.subDims) sections.push({ kind: 'dims', title: '四维分项 · 天威所及', items: [['court', '朝廷'], ['provincial', '藩屏'], ['military', '军中'], ['foreign', '外邦']].map(([k, label]) => { const d = hw.subDims[k] || {}; const v = n0(d.value); return { label, value: r(v), trend: trendSym(d.trend), tone: v >= 70 ? 'good' : v >= 50 ? 'mid' : v >= 30 ? 'warn' : 'bad' }; }) });
  if (hw.sources) sections.push({ kind: 'ledger', title: '十四源 · 威所由生', badge: '累计', items: Object.keys(HW_SRC).map((k) => ({ label: HW_SRC[k], n: n0(hw.sources[k]) })) });
  if (hw.drains) sections.push({ kind: 'ledger', title: '十四降 · 威所由损', badge: '累计', items: Object.keys(HW_DRN).map((k) => ({ label: HW_DRN[k], n: -Math.abs(n0(hw.drains[k])) })) });
  const ts = hw.tyrantSyndrome;
  if (ts && ts.active) {
    const hd = ts.hiddenDamage || {};
    const TRIG = (w.PhaseD && w.PhaseD.TYRANT_AWAKENING_TRIGGERS) || [];
    sections.push({ kind: 'alert', title: '暴君之象', lead: `${turnTag(ts.activatedTurn) || '近来'}始见`, lines: [
      `颂圣之疏占${Math.round(n0(ts.flatteryMemorialRatio) * 100)}%`, `有司奉行过当${(ts.overExecutionLog || []).length}次`,
      ...(ts.overExecutionLog || []).slice(-3).map((e) => `· ${turnTag(e.turn) || '某回'}　${e.plan || e.id || '某诏'}　奉行加码×${e.overScale || 1.3}`),
      `隐伤四累：民心暗降 ${r(hd.unreportedMinxinDrop)} · 腐败掩盖 ${r(hd.concealedCorruption)} · 错判积累 ${r(hd.accumulatedMisjudgement)} · 帑廪虚账 ${fmt(hd.fiscalBubble)}`,
      ...(TRIG.length ? [`惊觉之机：${TRIG.map((t) => t.name).join('、')}`] : [])
    ], note: '诸般隐伤，待人主惊觉之日一并兑现（皇威减二十五）' });
  }
  const la = hw.lostAuthorityCrisis;
  if (la && la.active) sections.push({ kind: 'alert', title: '失威之危', lead: `${turnTag(la.activatedTurn) || '近来'}始见`, lines: [
    n0(la.objectionFrequency, 1) > 1.05 ? `抗疏之多，为常时${n0(la.objectionFrequency, 1).toFixed(1)}倍（威愈失愈甚）` : '抗疏尚与常时相若', la.provincialWatching ? '地方已在观望（诏令奉行减半）' : '地方尚未观望', Math.round(n0(la.foreignEmboldened) * 100) > 0 ? `外邦蠢动${Math.round(n0(la.foreignEmboldened) * 100)}%` : '外邦尚未蠢动', la._tributeStopped ? '朝贡已止' : ''
  ].filter(Boolean) });
  const hi = hw.history || {};
  const hum = hi.pastHumiliations || [];
  if ((hi.tyrantPeriods || []).length || (hi.crisisPeriods || []).length || hum.length) sections.push({ kind: 'list', title: '史 · 往日积压', items: [
    (hi.tyrantPeriods || []).length ? { title: `暴君期 ${hi.tyrantPeriods.length} 度`, tone: 'warn' } : null,
    (hi.crisisPeriods || []).length ? { title: `失威期 ${hi.crisisPeriods.length} 度`, tone: 'warn' } : null,
    hum.length ? { title: `耻辱史 ${hum.length} 件`, meta: hum.slice(-5).map((x) => x.name || x.id || '耻辱').join('、'), tone: 'bad' } : null
  ].filter(Boolean) });
  return { key: 'huangwei', title: '皇威', sub: `真 ${r(i)} · 视 ${r(p)} · ${HW_PHASE[phase] || phase}`, rows, sealed: false,
    spectrum: { bands: [['失威', 0, 30, 'bad'], ['衰微', 30, 50, 'warn'], ['常望', 50, 70, 'mid'], ['威严', 70, 90, 'good'], ['暴君', 90, 100, 'bad']], mark: i, seen: p }, sections };
}

export function detail(key) {
  return key === 'shiyun' ? shiyun() : key === 'lizhi' ? lizhi() : key === 'minxin' ? minxin() : key === 'huangquan' ? huangquan() : huangwei();
}

// ---------- 时运 ----------
// 老抽屉左栏三面板并作一页：朝代阶段（GM.eraState：盛衰之期、时局总述、正统之源、田制）、
// 气运（WorldDigest.previewData：若不干预、势将如此的警兆）、典章祖制（TM.Dianzhang：熬过考验著为成宪的制度）。
// 可见之律：气运警兆里按真值判的三类——民心、吏治、阶层满意——失真层开着且未揭时不列（同项据奏另有所示，这里再报便是漏底）；
// 「某人之谋将发」点的是未露形之谋的首犯，一概不列（已露形者见朝野册逆案页）。eraState 的诸项系数是给推演的，不列。
const PHASE = { founding: '草创', rising: '兴起', peak: '盛世', stable: '守成', decline: '衰世', collapse: '末路' };
const LEGIT = { hereditary: '世袭', mandate: '天命', military: '武功', conquest: '征服', election: '推举', religious: '神授', usurpation: '篡立' };
const LAND = { mixed: '官民田杂', equal_field: '均田', private: '私田', state: '官田', manorial: '庄园', feudal: '分封' };
const DZ_KIND = { office: '官制', policy: '国是', keju: '科举' };
function omens() {
  const WD = w.WorldDigest;
  if (!WD || typeof WD.previewData !== 'function') return { warns: [], notes: [], veiled: false };
  let list = [];
  try { list = WD.previewData(G(), { limit: 8 }) || []; } catch (_e) { return { warns: [], notes: [], veiled: false }; }
  const RV = w.TM && w.TM.ReportedView;
  const rvOn = (() => { try { return !!(RV && RV.active(w.P || null)); } catch (_e) { return false; } })();
  const classOpen = (name) => { try { return !!(RV && RV.revealed && RV.revealed('minxin', `class.${name}`)); } catch (_e) { return false; } };
  const keep = list.filter((x) => {
    if (!x || !x.line) return false;
    if (x.domain === '阴谋') return false;
    if (x.domain === '民心') return !flipped('minxin');
    if (x.domain === '吏治') return !flipped('corruption');
    if (x.domain === '阶层') return !rvOn || classOpen(String(x.line).split(' 满意 ')[0]);
    return true;
  });
  return {
    veiled: list.some((x) => x && x.domain !== '阴谋' && !keep.includes(x)),   // 有警兆因失真层未揭而不列：空时改说「据奏未见」
    warns: keep.filter((x) => x.kind !== 'institutional').slice(0, 4).map((x) => `〔${x.domain}〕${x.line}`),
    notes: keep.filter((x) => x.kind === 'institutional').map((x) => String(x.line))
  };
}
export function shiyun() {
  const g = G();
  const era = g.eraState || {};
  const phase = PHASE[era.dynastyPhase] || '';
  const om = omens();
  const DZ = w.TM && w.TM.Dianzhang;
  let statutes = [], bonus = 0;
  try { if (DZ && typeof DZ.list === 'function') statutes = DZ.list(g) || []; } catch (_e) { statutes = []; }
  try { if (DZ && typeof DZ.legitimacyBonus === 'function') bonus = n0(DZ.legitimacyBonus(g)); } catch (_e) { bonus = 0; }
  const turn = n0(g.turn);
  const rows = [
    phase ? { label: '世运', value: phase, big: true, tone: /衰|末/.test(phase) ? 'bad' : /盛|兴/.test(phase) ? 'good' : 'plain' } : null,
    LEGIT[era.legitimacySource] ? { label: '正统', value: LEGIT[era.legitimacySource] } : null,
    LAND[era.landSystemType] ? { label: '田制', value: LAND[era.landSystemType] } : null,
    { label: '气运', value: om.warns.length ? '有警兆' : '无警兆', tone: om.warns.length ? 'bad' : 'good' },
    { label: '祖制', value: statutes.length ? '已立' : '未立' }
  ].filter(Boolean);
  const sections = [
    era.contextDescription ? { kind: 'cases', title: '时局', items: [String(era.contextDescription)] } : null,
    om.warns.length ? { kind: 'alert', title: '气运', tone: 'bad', badge: '若不干预 · 势将如此', lines: om.warns, note: '逆之即改命。此为前瞻，实际由本回合所为与推演定。' }
      : { kind: 'list', title: '气运', badge: '若不干预 · 势将如此', items: [], empty: om.veiled ? '据有司所奏，未见危殆之兆。' : '眼下诸事未到危殆之边，无警兆。' },
    om.notes.length ? { kind: 'cases', title: '现任职掌', items: om.notes } : null,
    { kind: 'list', title: '典章 · 祖制', badge: statutes.length ? `予正统 +${bonus}` : '', lead: '制度熬过考验，著为成宪：累世成宪予正统，然祖制既立则难轻改，渐失变通。',
      items: statutes.map((s) => ({ title: String(s.name || ''), meta: DZ_KIND[s.kind] || '', side: `历${Math.max(0, turn - n0(s.maturedTurn))}回合` })), empty: '尚无著为祖制之典。' }
  ].filter(Boolean);
  return { key: 'shiyun', title: '时运', sub: phase ? `世运 · ${phase}` : '世运', rows, sealed: false, sections, card: { phase, warns: om.warns.length, veiled: om.veiled, statutes: statutes.length } };
}

