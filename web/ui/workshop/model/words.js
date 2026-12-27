// 剧本工坊 · 称呼：旧词典（labels.js）没有的字段名、照位置才说得准的名、每个顶层键的标题与用途。
// 查的次序（catalog.js labelAt）：卷里自有的名（税目、区划……）→ PLACE 照位置 → 旧词典照语境 → WORDS 通称。
// 名目先用游戏自己的说法（舆图、方志、右栏各面板），没有的照字面。说作用的话只写运行时里查得着的；查不到有谁读的，直说「眼下不读」。

// 一条路径上的「位置」，由细到粗。只看键名，跳过第几项：factions.3.fiscalConfig.taxList.0.base →
//   factions/taxList.base、fiscalConfig.*.base、taxList.base、factions/taxList.*、taxList.*、factions/base、base。只有一层的是「top/键」
export function placesOf(segs) {
  const names = segs.filter((s) => typeof s === 'string');
  const n = names.length;
  if (!n) return [];
  if (n === 1) return ['top/' + names[0]];
  const top = names[0], parent = names[n - 2], key = names[n - 1];
  const out = [top + '/' + parent + '.' + key];
  if (n > 2) out.push(names[n - 3] + '.*.' + key);
  out.push(parent + '.' + key, top + '/' + parent + '.*', parent + '.*', top + '/' + key, key);
  return out;
}

export const own = (table, k) => (Object.hasOwn(table, k) ? table[k] : undefined);
export function pick(table, segs) {
  for (const p of placesOf(segs)) if (Object.hasOwn(table, p)) return table[p];
  return undefined;
}

// 一串「键=名」（名里不含空格）
const read = (text) => Object.fromEntries(text.replace(/\/\/[^\n]*/g, '').trim().split(/\s+/).map((w) => { const i = w.indexOf('='); return [w.slice(0, i), w.slice(i + 1)]; }));
const under = (places, text) => { const t = read(text), out = {}; for (const p of places) for (const k of Object.keys(t)) out[p + '.' + k] = t[k]; return out; };
const each = (places, name) => Object.fromEntries(places.map((p) => [p, name]));

// ---------- 照位置称呼：同一个键，搁在不同地方不是一回事 ----------
const HUANGWEI = 'court=宫廷威 provincial=藩屏威 military=军威 foreign=外威';
const HUANGQUAN = 'central=中央决断力 provincial=地方驾驭 military=军权集中 imperial=宫廷内务';
export const PLACE = Object.freeze({
  // 权威（tm-authority-engines.js 的分项）
  ...under(['huangweiSubDims', 'huangwei/subDims'], HUANGWEI),
  ...under(['huangquanSubDims', 'huangquan/subDims'], HUANGQUAN),
  ...under(['strictThreshold'], 'prestige=皇威达到几何 power=皇权达到几何'),
  ...under(['powerMinister'], 'officeIds=凭哪几职 controlLevel=权臣控制力 name=姓名'),
  'factionMap.*.tone': '态度', 'tyrant.level': '暴虐程度', 'supervision.level': '监察力度', 'entrenchedFactions.years': '盘踞年数',
  // 人物
  ...under(['career'], 'title=经历'), ...under(['familyMembers'], 'title=身份'),
  ...under(['works', 'culturalConfig/presetWorks'], 'title=作品名 quality=品第'), 'culturalWorks/title': '作品名', 'culturalWorks/quality': '品第',
  'characters/treasuryBinding.role': '经手之职', 'privateWealth.commerce': '商业资财', 'assets.area': '面积', 'landHoldings.area': '面积', 'houses.area': '面积',
  'families/tier': '门第', 'characters/familyStatus.门第': '门第', 'characters/wuchangOverride': '五常', 'wuchangAssessment.key': '人物编号',
  'items/value': '价值', 'relations/from': '何人', 'relations/to': '对何人', 'relations/value': '关系值', 'relations/strength': '关系强度',
  'initialEnYuan/from': '何人', 'initialEnYuan/to': '对何人', 'initialPatronNetwork/value': '庇荫深浅', 'traitDefinitions/priority': '先后次序',
  // 势力
  'factions/desc': '简述', 'factions/description': '详述', 'factionRelations/from': '一方', 'factionRelations/to': '另一方', 'factionRelations/value': '关系值',
  ...under(['offendThresholds'], 'score=触怒到几分 warning=警戒线 hostile=敌对线 war=开战线'), 'aiAggressionProfile.score': '攻击性',
  ...under(['warState'], 'active=现战 pending=将起 recent=近役 enemy=交战对手'), 'warState.*.enemy': '交战对手', 'techLevel.cavalry': '骑射', 'keyRegions.fiscal': '岁入',
  'parties/base': '根基', 'parties/org': '组织', 'parties/longGoal': '长远之图',
  ...each(['parties/desc', 'families/desc', 'culturalWorks/desc', 'traitDefinitions/desc'], '简述'), ...each(['parties/description', 'families/description', 'culturalWorks/description', 'traitDefinitions/description'], '详述'),
  'parties/memberNames': '成员名录', 'playerInfo/factionCulture': '一方的文化', 'playerInfo/characterCulture': '主角的文化', 'postSystem/_reformRisk': '改制之险',
  // 官制
  ...under(['topicSpecificRequired', 'topicSpecificForbidden'], 'succession=立储承袭 regicide-pursuit=追究弑逆 military-command=兵权 finance=财用 justice=刑名 appointment=用人'),
  'rankSystem.level': '位次', 'titleRanks.level': '爵等', 'titleRanks.priority': '先后次序', 'characterTitles.title': '爵位', 'keju/tiers.level': '考级', 'notableExaminers.holder': '主考官',
  'mainRoutes.from': '起点', 'mainRoutes.to': '终点', 'variables/base': '基础变量',
  // 舆图与钱粮
  'civicTree/city': '城市文教', 'yellowRiverRisk.level': '风险高低',
  ...each(['fiscalConfig/unit', 'neitang/unit', 'guoku/unit', 'economyConfig/unit', 'fiscalProfile.unit', 'assets.unit', 'salary.unit'], '计量单位'),
  // 税目（tm-fiscal-engine.js；侵占率见 _corruptionPenalty，缺省 0、至多 0.99）
  ...under(['taxList', 'taxes', 'customTaxes'], 'base=税基 baseFallback=备用税基 baseFactor=税基折算 rate=税率 annual=按年征收 storeAs=收什么 sourceTag=入账科目 formulaType=征法 occupationRate=侵占率'),
  'paperCurrency.nominalRate': '名义兑价', 'perTax.junhu': '军屯子粒', 'defaultPerTax.junhu': '军屯子粒', 'mintAgencies.capacity': '岁铸限额', 'mints.condition': '现状',
  // 兵事（朝廷掌控与私兵化互为补数：tm-ai-change-army.js）
  ...each(['military/name', 'military/troops.name', 'military/facilities.name', 'military/organization.name', 'military/militarySystem.name', 'military/campaigns.name', 'military/equipment.name'], '名称'),
  ...under(['initialTroops', 'armies'], 'name=部队名 funding=饷源 salary=饷额 control=朝廷掌控 controlLevel=私兵化程度'), 'military/equipment.condition': '成色', 'equipment.condition': '成色',
  // 纪事、法度
  'timeline/title': '事题', 'timeline.title': '事题', 'currentIssues/title': '议题', 'currentIssues/severity': '轻重', 'choices.text': '选项文字', 'events/historical': '史实事件',
  ...under(['playerInfo/coreContradictions', 'coreContradictions'], 'title=名目 dimension=哪方面 severity=轻重'),
  'openingLetters/from': '寄信人', 'openingLetters/to': '收信人', 'memorials/from': '上奏人', 'memorials/to': '呈与', 'memorials/title': '奏题',
  'rules/base': '制度总纲', ...under(['eunuchOfficeMap'], 'tier=要紧程度 office=内侍机构'), 'eunuchOfficeMap.*.tier': '要紧程度', 'eunuchOfficeMap.*.office': '内侍机构',
  'engineConstants/label': '朝代标签', 'imperialEdicts/priority': '先后次序', 'events/priority': '先后次序'
});

// ---------- 通称 ----------
export const WORDS = Object.freeze(read(`
  // 公库
  openingTransfer=开局划拨 amounts=数额
  // 编者注记
  elements=改编要素 completedBatches=已成批次 currentBatch=当前批次 notIncluded=未收内容 ready=可用
  // 编者、程序自记的（下划线起头，都收在「编号与注记」里）
  _memory=记得的事 _scars=刻骨的事 _impressions=对各人的印象 _dingyou=丁忧中 _tenureMonths=在任月数 _historicalArc=史上行迹 _dormant=年幼未出 _latentFaction=日后所归 _bespoke=逐条专写 _intellectScore=原定智力
  _travelFrom=启程之地 _travelTo=所往之地 _travelRemainingDays=余程天数 _travelReason=此行缘由 _travelStartTurn=启程回合
  _playerRead=已阅 _npcInitiated=对方先来信 _fromOpeningLetter=开局所寄 _replyExpected=盼回信 _cipher=密写方式 _historicalRef=史料所本 _background=来信缘起 _source=出处
  _membershipNote=成员说明 _adminNote=区划说明 _potentialMembers=可归附之人 _historicalLeader=史上首领 _independenceLevel=自主程度 _fromExternalForce=由外部势力转来
  _templateKey=所用模板 _templateAppliedAt=套用模板之时 _basedOn=所据底本 _note=编者说明 _titleKeywordsExcluded=不计的官衔字眼 _relationKeywordsExcluded=不计的关系字眼
  _historicalNotes=史料附记 _alreadyHappened=开局前已发生 _opening=开局召见
  // 权威、朝会
  accounting=账式 schema=格式版本 initial=开局值 huangquan=皇权 huangquanSubDims=皇权分项 central=中央 imperial=内廷 provincial=地方 huangwei=皇威 huangweiSubDims=皇威分项 court=朝廷 foreign=外邦
  minxin=民心 minxinByClass=各阶层民心 gongjiang=工匠 nong=农 shang=商 shidafu=士大夫 youmin=游民 powerMinister=权臣 characterId=人物编号 innerCourt=身在内廷 officeIds=所居职位编号 tyrant=暴君化
  enabled=启用 audienceHall=朝会之所 chaoName=常朝名称 deptOptions=奏事衙门 directSpeakRank=几品可径奏 enabledTypes=议题种类 factionMap=各派态度 allyClass=班次 tone=语气 fixedAgenda=例行议程
  openingRites=开朝仪节 shuoChaoName=朔望朝名称 strictThreshold=肃朝门槛 power=权势
  // 战斗、行军
  fortLevelBonus=各级城防加成 marchConfig=行军 baseSpeeds=行军速度 cavalry=骑兵 infantry=步兵 siege=攻城器械 schemaVersion=格式版本 seasonMod=四季战力系数 supplyConfig=补给 distanceDecay=远程补给递减
  thresholds=胜负分界 decisive=大胜 stalemate=相持 victory=得胜 types=种类 varianceRange=胜负随机幅度
  // 营造
  buildingTypes=建筑种类 baseCost=造价 buildTime=工期 abs=定额增减 defenseBonus=守备加成 postRelays=驿站 roadQuality=道路 fortLevel=城防等级 officialSupply=官需供给 corruption=贪腐 pct=按比例增减
  commerceVolume=商贸 farmland=耕地 horseProduction=马政 maritimeTradeVolume=海贸 saltProduction=盐课 upkeepPerTurn=每回合维持 maxLevel=最高等级
  // 人物：家计与产业
  assets=资产 estimatedValue=估值 ownerEntityId=业主编号 ownershipShare=所占份额 tenure=占有方式 economyConfig=家计 expenseStreams=开支名目 monthly=每月 cloth=布帛 grain=粮 money=钱
  incomeStreams=进项名目 assetId=资产编号 months=收在哪几月 moneyLabel=钱数指什么 supportArrangements=供养安排 ownerType=由谁供养 units=计量单位 hiddenWealth=隐财 privateWealth=私财 books=藏书 commerce=商业
  debt=负债 debts=债目 creditor=债主 monthlyRate=月息 familyBusiness=家业 horses=马匹 house=宅第 houses=宅第清单 investments=投资 land=田地 landHoldings=田产清单 livestock=牲畜 receivables=应收之款
  servants=仆役 shops=铺面 slaves=奴婢 treasure=珍藏 treasures=珍藏清单 publicPurse=经手公帑
  // 人物：身份与名望
  abilityAudit=能力校验 checkedAt=校验日期 currentConstraints=眼下掣肘 narrativeUse=叙事用处 playerFacingHook=与玩家的牵连 roleArchetype=角色类型 statJustification=数值依据 aggression=攻击性
  aiStrategy=推演用策略 aiTurnUse=推演怎么用此人 avoidMisuse=忌误用 likelyActions=可能的举动 preferredUse=宜用于 shouldAppearWhen=何时该出场 background=背景 cardParityVersion=卡面版本 concurrentTitle=兼职
  concurrentTitles=各兼职 courtRole=宫中身份 dataConfidence=数据可信度 eunuchOffice=内侍职名 fictionalSources=小说出处 historicalSourceKey=史料条目编号 historicalSourceRef=史料文件 honoraryTitles=荣衔
  isEunuch=是否宦官 isSupplement=是否补充条目 locationId=所在地编号 favor=好感 who=何人 fear=畏惧 hostility=敌意 labels=印象 respect=敬重 fame=名望 virtueMerit=德望 mapLocationBinding=舆图对位
  candidateRegionIds=候选地块 method=对位依据 observedGarrison=所写驻地 observedLocation=所写所在 originalText=原文 precision=对位精度 regionId=地块编号 regionName=地块名 sourceText=依据原文
  mapRegionId=地图地块编号 officialTitles=全部官职 partyIds=党派编号 presenceState=在场情形 refinementVersion=修订版本 rosterRole=名册归类 simulationHints=推演提示 factionRole=在本方的角色 hardLimits=不可逾越
  identity=身份 preferredScenes=宜入之景 triggerConditions=触发情形 socialClass=社会身份 treasuryBinding=公库经手 accountRefs=经手的库 honor=荣誉 order=秩序 profit=利益 survival=存身
  // 著作
  works=著作 author=作者 circulation=流传 content=内容 custodian=收藏者 genre=体裁 narrativeContext=创作情境 politicalImplication=政治意味 politicalRisk=政治风险 preview=摘句 theme=主题
  wuchangAssessment=五常评定 confidence=把握 reference=参考文件 version=版本 style=体例 styleSample=范文 yearlyEnabled=逐年修编 yearlyMaxChars=年编最多字数 yearlyMinChars=年编最少字数
  // 城市、民政、阶层
  demographicAccounting=户口账式 unverifiedBreakdowns=未核实的分项 walls=城垣 nodes=条目 policy=政策 adopted=已行用 costs=所费 variable=变量名 demands=诉求 economicIndicators=经济状况 landHolding=占田
  taxBurden=税负 economicRole=经济角色 internalFaction=内部派别 leaders=领头人 mobility=流动性 obligations=义务 populationEstimate=人口估数 populationKeys=对应户口类别 populationShare=人口占比
  populationShareBasis=占比依据 populationView=人口折算 basis=依据 share=份额 weights=权重 clergy=僧道
  // 用着没有
  active=启用
  // 阶层
  craftsman=工匠 debased=贱民 landlord=地主 merchant=商贾 peasant_self=自耕农 peasant_tenant=佃农 scholar=寒门士人 imperial_clan=宗室 gentry_high=世家门阀 privileges=特权 regionalVariants=各地情形
  distinguishing=与别处不同在哪 satisfaction=满意度 representativeNpcs=代表人物 revoltState=动荡情形 lastTurn=上次变动回合 turns=回合数 supportingParties=所倚党派 unrestLevels=动荡分级 grievance=怨望
  petition=陈情 revolt=起事 strike=罢市罢工 unrestThreshold=动荡线
  // 吏治
  departmentWeights=各处所占分量 fiscal=税司 judicial=司法 displayBasis=所示之数 countermeasures=防治之举 publicAppeal=许民上告 rotation=轮任 standingSupervision=常设监察 perceivedIndex=朝廷所见
  perceived=朝廷所见 trend=走向 true=实情 institutions=监察衙门 coverage=所察范围 independence=独立程度 radius=察及的远近 vacancies=缺员比例 recentReports=近来奏报
  // 文化
  dramaStyles=戏曲声腔 dynastyFocus=文化时段 notableLivingPoets=在世诗家 poetryStyles=诗文流派 presetWorks=开局已有之作
  // 当前议题
  affectedRegion=牵涉之地 choices=可选之策 historicalNote=史料备注 narrative=叙述 raisedDate=提出日期 raisedTurn=提出回合
  // 预设与法度
  corveeTypes=徭役种类 deathRate=死亡率 militarySystems=军制 decisions=决策项 treatyTypes=条约种类 examples=范例 styleNote=体例说明 aiAdjustClamp=每次改动上限 concurrentTitleCatalog=兼衔名录
  politicalWeight=政治分量 dynastyKey=朝代代号 dynastyPhaseHint=朝代阶段提示 eunuchOfficeMap=内侍机构 compareToMing=与明制之别 compareToTang=与唐制之别 primary=主 proximityToEmperor=与君主远近 ranks=品阶
  secondary=次 influenceGroupCatalog=势力集团名录 consort=后宫 influenceBaseline=起步影响力 keyOffices=要紧职位 officeWeight=官职分量 relationKeywords=凭亲属认人 titleKeywords=凭头衔认人 eunuch=宦官
  occupationKeywords=凭职业认人 waiqi=外戚 inquiryBodyCatalog=监察机构名录 structure=构成 loyaltyAttribution=军心归谁 mobilizationDelay=动员要几回合 peacetimeRole=平时差使 recruitmentType=兵从何来
  salaryType=饷从何来 officialRanks=官品次序 presenceStateEnum=在场情形 presenceStateRules=各情形能做什么 discoverable=能否被找到 interactable=能否往来 quanxuan=铨选之法 finalDecision=终选
  initialScreen=初选 refinedSelection=复选 regentRule=摄政之制 candidates=人选 rationale=理由 limitsOfAuthority=权不及处 scopeOfAuthority=权所及处 shaosongNote=本卷用法
  songSpecificFlags=本朝特有的开关 northernCaptiveFamilyAsLeverage=宗亲可作要挟 supportsCrossover=许虚构人物 supportsEunuchTwoOffice=内侍两省制 supportsRegentByTaihou=许太后摄政
  supportsThreeParty=三派制衡 supportsYiJunIntegration=许收编义军 supportsYueWildHistory=许用野史 tactics=战法 threePartyBalance=三派制衡 axes=各派 axisProperties=各派情形 axis=派别
  currentState=现状 balanceMode=制衡方式 primaryAxis=主要分歧
  // 环境
  climateBaseline=气候底子 climateTimeline=气候走势 globalClimate=大势 factor=影响系数 initialCarrying=开局承载 byRegion=按地方 aquiferLevel=地下水位 arableArea=可耕地 coalReserve=煤藏 forestArea=林地
  riverFlow=河川水量 soilFertility=地力 initialScars=开局环境亏损 biodiversityLoss=物种损失 deforestation=毁林 riverSilting=河道淤积 salinization=盐碱化 soilErosion=水土流失 soilFertilityLoss=地力耗损
  urbanSewageOverload=城中污水 waterTableDrop=地下水下降 majorDisasterTypes=主要灾种 regionCapacity=各地承载 climate=气候 landCapacity=土地可养人口 waterAvailable=水源可养人口 regions=地区
  yellowRiverRisk=黄河之患
  // 时代状态
  agriculturalYield=农事收成 bureaucracyStrength=官僚效能 centralControl=中央控驭 contextDescription=时局概述 culturalDevelopment=文教发展 culturalVibrancy=文化活力 dynastyPhase=朝代阶段
  economicProsperity=经济繁荣 foreignPressure=外部压力 internalConflict=内部纷争 landSystemType=土地制度 legitimacySource=正统来源 militaryProfessionalism=军队专业化 politicalUnity=政治统一
  socialStability=社会稳定 stabilityIndex=稳定程度 technologyLevel=技术水平 weatherStability=天候平稳
  // 事件、外部力量
  actors=牵涉之人 aiAggressionProfile=进取之心 strategicPriorities=战略次序 cultureNote=风俗 interests=所图 intervention=会如何介入 keyFigures=要紧人物 militaryNote=军情 policyHooks=可借题之处
  relationToJin=与金的关系 relationToSong=与宋的关系 ruler=君长 territorySummary=疆土概要 fiscalAnnual=岁入 keyRegions=要地 mapRegionIds=所辖地块 originalMapRegionId=原图地块编号 mapRegionCount=地块数
  threatLevel=威胁程度 reverseValue=对方看我方
  // 势力：推演提示
  activityAreas=活动之地 acceptsPeaceOnlyIf=肯议和的条件 openingTurns=开局这几回合 restThreshold=低于几何才休整 retreatThreshold=低于几何才退兵 aiBehaviorHints=推演举止提示 aiConditionalBehaviors=遇事如何应对
  response=如何应对 aiDecisionWeights=行事看重什么 appeaseHanOfficials=招抚汉官 avoidOverextension=不过度伸张 conserveJurchenCore=保全女真根本 demandJinCompensation=向金索偿
  destroySongLegitimacy=毁宋之正统 exploitSongWeakness=乘宋之弱 huntEmperor=追击君主 obeyJin=听命于金 preserveCore=保全根本 pressureXixia=威压西夏 reopenTrade=重开互市 secureHejianCorridor=稳住河间走廊
  suppressHebeiMilitia=压制河北义军 suppressNewBorder=镇抚新附边地 usePuppetRegimes=扶立傀儡 aiImmersionHooks=可生发的题材 aiPersonality=行事性情 blindSpot=看不见的短处 hawkFaction=主战之人 hiddenRisk=隐忧
  rulerBias=君主的偏向 strategicTemper=用兵的脾气 voice=说话口吻 decisionStyle=决策风格 npcDecisionHints=决策提示 playerVisibleTheme=玩家可见主题 posture=姿态 riskTolerance=风险偏好 self=自居 capitalId=都城编号 capitalName=都城名
  cultural=文化 economic=经济 ethnic=族群 political=政治 currentAgenda=眼下所谋 diplomacyMatrix=对各方的盘算 goryeo=高丽 leverage=可用的筹码 jin=金 liaoRemnants=辽朝余众 song=宋 steppe=草原诸部
  tibetan=吐蕃诸部 xixia=西夏 currency=币制 labor=役法 taxation=赋税
  // 势力：经济与税制
  trade=商贸 agriculture=农业 handicraft=手工业 tribute=贡赋 economyDescription=生计概述 economyProfile=财力概况 fiscalRisk=财政隐患 factionLeaderTitle=首领称号 fiscalConfig=钱粮设置
  daysPerMonth=每月日数 daysPerYear=每年日数 centralLocalRules=央地分账 defaultPerTax=各税通行分法 cunliu=存留 qiyun=起运 perTax=分税目另定 preset=所照成例 regionOverrides=分地方另定 grain_rent=粮租
  market_dues=市集税 textile_tribute=布帛贡纳 tribute_money=贡钱 land_cloth=田赋布帛 land_grain=田赋粮 land_silver=田赋钱 maritime=市舶 mining=坑冶 salt_hedong=河东盐 salt_iron=盐铁
  salt_retained=留镇盐 salt_sichuan=川盐 tea=茶 wine=酒 caoliang=漕粮 chama=茶马 chaoguan=钞关 guanshui=关税 jingzongzhi=经总制钱 liaoxiang=辽饷 salt_fujian=福建盐 salt_guangdong=广东盐
  salt_lu=长芦盐 salt_lu_shandong=山东盐 salt_shaanxi=陕西盐 salt_yunnan=云南盐 salt_zhe=两浙盐 shibo=市舶 yanke=盐课 yuezhuang=月桩钱
  // 币制
  currencyRules=币制 coinPerMoney=每单位钱折几文 referenceMouths=物价参照人口 enabledCoins=通行钱币 copper=铜 gold=金 iron=铁 paper=纸 shell=贝 silver=银 evidenceStatus=考据情形
  foreignFlowEnabled=启用海外银流 initialCoins=开局钱币 hoardingPressure=窖藏 purity=成色 rawReserve=铸料储备 stock=流通存量 initialMarket=开局市价 baseGrainPrice=常年粮价 clothPrice=布价
  grainPrice=粮价 ironPrice=铁价 saltPrice=盐价 silverToCopperRate=银一两折铜钱 yearFortune=年成 initialStandard=本位 mintAgencies=铸钱监局 capacity=限额 coinType=铸何种钱 costPerUnit=每文铸本
  seignioragePerUnit=每文铸利 staffing=人手充足程度 mints=铸钱局 output=岁产 paperCurrency=纸钞 actualRate=实际兑价 currentStatus=现状 issueYear=始行之年 privateCoinage=民间私铸 prevalence=盛行程度
  silverSourceShares=白银从何来
  // 岁入岁出
  daysPerTurn=每回合日数 fixedExpense=固定岁出 administrativeStaff=属吏 funding=从何处出钱 monthlyPay=每人每月支给 sourceName=入账名目 includeNamedOfficeSalaries=具名官俸另计 recurringExpenses=经常支出
  destination=拨给何处 legacyTaxConfig=旧税制（对照） customTaxes=自定税目 taxList=税目 registrationAdjusted=已按在册折算 taxes=税目（旧式） taxesEnabled=各税开关 logisticsLoss=路损
  productionTaxVersion=产课算法版本 taxBasePolicy=税基怎么定 collectionLoss=征收折损 armyMonthlyPay=每兵每月饷 earmarkedArmyAccounts=专款军饷 fromTaxes=由哪几项税支给 imperialMonthly=宫中每月常用
  salaryAnnualOverride=全年俸禄定数 salaryHistorical=俸制沿革 salaryMonthlyPerRank=各品月俸 salaryNote=俸禄说明 armyAnnualOverride=全年军饷定数 huangzhuangIncome=皇庄收入 acres=田亩 ratePerAcre=每亩所入
  imperialBusinesses=皇家产业 fiscalProfile=财政模型 applyRegistrationLoss=计入册籍隐漏 civilExpenseShare=民政支出占比 model=所用账式 offMap=在图外 stockScope=库存口径 innerTreasury=内库
  accountScope=账目范围 campaignReserve=征战储备 publicTreasuryInit=公库初值
  // 势力：人与民情
  goals=所图 belief=信仰 isUnifiedPolity=府库是否一体 leaderId=首领编号 chancellor=宰辅 general=主将 regent=摄政 spy=耳目 elite=精锐 fleet=水师 militia=民兵 mood=情绪 playable=可供玩家扮演
  politicalRules=议政规矩 positionIds=参与的职位编号 quorum=至少几人到场 openingDilemmas=开局难题 in_bozhou_remnant=在播州余部 in_dutch_formosa=在台湾荷兰人处 in_japan=在日本 in_liaodong=在辽东 in_manchu=在后金
  in_ming=在明廷 in_ming_fujian=在明之福建 in_ming_guizhou=在明之贵州 in_ming_sichuan=在明之四川 in_mongol=在蒙古 in_moro=在摩洛 in_pirate=在海寇 in_portugal_macao=在澳门葡人处 in_spain_manila=在马尼拉西人处
  actual=实有 armedPotential=可成兵者 ethnicities=族裔 hidden=隐匿 mobile=流动人口 registered=在册 starvingHouseholds=饥困之户 amongAboriginal=原住民 amongAsianMercenaries=亚洲佣兵
  amongCaptured=被掳之人 amongChinese=华人 amongChineseTraders=华商 amongDutch=荷兰人 amongFollowers=部众 amongGentry=士绅 amongHanMilitary=汉军 amongHanSubjects=治下汉民
  amongHeShuoCommoners=和硕属民 amongJesuits=耶稣会士 amongKhitanRemnants=契丹余众 amongLocalOfficials=地方官 amongLoyalists=忠义之士 amongLuoluo=罗罗 amongMerchants=商贾 amongMestizo=混血居民
  amongMiaoGelao=苗与仡佬 amongNatives=土民 amongNobles=贵族 amongOfficers=军官 amongPeasantry=农户 amongPortuguese=葡萄牙人 amongRefugees=流民 amongSangley=涧内华人 amongScholars=士林
  amongSpanish=西班牙人 amongTribes=各部落 amongTroops=士卒 amongTuSheng=土生葡人 amongWarriors=武士 commoners=平民 localSupport=地方支持 twoBan=两班 designatedHeir=所立之储 rule=承袭之制
  stability=稳固程度
  // 势力：军事、技艺、疆土
  militarySystem=军制 command=统兵格局 doctrine=用兵之法 eliteUnits=精锐部伍 invasionPriorities=进兵次序 mobilization=动员评分 cavalryRating=骑军 fieldArmyRating=野战 logisticsRating=转运
  occupationRating=镇守新地 siegeRating=攻城 activeFronts=活跃战线 front=战线 pending=待办 readiness=备战度 recent=近期 hostile=敌对 war=战争 warning=警告 artillery=火炮 astronomy=天文
  cartography=舆图 crafts=百工 fortification=城防 logistics=转输 mathematics=算学 medicine=医学 metallurgy=冶铸 navigation=航海 overall=总体 printing=印书 shipbuilding=造船 territories=辖地
  coreRegions=根本之地 frontierRegions=边地 liaoLegacyRegions=辽朝旧地 southernFrontierRegions=南面边地 timeline=大事年表 prominence=门望 recentFortunes=近况
  // 内库与宗禄
  annualRevenue=岁入 includes=包括哪些 presetKey=预设代号 privyTransfers=内外库互济 fromNational=国库告急时 toNational=户部借内帑 maxPerYear=每年至多 cumulativeDebt=累欠 interestFree=不计利息
  royalClanPressure=宗禄之累 annualStipendDemanded=岁禄应给 annualStipendPaid=岁禄实给 cumulativeArrears=累年欠额 totalClanMembers=宗亲人数 paidFrom=从何支给 huangzhuang=皇庄 salt=盐利
  productionTax=产课算法 quantityUnit=以何计量 regionIds=在哪几处地块 sources=所据条目 unitPrice=单价
  // 开关
  characters=人物 civicTree=民政 classes=阶层 events=事件 factions=势力 items=器物 map=舆图 officeTree=官制 rules=规则 techTree=科技 gameMode=玩法 winCondition=如何算达成
  // 国库、内库
  armory=武库 deficitNote=亏空说明 historicalContext=史实背景 initialCloth=开局布帛 initialGrain=开局粮 initialMoney=开局钱 materials=物料 monthlyExpenseEstimate=每月估支
  monthlyIncomeEstimate=每月估入 quotaCloth=岁额布帛 quotaGrain=岁额粮 quotaMoney=岁额钱
  // 后宫
  haremDescription=后宫规制 heirSelectionMethod=立储之法 motherClanSystem=外戚规矩 rankSystem=位分 alias=别称 canBearHeir=所出可承嗣 creationDynasty=始置时代 dressCode=冠服 maxCount=员额
  motherClanInfluence=母族影响 residenceLevel=居所 rituals=应行之礼 selfAddress=自称 servantCount=侍从人数 stipend=份例 rice=米 succession=承袭 successionNote=承袭说明
  // 史实锚点、权威
  fate=史上结局 histDate=史载时间 histTurn=约当第几回合 counterMoves=反制之举 index=指数 subDims=分项 lostAuthorityCrisis=威望失坠 tyrantSyndrome=暴君之症 hiddenDamage=暗里的亏损
  concealedCorruption=瞒下的贪腐 unreportedMinxinDrop=瞒报的民心下滑 wrongfulDeaths=冤死 client=受荐之人 patron=荐主
  // 器物
  hiddenAbility=隐效 provenance=来历 rarity=珍稀程度
  // 科举
  examIntervalNote=开科间隔说明 examIssues=科场积弊 examNote=科举概说 examSubjects=考试科目 notableExaminers=知名主考 paradigmOverrides=本卷改定的规制 allocationRules=及第授官 firstClass=第一等
  positions=职位 imperialReviewRequired=须君主复核 posthumousAdjustment=事后可改派 secondClass=第二等 thirdClass=第三等 waitingYears=候选年数 ceremony=及第礼仪 bondingBanquet=同年宴集
  customRituals=另有仪节 flowerRiding=簪花游街 nameStele=立碑题名 palaceTest=殿试 rosterRelease=放榜 graduateTitle=及第名号 quotaPerExam=每科取士 reformed=已改制 schoolNetworkInit=开局学校
  academies=学舍 lifecycle=兴衰 private_schools_active=许办私学 specialRules=特别规矩 tiers=考级 contentType=考什么 daysCost=需时几日 examinerLevel=谁主考 interactive=玩家可亲历 passRate=取中比例
  tierKind=此级作用
  // 舆图对接（程序数据）
  aiApplyFunction=改图函数 aiReadFunction=读图函数 aiReadable=推演可读 liveState=运行时存处 mirrors=镜像 mutable=可变 mutableFields=可变字段 ownershipFields=归属字段 ownershipMutable=归属可变
  // 机制
  executionPipeline=政令怎么走完 functionKey=归哪一类职司 functionKeyByCategory=按政令类别分归 partyPolitics=党争 governingWeightFloor=执政门槛 initialStrife=开局党争 specialMechanics=特别机制
  // 章奏
  bias=偏向 read=已阅 reliability=可信程度 reply=批复 sentDate=发出日期 subject=事由 subtype=文体 urgency=缓急 mapVersion=舆图版本 playerFaction=玩家一方 revision=修订号
  // 军伍
  tertiary=再次 commandAuthority=谁能调遣 commandChain=传令之制 custodians=经手人 officeId=职位编号 dispatchDays=军令在途日数 commanderId=统帅编号 composition=兵种构成 unitTypeId=兵种 dispersed=散驻各地
  account=出自哪个户头 feast=依例犒设 everyDays=隔几日一次 perSoldier=每人几何 grainCommute=每石折钱 interceptRegionIds=截留何处上供 localShare=地方负担几成 localShareByResource=地方负担（分项）
  selfSupplied=自给不领饷 garrisonName=驻地名 garrisonRegionId=驻地地块编号 garrisonRegionName=驻地地块名 locationName=所在地名 militarySystemId=军制编号 monthlyClothPayPerSoldier=每人月给布帛
  monthlyGrainPayPerSoldier=每人月粮 monthlyMoneyPayPerSoldier=每人月饷 monthlyUpkeep=每月所需 ownerFactionId=所属势力编号 payingFactionId=发饷势力编号 payrollStrength=计饷兵额 regionHint=大约在何处
  salary=饷额 commandStructure=统属 currentDoctrine=眼下战法 strategicIntent=战略意图 supplyDoctrine=粮饷之法 actuallyAvailable=实可用兵 avgArrearsMonths=平均欠饷月数 eliteCore=精锐 noShow=虚额
  onPaper=在册兵额 bow=弓 cottonArmor=棉甲 crossbow=弩 foLangJi=佛郎机 halberd=戟 heavyArtillery=重炮 ironArmor=铁甲 lance=长枪 niaoChong=鸟铳 paperArmor=纸甲 redWesternCannon=红夷大炮
  sanYanChong=三眼铳 shenJiChong=神机铳 shipFu=福船 shipShaXiaCang=沙船与苍船 sword=刀剑 warHorse=战马 battlePhases=交战次第 desertionRateHigh=高时逃亡率 familyGuardCombatMultiplier=家丁战力倍数
  familyGuardRatio=家丁占比 fortressDefenseMultiplier=各级城防倍数 moraleDecayPerArrearsMonth=欠饷月损士气 mutinyThresholdMonths=欠饷几月哗变 redCannonSiegeBonus=大炮攻城加成
  reinforcementTurns=援军几时到 seasonModifier=四季战力系数 unitTypes=兵种
  // 民心
  byClass=各阶层 bing=兵 gong=工 haoqiang=豪强 liumin=流民 seng=僧 shi=士 xuyi=胥役 omens=天象人言 auspiciousSigns=祥瑞 heavenlySigns=天象 prophecies=谶谣 trueIndex=实情 uprisings=民变
  batchPersonaMaxLen=每人提示上限 minContextK=至少能读 minOutputK=至少能写 needsChineseClassical=须通文言 recommendedModels=推荐模型
  // 开征哪几类税
  tianfu=田赋 dingshui=丁税 yanlizhuan=盐铁茶 shipaiShui=市舶 quanShui=榷税 juanNa=捐纳 qita=其他
  // 模型、内库
  recommendedTier=推荐档次 warningThreshold=不够时的提醒 ceremonies=典礼 custodyNote=收掌说明 debtToGuoku=欠国库 huangzhuangAcres=皇庄田亩 huangzhuangRatePerAcre=皇庄每亩所征
  imperialBusinessRevenueAnnual=皇店岁入
  // 官署名录
  functions=所管之事 authority=权能 authorityScope=权限所及 authoritySource=权从何来 bindingHint=职类 establishedCount=员额 fiscalFunding=俸从何出 holderId=任职者编号 occupancyStatus=在任情形
  partyStandingWeight=党派声势分量 perPersonSalary=俸禄（史料写法） powers=权限 appointment=任命 impeach=弹劾 militaryCommand=调兵 supervise=监察 taxCollect=征税 treasurySpend=动用公库 treatySign=签约
  salaryHeadcount=领俸人数 salaryKind=俸发什么 salaryPriority=俸禄先后 salaryUnit=俸的单位 allowUnbudgetedInternalTransfer=许无额调拨 vacancyCount=缺员 subs=下属官署
  // 宗藩
  mappings=对照 officialPattern=官职名含 relationshipType=关系类型 vassalRelations=现有藩属 liege=宗主 lord=宗主君长 tributeRate=贡率 vassal=藩属 vassalTypes=藩属种类 autonomyFields=自主之事
  historicalExamples=史例 levyRate=出兵比例 rebellionThreshold=低于几何会反 relatedOfficials=相关职官 rights=权利 relatedTo=牵连之人
  // 开场书信与风闻
  fromFaction=来自哪一方 isEnvoy=是否使节 cipher=加密 deliveryTurn=第几回合送达 fromLocation=发自何地 isOpening=开场即有 letterType=书信种类 replyExpected=待回信 sentTurn=第几回合发出 subjectLine=题目
  suggestion=所陈之策 toLocation=寄往何地 triggerTurn=第几回合出现 credibility=可信几分
  // 宫室
  capitalDescription=皇城概述 palaces=宫殿 builtYear=营建之年 function=用途 maintainCost=岁修所费 subHalls=殿阁 occupants=居者 rankRestriction=限何身份
  // 党派
  agenda_history=历来所谋 agenda=所谋 cohesion=凝聚 crossFaction=跨势力 declineYear=衰落之年 focal_disputes=所争之事 stakes=利害 topic=争什么 influenceDesc=声势 leadership=领头之人 chief=党魁
  deputy=副手 enforcer=干将 field=在外之人 former=故旧 legacy=遗脉 spokesman=喉舌 memberCount=党徒人数 memberIds=成员编号 memberNames=成员 mergedWith=并入何党 officePositions=在朝之职 rivalParty=对头
  shortGoal=近期所图 socialBase=根基所在 splinterFrom=自何党分出 suppressedPeriod=受压之时 coreContradictions=核心矛盾
  // 户口
  categoryDescriptions=各类户的说明 bianhu=编户 daohu=灶户 jianghu=匠户 jihu=畿户 nubi=奴婢 sengdao=僧道 shihu=世匠户 yuehu=乐户 junhu=军户 ruhu=儒户 danhu=疍户 touxia=投下 categoryEnabled=设哪几类户
  dingAgeRange=成丁年纪 dingEndAge=丁终龄 dingStartAge=丁始龄 gradeSystem=户等 initializeRegistrationAtStart=开局照此立册 baselineExemptDing=原额优免丁 ding=丁口 exemptDing=优免丁 fledDing=逃丁
  fugitives=逃户 hiddenCount=隐匿户口 hiddenDing=隐丁 households=户数 mouths=口数 mouthsPerDing=每丁口数 registeredDing=册载丁 registeredHouseholds=在册户数 registeredLand=在册田亩
  registeredMouths=在册口数 taxableHouseholds=应税户数 taxableMouths=应税口数 hiddenPopulation=隐匿人口 nationalDing=全国丁数 nationalFugitives=全国逃户 nationalHouseholds=全国户数
  nationalMouths=全国口数 shangSheng=上升之途 xiangxia=下沉之由 sexRatio=性别比例
  // 驿传
  mainRoutes=干线 distance=里程 stations=驿站数 urgentSpeed=急递日行 postRules=职位规矩 posts=驿所 totalStations=驿站总数 fromId=前者编号 toId=后者编号
  // 人力底数
  seed=底数 doubleCropping=复种 laborMarketDepth=雇工市场深度 soilBase=地力 waterworks=水利工程
  // 纪事、法度、时间
  branches=可走的几条路 combat=战斗规则 requiredCapabilities=须有的能力 factionDelivery=势力交割 populationViews=人口折算 scenarioActions=剧本举措 schemeTypes=计谋种类 civil=民用 calendar=历法
  customDays=自定天数 enableEraName=显示年号 enableGanzhiDay=显示干支日 eraNames=年号表 perTurn=每回合多长 startLunarDay=开局日（农历） startLunarMonth=开局月（农历） future=将来 past=已往
  // 廷议
  convening=召集 maxAttendees=至多几人 maxFrequencyPerMonth=每月至多几次 minAttendees=至少几人 requiredCallList=必召之人 topicSpecificForbidden=某议题须回避者 topicSpecificRequired=某议题必到者
  finance=财用 justice=刑名 impeachment=弹劾 warfare=战和 diplomacy=邦交 populationConfidenceInit=开局众望 taboos=禁忌 guosang=国丧 atmosphereOverride=场上气氛 forbidActions=禁行之事
  muteCeremony=免去仪节 junzheng=军政 mandatoryAttendees=必到之人 urgentMode=急议 zaiyi=灾异 mandatoryAppend=须附之语 playerAutoFromBias=君主自偏几分 yanguanAutoUrge=言官自会催请
  // 爵位
  characterTitles=现有爵位 enfeoffYear=受封之年 titleName=爵号 titleRanks=爵等 associatedPosts=所属僚佐 degradeRule=降袭之法 landGrant=给田庄 maxHolders=员额
  // 特质
  aiHint=推演时怎么把握 attrMod=属性修正 dims=性情偏向 boldness=胆气 compassion=恻隐 energy=精力 greed=贪欲 rationality=理智 sociability=合群 vengefulness=记仇 partyAffinity=对各党的亲疏
  opinionOpposite=对相反之人好感 opinionSame=对同类之人好感 opposite=相反的特质 stressOff=做什么解压 stressOn=做什么添压
  // 变量
  scale=量程 formulas=公式 other=其他 linkedFaction=牵连势力 armyArrears=欠饷 moneyUnit=钱的单位 scopes=算在内的范围
  // 战争、世界
  casusBelliTypes=出兵名义 legitimacyCost=正统所损 truceMonths=休战几月 dynasty=朝代 historicalOutcomePolicy=史事走向 religion=宗教 technology=技术
  // 世情
  weather=天时
`));

// ---------- 顶层键：标题与用途 ----------
const T = (title, use) => Object.freeze({ title, use });
export const TOPS = Object.freeze({
  // 卷首
  name: T('剧本名称', '选剧本时看见的名字，存档也用它。'),
  desc: T('简介', '一两句话说清这是什么局面。'),
  dynasty: T('朝代', '一个字即可，如汉、唐、宋、明。推演据此拿捏制度与称呼。'),
  era: T('年代', '开局在哪朝哪年，选剧本时与名字并列。'),
  dynastyPhaseHint: T('朝代阶段', '草创、盛世还是衰世，给开局的时局定调。'),
  emperor: T('在位君主', '开局时坐在御座上的人。玩家扮演谁，在「主角」里定。'),
  role: T('主角身份', '玩家开局居何位、是何人，推演据此称呼玩家。'),
  background: T('时代背景', '开局以前发生了什么。没有写「剧本概述」时，推演就用这一段。'),
  overview: T('剧本概述', '天下大势的提要，推演每回合都带着它。'),
  opening: T('开场白', '玩家进入剧本读到的第一段话。二十字以内的，开局时不演。'),
  openingText: T('开场白副本', '推演读的那一份开场白。与「开场白」一字不差时跟着它改，写得不一样了就各管各的。'),
  openingLetters: T('开场书信', '开局就送到案头的来信。'),
  openingHook: T('开场引子', '作者写下的开场情节。眼下游戏不读，留作参考。'),
  startLocation: T('开局地点', '主角开局在何处。眼下游戏不读，留作参考。'),
  playerInfo: T('主角', '玩家扮演谁、属哪一方，开局就压在身上的难题是什么。'),
  gameSettings: T('开局设置', '从哪年哪月开始、一回合多少天、开哪几套系统。'),
  time: T('历法', '年号、农历，一回合多少天。'),
  startYear: T('开局年份', '「历法」与「开局设置」里没写年份时用这个。'),
  startMonth: T('开局月份', '「历法」与「开局设置」里没写月份时用这个。'),
  active: T('可以游玩', '作者标明这份剧本已经可以开局。'),
  tags: T('标签', '几个关键词，说明这份剧本是什么路数。'),
  scnStyle: T('文风', '推演行文照什么体。'),
  scnStyleRule: T('文风规矩', '行文必须守的几条。'),
  suggestions: T('入局提示', '给玩家的几句提点。眼下游戏不读，留作参考。'),
  historicalFallYear: T('史上亡于何年', '收场时拿它对照，看本朝比史上多撑了多久。'),
  historicalFallMonth: T('史上亡于何月', '与上面的年份一起用；不写就按年中算。'),
  historicalFallNote: T('史上如何而亡', '收场对照时附的一句注。'),
  refText: T('参考文字', '给推演看的史实资料，玩家看不到。'),
  refFiles: T('参考文件', '写这份剧本时用到的资料清单。'),
  refFilesContent: T('参考文件正文', '资料的正文。眼下游戏不读，留作参考。'),
  masterScript: T('总控脚本', '早先留下的一栏，眼下游戏不读。'),
  isFullyDetailed: T('已经写全', '标「是」，开局就不再自动补写缺漏。'),
  _adaptation: T('改编说明', '改自何处、改动了什么。'),
  _buildStatus: T('制作进度', '作者自记的进度。'),
  _version: T('版本号', '作者自记的版本。'),
  id: T('剧本编号', '程序凭它认这份剧本，定下以后不要改。'),
  // 人物
  characters: T('人物', '开局在世的人：身份、才具、性情与所图。'),
  families: T('家族', '世家大族的门第、成员与往来。'),
  relations: T('人物关系', '谁与谁是亲是仇，好感几何。'),
  presetRelations: T('预置关系', '写给推演看的开局关系。'),
  traitDefinitions: T('特质', '性情签是什么意思：添减什么、与谁相投、怎么行事。'),
  items: T('器物', '玺印、兵器、典籍之类：归谁所有，有什么用处。'),
  schemeConfig: T('权谋', '许不许暗中算计，有哪几种。'),
  initialEnYuan: T('恩怨', '开局已经结下的恩与仇。'),
  initialPatronNetwork: T('门生故吏', '开局已有的座主与门生。'),
  // 势力
  factions: T('势力', '天下各方：首领、疆土、财力、兵力与所图。'),
  factionRelations: T('势力关系', '哪两方是敌是友，有什么盟约。'),
  parties: T('党派', '各方内部的派别、领头的人与主张。'),
  classes: T('阶层', '士农工商兵各等人满不满意、想要什么。'),
  externalForces: T('域外势力', '边外诸国的来历、态度与所图。'),
  diplomacyConfig: T('邦交', '与别国可以订哪几种约。'),
  // 官制
  government: T('朝廷制度', '官制的来历，选官、升迁的成例，推演照它行事。'),
  officeTree: T('官职', '各衙门、各职位，以及在任的人。'),
  officeConfig: T('养官之费', '官俸从哪个变量里扣，不够时会怎样。'),
  authorityConfig: T('权威', '开局的皇权、皇威与民心，有没有权臣。'),
  authorityConfigDeep: T('权威细则', '早先留下的一栏，眼下游戏不读。'),
  corruption: T('吏治', '各处贪到了几分，有谁盘踞，靠什么监察。'),
  neitang: T('内帑', '君主私库：开局存多少，每月进出多少。'),
  neitang_advanced: T('内帑细则', '早先留下的一栏，眼下游戏不读。'),
  chaoyi: T('朝会', '常朝在哪里开，仪节如何，可以议哪些事。'),
  tinyi: T('廷议', '遇大事召集谁来议，至多几人，有什么禁忌。'),
  haremConfig: T('后宫', '位分、立储之法与外戚的规矩。'),
  palaceSystem: T('宫室', '都城的宫殿与各殿的居者。'),
  keju: T('科举', '几年一科，考什么，取多少人。'),
  postSystem: T('驿传', '驿站与干线，以及各职位由谁举荐、怎么继任。'),
  titleSystem: T('爵位', '有哪几等爵，待遇如何，眼下谁受了封。'),
  vassalSystem: T('藩属', '有哪几种藩属，眼下谁臣属于谁。'),
  officialVassalMapping: T('官职与藩属', '哪种官职对应哪种藩属关系。'),
  variables: T('变量', '本剧本自定的几把尺子，推演随局势升降。'),
  // 舆图
  adminHierarchy: T('行政区划', '各方的州县：户口、钱粮、主官与归属。'),
  map: T('舆图', '地块的形状、归属与邻接。'),
  mapData: T('舆图（旧）', '与「舆图」是一回事，旧剧本用这个名字。'),
  mapRuntimeContract: T('舆图对接', '程序用的对照，不必改。'),
  cities: T('城市', '城池归谁、规模如何。'),
  adminConfig: T('区划设置', '区划怎么分级、怎么管。'),
  buildingSystem: T('营造', '可以兴修哪些建筑，花费多少，有什么好处。'),
  civicTree: T('民政', '可以推行的民政举措。'),
  techTree: T('科技', '可以研习的技术。'),
  // 钱粮
  economyConfig: T('经济', '钱的单位、税率与行情的起步数。'),
  populationConfig: T('户口', '开局在册多少户、多少口，隐漏多少。'),
  fiscalConfig: T('财政', '税目、起运存留、经常支出与币制。'),
  guoku: T('国库', '朝廷公库：开局存多少，每月进出多少。'),
  guoku_advanced: T('国库细则', '早先留下的一栏；国库的数请写在「国库」里。'),
  environmentConfig: T('环境', '气候、灾害与土地能养多少人。'),
  culturalConfig: T('文苑', '一代的文风、戏曲与在世名家。'),
  culturalWorks: T('文化作品', '开局已有的诗文书画。'),
  renliPilot: T('人力底数', '先行试算的几处地方：地力、水利与雇工。'),
  worldSettings: T('世情', '文化、信仰、物产、技艺这些时代底色，推演照它行文。'),
  worldview: T('世界观', '眼下游戏不读，留作参考。'),
  eraState: T('时局', '统一、安定、繁荣几项刻度的起步数。'),
  // 兵事
  military: T('军队', '各支军伍、军制、城防与军械。'),
  militaryConfig: T('军务', '兵种，以及欠饷、哗变、城防这几项成数。'),
  battleConfig: T('战斗', '胜负的分界，季节与城防的加成。'),
  warConfig: T('出兵名义', '以什么名义开战，各损多少名分。'),
  // 纪事
  events: T('事件', '到了时候或够了条件就发生的事。'),
  rigidHistoryEvents: T('必发史事', '到了日子一定发生的史事，以及可走的几条路。'),
  rigidTriggers: T('史事触发', '到了回合一定出现的天象异变之类。'),
  timeline: T('年表', '开局以前的大事，推演据此知道来历。'),
  goals: T('目标', '玩家要办成的事，每回合都对照条件看成没成。'),
  winCond: T('胜利条件', '写给人看的一段话；真正判输赢看「目标」。'),
  loseCond: T('失败条件', '写给人看的一段话；真正判输赢看「目标」。'),
  chronicleConfig: T('编年笔法', '史册照什么体例写，逐年修不修。'),
  eventConstraints: T('事件约束', '推演可以生出哪几类事件；不在其列的只作叙事，不动数目。'),
  histAnchors: T('史载结局', '要紧人物史上死在何时，推演据此知道本局已经改道。'),
  // 法度
  rules: T('规则', '制度、战斗、经济、邦交几套规矩，推演照此裁断。'),
  globalRules: T('通则', '推演每回合都要守的几条。'),
  mechanics: T('机制说明', '眼下游戏不读，留作参考。'),
  mechanicsConfig: T('机制', '本剧本特有的机制、政令经手的次序与党争底数。'),
  customPresets: T('预设', '徭役、军制之类成套的预设。'),
  customPrompt: T('另加的指令', '眼下推演不读这一栏；要紧的话请写进「通则」。'),
  modelRequirements: T('模型要求', '所用的模型不够格时，开局会提醒玩家。'),
  engineConstants: T('制度常数', '官品、军制、战法这些本朝的底数。'),
  edictConfig: T('政令体例', '诏敕的写法与范例。眼下游戏不读，留作参考。'),
  imperialEdicts: T('开局政令', '开局时已经颁下、还在施行的。'),
  influenceGroups: T('势力集团', '后宫、宦官、外戚之类集团的起步影响力。'),
  offendGroups: T('触怒门槛（旧）', '如今得罪谁到几分会出事，写在各党派、阶层自己的条目里。'),
  aiAutoEnrich: T('自动补写', '标「否」，开局就不让推演补写缺漏的人物与势力。'),
  decisionConfig: T('决策项', '玩家可以随时作的几样决断。'),
  // 杂项
  officeRegistryByFaction: T('各方官署', '各方势力自己的衙门与官职。'),
  scenarioCompatibility: T('兼容声明', '程序用的，写明须有哪几样功能。'),
  metadata: T('版本信息', '程序与作者自记的版本。'),
  currentIssues: T('开局议题', '开局就摆在案头、等玩家拿主意的事。'),
  memorials: T('开局章奏', '开局就在案头、等主角批答的文书。'),
  openingRumors: T('开局风闻', '开局听到的传闻，真假不一。'),
  openingAudiences: T('开局召对', '开局就来求见的人，与他们的来意。'),
  characterEconomyConfig: T('人物家产', '宅第、田产这些家产的清单。'),
  publicTreasuryConfig: T('公库', '中央与地方各库的账户，谁家的钱存在哪一库。'),
  minxin: T('民心', '作者写下的开局民心；开局数以「权威」里的为准。'),
  huangquan: T('皇权', '作者写下的开局皇权；开局数以「权威」里的为准。'),
  huangwei: T('皇威', '作者写下的开局皇威；开局数以「权威」里的为准。'),
  tianjiEnabled: T('天机录', '标「是」，开局照必发史事给主角一本预知后事的册子。'),
  junqingBriefEnabled: T('军情简报', '标「是」，开局照各方关系算一份军情，放进案头。'),
  xinjunObserveEnabled: T('新君观政', '标「是」，即位之初官场观望，政令初行有阻。'),
  xinjunObserveTurns: T('观政几回合', '观政这段时期有多长。')
});
