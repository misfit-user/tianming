// 剧本工坊 · 取值的中文名：卷里写英文代号的几处，落笔处照这里给下拉，名录、折子、小签照这里称呼。
// 键是「位置」，由细到粗地查（写法见 model/words.js placesOf）。
//  · CHOICES：成套的几种，给下拉（成串的给作候选）。运行时认得哪几种的注了出处；其余只列官方卷里用过的，照字面称；
//  · CODE_NAMES：只有一种写法，或多半写中文、偶有代号的，只给代号配中文名，落笔处仍是文本框。
// 不在表里的值照原样留着，不改写、不隐去。

// ---------- 几处共用的 ----------
const FUND = [['central', '中央'], ['local', '地方'], ['internal', '内帑']];                      // tm-public-treasury.js payrollItems；同 help.js 俸从何出
const KIND = [['money', '钱'], ['grain', '粮'], ['cloth', '布帛']];
const GRADE = [['high', '高'], ['medium', '中'], ['low', '低']];
// 岁出科目（tm-fiscal-statements.js OUT、INNER_OUT）
const EXPENSE = [['fenglu', '俸禄'], ['junxiang', '军饷'], ['zhenzi', '赈济'], ['gongcheng', '工程'], ['jisi', '祭祀'], ['shangci', '赏赐'],
  ['neiting', '内廷转运'], ['gongting', '宫廷'], ['dadian', '大典'], ['houGongLingQin', '后宫陵寝'], ['guokuRescue', '接济帑廪'], ['qingchang', '清偿旧欠'], ['qita', '其他']];
// 岁入科目：前十一种照回合推演的叫法（tm-endturn-ai.js 国库岁入分类）；后面几种是官方卷自写的税目
const INCOME = [['tianfu', '田赋'], ['dingshui', '丁税'], ['caoliang', '漕粮'], ['yanlizhuan', '盐铁茶'], ['shipaiShui', '市舶'], ['quanShui', '榷税'],
  ['mining', '矿冶'], ['fishingTax', '渔课'], ['juanNa', '捐纳'], ['qita', '其他'], ['yanke', '盐课'],
  ['tianfu_money', '田赋（折钱）'], ['ding', '丁税（丁）'], ['shangShui', '商税'], ['chake', '茶课'], ['jiuke', '酒课'], ['shibo', '市舶（舶课）'], ['kuangye', '坑冶'],
  ['jingzongzhi', '经总制钱'], ['yuezhuang', '月桩钱'], ['mianyi', '免役钱'], ['hemai', '和买']];
// 税按什么收（tm-fiscal-engine.js taxBase）；各处区划经济基础里的数也可直接写作税基，名目同区划词典（labels.js ADMIN_DIVISION）
const TAX_BASE = [['arableLand', '田亩'], ['mouths', '人口'], ['ding', '丁口'], ['households', '户数'], ['commerceVolume', '商贸额'], ['consumption', '消费（按口）'],
  ['prosperity', '繁荣度'], ['mining', '矿产'], ['imperial', '皇庄与官产'], ['taxableMouths', '应税口数'], ['taxableHouseholds', '应税户数'], ['registeredDing', '册载丁'],
  ['saltProduction', '盐课'], ['mineralProduction', '矿课'], ['maritimeTradeVolume', '海贸额'], ['fishingProduction', '渔课'], ['horseProduction', '马政'], ['saltOutput', '盐产'],
  ['seaSaltFiscalAssessment', '海盐课额'], ['poolSaltFiscalAssessment', '池盐课额'], ['wellSaltFiscalAssessment', '井盐课额'], ['retainedSaltFiscalAssessment', '留镇盐课额'],
  ['teaTaxableSales', '茶应税销量'], ['wineFiscalAssessment', '酒课额'], ['ordinaryTradeFiscalAssessment', '商货课额'], ['maritimeFiscalAssessment', '舶货课额'], ['miningFiscalAssessment', '坑冶课额']];
// 产业怎么握着（character-economy 的 tenure）
const TENURE = [['residence', '居所'], ['family', '家族共有'], ['owned', '自有']];
// 门第（ui/adapter/realm.js FAMILY_TIER；末两个是官方卷另写的）
const FAMILY_TIER = [['imperial', '宗室帝胄'], ['royal', '宗室'], ['imperial_relative', '宗亲'], ['imperial_consort', '后妃外戚'], ['noble', '世家'], ['great_clan', '巨族'],
  ['lesser_clan', '小族'], ['gentry', '士绅'], ['scholar_official', '士大夫'], ['civil', '文官'], ['military', '将门'], ['common', '平民'], ['eunuch', '宦官'],
  ['local_elite', '地方望族'], ['regional_lord', '地方领主'], ['princely', '藩王'], ['tusi', '土司'], ['tusi_remnant', '土司残部'], ['tribal', '部族'],
  ['steppe_noble', '草原贵族'], ['steppe_royal', '草原汗室'], ['yangban', '两班'], ['samurai_elite', '武士门第'], ['daimyo', '大名'], ['shogunal', '幕府'],
  ['colonial_elite', '殖民权贵'], ['company_officer', '商团军官'], ['religious_order', '教团'], ['consort', '后妃家'], ['rebel', '起事之家']];
// 军心归谁（tm-military.js _normalizeAttribution 认这六种）
const ATTRIBUTION = [['state', '国家'], ['throne', '君主'], ['commander', '统兵将领'], ['leader', '本军首领'], ['local', '地方'], ['banner', '旗主']];
const RECRUIT = [['paid', '募兵'], ['registered', '籍兵'], ['rotation', '番上'], ['levy', '征发'], ['retainer', '亲随'], ['volunteer', '义勇'], ['central_command', '中央直辖'], ['hereditary_frontier', '世袭戍边']];
const ARMY_PAY = [['central', '中央发饷'], ['local', '地方供给'], ['communal', '部众共养'], ['private', '私养'], ['mixed', '兼取'], ['self_supplied', '自给']];
const PEACE_ROLE = [['garrison', '驻防'], ['escort', '护送'], ['campaign', '出征'], ['guard', '宿卫'], ['imperial_guard', '禁卫'], ['frontier', '守边'], ['pastoral', '游牧'],
  ['reserve', '后备'], ['guerrilla', '游击'], ['local_defense', '守土']];
// 朝代阶段（ui/adapter/guoshi.js PHASE）
const DYNASTY_PHASE = [['founding', '草创'], ['rising', '兴起'], ['peak', '盛世'], ['stable', '守成'], ['decline', '衰世'], ['declining', '渐衰'], ['renewal-fragile', '中兴初起'], ['collapse', '末路']];
// 腐败、权威的走向（tm-corruption-engine.js、tm-authority-engines.js）
const TREND = [['rising', '上升'], ['stable', '平稳'], ['falling', '下降']];
// 吏治六处（tm-corruption-engine.js 部门名）
const DEPT = [['central', '中央'], ['provincial', '地方'], ['military', '军队'], ['fiscal', '税司'], ['judicial', '司法'], ['imperial', '内廷']];
const BASIS = [['actual', '实情'], ['registered', '在册']];
// 经手公库（tm-char-economy-ui.js；同 help.js officeBinding）
const BINDING = [['none', '不经手'], ['custodian', '收掌'], ['disburser', '承办支给'], ['oversight', '监临核议']];
const PROMINENCE = [['rising', '方兴'], ['rising(rapid)', '方兴（急）'], ['stable', '安稳'], ['declining', '渐衰'], ['supplement', '补充条目']];   // realm.js PROMINENCE
const MILITARY_SYSTEM = { loyaltyAttribution: ATTRIBUTION, recruitmentType: RECRUIT, salaryType: ARMY_PAY, peacetimeRole: PEACE_ROLE };
const at = (place, table) => Object.fromEntries(Object.entries(table).map(([k, v]) => [place + '.' + k, v]));

// 卷里另有的写法：下拉不列（运行时不认，或与下拉里某一种同义），名字照这里称
const REGION_ALSO = { frontier_defense: '边防之地', occupied_frontier: '沦陷边地', nomadic_confederation: '游牧部盟', tribal_frontier: '部族边地', oasis_beglik: '绿洲伯克',
  nomadic_khanate: '游牧汗国', foreign_shogunate: '幕府辖地', disaster_zone: '灾区', province: '省道', banner_homeland: '八旗故地', banner_core: '八旗根本',
  company_colony: '公司属地', colonial_governorate: '殖民总督辖地', leased_port: '租借口岸', foreign_khanate: '外邦汗国', foreign_kingdom_split: '分裂之国', frontier_trade_zone: '边贸之地', maritime: '海上地盘' };
const HINT_ALSO = { local: '地方', province: '地方', dept: '部司', central: '部司', regional: '地方，只是推演认不得这种写法' };   // _officeApplyBindingHint 不认 regional
export const ALSO = Object.freeze({
  'characters/familyTier': { commoner: '平民' }, 'positions.bindingHint': HINT_ALSO, 'positions.authority': { administration: '理政' },
  'divisions.regionType': REGION_ALSO, 'children.regionType': REGION_ALSO, 'prefectures.regionType': REGION_ALSO, 'data.regionType': REGION_ALSO,
  'events/type': { military: '军事' }, 'events/category': { rebellion: '民变' }
});
// 区划的级别，与方志称这一处的叫法（phase8-formal-map.js cleanDisplayValue；regionLevel 的 TYPE_CN，其中 province 是没写类型时拿级别垫的，归级别）
const DIV_LEVEL = [['province', '省道'], ['prefecture', '府州'], ['county', '县邑']];
const REGION = [['normal', '直辖政区'], ['jimi', '羁縻之地'], ['tusi', '土司辖地'], ['fanbang', '藩属之邦'], ['fanguo', '藩国'], ['imperial_clan', '宗藩封地'], ['military', '军镇'], ['capital', '京畿']];

export const CHOICES = Object.freeze({
  // ---- 卷首 ----
  'top/dynastyPhaseHint': DYNASTY_PHASE,
  'coreContradictions.dimension': [['political', '政治'], ['economic', '经济'], ['social', '社会'], ['military', '军事']],
  'coreContradictions.severity': [['critical', '危急'], ['major', '重大'], ['minor', '次要']],
  // 三种玩法（tm-electron.js、tm-ceming.js 的叫法）
  'gameSettings/gameMode': [['yanyi', '演义模式'], ['light_hist', '轻度史实'], ['strict_hist', '严格史实']],
  // 书信（tm-hongyan-office.js LETTER_TYPES、LETTER_CIPHERS；急递三等同处）
  'openingLetters/letterType': [['personal', '私函'], ['report', '奏报'], ['plea', '陈情'], ['warning', '急报'], ['intelligence', '密信'], ['secret', '密函'], ['thanks', '谢恩'],
    ['recommend', '荐表'], ['impeach', '密告'], ['condolence', '吊唁'], ['gift', '附礼'], ['greeting', '问安函'], ['diplomatic', '国书'], ['diplomatic_dispatch', '外交文书'],
    ['secret_decree', '密旨'], ['military_order', '征调令'], ['proclamation', '檄文'], ['formal_edict', '正式政令']],
  'openingLetters/urgency': [['normal', '驿递'], ['urgent', '加急'], ['extreme', '八百里加急']],
  'openingLetters/cipher': [['none', '不加密'], ['yinfu', '阴符'], ['yinshu', '阴书'], ['wax_ball', '蜡丸'], ['silk_sewn', '帛书缝衣']],
  'openingLetters/status': [['delivered', '已送达'], ['traveling', '在途']],
  'openingLetters/tone': [['normal', '平常'], ['urgent', '急切'], ['secretive', '隐秘'], ['concerned', '忧虑'], ['sorrowful', '哀伤']],
  'memorials/status': [['pending', '待批'], ['pending_review', '留中']],                          // tm-memorials.js
  'memorials/urgency': [['high', '急'], ['medium', '中'], ['normal', '寻常']],
  'memorials/priority': [['urgent', '加急'], ['normal', '寻常']],                                  // tm-endturn-apply.js 书信转奏
  'memorials/reliability': [['high', '可信'], ['medium', '存疑'], ['low', '可疑']],
  'memorials/bias': [['none', '无所偏'], ['factional', '带党见']],
  'openingRumors/credibility': [['high', '可信'], ['medium', '参考'], ['low', '风闻'], ['biased', '有偏']],  // guoshi.js CRED
  'currentIssues/severity': [['high', '重'], ['medium', '中'], ['warn', '留意']],
  'currentIssues/status': [['pending', '待议'], ['resolved', '已决']],

  // ---- 人物 ----
  'characters/familyTier': FAMILY_TIER,
  'families/tier': FAMILY_TIER,
  'families/prominence': PROMINENCE,
  'personalGoals.type': [['power', '权势'], ['wealth', '财富'], ['knowledge', '学问'], ['protect', '守护'], ['revenge', '复仇'], ['war', '征战'], ['rescue', '营救'], ['custom', '自定']],
  'characters/confidence.*': [['H', '高'], ['M', '中'], ['L', '低']],
  'characters/tenure': TENURE,
  'characterEconomyConfig/tenure': TENURE,
  'characterEconomyConfig/assets.kind': [['family-estate', '家产'], ['temple-support', '寺观供养']],
  'characters/expenseStreams.kind': [['household', '家用'], ['medicine', '医药']],
  'characters/incomeStreams.kind': [['service', '差事'], ['trade', '商利'], ['rent', '田租']],
  'characters/supportArrangements.ownerType': [['royalInstitution', '宫廷'], ['household', '家户'], ['temple', '寺观']],
  'characters/socialClass': [['civilOfficial', '文官'], ['militaryOfficial', '武官'], ['imperial', '宗室'], ['noble', '勋贵'], ['landlord', '地主'], ['clergy', '僧道'], ['commoner', '平民']],
  // 器物（ui/adapter/gongwei.js）
  'items/type': [['seal', '宝玺'], ['weapon', '兵器'], ['token', '符节信物'], ['armor', '甲胄'], ['document', '典籍文书'], ['treasure', '珍宝'], ['special', '奇物']],
  'traitDefinitions/category': [['personality', '性情'], ['political', '政治'], ['military', '军事'], ['scholar', '学术'], ['career', '履历'], ['social', '交游'], ['background', '出身']],   // tm-data-model.js 与官方卷

  // ---- 势力 ----
  'factionRelations/type': [['neutral', '中立'], ['friendly', '亲善'], ['alliance', '同盟'], ['ally', '盟友'], ['allied_partner', '协同之盟'], ['suspicious_ally', '互疑之盟'],
    ['needed_ally', '须倚之盟'], ['wanted_ally', '欲结之盟'], ['distant_ally', '遥盟'], ['local_ally', '地方盟友'], ['distant_brother', '兄弟之邦'], ['suzerain', '宗主'],
    ['vassal', '藩属'], ['tributary', '朝贡'], ['wary', '戒备'], ['rival', '对手'], ['hostile', '敌对'], ['enemy', '敌国'], ['enemy_total', '死敌'], ['war', '交战'],
    ['predator', '觊觎'], ['secondary_threat', '次要之患'], ['suppress_target', '欲剿之敌'], ['annoyance', '滋扰'], ['conquered', '已被征服']],
  'factions/side': [['self', '本方'], ['allied', '同盟'], ['semi-allied', '半盟'], ['weak-allied', '弱盟'], ['neutral', '中立'], ['hostile', '敌对'], ['enemy', '敌国']],
  // 承袭：前五种照舆图案卷（phase8-formal-map-dossier.js），其余是官方卷另写的
  'succession.rule': [['primogeniture', '嫡长承袭'], ['seniorityBrother', '兄终弟及'], ['election', '推举'], ['tanistry', '幼子守灶'], ['merit', '择贤'], ['abdication', '禅让'],
    ['hereditary', '世袭'], ['clan_council', '宗族会推'], ['electiveClan', '族中推举'], ['borjigin_clan_council', '黄金家族会推'], ['customary', '依旧俗'], ['strongest', '强者为尊']],
  'revoltState.phase': [['calm', '安稳'], ['uneasy', '不安'], ['brewing', '酝酿'], ['uprising', '起事']],   // ui/adapter/social.js UNREST_PHASE

  // ---- 官制 ----
  // 朝会：议题八类照出题的说法（tm-chaoyi.js、tm-chaoyi-changchao.js）；班次照列班（tm-chaoyi-changchao-adapter.js：文东武西，科道另立）
  'chaoyi/enabledTypes': [['routine', '日常'], ['request', '请旨'], ['warning', '预警'], ['emergency', '紧急'], ['personnel', '人事'], ['confrontation', '弹劾对质'], ['joint_petition', '联名'], ['personal_plea', '个人请旨']],
  'chaoyi/openingRites': [['mingbian', '鸣鞭'], ['shanhu', '山呼'], ['imperialEnter', '圣驾升座'], ['baiwu', '拜舞'], ['kouhou', '叩候']],
  'factionMap.*.tone': [['support', '附和'], ['oppose', '反对'], ['mediate', '调停'], ['neutral', '中立']],
  'factionMap.*.allyClass': [['civil', '文臣'], ['east', '文班'], ['wu', '武班'], ['kdao', '科道'], ['eunuch', '内侍'], ['consort', '外戚'], ['zongshi', '宗室']],
  'huangquan/phase': [['strong', '强'], ['moderate', '中'], ['weak', '弱']],                       // tm-authority-engines.js HUANGQUAN_PHASE
  'huangwei/phase': [['tyrant', '暴君'], ['majesty', '威严'], ['normal', '常望'], ['decline', '衰微'], ['lost', '失威'], ['low', '低落']],   // guoshi.js HW_PHASE
  'minxin/phase': [['adoring', '颂圣'], ['peaceful', '安居'], ['uneasy', '忍耐'], ['angry', '窃盗'], ['revolt', '揭竿'], ['turmoil', '动荡']],   // guoshi.js MX_PHASE
  'corruption/trend': TREND,
  'corruption/dept': DEPT,
  'corruption/institutions.coverage': DEPT,
  'corruption/accounting.displayBasis': BASIS,
  'treasuryBinding.role': BINDING,
  // 职位。权限照权力图的叫法（tm-office-powermap.js AUTH_LABEL）；承继是旧工坊官制表单的几种；
  // 职类：推演只分地方、部司两类起作用（tm-office-runtime.js _officeApplyBindingHint），军旅、内廷照记
  'positions.authority': [['decision', '决策'], ['execution', '执行'], ['advisory', '咨询'], ['supervision', '纠察']],
  'positions.succession': [['appointment', '任命'], ['hereditary', '世袭'], ['examination', '科举'], ['military', '军功'], ['recommendation', '举荐']],
  'positions.bindingHint': [['region', '地方'], ['ministry', '部司'], ['military', '军旅'], ['imperial', '内廷']],
  'positions.occupancyStatus': [['occupied', '有人在任'], ['unrecorded', '在岗而姓名未详'], ['vacant', '空缺']],
  'positions.salaryKind': KIND, 'positions.fiscalFunding': FUND, 'privateIncome.illicitRisk': [['low', '低'], ['medium', '中'], ['high', '高']],
  // 区划
  'divisions.level': DIV_LEVEL, 'children.level': DIV_LEVEL, 'prefectures.level': DIV_LEVEL,
  'divisions.regionType': REGION, 'children.regionType': REGION, 'prefectures.regionType': REGION,
  // 后宫与宫室（tm-patches-start.js、tm-sidebar-ui.js、ui/adapter/gongwei.js）
  'haremConfig/residenceLevel': [['main', '主殿'], ['side', '偏殿'], ['attached', '附殿'], ['shared', '同住']],
  'palaceSystem/palaces.type': [['main_hall', '外朝主殿'], ['administration', '理政殿阁'], ['library', '文翰典藏'], ['ceremonial', '礼制建筑'], ['imperial_residence', '帝后寝宫'],
    ['residence', '寝宫'], ['consort_residence', '后妃居所'], ['concubine', '嫔妃居所'], ['dowager', '太后太妃宫'], ['crown_prince', '太子宫'], ['office', '内廷办公'], ['official', '官署'],
    ['religious', '祠祀之所'], ['offering', '祭祀宗庙'], ['garden', '园林行宫'], ['temporary', '行在'], ['lost', '旧都']],
  'palaceSystem/palaces.status': [['intact', '完好'], ['damaged', '损坏'], ['ruined', '荒废'], ['underconstruction', '在建']],
  'palaceSystem/subHalls.role': [['main', '主殿'], ['side', '偏殿'], ['attached', '附殿']],
  // 科举：考级四项照 tm-keju-tier.js 的格式说明；学舍的几个阶段照 tm-keju-school-network.js（「在办」是官方卷另写的）
  'keju/tiers.level': [['county', '县一级'], ['prefecture', '府一级'], ['province_pre', '省试之前'], ['province', '省一级'], ['national', '全国'], ['imperial', '殿试一级']],
  'keju/tiers.examinerLevel': [['county', '县官'], ['provincial', '省级主考'], ['national', '全国主考'], ['emperor', '君主亲策']],
  'keju/tiers.contentType': [['classics', '经义'], ['policy', '策论'], ['eight_legged', '八股'], ['poetry', '诗赋']],
  'keju/tiers.tierKind': [['selection', '选拔'], ['filter', '筛减'], ['imperial', '殿廷']],
  'keju/academies.lifecycle': [['founding', '草创'], ['flourishing', '兴盛'], ['official', '官立'], ['banned', '遭禁'], ['restored', '复起'], ['abolished', '废止'], ['active', '在办']],

  // ---- 舆图 ----
  // 营造（phase8-formal-map-dossier.js 的分类名）
  'buildingTypes.category': [['military', '军事'], ['economic', '经济'], ['cultural', '文教'], ['administrative', '政务'], ['religious', '祠祀'], ['infrastructure', '工程'], ['social', '民生'], ['other', '其他']],

  // ---- 钱粮 ----
  'fiscalConfig/base': TAX_BASE, 'factions/taxList.base': TAX_BASE, 'factions/customTaxes.base': TAX_BASE,
  'fiscalConfig/baseFallback': [['mouths', '人口'], ['prosperity', '繁荣度']], 'factions/taxList.baseFallback': [['mouths', '人口'], ['prosperity', '繁荣度']],
  'fiscalConfig/sourceTag': INCOME, 'taxList.sourceTag': INCOME, 'customTaxes.sourceTag': INCOME, 'taxes.sourceTag': INCOME,
  'recurringExpenses.sourceTag': EXPENSE, 'administrativeStaff.sourceTag': EXPENSE, 'initialTroops.sourceTag': EXPENSE, 'armies.sourceTag': EXPENSE,
  storeAs: KIND, salaryKind: KIND, funding: FUND, fiscalFunding: FUND,
  // 自定税目怎么收：前三种照岁入核算（tm-fiscal-engine.js customTaxes），后两种旧国库页认（tm-guoku-engine.js）
  'customTaxes.formulaType': [['perMu', '按亩'], ['perDing', '按丁'], ['flat', '定额'], ['perCapita', '按口'], ['percent', '按比例']],
  'productionTax.basis': [['fiscal-receipt', '按课入算'], ['taxable-value', '按课税值算'], ['gross-receipt', '按毛收入算']],
  // 起运存留（tm-central-local-engine.js 预设的两种分法）
  'centralLocalRules.mode': [['qiyun_cunliu', '起运与存留'], ['tang_three', '上供、送使、留州三分']],
  'centralLocalRules.preset': [['qin_junxian', '秦郡县直辖'], ['han_tuien', '汉武推恩令后'], ['tang_zu_yong_diao', '唐前期租庸调'], ['tang_liushi', '唐后期三分法'],
    ['song_zhuanyun', '宋转运制'], ['ming_qiyun_cunliu', '明起运存留'], ['qing_dingliu', '清存留定额']],
  // 本位（editor-fiscal.js 币制；末一种是官方卷另写的）
  'currencyRules.initialStandard': [['copper', '纯铜本位'], ['silver', '纯银本位'], ['copper_paper', '铜纸并行'], ['silver_copper_paper', '银铜纸三元'], ['copper_cloth', '铜布并行']],
  'mintAgencies.coinType': [['copper', '铜'], ['silver', '银'], ['gold', '金'], ['iron', '铁'], ['shell', '贝'], ['paper', '纸']],
  'mintAgencies.type': [['central', '中央'], ['regional', '地方']],
  'economyConfig/economicCycle': [['prosperity', '繁荣'], ['stable', '稳定'], ['declining', '下行'], ['recession', '衰退'], ['depression', '萧条']],   // tm-player-core.js
  // 户类（tm-huji-engine.js CATEGORY_TEMPLATES；末三种是官方卷另写的）
  'populationConfig/categoryEnabled': [['bianhu', '编户'], ['junhu', '军户'], ['jianghu', '匠户'], ['ruhu', '儒户'], ['sengdao', '僧道户'], ['yuehu', '乐户'], ['danhu', '疍户'],
    ['nubi', '奴婢'], ['huangzhuang', '皇庄'], ['touxia', '投下'], ['jihu', '畿户'], ['shihu', '世匠户'], ['daohu', '灶户']],
  'populationConfig/gradeSystem': [['tang_9', '唐九等'], ['song_5', '宋五等'], ['ming_10', '明十等'], ['none', '不分等']],                       // editor-fiscal.js
  'populationConfig/accounting.displayBasis': BASIS,
  'publicTreasuryConfig/accounts.kind': [['physical', '实库'], ['pool', '合账']],
  'publicTreasuryConfig/accounts.scope': [['central', '中央'], ['regional', '地方'], ['palace', '宫廷']],
  'publicTreasuryConfig/source.kind': [['region', '一处区划'], ['faction', '一方势力'], ['department', '一处官署'], ['guoku', '国库'], ['neitang', '内库']],
  'publicTreasuryConfig/openingTransfer.from': [['guoku', '国库'], ['neitang', '内库']],
  'eraState/dynastyPhase': DYNASTY_PHASE,

  // ---- 兵事 ----
  ...at('militarySystem', MILITARY_SYSTEM), ...at('militarySystems', MILITARY_SYSTEM),
  'initialTroops.loyaltyAttribution': ATTRIBUTION, 'armies.loyaltyAttribution': ATTRIBUTION,
  // 军伍眼下在做什么（phase8-formal-rightrail.js rightArmyActivityText）
  'initialTroops.state': [['garrison', '驻防'], ['training', '操练'], ['patrol', '巡防'], ['marching', '行军'], ['sieging', '围城'], ['fighting', '交战'], ['routed', '溃散'], ['disbanded', '裁撤']],

  // ---- 纪事 ----
  'goals/type': [['win', '取胜'], ['lose', '落败'], ['milestone', '里程碑']],
  // 目标的条件（tm-endturn-helpers.js _evalGoalCondition 认这几种）
  'goals/conditions.type': [['variable_gte', '某变量不低于'], ['variable_lte', '某变量不高于'], ['turn_reached', '到第几回合'], ['turn_before', '在第几回合以前'], ['turn_between', '在两个回合之间'],
    ['character_alive', '某人在世'], ['character_dead', '某人已故'], ['faction_destroyed', '某势力覆灭'], ['era_state', '时局某项到数'], ['contradiction_resolved', '某矛盾已解'],
    ['survive', '撑过若干回合'], ['custom', '自写条件式']],
  'eventConstraints/types': [['turn_choice', '回合抉择'], ['turn_event_critical', '紧要大事'], ['recurrent', '反复发生'], ['latent_hook', '潜伏伏笔']],
  // 笔法（tm-prompt-composer.js buildChronicleStyle）
  'chronicleConfig/style': [['biannian', '编年体'], ['shilu', '实录体'], ['jizhuan', '纪传体'], ['jishi', '纪事本末体'], ['biji', '笔记体'], ['custom', '自定']],

  // ---- 法度 ----
  'modelRequirements/recommendedTier': GRADE,
  // 每回合多长（tm-sim-time.js）
  'time/perTurn': [['1d', '一日'], ['1w', '一周'], ['1m', '一月'], ['1s', '一季'], ['1y', '一年'], ['custom', '自定天数']],
  'time/calendar': [['lunar', '农历'], ['solar', '公历']]                                            // tm-ai-infra.js：不是农历的都当公历
});

// ---------- 分数的上下限 ----------
// 位置 → [下限, 上限]：落笔处据此给一道尺。人物的五常与才具照内核规格（help.js），不在这里。
// 前几行运行时自会夹在这个数里：党派与阶层 tm-social-formation.js、兵马 tm-military.js 与 tm-ai-change-army.js、区划 tm-fiscal-engine.js 等、
// 势力的经济与邦交 tm-endturn-apply.js、权威 tm-authority-engines.js、吏治 tm-corruption-engine.js；其余照三份官方卷里写的都在这个数内
const span = (lo, hi, places) => Object.fromEntries(places.trim().split(/\s+/).map((p) => [p, Object.freeze([lo, hi])]));
export const RANGE_AT = Object.freeze({
  ...span(0, 100, `parties/influence parties/cohesion parties/satisfaction classes/influence classes/satisfaction classes/unrestThreshold unrestLevels.*
    initialTroops.morale initialTroops.training initialTroops.loyalty initialTroops.control initialTroops.controlLevel initialTroops.mutinyRisk
    armies.morale armies.training armies.loyalty armies.control armies.controlLevel armies.mutinyRisk
    adminHierarchy/minxin adminHierarchy/minxinLocal adminHierarchy/corruption adminHierarchy/corruptionLocal adminHierarchy/prosperity adminHierarchy/unrest adminHierarchy/taxPressure adminHierarchy/satisfaction
    factions/economy factions/strength factions/courtInfluence factions/popularInfluence factions/prestige factions/cultureLevel factions/loyaltyToSong factions/currentMorale factions/cohesion.*
    authorityConfig/huangquan authorityConfig/huangwei authorityConfig/minxin huangquanSubDims.* huangweiSubDims.* minxinByClass.* huangquan/index huangquan/value huangwei/index huangwei/perceivedIndex huangwei/value
    minxin/trueIndex minxin/perceivedIndex minxin/true corruption/trueIndex corruption/perceivedIndex corruption/true corruption/perceived supervision.level institutions.radius institutions.independence institutions.corruption
    characters/affinity characters/trust characters/respect characters/fear characters/hostility characters/health characters/stress characters/clanPrestige characters/partyInfluence characters/integrity
    relations/affinity relations/trust relations/respect relations/fear relations/hostility relations/strength families/prestige vassalRelations.loyalty entrenchedFactions.strength wuchangOverride.*`),
  ...span(0, 1, `eraState/politicalUnity eraState/centralControl eraState/socialStability eraState/economicProsperity eraState/culturalVibrancy eraState/bureaucracyStrength
    eraState/militaryProfessionalism powerMinister.controlLevel`),
  ...span(-100, 100, 'relations/value factionRelations/value factionRelations/reverseValue factions/playerRelation')
});

export const CODE_NAMES = Object.freeze({
  'playerInfo/factionType': { core: '核心势力' },
  // 区划的承载与自主、灾异（tm-endturn-province.js REGIME_INFO；推演分组 tm-endturn-prompt.js）
  'carryingCapacity.carryingRegime': { abundant: '丰饶', sustainable: '可持续', strained: '紧张', overload: '超载', collapse: '崩塌', balanced: '持平', disrupted: '失序' },
  'autonomy.type': { zhixia: '直辖', fanguo: '藩国', fanzhen: '藩镇', jimi: '羁縻', chaogong: '朝贡', external: '域外' },
  'disasterRecord.type': { drought: '旱', flood: '涝', locust: '蝗', plague: '疫', quake: '震', cold: '寒冻' },
  'demographicAccounting.basis': { registered: '在册', actual: '实情' }, 'demographicAccounting.hiddenCountUnit': { mouths: '口', households: '户' },
  'demographicAccounting.unverifiedBreakdowns': { byAge: '按年龄', byGender: '按男女', byEthnicity: '按族属', byFaith: '按信仰', bySettlement: '按聚落', religiousSites: '寺观' },
  'treasuryBinding.accountRefs': { guoku: '国库', neitang: '内帑' }, 'culturalConfig/dynastyFocus': { ming_wen: '明文', tang_shi: '唐诗', song_ci: '宋词' },
  'characters/behaviorMode': { regional_historical_actor: '地方史实人物', regional_leader: '地方首领', regional_composite_actor: '地方拟合人物', tusi_survival_actor: '土司自保' },
  'characters/courtRole': { eunuch: '内侍' },
  'characters/dataConfidence': { high: '高', medium: '中', low: '低', 'high-corrected': '高（经校订）', 'medium-corrective': '中（经校订）', composite: '拟合', representative: '取其代表' },
  'characters/importance': { regional: '一方要人' },
  'characters/familyStatus': { active: '存续' },
  'familyStatus.门第': Object.fromEntries(FAMILY_TIER),
  'characters/type': { historical: '史实', fictional: '虚构', character: '一般人物', scenario_composite: '剧本拟合' },
  'characters/presenceState': { present: '在场' },
  'characters/rosterRole': { civil: '文臣', mili: '武臣', harem: '宫闱', bu: '布衣' },
  'characters/royalRelation': { emperor_family: '皇室', emperor_consort: '后妃', emperor_spouse: '皇后', former_empress: '前朝皇后', former_consort: '前朝妃嫔', consort_dowager: '太妃',
    emperor_mother: '帝母', emperor_father: '帝父', emperor_brother: '皇兄弟', emperor_brother_spouse: '皇兄弟之妻', emperor_brother_son: '皇侄' },
  'characters/spouseRank': { empress: '皇后', consort_noble: '贵妃', consort: '妃', concubine: '嫔', attendant: '侍御' },
  'characters/wuchangAssessment.kind': { 'historical-inference': '据史推断' },
  'mapLocationBinding.status': { resolved: '已对上', unresolved: '未对上', area: '只到大区', ambiguous: '有歧义', representative: '取代表地点' },
  'mapLocationBinding.precision': { region: '到地块', representative: '到代表地点' },
  'mapLocationBinding.method': { 'exact-name-or-alias': '名称或别名相合', 'current-clause': '据所写现居', 'no-unique-current-location': '没有唯一的现居', 'named-area-not-a-single-camp': '只写了大区',
    'live-itinerant-court': '随行朝而动', 'not-a-current-point': '所写不是现居', 'explicit-area-not-exact-point': '写了大区、未到一处', 'original-deployment-reference': '据原驻防' },
  'characters/relations.type': { tense_loyal: '忠而有隙' },
  'relations/type': { tense_loyal: '忠而有隙' },
  'factions/posture': { all_out_invasion: '全力南侵' },
  // 施政一栏的旧写（ui/adapter/realm.js ENUM_CN）
  'economicPolicy.*': { light_land: '轻赋于田', heavy_from_land: '重赋于田', light_touch: '轻徭薄赋', restricted: '有禁', open: '开放', silver_standard: '银本位', gold_silver: '金银并行', coin_standard: '钱法', barter: '以物易物',
    tribute_conquest: '贡赋掳掠', corvee: '力役', free_wage: '雇工', wage: '雇工', mixed_slavery: '杂用奴隶', encomienda: '委托监护', 'free_wage+mixed_slavery': '雇工与奴隶兼用',
    mixed_european_asian_slave: '欧亚奴隶兼用', 'encomienda+wage': '委托监护与雇工并行' },
  strategicPriorities: { 'hunt-emperor': '追击君主', 'secure-hejian-corridor': '稳住河间走廊', 'capture-kaifeng': '夺取开封', 'break-hebei-loyalists': '击破河北义军', 'pressure-shaanxi': '进逼陕西', 'install-puppet': '扶立傀儡' },
  treatyTypes: { nonaggression: '互不侵犯', joint_action: '共同行动' },
  // 势力风貌（官方卷写给推演看的英文签，照字面称）
  'factions/traits': { 'imperial-court': '朝廷正统', 'refugee-government': '流亡朝廷', 'civil-bureaucracy-heavy': '文官势重', 'faction-divided': '党派分立', 'fiscal-strained': '财用窘迫', 'morale-shaken': '士气动摇',
    'steppe-military-empire': '草原军事强权', 'cavalry-dominant': '以骑为主', 'conquest-driven': '以战养国', 'tribal-confederation': '部族联盟', 'bjile-collective-rule': '勃极烈共治', 'plunder-economy': '掳掠为生',
    'han-khitan-collaborators': '用汉契丹降人', 'morale-high': '士气高昂', 'relentless-pursuit': '穷追不舍', 'no-quarter': '不留余地', 'peak-invasion-window': '正当南侵之时', 'high-aggression-ai': '进取心重',
    'campaign-reserves': '有后备之师', 'two-route-command': '两路分统', 'newly-conquered-hanlands': '新得汉地', 'unassimilated-empire': '新附未化', 'local-militia': '地方义兵', 'mountain-stockades': '山寨自守',
    decentralized: '各自为战', 'anti-jin': '抗金', 'song-loyalist': '忠于宋室', 'self-supplied': '粮饷自给', 'song-frontier-army': '宋之边军', 'veteran-officer-corps': '宿将成群', 'route-based-command': '按路分统',
    'anti-xixia-hardened': '久御西夏', 'not-a-territorial-state': '无疆土之邦', 'song-field-force': '宋之野战军', 'northern-expedition-preparing': '筹备北伐', 'not-yet-independent': '尚未自立', 'ethnic-khitan': '契丹族裔',
    'latent-faction': '潜伏势力', 'anti-jin-defector': '叛金来归', 'song-aligned': '倾向宋室', restoration: '图谋复国', 'roving-bandits': '流动为寇', 'no-territory': '无地盘', negotiable: '可招可抚' },
  'aiConditionalBehaviors.trigger': { song_court_reorganizes_yuying: '宋廷整编御营', hebei_loyalists_link_regions: '河北义军连成一片', kaifeng_or_zongze_resists: '开封或宗泽坚守', supply_or_epidemic_crisis: '粮运不继或疫病大起',
    xixia_refuses_auxiliary_pressure: '西夏不肯出兵相助', song_western_army_disorganized: '宋之西军失序', song_controls_shaanxi_and_reopens_trade: '宋据陕西、重开互市', jin_demands_full_auxiliary_campaign: '金人责其全力出兵',
    jin_withholds_promised_lands: '金人不给所许之地', new_hengshan_regions_unrest: '横山新附之地不宁' },
  'families/status': { active: '存续' },
  'characters/debts.status': { outstanding: '未还' },
  'politicalRules.kind': { treaty_council: '公议决事' },
  'politicalRules.status': { active: '施行中' },
  'tinyi/atmosphereOverride': { grave: '肃穆' },
  'haremConfig/succession': { eldest_legitimate: '立嫡立长' },
  'haremConfig/heirSelectionMethod': { eldest_legitimate: '立嫡立长' },
  'recurringExpenses.destination': { neitang: '内库' },
  taxBasePolicy: { 'retained-assessment': '沿用定额' },
  evidenceStatus: { 'legacy-estimate-unverified': '旧估、未核' },
  'collectionLoss.mode': { heaviest: '只取最重一项' },                                                  // tm-fiscal-engine.js _lossOnceModel
  'royalClanPressure.severity': { crushing: '不堪重负' },
  'initialTroops.type': { infantry: '步军', cavalry: '骑军' },
  'composition.unitTypeId': { infantry: '步军', cavalry: '骑军' },
  'commandChain.mode': { receipt: '军令须经手人回执' },
  'histAnchors/kind': { death: '亡故' },
  'timeline/status': { past: '已往' },
  'rigidTriggers/type': { heavenSign: '天象' },
  'worldSettings/historicalOutcomePolicy': { 'player-driven': '由玩家改写' },                            // tm-prompt-composer.js 只认这一种
  'environmentConfig/globalClimate.trend': { cooling: '转寒' },
  'environmentConfig/yellowRiverRisk.level': { high: '高' },
  'initialEnYuan/type': { en: '恩', yuan: '怨' },
  'postSystem/_reformRisk.severity': { high: '高' },
  'authorityConfig/mode': { emperor: '君主' },
  'powerMinister.mode': { institutional: '制度之内' },
  'authorityConfig/tyrant.risk': { low: '低', moderate: '中', high: '高' },
  'eraState/legitimacySource': { hereditary: '世袭' },
  'eraState/landSystemType': { mixed: '混合' },
  'environmentConfig/climateTimeline': { normal: '常年' },
  'variables/unit': { index: '指数' },
  'variables/kind': { base: '基础', other: '其他', formulas: '公式' },
  'events/importance': { high: '高', medium: '中', low: '低' },
  'populationKeys': { imperial: '皇族宗室', gentry_high: '世家门阀', scholar: '寒门士人', merchant: '商贾', landlord: '地主', peasant_self: '自耕农', peasant_tenant: '佃农', craftsman: '工匠', clergy: '僧道', debased: '贱民' },   // editor-fiscal.js 阶层
  // 引擎常数（官方卷自述的三派制衡）
  'engineConstants/type': { consort: '后宫', eunuch: '宦官', waiqi: '外戚' },
  'engineConstants/relationKeywords': { empress: '皇后', consort: '妃', former_empress: '前朝皇后', emperor_spouse: '君主正配', empress_family: '后家', consort_family: '妃家' },
  'engineConstants/dynastyPhaseHint': { 'renewal-fragile': '中兴初起' },
  'engineConstants/proximityToEmperor': { highest: '最近', high: '近', medium: '中', low: '远' },
  'engineConstants/tier': { core: '核心', auxiliary: '辅' },
  'engineConstants/trigger': { emperor_displaced_or_fragile: '君主失位或势弱' },
  'engineConstants/balanceMode': { three_party: '三派相制' }
});
