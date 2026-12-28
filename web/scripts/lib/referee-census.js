'use strict';
// ============================================================
// 普查表（推演两分·推2b-1，12-07）：AI 推演输出的每个字段，到了裁判那边归哪儿。
//
// 字段从哪来（smoke-referee-census.js 把游戏页的脚本全装起来跑，挂探针记下来；别名、旧名都在里头）：
//   · 字段登记表（TM_AI_SCHEMA.listFields()）里有的；
//   · 模型被要求出的：OpenAI 严格模式的字段表（主推演、书信 sc1b、势力 sc1c 三份）和主推演分档字段
//     （SC1_SCHEMA_TIERS）——12-07 补，登记表里没有的这里有几个；
//   · 过回合回写实际按名读的；post-ai-edict 交时间线落账时实际读的（W08）；
//   · 推演阶段（runMain）实际按名读的：主推演和并进来的三支专项（sc1b、sc1c、成史 sc1d）的解析结果——
//     12-07 补。推演阶段会把几样重字段逐个数一遍看空不空，这种读只说明表里要有这一行，不说明有人落。
//   下划线开头的是管线自己打的标记，不算。推演前那支对话承诺预判（sc1q）出的是给主推演看的材料，不在此列。
// 每行：[字段, 去处, 附注]
//   去处——写口的那一组（规划稿第三章「写口工具」两张表）：人事 生死 人物 关系 钱粮 军 地方 势力
//     党派与阶层 制度 诏令 事件 势 排未来 发消息 任意改；不归写口的：成史（3.13）、记要（3.19）、
//     演员线（第五章）；另有 别名（附注写 of：正名）、不要了（附注写 why）。
//   附注——kind：已登记的写口名（这个字段已经有写口了）；why：回写为什么不读它（登记表里有或模型
//     被要求出、回写不读的必须写，回写读了就不许写）；note：备忘。
// 改了回写、推演阶段、登记表、字段表或写口，这张表没跟上，smoke-referee-census.js 就红。
// ============================================================

const ROWS = [
  // —— 已有写口 ——
  ['character_deaths', '生死', { kind: 'death' }],

  // —— 人事（推2-3）——
  ['personnel_changes', '人事'],
  ['office_changes', '人事'],
  ['office_assignments', '人事', { kind: 'office', note: '旧格式；写口照官位编号认准一座，不走主写回照名字找座那一段' }],
  ['appointments', '人事', { note: '旧格式；推演阶段也并进 office_assignments' }],
  ['office_aggregate', '人事', { note: '部门一级的聚合事件' }],
  ['office_spawn', '人事', { note: '官位上的占位实体化成真人，牵涉新人入册' }],
  ['admin_changes', '人事', { note: '地方长官的任免' }],

  // —— 钱粮（推2-2）——
  ['fiscal_adjustments', '钱粮', { kind: 'treasury', note: '只接一次性的收支、调拨；年例的立、改、停还没有写法' }],
  ['tax_reforms', '钱粮'],
  ['currency_adjustments', '钱粮'],
  ['central_local_actions', '钱粮'],
  ['resource_changes', '钱粮', { note: '剧本变量里带单位的实数（如国库）归钱粮，0～100 的指数归势' }],
  ['reform_effects', '钱粮', { note: '玩家下的财政改革的力度；改革本身照改革清单落，没给力度走粗保底' }],

  // —— 人物 ——
  ['char_updates', '人物', { kind: 'person' }],
  ['item_changes', '人物', { kind: 'item', note: '物品易手；写口 item 另立，不并进 person（持有者常是处所）' }],
  ['title_changes', '人物', { note: '头衔、爵位；裁判的写口 person（封爵、夺爵、晋爵、袭爵）也经落账器落这个字段' }],
  ['gongming_grants', '人物', { note: '功名出身；裁判的写口 person（授出身、加衔）也经落账器落这个字段' }],
  ['merit_changes', '人物', { note: '政绩功过；裁判的写口 person（记功、记过）也经落账器落这个字段' }],
  ['captive_release', '人物', { note: '被俘之人放还；裁判的写口 person（俘还）也经落账器落这个字段' }],
  ['goal_updates', '人物', { note: '人物的目标；裁判的写口 person（立志、进展、遂志、弃志）也经落账器落这个字段' }],
  ['allegiance_changes', '人物', { note: '改换门庭（人物改投他势力）；裁判的写口 person（改投）也经落账器落这个字段' }],
  ['harem_events', '人物', { note: '只认玩家那一方（GM.harem）；有孕、生、死、位号、宠遇混在一起：生归新人入册，死归生死' }],

  // —— 关系 ——
  ['relations', '演员线', { note: '实调 applyNpcInteraction；演员行动，后果用专用事实写口' }],
  ['affinity_changes', '关系', { kind: 'affinity', note: '双人亲疏（AffinityMap）；旧回写的 relType 与裁判写口不同，不在此写口内' }],
  ['relation_changes', '关系', { note: '仅旧式过回合已有名 GM.rels 指标；不是双人亲疏或两势力和战，不开新裁判账' }],

  // —— 军 ——
  ['army_changes', '军', { kind: 'army' }],
  ['battleResult', '军'],
  ['armory_procurement', '军', { note: '采买军备（银换军械入武库）' }],

  // —— 地方 ——
  ['region_updates', '地方', { kind:'regionProsperity', note:'州县繁荣度' }],
  ['region_status_changes', '地方', { kind: 'regionStatus', note: '既有区划状态：裁判只立/消解灾异风云；其它来源仍走各自旧路' }],
  ['regions', '地方', { note: '旧格式' }],
  ['admin_division_updates', '地方', { kind:'territory', note:'裁判只接可互证、正式分账的单格易主；结构改制等仍不收' }],
  ['map_changes', '地方'],
  ['province_changes', '地方', { note: '回写读了，但没有落账的代码，只记进落空清单' }],
  ['population_adjustments', '地方', { kind:'populationLoss', note:'仅限正式叶账减口；旧户籍政令仍走政策桥' }],
  ['environment_actions', '地方'],
  ['project_updates', '地方', { kind:'projectProgress', note:'在办商队或学堂原册续推，不动营造、银钱或完工状态' }],
  ['building_changes', '地方'],
  ['building_decisions', '地方', { why: '只在玩家下了营造令时读（营造案逐案裁定）' }],
  ['palace_changes', '地方', { note: '皇城宫殿，挂在剧本的宫殿系统上，只有一份' }],
  ['route_disruptions', '地方', { kind:'postRoute', note:'本方确管的单州驿路；不改旧报或民变自有阻断' }],
  ['autonomy_changes', '地方', { note: '宗主写死是玩家那一方' }],

  // —— 势力 ——
  ['faction_changes', '势力', { kind: 'fortune' }],
  ['faction_updates', '势力'],
  ['faction_events', '势力', { note: '专项推演（sc1c）也出' }],
  ['faction_relation_changes', '势力', { note: '旧模型，扁平的势力关系表' }],
  ['faction_relation_shift', '势力', { kind: 'diplomacy', note: '新模型' }],
  ['faction_create', '势力', { kind: 'establish' }],
  ['faction_dissolve', '势力', { kind: 'fall' }],
  ['faction_succession', '势力', { kind: 'succession' }],
  ['vassal_changes', '势力', { note: '势力之间的封臣、朝贡；裁判的写口和战（diplomacy 的称臣、脱离、改贡）也经落账器落这个字段' }],

  // —— 党派与阶层（认现局名册；党派近账仍以唯一名为键）——
  ['party_changes', '党派与阶层', { kind:'partyFortune', note:'裁判只接影响力与凝聚力；首领、状态等仍走旧路；议程单列' }],
  ['party_updates', '党派与阶层', { kind:'partyChief', note:'在局内形成、名册互证的本方党派改推一位成员为首，不改党籍' }],
  ['party_create', '党派与阶层'],
  ['party_dissolve', '党派与阶层'],
  ['party_merge', '党派与阶层'],
  ['party_splinter', '党派与阶层'],
  ['party_agenda_shift', '党派与阶层', { kind:'partyAgenda', note:'已有议程的一党转向，并由原目标册复读；不调影响力' }],
  ['party_relation_changes', '党派与阶层', { kind:'partyBond', note:'现成同方两党盟敌，对称核正册与近账' }],
  ['class_changes', '党派与阶层', { kind:'classDemand', note:'只接原 new_demands 补充槽，不动阶层数值、状态与联动' }],
  ['class_updates', '党派与阶层', { kind:'classInfluence', note:'阶层影响力' }],
  ['class_emerge', '党派与阶层'],
  ['class_dissolve', '党派与阶层'],
  ['class_revolt', '党派与阶层'],
  ['class_alert_responses', '党派与阶层', { kind:'classAlert', note:'只答一条现有未答临界警报，不销警、不跑整批漏答结算' }],
  ['revolt_precursor', '党派与阶层', { kind:'famineSignal', note:'只据原州灾异、近账与阶层地域分账首记轻档饥荒，怨阈减二' }],
  ['revolt_suppress', '党派与阶层'],
  ['revolt_amnesty', '党派与阶层'],
  ['revolt_transform', '党派与阶层'],

  // —— 制度 ——
  ['policy_changes', '制度', { kind:'policyRepeal', note: '文教国策勾销；只认玩家那一方（国策只有一份）' }],
  ['institution_changes', '制度'],
  ['institutions', '制度', { note: '旧格式' }],
  ['tech_civic_unlocks', '制度', { note: '只认玩家那一方（科技民政只有一份，扣的是剧本变量）' }],
  ['reform_verdicts', '制度', { note: '改制的廷议裁定' }],
  ['keju_quota_change', '制度', { kind:'examPlaces', note: '只照本轮起居注与原诏互证的原数、新数调整，不开科；只认玩家那一方' }],

  // —— 诏令 ——
  ['edict_feedback', '诏令', { kind:'edictTransit', note:'异地乡学诏在途' }],
  ['edict_lifecycle_update', '诏令', { kind:'edictExecution', note:'本地直达文教查核，核颁行稿、原交办及执行首报后只接下一阶段' }],
  ['directive_compliance', '诏令', { kind:'ruleMiss', note:'只认本人问天已确认叙事规则，单报本轮未遵守' }],
  ['dialogue_commitment_feedback', '诏令', { kind:'dialogueDelay', note: '本方上轮公开问对的查办或撰拟，只记本轮本人原话受阻；对话里许下的承诺' }],
  ['commitment_update', '诏令', { kind:'orderProgress', note:'只接面谕查办与撰拟的未核自报进度，不发复命或验收' }],
  ['court_resolution_feedback', '诏令', { kind:'courtStall', note:'只收原跟进摘要中的已采纳公开决议，不代结案' }],
  ['reissue_topics', '诏令', { kind:'heldReissue', note: '公议封驳重提；留中的议题起复再议' }],
  ['regent_decisions', '诏令', { note: '摄政时替君主决断' }],
  ['edict_relations', '诏令', { note: '诏令之间的关系', why: '推演阶段校验并写入 GM._edictRelations；回合写回不再重复读取' }],

  // —— 事件 ——
  ['events', '事件'],
  ['event', '事件', { note: '单个事件，推演阶段并进 events' }],
  ['current_issues_update', '事件', { kind:'issueAnalysis', note:'只给原 SC1 未核要务追加一段分析，不升格或结案' }],

  // —— 排未来、势、发消息、任意改 ——
  ['timeline_triggers', '事件', { kind: 'fireEvent', note: '触发剧本预设事件，不是未来排期' }],
  ['timeline_schedules', '排未来', { kind: ['case_review', 'timeline'], note: '时钟管线通用排期（timeline：排期/改判/撤销，保留 case-review:* 专责）与待决弹章复核期限（case_review）' }],
  ['era_state_delta', '势', { kind:'eraStability', note:'只记全局社会稳定一步，不改朝代阶段' }],
  ['global_state_delta', '势', { kind:'taxPressure', note:'只认全局税压一步，不改赋税或钱粮' }],
  ['fengwen_snippets', '发消息', { kind: 'message', why: '只收专项推演（sc1c）那份，推演阶段就进了风闻录事' }],
  ['anyPathChanges', '任意改', { kind: 'edit', note: '通用改账：局里有的照路径改，先看后写，走引擎自己的落账；动了会坏局的、另有整套写法的、引擎算出来的指给别处' }],
  ['changes', '任意改', { note: '旧格式的通用变化，按路径落' }],

  // —— 成史（3.13）——
  ['shizhengji', '成史'],
  ['shilu_text', '成史'],
  ['zhengwen', '成史'],
  ['narrative', '成史', { note: '回写只做正文格式检查；推演阶段的完整性检查拿它当时政记的后备' }],
  ['turn_summary', '成史'],
  ['szj_title', '成史'],
  ['szj_summary', '成史'],
  ['player_status', '成史'],
  ['player_inner', '成史'],
  ['houren_xishuo', '成史'],
  ['shizhengji_basis', '成史'],
  ['basis_refs', '成史', { note: '时政记、实录的依据' }],
  ['source_refs', '成史', { note: '整份输出的出处' }],
  ['personal_annal', '成史', { note: '成史专项（sc1d）出的本人年谱（扮的不是一国之主时，成史写他本人的年谱），推演阶段抄进主推演输出' }],
  ['economic_advice', '成史', { why: '回写不读；跟进阶段拿它顶财政专项（sc17）那份分析，给后面的叙事调用当材料' }],

  // —— 记要（3.19）——
  ['long_term_memory_updates', '记要'],
  ['memory_forgets', '记要', { note: '标某条记忆作废（恩怨已了、承诺已兑现、事实更正）' }],
  ['foreshadowing', '记要', { note: '伏笔，现写进 GM._foreshadowings' }],
  ['table_updates', '记要', { why: '回写不读；推演阶段收进记忆表格' }],
  ['tableEdit', '记要', { note: '记忆表格的改法写成一段文字（表格的另一条路），推演阶段收' }],

  // —— 演员线（第五章）——
  ['npc_actions', '演员线'],
  ['npc_interactions', '演员线'],
  ['npc_letters', '演员线'],
  ['npc_correspondence', '演员线'],
  ['scheme_actions', '演员线', { note: '阴谋的推进、破坏、败露' }],
  ['npc_schemes', '演员线', { why: '只收专项推演（sc1c）那份，推演阶段就落了' }],
  ['hidden_moves', '演员线', { why: '只收专项推演（sc1c）那份，推演阶段就落了' }],
  ['cultural_works', '演员线', { note: '「作」' }],
  ['faction_ai_outcomes', '演员线', { note: '别的势力自己的决策' }],
  ['faction_interactions_advanced', '演员线', { note: '势力之间的往来（遣使、和亲、索贡……）' }],
  ['character_memory_updates', '演员线', { note: '人物各自的记忆：过渡期照旧由 sc_memwrite、sc07 写，演员齐了归「人」块的「记」（3.19）' }],
  ['localActions', '演员线', { note: '地方官自己办的（花地方公库）' }],

  // —— 别名（推演阶段、回写、记忆各处兼容的旧名、驼峰名）——
  ['scheduled_events', '别名', { of: 'timeline_schedules' }],
  ['shizheng', '别名', { of: 'shizhengji' }],
  ['szj', '别名', { of: 'shizhengji' }],
  ['shilu', '别名', { of: 'shilu_text' }],
  ['shiluText', '别名', { of: 'shilu_text' }],
  ['record', '别名', { of: 'shilu_text' }],
  ['summary', '别名', { of: 'turn_summary' }],
  ['turnSummary', '别名', { of: 'turn_summary' }],
  ['title', '别名', { of: 'szj_title' }],
  ['shizhengji_title', '别名', { of: 'szj_title' }],
  ['shizhengji_summary', '别名', { of: 'szj_summary' }],
  ['playerStatus', '别名', { of: 'player_status' }],
  ['playerInner', '别名', { of: 'player_inner' }],
  ['houren', '别名', { of: 'houren_xishuo' }],
  ['hourenXishuo', '别名', { of: 'houren_xishuo' }],
  ['basisRefs', '别名', { of: 'basis_refs' }],
  ['evidenceRefs', '别名', { of: 'basis_refs' }],
  ['sourceRefs', '别名', { of: 'source_refs' }],
  ['taxReforms', '别名', { of: 'tax_reforms' }],
  ['factionAiOutcomes', '别名', { of: 'faction_ai_outcomes' }],
  ['factionAiResults', '别名', { of: 'faction_ai_outcomes' }],
  ['faction_ai_results', '别名', { of: 'faction_ai_outcomes' }],
  ['character_memories', '别名', { of: 'character_memory_updates' }],
  ['memory_updates', '别名', { of: 'character_memory_updates' }],
  ['forgets', '别名', { of: 'memory_forgets' }],
  ['memory_invalidations', '别名', { of: 'memory_forgets' }],

  // —— 不要了 ——
  ['bigyear', '不要了', { why: '登记表自己标了死字段，没有代码读' }],
  ['bigYearEvent', '不要了', { why: '同 bigyear' }],
  ['call_court_works', '不要了', { why: '没有代码读' }],
  ['memorials', '不要了', { why: '回写不读顶层的；奏疏由奏疏那一套自己生成' }],
  ['letters', '不要了', { why: '回写不读顶层的；来书走 npc_letters' }],
  ['geoData', '不要了', { why: '回写不读顶层的，只读 faction_events 每条里的 geoData' }],
  ['suggestions', '不要了', { why: '严格模式的字段表要了，主推演这份没人读；回合建议走跟进阶段的 sc2' }],
];

// 写口那几组（规划稿第三章两张表；登记新量、报缺口不对应输出字段，不列）
const WRITE_GROUPS = ['人事', '生死', '人物', '关系', '钱粮', '军', '地方', '势力', '党派与阶层', '制度', '诏令', '事件', '势', '排未来', '发消息', '任意改'];
// 不归写口的去处
const OTHER = ['成史', '记要', '演员线'];

module.exports = { ROWS, WRITE_GROUPS, OTHER };
