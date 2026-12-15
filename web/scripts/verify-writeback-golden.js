#!/usr/bin/env node
'use strict';
// ============================================================
// verify-writeback-golden.js — endturn writeBack 行为金样网（类③巨石解构·apply解构 S1/S2 命门）
//
// 目的：为 tm-endturn-apply.js 的 ns.writeBack(ctx) 建逐字节行为金样，锁定 AP-1/AP-6 stage 迁出
//   的行为等价性。真值面：跑 writeBack 后 canonical(GM) + GM._unappliedChanges（含于 GM）
//   + addEB 调用序（spy）+ ctx.record/ctx.apply/ctx.meta 发布字段。
// 双路（★不许误定义 callAI 污染确定性路）：
//   Path A（确定性核心）：不定义 callAI/callAIWithTools → niyi/reconcile 的 await 分支自跳。
//   Path B（await 覆盖）：stub callAI+callAIWithTools（确定性返回）+ 置 GM._needsReconcile +
//     GM.memorials 待批 → 走通 niyi/奏疏代拟/reconcile 三处 await。
// 确定性护栏：冻结 Date.now / Math.random；两路各起独立 sandbox（互不污染）。
// 用法：
//   node scripts/verify-writeback-golden.js --record   # 落盘金样基线（改 writeBack 前跑一次）
//   node scripts/verify-writeback-golden.js            # 当前实现 vs 金样比对；不一致 FAIL exit 1
// 基线：scripts/arch-baselines/writeback-golden.json
// ============================================================
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const BASELINE_FILE = path.join(__dirname, 'arch-baselines', 'writeback-golden.json');
const RECORD = process.argv.includes('--record');

const FROZEN_NOW = 1700000000000;
const FROZEN_RAND = 0.4242424242;

// —— 运行时装载清单（tm-utils 供 clamp 等；内存栈供 AP-6 记忆入账；势力的生命周期入口、成员归属、首领落账供回写里
//    继承、立国、灭亡那几段（缺了立国、继承不落，灭亡抛错）；末装 origin→stages 保序）——
const LOAD_LIST = [
  'tm-utils.js',
  'tm-memory-evidence-registry.js',
  'tm-memory-issue-governance.js',
  'tm-memory-envelope.js',
  'tm-memory-controls.js',
  'tm-memory-retrieval.js',
  'tm-context-zones.js',
  'tm-memory-context-compiler.js',
  'tm-memory-writegate.js',
  'tm-memory-turn-inference.js',
  'tm-memory-turn-archive.js',
  'tm-memory-turn-rollup.js',
  'tm-imperial-orders.js',
  'tm-relations.js',
  'tm-faction-membership.js',
  'tm-ai-change-pathutils.js',
  'tm-ai-change-narrative.js',
  // 出身那本、升迁那本、人物经济那本：回写里功名、功过两段（缺了那两段整段跳过）
  'tm-promotion.js',
  'tm-gongming.js',
  'tm-char-economy-engine.js',
  // 放还被俘之人的那本：回写里俘还那段（缺了每行都落空）
  'tm-captive-court.js',
  'tm-class-engine.js',
  'tm-endturn-apply.js',
  'tm-endturn-apply-stages.js'
];

// —— canonical 序列化（键递归排序·跳函数/undefined·循环引用记 [Circular]）——
function canonical(value) {
  const seen = new WeakSet();
  function walk(v) {
    if (v === null) return null;
    const t = typeof v;
    if (t === 'number') return Number.isFinite(v) ? v : ('__nonfinite__' + String(v));
    if (t === 'string' || t === 'boolean') return v;
    if (t === 'undefined' || t === 'function' || t === 'symbol') return undefined;
    if (t === 'bigint') return '__bigint__' + v.toString();
    if (Array.isArray(v)) {
      if (seen.has(v)) return '__circular__';
      seen.add(v);
      const out = v.map(walk);
      seen.delete(v);
      return out;
    }
    if (t === 'object') {
      if (seen.has(v)) return '__circular__';
      seen.add(v);
      const out = {};
      Object.keys(v).sort().forEach((k) => {
        const w = walk(v[k]);
        if (w !== undefined) out[k] = w;
      });
      seen.delete(v);
      return out;
    }
    return undefined;
  }
  return walk(value);
}
function canonJSON(value) { return JSON.stringify(canonical(value)); }
function sha(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }

// —— 深克隆基准（fixture 的 GM/p1 每路独享一份·JSON 往返足矣·纯数据无函数）——
function clone(o) { return JSON.parse(JSON.stringify(o)); }

// —— fixture：覆盖 §1-§11 代表字段族的 mock GM 基准 + p1 ——
function makeBaseGM() {
  return {
    turn: 24,
    currentYear: 1627,
    sid: 'golden-writeback',
    worldId: 'world-golden',
    vars: {
      minxin: { value: 55, min: 0, max: 100, unit: '' },
      guoku: { value: 3200, min: 0, max: 999999, unit: '两' }
    },
    chars: [
      { name: '韩旷', alive: true, loyalty: 60, stress: 10, faction: '东林', title: '尚书' },
      { name: '温体仁', alive: true, loyalty: 40, stress: 30, faction: '浙党',
        titles: [{ name: '太子太保', level: 5, hereditary: false, grantedTurn: 10, grantedBy: '朝廷', privileges: [], _suppressed: [] }],
        // 目标（回写 goal_updates 那段）：两个，换、成、改各有一行
        personalGoals: [
          { id: 'goal_1', type: 'power', longTerm: '独掌内阁', shortTerm: '倾周延儒', progress: 20, priority: 8 },
          { id: 'goal_2', type: 'revenge', longTerm: '报东林之仇', shortTerm: '', progress: 10, priority: 6 }
        ],
        personalGoal: '独掌内阁' },
      // 只记一句目标的旧档（绍宋几乎全是这样）
      { name: '周延儒', alive: true, loyalty: 50, stress: 20, personalGoal: '入阁辅政' },
      { name: '亓诗教', alive: true, loyalty: 55, stress: 10, faction: '齐党',
        personalGoals: [{ id: 'goal_1', type: 'protect', longTerm: '保齐党不散', shortTerm: '', progress: 30, priority: 5 }], personalGoal: '保齐党不散' },
      { name: '张溥', alive: true, loyalty: 50, stress: 5 },
      // 已殁、有世袭爵的：回写里爵位那段「袭」那一行的出处
      { name: '朱纯臣', alive: false, dead: true, loyalty: 50, stress: 0, faction: '东林',
        titles: [{ name: '成国公', level: 1, hereditary: true, grantedTurn: 1, grantedBy: '朝廷', privileges: [], _suppressed: [] }] },
      // 被俘的（回写 captive_release 那段）：记了执者的一个，只记了在哪、按「被俘」记在场状态的一个
      { name: '卢象升', alive: true, loyalty: 70, stress: 40, faction: '东林', location: '沈阳',
        _captured: true, _capturedBy: '后金', _capturedLocation: '沈阳', _capturedTurn: 20 },
      { name: '孙传庭', alive: true, loyalty: 65, stress: 35, faction: '东林', location: '辽东·沈阳（被俘）',
        _captured: true, _capturedLocation: '辽东·沈阳', _capturedTurn: 22, presenceState: '被俘' }
    ],
    facs: [
      { name: '东林', leader: '韩旷', strength: 70, leaderInfo: { name: '韩旷' }, succession: { stability: 60 }, historicalEvents: [] },
      { name: '浙党', leader: '温体仁', strength: 45, historicalEvents: [] },
      { id: 'fac-qi', name: '齐党', leader: '亓诗教', strength: 20, militaryStrength: 3000, historicalEvents: [] }
    ],
    factionRelations: [
      { from: '东林', to: '浙党', type: '敌对', value: -40, desc: '' }
    ],
    minxin: { alerts: [
      { id:'class:士绅', className:'士绅', phase:'brewing', turn:23 },
      { id:'class:盐户', className:'盐户', phase:'brewing', turn:23 },
      { id:'class:匠人', className:'匠人', phase:'brewing', turn:23 },
      { id:'class:佃户', className:'佃户', phase:'uprising', turn:23 }
    ] },
    customPolicies:[{id:'custom_1',name:'崇文兴学',turn:18},{id:'custom_2',name:'考核地方',turn:19}],
    classes: [
      { name: '士绅', population: 1200, satisfaction: 50 }
    ],
    parties: [
      { name: '清流', members: ['韩旷'], agenda: '澄清吏治', strength: 55 },
      { name: '书院', members: ['张溥'], agenda: '讲学', strength: 49 }
    ],
    partyState: { 清流: { alliedWith: [], conflictWith: [] }, 书院: { alliedWith: [], conflictWith: [] } },
    officeTree: [
      { name: '吏部', positions: [ { name: '尚书', holder: '韩旷' }, { name: '侍郎', holder: '' } ], subs: [] }
    ],
    memorials: [
      { id: 'm1', type: '奏疏', subtype: '', from: '韩旷', title: '请修河工', text: '', status: 'pending' },
      { id: 'm2', type: '密折', from: '温体仁', title: '劾周延儒', text: '密陈周延儒结党', status: 'pending' }
    ],
    // 推2b-3 · 第四批：先在未抽取前钉住旧批的原来行为。同轮落第一报、题名兜底及旧案自然出期。
    _courtResolutions: [
      {id:'cr_23_0',topic:'黄河修堤',turn:23,status:'pending',decision:'查勘决口'},
      {id:'cr_22_0',topic:'请发赈粮',turn:22,status:'stalled',decision:'核对乡仓'},
      {id:'cr_18_0',topic:'旧案',turn:18,status:'pending',decision:'此前议决'}
    ],
    _revoltPrecursors: [{turn:6,region:'东乡',class:'盐户',indicator:'corvee'}],
    _edictLifecycle: [{edictId:'edict-zi',edictType:'culture',startTurn:22,stages:[{turn:23,stage:'interpretation',executor:'韩旷'}],isCompleted:false,totalEffects:{}}],
    currentIssues: [
      { id: 'issue-he', title: '河工待修', description: '黄河决口待修', status: 'pending' }
    ],
    // 物品（回写 item_changes 那段）：有编号、持有者是人的一件；玩家已得、持有者是处所的一件；没记已得的一件
    items: [
      { id: 'item-sf', name: '尚方宝剑', type: 'weapon', owner: '韩旷', acquired: false },
      { id: 'item-xi', name: '传国玉玺', type: 'seal', owner: '宗庙', acquired: true },
      { name: '河防图', type: 'document', owner: '工部' }
    ],
    turnChanges: { variables: [] },
    religions: {},
    // 推2b-3 第五批：旧回写原样跑一次。含未报规则、一次性处理、同轮多报、原问答所许；
    // 时代的 0 回落到 0.5、税压的 0 回落到 50 都是旧兼容行为，不在普通写回里顺手改。
    eraState: { socialStability: 0, economicProsperity:.57, culturalVibrancy:.92 },
    taxPressure: 0,
    _turnReport: [],
    _playerDirectives:[
      {id:'dir_A',content:'核河道',type:'rule',turn:22,_lastStatus:'pending'},
      {id:'dir_B',content:'核粮仓',type:'rule',turn:23,_lastStatus:'pending'},
      {id:'dir_C',content:'旧一次纠正',type:'correction',turn:22,_pendingRemovalAfterApply:true}
    ],
    _npcCommitments: {'韩旷':[{
      id:'task-gold',task:'查勘河道',sourceId:'dialogue:q-22',sourceType:'dialogue',
      status:'pending',progress:0,assignedTurn:22,assignedDay:630,deadline:4,dueDay:750,category:'查办',
      verificationStatus:'pending',sourceRefs:[{type:'dialogueCommitment',id:'q-22',turn:22}]
    }]},
    events: []
  };
}

function makeP1() {
  return {
    shizhengji: '本回合朝议以河工、盐课、边饷为要，东林与浙党争执不下。',
    turn_summary: '河工与边饷成为朝堂主压力。',
    shilu_text: '实录：帝御文华殿，议河工。',
    szj_title: '河工之议',
    szj_summary: '河工待修，边饷吃紧。',
    houren_xishuo: '后人析曰：党争积重。',
    // §1/主应用透传字段族
    changes: [{ target: 'minxin', delta: -2, reason: '河工未决' }],
    appointments: [{ name: '周延儒', office: '礼部侍郎' }],
    institutions: [],
    regions: [{ name: '河南', note: '受灾' }],
    route_disruptions: [{ from:'晋阳', to:'汴京', reason:'桥坏' }, { route:'晋阳-汴京', reason:'重复' },
      { route:'晋阳-汴京', resolved:true }, { route:'没有这条', resolved:true }, { route:'开封道', reason:'水阻' }, {}],
    events: [{ title: '黄河小决', desc: '开封段小决口' }],
    npc_actions: [
      { name: '温体仁', behaviorType: 'impeach', action: '劾周延儒', target: '周延儒' },
      { name: '不存在的幽灵', behaviorType: 'conspire', action: '密谋' }
    ],
    relations: [{ from: '东林', to: '浙党', type: '敌对', reason: '争河工主导' }],
    fiscal_adjustments: [{ target: 'guoku', delta: -300, reason: '拨付河工' }],
    currency_adjustments: [],
    population_adjustments: [{ region: '河南', delta: -50, reason: '灾民流散' }],
    central_local_actions: [],
    environment_actions: [],
    institution_changes: [],
    char_updates: [{ name: '韩旷', loyalty_delta: 3, note: '主河工得倚重' }],
    office_assignments: [{ name: '周延儒', action: 'appoint', dept: '礼部', position: '侍郎' }],
    faction_updates: [{ name: '东林', strength_delta: 2 }],
    party_updates: [{ name: '清流', agenda: '澄清吏治' }],
    party_agenda_shift: [
      { party:'清流', oldAgenda:'前议', newAgenda:'分派河工', influence_delta:2, reason:'听取两岸呈报' },
      { party:'清流', newAgenda:'清册', reason:'核实户籍' }
    ],
    party_relation_changes: [
      { party:'清流', target:'书院', relation:'盟', reason:'合议' },
      { party:'清流', target:'书院', relation:'rival', reason:'争执' },
      { party:'清流', target:'书院', relation:'neutral', reason:'议和' }
    ],
    personnel_changes: [{ name: '周延儒', change: '升礼部侍郎' }],
    directive_compliance: [
      {id:'dir_A',status:'ignored',reason:'尚未查明',evidence:''},
      {id:'dir_A',status:'partial',reason:'补报',evidence:'开封'},
      {id:'旧号',status:'followed'}
    ],
    policy_changes:[{action:'remove',name:'崇文兴学',reason:'有新议'},{action:'remove',name:'无此策'}],
    region_updates:[{id:'local_1',updates:{prosperity:53}}],
    class_updates:[{name:'士绅',updates:{influence:50}}],
    keju_quota_change: {delta:20,reason:'广开取士'},
    era_state_delta:{socialStability_delta:-.25,economicProsperity_delta:.08,culturalVibrancy_delta:.2,dynastyPhase:'平承'},
    global_state_delta:{taxPressure_delta:-5},
    regent_decisions: [],
    // §3-§11 代表字段族（多为无 handler/typeof 守卫路径·确定性 surface 或跳过）
    province_changes: [
      { province: '河南', sentiment_delta: -5, reason: '灾情' },
      { province: '山东', note: '盐课紧' }
    ],
    resource_changes: { minxin: -1, junliang: 3 },
    faction_changes: [{ name: '东林', strength_delta: 1 }],
    faction_relation_changes: [{ from: '东林', to: '浙党', value_delta: -3 }],
    class_changes: [{ name: '士绅', satisfaction_delta: -2 }],
    class_alert_responses: [
      { alertId:'class:士绅', action:'partial', reason:'先查首批' },
      { alertId:'class:盐户', action:'defer', reason:'待案至' },
      { alertId:'class:匠人', action:'address', reason:'工款已核' },
      { alertId:'class:未名', action:'不明', reason:'未证' }
    ],
    court_resolution_feedback: [
      {id:'cr_23_0',status:'stalled',note:'汛水未退'},
      {id:'cr_unknown',topic:'请发赈粮，已议',status:'completed',note:'仓册已齐'},
      {id:'cr_22_0',status:'blocked',note:'重复无效'}
    ],
    revolt_precursor: [
      {region:'南乡',class:'士绅',indicator:'famine',severity:'mild',detail:'乡谷涨价'},
      {region:'西乡',class:'士绅',indicator:'heavyTax',severity:'critical',detail:'额外加派'}
    ],
    edict_lifecycle_update: [
      {edictId:'edict-zi',stage:'execution',stageProgress:0.25,executor:'韩旷',narrativeSnippet:'勘核乡学'},
      {edictId:'edict-zi',stage:'feedback',stageProgress:0.5,executor:'韩旷',executorEffectiveness:0.7,reformPhase:'pilot'},
      {edictId:'edict-不存在',stage:'execution'}
    ],
    reissue_topics: [{ topic: '盐课整顿', reason: '边饷吃紧' }],
    army_changes: [{ faction: '东林', strength_delta: 0 }],
    dialogue_commitment_feedback: [{ npc: '韩旷', commitment: '三日复奏', status: 'progress' },
      {npc:'韩旷',source_conv_id:'q-22',task:'查勘河道',status:'delayed'}],
    collective_resolutions: [],
    npc_interactions: [{ from: '温体仁', to: '周延儒', type: 'impeach', summary: '当廷相劾' }],
    office_changes: [{ action: 'appoint', person: '周延儒', dept: '礼部', position: '侍郎', reason: '资序当迁' }],
    edict_feedback: [{ edictId: 'edict-he', status: 'executing', assignee: '工部', feedback: '河工兴役', progressPercent: 30, category: '工程', content: '修黄河决口' }],
    character_memory_updates: [
      { actor: '韩旷', memory: '韩旷记下帝许三日复奏河工。', private: false, confidence: 0.7, source_refs: [{ type: 'jishiRecords', id: 'jr-he' }] },
      { actor: '温体仁', memory: '温体仁私忖党争难解。', private: true, confidence: 0.72, source_refs: [{ type: 'courtRecords', id: 'cr-wen' }] }
    ],
    current_issues_update: [
      { action: 'update', id: 'issue-he', title: '河工待修', description: '决口扩大，急待钱粮。', confidence: 0.6 }
    ],
    character_deaths: [],
    // 势力的继承、立国、灭亡、两方关系：回写逐条调抽出的那几段（推演两分·推2b-3），这几行盯着回写真调了
    faction_succession: [{ faction: '浙党', newLeader: '周延儒', disputeType: 'contested_succession', stability_delta: -10, reason: '温体仁失势，周延儒争立' }],
    faction_create: [{ name: '复社', type: 'rebel', leader: '张溥', parentFaction: '东林', reason: '张溥合诸社为复社' }],
    faction_dissolve: [{ name: '齐党', cause: 'absorbed', conqueror: '浙党', reason: '齐党并入浙党' }],
    faction_relation_shift: [{ from: '东林', to: '浙党', relation_delta: -10, new_type: '交恶', event: '京察党争' }],
    // 人物的爵位：回写逐条调抽出的那段（推演两分·推2b-3 人物五），封、晋、夺、袭各一行盯着回写真调了、照旧落
    title_changes: [
      { action: 'grant', character: '韩旷', titleName: '安平伯', titleLevel: 4, hereditary: true, reason: '主河工有功' },
      { action: 'promote', character: '韩旷', titleName: '安平侯', titleLevel: 3, reason: '河工告成' },
      { action: 'revoke', character: '温体仁', titleName: '太子太保', reason: '党争失势' },
      { action: 'inherit', character: '张溥', from: '朱纯臣', titleName: '成国公', reason: '袭爵' }
    ],
    // 人物的功名、功过：回写逐条调抽出的那两段（推演两分·推2b-3 人物六）。授出身、加衔、记功、记过各一行，玩家所扮的人两段各被拦一行
    gongming_grants: [
      { name: '周延儒', action: 'enci', reason: '特赐进士出身' },
      { name: '张溥', action: 'honor', honor: '庶吉士', reason: '馆选' },
      { name: '崇祯', action: 'menyin', reason: '误写君上' }
    ],
    merit_changes: [
      { name: '韩旷', kind: 'achievement', amount: 12, reason: '河工告成' },
      { name: '温体仁', kind: 'failure', failureType: 'grave_injustice', reason: '京察冤狱' },
      { name: '崇祯', kind: 'achievement', reason: '误写君上' }
    ],
    // 人物的目标：回写逐条调抽出的那段（推演两分·推2b-3 人物七）。立（没编号的照钟和掷骰起编号、goal 是长志的别名）、换（照编号换；
    // 编号认不出、没写编号的添一个）、多过三个照要紧截掉、改（照编号；没写编号的改第一个；进展到 0、100 为止）、成（记一条记忆）、
    // 只记一句目标的旧档改了被抹、认不出人、缺名
    goal_updates: [
      { name: '韩旷', action: 'add', type: 'power', longTerm: '入阁拜相', shortTerm: '先成河工', priority: 7, context: '河工得倚重' },
      { name: '韩旷', action: 'add', goalId: 'g-hk-2', goal: '澄清吏治' },
      { name: '韩旷', action: 'replace', longTerm: '整饬河防', priority: 9 },
      { name: '韩旷', action: 'add', goalId: 'g-hk-4', longTerm: '荐举门生', priority: 2 },
      { name: '韩旷', action: 'update', goalId: 'g-hk-2', progress: 130, shortTerm: '先劾贪墨', context: '京察在即' },
      { name: '温体仁', progress: -5, longTerm: '独掌内阁大权' },
      { name: '温体仁', action: 'complete', goalId: 'goal_2' },
      { name: '温体仁', action: 'replace', goalId: 'goal_7', type: 'revenge', longTerm: '报周延儒相倾之仇', progress: 15 },
      { name: '温体仁', action: 'complete', goalId: 'goal_9' },
      { name: '亓诗教', action: 'replace', goalId: 'goal_1', longTerm: '投浙党自保' },
      { name: '亓诗教', action: 'complete', goalId: 'goal_1' },
      { name: '周延儒', action: 'update', shortTerm: '结好内侍' },
      { name: '不存在的人', action: 'add', longTerm: '无' },
      { action: 'add', longTerm: '无名' }
    ],
    // 人物的俘还：回写逐条调抽出的那段（推演两分·推2b-3 人物八）。执者对不上、赎还付不出（财政那本没装）、放还到推演说的去处并记编年、
    // 没记执者也没说去处的逃归（回朝廷所在）、已不在俘、怎么回来不明、认不出人、缺名
    captive_release: [
      { name: '卢象升', how: 'release', by: '浙党' },
      { name: '卢象升', how: 'ransom', by: '后金', ransom: { money: 500 }, from: 'neitang' },
      { name: '卢象升', how: 'release', by: '后金', to: '宁远', narrative: '后金放还卢象升，归于宁远。' },
      { name: '孙传庭', how: 'escape' },
      { name: '韩旷', how: 'rescue' },
      { name: '卢象升', how: 'flee' },
      { name: '不存在的人', how: 'escape' },
      { how: 'release' }
    ],
    // 物品：回写逐条调抽出的那段（推演两分·推2b-3 人物九）。得了（大事记「获得」）、失了（大事记「失去」）、只改持有者、
    // 认不出物品、缺名
    item_changes: [
      { name: '尚方宝剑', acquired: true, owner: '崇祯', reason: '收回御赐' },
      { name: '传国玉玺', acquired: false, owner: '为金所掠', reason: '城破' },
      { name: '河防图', owner: '韩旷' },
      { name: '不存在的宝物', acquired: true, reason: '无' },
      { acquired: true }
    ]
  };
}

// —— 建 sandbox 并装载运行时 ——
function buildSandbox() {
  const sandbox = { window: {}, console: { log() {}, warn() {}, error() {}, info() {} }, JSON };
  // 冻结 Date / Math.random（确定性）
  const FrozenDate = function Date2(...args) {
    if (args.length) return new (Function.prototype.bind.apply(Date, [null].concat(args)))();
    return new Date(FROZEN_NOW);
  };
  FrozenDate.now = () => FROZEN_NOW;
  FrozenDate.prototype = Date.prototype;
  sandbox.Date = FrozenDate;
  const FrozenMath = Object.create(Math);
  FrozenMath.random = () => FROZEN_RAND;
  sandbox.Math = FrozenMath;
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  LOAD_LIST.forEach((file) => {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, { filename: file });
  });
  return sandbox;
}

// —— 通用 stub（两路共用·确定性 no-op / 固定返回）；addEB 走 spy ——
function installCommonStubs(sandbox, ebLog, memLog) {
  sandbox.addEB = function(category, message) { ebLog.push([String(category), String(message)]); };
  sandbox.preflightAIWriteBack = function() {};
  // 严格预检器：原样放行（金样锁的是写回的架子，预检另有 smoke）
  sandbox.validateAIWriteBackBatch = function(batch) { return { ok: true, output: JSON.parse(JSON.stringify(batch)), failures: [] }; };
  // 全批落账器在金样中本来是桩；只接入这一段现有消费器，连同旧清理与漏报对拍。
  const reconcile=fs.readFileSync(path.join(ROOT,'modules/ai-change-applier/reconcile.js'),'utf8');
  const from=reconcile.indexOf('  function _applyDirectiveCompliance('), to=reconcile.indexOf('  function _applyRegentDecisions(');
  assert(from>0&&to>from);
  const checkRules=vm.runInContext(reconcile.slice(from,to)+'\n_applyDirectiveCompliance;',sandbox);
  sandbox.applyAITurnChanges = function(payload) {
    if (payload.directive_compliance) checkRules(sandbox.GM,payload);
    // 确定性返回：整批提交、其中一条"目标对不上"没落（逐条落账的回执；触发 _surfaceUnappliedChanges + reconcile 修复喂料路径）
    return { ok: true, partial: true, applied: { failed: [{ reason: 'target not found: 幽灵', target: '幽灵' }] } };
  };
  sandbox.adjustCharacterLoyalty = function(ch, delta, reason, opts) {
    if (!ch) return null;
    var old = (typeof ch.loyalty === 'number') ? ch.loyalty : 50;
    ch.loyalty = Math.max(0, Math.min(100, old + Math.round(Number(delta) || 0)));
    return { ok: true, oldValue: old, newValue: ch.loyalty };
  };
  sandbox.setCharacterLoyalty = function(ch, value, reason, opts) {
    if (!ch) return null;
    var old = (typeof ch.loyalty === 'number') ? ch.loyalty : 50;
    ch.loyalty = Math.max(0, Math.min(100, Math.round(Number(value))));
    return { ok: true, oldValue: old, newValue: ch.loyalty };
  };
  sandbox.applyCharacterDeaths = function() {};
  sandbox.recordCharacterArc = function() {};
  sandbox.getTSText = function(t) { return '天启' + (t || 0) + '年'; };
  sandbox.DebugLog = { log() {}, warn() {}, error() {}, info() {} };
  sandbox._fuzzyFindChar = function() { return null; };
  // 人物的记忆照记下（谁、记什么、情绪、轻重）：回写里几段落完还给人记一条，抽落法时这句留没留由金样盯着
  sandbox.NpcMemorySystem = {
    remember(name, text, emotion, weight) { memLog.push([String(name), String(text), String(emotion), Number(weight)]); },
    // 另一个口子（放还被俘之人那本用它）：谁、记什么、轻重、哪类
    addMemory(name, text, weight, kind) { memLog.push(['addMemory', String(name), String(text), Number(weight), String(kind)]); }
  };
  sandbox.P = { playerInfo: { characterName: '崇祯' }, keju:{enabled:true,quotaPerExam:350} };
  // 中段（AP-2..AP-5·本刀不动）触及的未守卫全局·确定性 stub（不影响金样有效性·前后一致）
  sandbox._dbg = function() {};
  sandbox._enforceFormulas = function() {};
  // 同游戏里的 findCharByName（tm-indices.js、原生开局的 resolveCharacter）：照名字认，已殁的也认得（爵位那段「袭」的出处是已殁的人）
  sandbox.findCharByName = function(name) { return (sandbox.GM && Array.isArray(sandbox.GM.chars)) ? (sandbox.GM.chars.find(function(c){ return c && c.name === name; }) || null) : null; };
  sandbox.findFacByName = function(name) { return (sandbox.GM && Array.isArray(sandbox.GM.facs)) ? (sandbox.GM.facs.find(function(f){ return f && f.name === name; }) || null) : null; };
  sandbox.recordChange = function() {};
  sandbox.applyAIMapChanges = function() {};
  sandbox._isSameLocation = function() { return false; };
  sandbox._oteFind = function() { return null; };
  sandbox._offMaterializedCount = function() { return 0; };
  sandbox.findRegionByName = function() { return null; };
  sandbox.findProvinceByName = function() { return null; };
}

// —— 跑一路：装载 → stub → 置 GM/ctx → writeBack → 采集 ——
async function runPath(kind) {
  const sandbox = buildSandbox();
  const ebLog = [], memLog = [];
  installCommonStubs(sandbox, ebLog, memLog);

  const GM = makeBaseGM();
  sandbox.GM = GM;

  if (kind === 'B') {
    // Path B：定义 callAI/callAIWithTools（确定性）+ 触发 reconcile
    sandbox.callAI = function(prompt) {
      // niyi 解析 [{i,niyi}] → 置 m._fuchenNiyi（可观测·令漏 await 被金样抓）；
      // 奏疏代拟因无 _needsAiBody 不触发；reconcile else 分支只读 toolCalls(空)·忽略此文本。
      return Promise.resolve('[{"i":1,"niyi":"依议·先勘河工"},{"i":2,"niyi":"下有司核议"}]');
    };
    sandbox.callAIWithTools = function(prompt, tools, opts) {
      return Promise.resolve({ text: '', toolCalls: [], fallback: false });
    };
    GM._needsReconcile = {
      warnings: { personnel: 2, fiscal: 1 },
      narrativeSnapshot: '叙事节选：河工议而未决。',
      structuredSnapshot: { personnel_changes: [], office_assignments: [], fiscal_adjustments: [], military_changes: [] }
    };
  }
  // Path A：不定义 callAI/callAIWithTools（确定性核心）

  const ctx = {
    input: {},
    prompt: { sc: {} },
    subcalls: {},
    results: { sc1: makeP1() },
    apply: {},
    followup: {},
    record: {},
    meta: { errors: [], warnings: [], timing: {}, retries: {} }
  };

  await sandbox.TM.Endturn.AI.apply.writeBack(ctx);
  assert.deepEqual(GM.customPolicies.map(x=>x.name),['考核地方']);

  return {
    gm: canonical(GM),
    quota: sandbox.P.keju.quotaPerExam,
    eb: ebLog,
    memory: memLog,
    ctxRecord: canonical(ctx.record),
    ctxApply: canonical(ctx.apply),
    ctxMeta: canonical(ctx.meta)
  };
}

// —— 首个差异定位（便于 FAIL 时读）——
function firstDiff(a, b, prefix) {
  prefix = prefix || '';
  if (canonJSON(a) === canonJSON(b)) return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) {
    return prefix + '  期望=' + String(JSON.stringify(a)).slice(0, 160) + '  实得=' + String(JSON.stringify(b)).slice(0, 160);
  }
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
  for (const k of keys) {
    if (canonJSON(a[k]) !== canonJSON(b[k])) {
      const d = firstDiff(a[k], b[k], prefix + '.' + k);
      if (d) return d;
    }
  }
  return prefix + '  (键集差异)';
}

async function main() {
  const paths = {};
  for (const kind of ['A', 'B']) {
    paths[kind] = await runPath(kind);
  }
  const current = {
    note: 'endturn writeBack 行为金样·apply解构 命门·canonical(GM)+addEB序+ctx发布面·双路(A确定性核心/B含await)',
    pathA: paths.A,
    pathB: paths.B,
    hashes: {
      A: sha(canonJSON(paths.A)),
      B: sha(canonJSON(paths.B))
    }
  };

  if (RECORD) {
    fs.mkdirSync(path.dirname(BASELINE_FILE), { recursive: true });
    fs.writeFileSync(BASELINE_FILE, JSON.stringify(current, null, 2) + '\n');
    console.log('[verify-writeback-golden] 基线已落盘 → ' + path.relative(ROOT, BASELINE_FILE));
    console.log('  hashA=' + current.hashes.A);
    console.log('  hashB=' + current.hashes.B);
    console.log('  ebA=' + paths.A.eb.length + ' 条 · ebB=' + paths.B.eb.length + ' 条');
    process.exit(0);
  }

  let baseline;
  try { baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')); }
  catch (e) {
    console.error('[verify-writeback-golden] 无基线。先跑: node scripts/verify-writeback-golden.js --record');
    process.exit(1);
  }

  let failed = 0;
  for (const kind of ['A', 'B']) {
    const cs = canonJSON(current['path' + kind]);
    const bs = canonJSON(baseline['path' + kind]);
    if (cs !== bs) {
      failed++;
      console.error('[verify-writeback-golden] FAIL Path ' + kind + '：writeBack 行为与金样不符');
      console.error('  金样 hash=' + sha(bs) + '  当前 hash=' + sha(cs));
      const d = firstDiff(baseline['path' + kind], current['path' + kind], 'path' + kind);
      if (d) console.error('  首个差异：' + d);
    }
  }
  if (failed) {
    console.error('[verify-writeback-golden] 命门 FAIL — AP-1/AP-6 迁出破坏了行为等价性（或中段被误动）');
    process.exit(1);
  }
  console.log('[verify-writeback-golden] PASS · 双路逐字节等价（A hash=' + current.hashes.A.slice(0, 12) + ' · B hash=' + current.hashes.B.slice(0, 12) + '）');
  process.exit(0);
}

// 普查（smoke-referee-census.js）借这份夹具跑真回写
module.exports = { makeBaseGM, makeP1, buildSandbox, installCommonStubs };

if (require.main === module) {
  main().catch((err) => {
    console.error('[verify-writeback-golden] 运行异常：', err && err.stack || err);
    process.exit(1);
  });
}
