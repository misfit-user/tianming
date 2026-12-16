// 著卷普通界面的用词字典。只读；值、编号、路径、校验器、模型输入和导出契约仍使用原始数据。
(function(global) {
  'use strict';
  const TM=global.TM=global.TM||{};
  const own=(o,k)=>o!=null && Object.hasOwn(o,k)?o[k]:undefined;
  const readPairs=s=>Object.fromEntries(s.trim().split(/\s+/).map(row=>row.split(':')));
  const roots=readPairs(`
    id:剧本编号 name:剧本名 dynasty:朝代 era:时代 role:玩家身份 emperor:开局君主 playerInfo:开局身份
    nativeStart:原生开局 authoringWorkbench:制作台资料 gameSettings:时间与设置 worldSettings:世界设定 startYear:顶层年份
    startMonth:顶层月份 opening:开场白 openingText:旧版开场 overview:剧本概述 background:时代背景
    characters:人物 relations:人物关系 families:家族 items:物品 factions:势力 parties:党派 classes:阶层
    factionRelations:势力关系 officeTree:官署 government:政制 officeConfig:官制配置 cities:城邑 adminHierarchy:行政区划
    map:舆图 mapData:舆图数据 guoku:国库 populationConfig:编户 economyConfig:经济 military:军务
    events:事件 rigidHistoryEvents:历史节点 timeline:编年 rules:分项规则 globalRules:全局规则 variables:推演变量
    imperialEdicts:初始诏令 influenceGroups:影响群体 offendGroups:得罪群体 goals:目标
    openingLetters:开场信 traitDefinitions:特质 histAnchors:史实锚点 refFiles:参考文件 culturalWorks:文化作品
    currentIssues:当前政务 memorials:奏疏 techTree:科技树 civicTree:民政树 mapSettings:舆图设置
    palaceSystem:宫殿 keju:科举 fiscalConfig:财政设定 eraNames:年号表 calendar:历法
  `);
  const labels=readPairs(`
    name:名称 id:编号 sid:内部编号 stableId:稳定编号 key:识别标记 title:称谓 desc:说明 description:记述
    character:人物 office:官署 party:党派 faction:所属势力 city:城邑 item:物品 family:家族 army:军队
    officePosition:官职 event:事件 relation:关系 region:地区 province:省 position:官职
    displayName:显示名称 founder:始祖 player:本朝 currentHead:家主 heir:继承人 source:来源
    positions:官职 subs:下级官署 divisions:辖区 children:下辖地区 officeId:官职编号 departmentId:官署编号
    initialTroops:初始军队 armyId:军队编号 targetArmyId:目标军队编号 cityId:城邑编号 targetCityId:目标城邑编号
    commander:统帅 commanderId:统帅编号 holder:任职者 holderId:任职者编号 additionalHolders:兼任者
    leader:首领 leaderId:首领编号 factionId:势力编号 factionName:势力名 targetFactionId:目标势力编号
    characterName:开局人物 characterId:人物编号 targetCharacterId:目标人物编号 playerRole:开局身份
    isPlayer:由玩家扮演 isHistorical:史实人物 isFictional:虚构人物 isRoyal:宗室
    role:身份 officialTitle:职衔 rank:品秩 duties:职掌 authority:职权性质 succession:职务授选
    establishedCount:编制人数 vacancyCount:空缺人数 loyaltyAttribution:效忠对象 payArrearsMonths:欠饷月数
    soldiers:兵额 armyType:兵种 quality:品级 equipmentCondition:装备状态
    regionId:地块编号 mapRegionId:地块编号 mapLocationBinding:舆图位置绑定 regionType:地区类型 divisionType:区划类型
    garrison:驻地 garrisonName:驻地名称 locationName:所在地名称 provinceName:所属地区 terrain:地形
    owner:归属 ownerName:归属名称 ownerKey:归属标记 relatedIds:关联编号
    population:人口 nationalHouseholds:户数 nationalMouths:口数 nationalDing:丁数 hiddenPopulation:隐匿人口
    initialMoney:存钱 initialGrain:存粮 initialCloth:存布 quotaMoney:额定钱 quotaGrain:额定粮 quotaCloth:额定布
    initial:初始值 value:数值 min:下限 max:上限 range:范围 cat:类别 axis:类别 visible:显示 unit:单位
    money:钱 grain:粮 cloth:布 currency:币制 baseIncome:基础收入 historicalContext:历史背景
    startYear:开局年份 startMonth:开局月份 startDay:开局日期 year:年份 month:月份 day:日期
    turn:回合 startTurn:开始回合 endTurn:结束回合 triggerTurn:触发回合 eraName:年号 eraStartYear:年号起始年
    daysPerTurn:每回合天数 turnDuration:回合跨度 turnUnit:跨度单位 gameMode:推演方式
    enabledSystems:系统开关 enableGanzhi:干支年 enableGanzhiDay:干支日 enableEraName:显示年号
    gender:性别 familyTier:门第 familyRole:家中角色 spouseRank:配偶位分 royalRelation:宗室关系 deceasedYear:卒年
    linkedChars:相关人物 linkedFactions:相关势力 linkedFaction:关联势力 affectedRegion:涉及地区
    type:类别 category:分类 status:状态 kind:种类 importance:轻重 grade:品级 rarity:稀有程度
    historical:历史 conditional:条件 random:随机 story:剧情 chain:事件链 upcoming:待发
    past:往事 present:当下 future:将来 groups:群体 base:基础 other:其他 formulas:公式
    wuchang:五常 wuchangOverride:五常校定 ren:仁 yi:义 li:礼 zhi:智 xin:信 strictRefs:须关联在册人物
    weapon:武器 trait:特质 renliPilot:人力试点 power:职权 powers:职权 subPowers:子项职权
    geometry:图形 points:坐标 polygon:区域轮廓 polygons:区域轮廓 holes:内孔
    color:颜色 factionColor:势力用色 from:起点 to:对象 aiPersona:人物推演设定 aiPersonaText:人物推演设定
    trigger:触发条件 effect:事件影响 nextEventId:后续事件编号 chainNext:后续事件
  `);
  const switchNames=readPairs(`
    items:物品 military:军务 techTree:科技树 civicTree:民政树 events:事件 map:舆图 characters:人物
    factions:势力 classes:阶层 rules:规则 officeTree:官制 parties:党派 variables:变量 timeline:编年
    economy:经济 diplomacy:外交 tinyi:廷议 keju:科举 palace:宫廷 population:人口 family:家族
    relationships:人物关系 fiscal:财政 terrain:地形 intelligence:情报 publicOpinion:舆情
  `);
  const vocab=(pattern,words)=>[pattern,readPairs(words)];
  const enums=[
    vocab(/^gameSettings\.turnUnit$/, 'day:日 week:周 month:月 season:季 year:年'),
    vocab(/^gameSettings\.gameMode$/, 'yanyi:演义 strict_hist:史实'),
    vocab(/^characters(?:\.\d+)?\.type$/, 'historical:史实人物 fictional:虚构人物 scenario_composite:剧本合成人物 character:一般人物 composite:合成人物'),
    vocab(/^characters(?:\.\d+)?\.gender$/, 'male:男 female:女 unknown:未注明'),
    vocab(/^characters(?:\.\d+)?\.familyTier$/, 'common:平民（旧制） commoner:平民 imperial:皇族 imperial_consort:后妃家族 gentry:士绅 military:武门 steppe_noble:草原贵族 royal:王族 local_elite:地方豪族 tribal:部族 daimyo:大名 shogunal:幕府家族 princely:王公 yangban:两班 tusi_remnant:旧土司 colonial_elite:殖民地显贵 religious_order:教团 company_officer:商社官员 tusi:土司 steppe_royal:草原王族 samurai_elite:武家 regional_lord:地方领主 scholar_official:士大夫 great_clan:大族 lesser_clan:小族 imperial_relative:皇亲 eunuch:宦官 noble:贵族 civil:文官家族'),
    vocab(/^characters(?:\.\d+)?\.royalRelation$/, 'emperor_family:皇室成员 former_empress:前朝皇后 former_consort:前朝妃嫔 consort_dowager:太妃 emperor_consort:皇帝妃嫔 emperor_spouse:皇帝配偶 emperor_mother:皇帝之母 emperor_brother:皇帝之兄弟 emperor_father:皇帝之父 emperor_brother_spouse:皇帝兄弟之配偶 emperor_brother_son:皇帝兄弟之子'),
    vocab(/^characters(?:\.\d+)?\.spouseRank$/, 'empress:皇后 consort_noble:贵妃 consort:妃 queen:王后 spouse:配偶 concubine:妾'),
    vocab(/^characters(?:\.\d+)?\.(?:familyRole|familyMembers(?:\.\d+)?\.relation)$/, 'head:家主 founder:始祖 heir:继承人 father:父母关系（父） mother:父母关系（母） son:儿子 daughter:女儿 brother:兄弟 sister:姊妹 sibling:手足 spouse:配偶 wife:妻 husband:夫 concubine:妾 parent:父母 child:子女'),
    vocab(/^(?:events|rigidHistoryEvents)(?:\.[^.]+)?(?:\.\d+)?\.(?:type|category)$/, 'historical:历史 conditional:条件 random:随机 story:剧情 chain:事件链 war:战争 military:军务 political:政务 puppet:傀儡政权 rebellion:叛乱'),
    vocab(/^(?:events|rigidHistoryEvents|characters)(?:\.[^.]+)?(?:\.\d+)?\.importance$/, 'critical:关键 high:重要 medium:一般 normal:普通 low:次要 regional:地方性'),
    vocab(/^timeline(?:\.[^.]+)?(?:\.\d+)?\.(?:status|category)$/, 'past:往事 present:当下 future:将来 historical:历史 planned:已计划 upcoming:待发'),
    vocab(/^families(?:\.\d+)?\.tier$/, 'gentry:士绅之家 military:武门 imperial:皇族 civil:文职之家 consort:后妃家族 common:平民之家 steppe_noble:草原贵族 royal:王族 rebel:起事家族 tribal:部族 princely:藩王宗支 local_elite:地方豪族 daimyo:大名家 shogunal:幕府将门 eunuch:宦官家族 noble:贵族之家'),
    vocab(/^items(?:\.\d+)?\.(?:type|kind|category|group)$/, 'seal:印信 weapon:武器 token:信物 armor:甲胄 document:文书 treasure:珍宝 special:特殊物品 book:典籍 equipment:装备 medicine:药物 currency:钱币 food:食物 tool:工具'),
    vocab(/^items(?:\.\d+)?\.(?:rarity|quality|grade)$/, 'common:常见 uncommon:少见 rare:珍稀 epic:非凡 legendary:传世 unique:独一'),
    vocab(/^factionRelations(?:\.\d+)?\.type$/, 'war:交战 alliance:同盟 suzerain:宗主 vassal:附庸 neutral:中立 hostile:敌对 friendly:友好 conquered:已征服 rival:竞争 enemy_total:全面敌对 predator:掠夺者 wanted_ally:希望结盟 needed_ally:需要结盟 distant_ally:远方盟友 secondary_threat:次要威胁 suppress_target:压制对象 annoyance:摩擦 distant_brother:远方兄弟 local_ally:本地盟友 allied_partner:同盟伙伴 suspicious_ally:戒备的盟友 enemy:敌对 tributary:朝贡 wary:戒备 ally:盟友'),
    vocab(/^relations(?:\.\d+)?\.type$/, 'tense_loyal:忠诚但紧张 friend:朋友 rival:对手 family:亲属 colleague:同僚 superior:上司 subordinate:下属 mentor:师长 student:门生 spouse:配偶 enemy:敌对'),
    vocab(/^military\.initialTroops(?:\.\d+)?\.(?:type|armyType)$/, 'infantry:步兵 cavalry:骑兵 archers:弓兵 artillery:炮兵 navy:水师 militia:乡兵 garrison:守备 mixed:混编'),
    vocab(/^military\.initialTroops(?:\.\d+)?\.loyaltyAttribution$/, 'leader:领袖 commander:统帅 local:地方 throne:君主 banner:旗属 state:国家'),
    vocab(/^military\.initialTroops(?:\.\d+)?\.(?:quality|equipmentCondition)$/, 'elite:精锐 high:上等 good:良好 medium:中等 normal:一般 low:下等 poor:简陋 broken:破损'),
    vocab(/^officeTree\..*\.authority$/, 'decision:决策权 execution:执行权 administration:行政权 supervision:监察权 advisory:咨询权 ceremonial:礼仪权'),
    vocab(/^officeTree\..*\.succession$/, 'appointment:朝廷任命 examination:科举选授 recommendation:廷推会推 military:军功授职 hereditary:世袭袭替'),
    vocab(/^adminHierarchy\..*\.(?:regionType|type|divisionType)$/, 'normal:常设辖区 jimi:羁縻 tusi:土司 fanbang:藩属 imperial_clan:宗藩王封 frontier_defense:边防辖区 disaster_zone:灾区 banner_core:八旗核心区 banner_homeland:八旗本土 occupied_frontier:边地占领区 nomadic_confederation:游牧联盟 maritime:海上辖区 leased_port:租借港口 company_colony:商社殖民地 colonial_governorate:殖民总督辖区 foreign_khanate:域外汗国 oasis_beglik:绿洲伯克领 nomadic_khanate:游牧汗国 tribal_frontier:边地部族 frontier_trade_zone:边贸辖区 foreign_shogunate:幕府辖区 foreign_kingdom_split:域外分治王国'),
    vocab(/^(?:adminHierarchy|map|mapData)\..*\.terrain$/, 'plain:平原 plains:平原 mountain:山地 mountains:山地 hill:丘陵 forest:林地 desert:沙漠 river:河流 lake:湖泊 grassland:草原 marsh:沼泽 coast:海岸 sea:海域 ocean:大洋'),
    vocab(/^variables\..*\.(?:cat|axis|kind)$/, 'base:基础 other:其他 political:政治 military:军务 economy:经济 fiscal:度支 social:社会 diplomacy:外交'),
    vocab(/^variables\..*\.unit$/, 'index:指数 point:点 percent:百分比 day:日 month:月 year:年 person:人'),
    vocab(/^goals(?:\.\d+)?\.type$/, 'milestone:阶段目标 win:胜利目标 lose:失败条件'),
    vocab(/^(?:openingLetters|memorials|currentIssues)(?:\.\d+)?\.status$/, 'pending:待处理 delivered:已送达 accepted:已采纳 rejected:已驳回 processed:已处理')
  ];
  const tools=readPairs(`
    getField:查阅字段 getFields:查阅多处 listCollection:浏览名册 searchEntities:搜索名册 globalSearch:全文检索
    findReferences:核对关联 describeSchema:查字段结构 listGaps:查缺项 fieldContract:查运行要求 genReference:查制作范式
    readSource:查阅源码 listSource:列出源码 grepSource:搜索源码 readAttachment:阅读附件 searchAttachment:搜索附件
    readAttachmentJson:查附件字段 applyAttachmentField:从附件抄录 mapOverview:核对舆图 statsAggregate:统计
    readQuickTestReport:读取快测报告 validateDraft:校验草稿 preflight:开局预检 checkHistory:核对史实 webFetch:查阅网页
    listCheckpoints:查看草稿留底 rollbackCheckpoint:回退草稿 applyEdit:拟改 applyPush:拟增 removeEntity:拟删
    renameEntity:拟改名称 multiEdit:批量拟改 bulkAdd:批量拟增 bulkUpdate:按条件拟改 copyField:拟复制字段
    mapAssignOwner:拟改地块归属 renameRegion:拟改地名 generateImage:制作图像 note:记录说明 todoWrite:更新任务清单
    askClarification:询问作者 remonstrate:提示风险 flagUncertain:标记待核 recordConvention:记录约定
    saveMemory:保存记忆 useSkill:查阅技能 saveSkill:保存技能 requestTools:申请工具 finish:完成本轮
    steer:接收新指示 macroCompact:整理前情 setTitle:设置会话标题
    workbenchOpen:打开制作台 workbenchInspect:查阅制作台 workbenchRunValidation:校验制作台
  `);
  const params=readPairs(`
    path:字段位置 paths:字段位置 collection:名册 query:检索词 limit:数量上限 id:编号
    name:名称 value:拟设内容 old:原值 new:拟设内容 to:目标位置 from:来源位置 reason:缘由
    oldName:原名称 newName:新名称 where:筛选条件 op:操作方式 kinds:类别 kind:条目类型
    fields:涉及字段 field:字段 group:校验项目 groupBy:分组依据 metrics:统计字段
    items:条目 edits:改动 attachmentPath:附件字段 includeOptional:含可选项
    tools:工具 names:工具名称 tool:工具 questions:问题 topic:主题 candidateIds:候选人物
    text:说明 summary:摘要 status:进展 content:任务内容 description:说明 body:正文
    contentType:内容类型 activeForm:进行中提示 notes:备注 conventions:约定 convention:约定
    model:模型 prompt:画面要求 filter:筛选条件 part:范围 facts:事实断言 count:总数 region:地块
    url:网址 owner:归属 target:目标 source:来源 key:编号 section:小节 include:包含范围
  `);
  const groups=readPairs(`
    admin-population:辖区人口 faction-refs:势力关联 roster-refs:名册关联 region-coverage:舆图覆盖
    timeline-compliance:编年顺序 char-completeness:人物资料 relation-consistency:关系一致性
    runtime-chars:开局人物 runtime-office:开局官职 runtime-boot:开局条件 native-start:原生开局
  `);
  const errors={
    'no draft':'没有可操作的草稿。','empty path':'未指定字段。','需要 query':'请提供检索词。',
    '需要非空 query':'请提供非空检索词。','需要 name':'请填写名称。','需要 oldName 和 newName':'请提供原名称和新名称。',
    'oldName 与 newName 相同':'原名称与新名称相同。','需要非空 paths[]（路径数组）':'请提供要查阅的字段。',
    '需要 attachmentPath':'请指定附件字段。','需要 collection 和非空 items[]':'请指定名册，并至少提供一条资料。',
    '未知 group':'未找到所选校验项目。','Project package must be a JSON object':'剧本文件必须是结构化数据对象。',
    'Project package is missing scenario data':'文件中没有找到剧本正文。','Project package scenario is empty':'文件中的剧本正文为空。',
    'Failed to fetch':'未能连接服务。请检查网络或服务地址。','Load failed':'未能载入。请检查网络或资源是否可用。',
    'NetworkError when attempting to fetch resource.':'网络请求未成功，请检查连接。',
    '需要非空 edits[]（每项 {path,value}）':'请至少提供一处改动，注明字段及拟设内容。'
  };
  const status=readPairs('pending:待办 in_progress:进行中 completed:已完成 partial:部分完成 blocked:受阻 unchanged:无改动 success:成功 failed:失败 cancelled:已取消 accepted:已采纳 rejected:已拒绝 validated:已校验');
  const ops=readPairs('set:设为 add:增加 mul:乘以 added:新增 changed:修改 removed:删除 summary:汇总');
  const machineKey=k=>/^[A-Za-z_$][\w$-]*$/.test(String(k??''));
  const plainKey=(k,fallback='扩展字段')=>machineKey(k)?fallback:String(k??'')||fallback;
  const canonical=p=>String(p??'').replace(/\[(\d+)\]/g,'.$1').split('.').filter(Boolean).join('.');
  const parts=p=>canonical(p).split('.').filter(Boolean);
  const regularIndex=k=>/^\d+$/.test(k);
  const proper=x=>typeof x==='string' && x.trim();
  function field(key,{root=false,fallback='扩展字段',dictionary}={}) {
    key=String(key??'');
    if (!key) return fallback;
    if (regularIndex(key)) return '第 '+(+key+1)+' 项';
    const native=dictionary?.(key);
    const knownNative=proper(native) && native!==key && !machineKey(native)?native:'';
    const app=global.TM_SCENARIO_EDITOR_RESET_APP?.fieldLabel?.(key);
    return (root && own(roots,key)) || own(labels,key) || knownNative ||
      (proper(app) && app!==key && !machineKey(app)?app:'') || own(roots,key) || plainKey(key,fallback);
  }
  function path(p,sc,{leaf=false,dictionary}={}) {
    const keys=parts(p);
    if (!keys.length) return '剧本';
    let current=sc;
    const out=keys.map((k,i)=>{
      current=own(current,k);
      if (regularIndex(k)) {
        const name=[current?.name,current?.title,current?.displayName,current?.label].find(proper);
        return name? '「'+name+'」' : field(k);
      }
      if (keys[i-1]==='enabledSystems') return system(k,0);
      return field(k,{root:i===0,dictionary});
    });
    return leaf ? out.at(-1) : out.join(' › ');
  }
  const system=(key,index)=>own(switchNames,key)||plainKey(key,'扩展开关'+(index!=null?' '+(index+1):''));
  const bucket=(key,index)=>own(labels,key)||plainKey(key,'自定义分类'+(index!=null?' '+(index+1):''));
  function enumLabel(p,raw) {
    if (typeof raw!=='string' || !raw) return '';
    const normalized=canonical(p);
    if (/^characters(?:\.\d+)?\.(type|familyTier|royalRelation|spouseRank)$/.test(normalized)) {
      const key=parts(normalized).at(-1);
      const rows=global.TM_SCENARIO_EDITOR_RESET_APP?.characterOptions?.(key);
      // 两个“平民”来源不同，显示可区分，而不让原始编码占据选项。
      if (key==='familyTier' && raw==='common') return '平民（旧制）';
      const registry=rows?.find(([id])=>id===raw)?.[1];
      if (proper(registry) && !machineKey(registry)) return registry;
    }
    for (const [pattern,word] of enums) {
      if (pattern.test(normalized) && own(word,raw)) return word[raw];
    }
    return '';
  }
  function value(p,raw) {
    if (raw===undefined) return '未设置';
    if (raw===null) return '未填写（原卷空值）';
    if (raw==='') return '空白';
    if (typeof raw==='boolean') return raw?'是':'否';
    return enumLabel(p,raw) || (machineKey(raw)&&enums.some(([pat])=>pat.test(canonical(p)))?'原卷自订类别':raw);
  }
  function tool(key,fallback='专用工具') {return own(tools,key)||fallback;}
  function parameter(key) {return own(params,key)||field(key,{fallback:'扩展参数'});}
  function validation(input) {
    let s=String(input??'');
    if (!s) return '';
    if (own(errors,s)) return errors[s];
    const schema=s.match(/^(characters|factions|events|variables|globalRules|adminHierarchy) (不是数组|既不是数组也不是对象|既不是对象也不是数组|既不是字符串也不是数组)（(\w+)）$/);
    if(schema){
      const [,key,,got]=schema;
      const expected=['characters','factions'].includes(key)?'应当列成条目':key==='globalRules'?'应当是规则正文或条目':'应当列成条目或按类别分组';
      const type=({string:'文字',number:'数值',boolean:'是或否',object:'另一种结构',undefined:'空缺'})[got]||'不适用的结构';
      return field(key,{root:true})+expected+'，但文件提供了'+type+'。';
    }
    if(s==='缺少 name 或 id，无法识别为剧本')return '没有剧本名或剧本编号，不能识别为完整剧本。';
    if(s==='缺少 name 字段，列表里会显示为「未命名」')return '没有剧本名，卷库会显示为「未命名」。';
    if(s==='缺少 id 字段，沙盒启动会自动生成临时 id')return '没有剧本编号，预检时会暂用一个编号。';
    if(s==='既无 characters 也无 factions，正式运行时会缺人物势力')return '没有人物或势力名册，不能据此正式开局。';
    const required=s.match(/^(.*?)缺少(关键)?字段：([A-Za-z][\w]*)$/);
    if(required)return (required[1]||'')+'需要补充「'+field(required[3],{root:true})+'」。';
    const tagged=s.match(/^\[([A-Za-z][\w-]*)\]\s*(.*)$/s);
    if (tagged && own(groups,tagged[1])) return groups[tagged[1]]+'：'+validation(tagged[2]);
    const toolInput=s.match(/^InputValidationError:\s*(.*)$/s);
    if (toolInput) return '工具参数有误：'+toolInput[1].split('；').map(x=>{
      const matched=x.match(/^([A-Za-z][\w]*): (.*)$/s);
      if (!matched) return x==='工具入参须为 JSON 对象'?'应提供成组的参数。':x;
      const choices=matched[2].match(/^必须是 ([A-Za-z0-9_/-]+) 之一$/);
      return parameter(matched[1])+'：'+(choices?'只能选 '+choices[1].split('/').map(k=>own(status,k)||own(ops,k)||plainKey(k,'工具允许的值')).join('、')+' 之一':matched[2]);
    }).join('；');
    const fixed=s.match(/^(blocked path|unsafe path|path not found|集合不存在或非数组|不是集合（数组\/对象映射）|from 字段不存在或为空)[:：]\s*([\w$.\[\]-]+)$/);
    if (fixed) {
      const meaning={'blocked path':'此处不能改写','unsafe path':'字段位置无效','path not found':'未找到字段','集合不存在或非数组':'未找到可用名册','不是集合（数组/对象映射）':'此处不是条目列表','from 字段不存在或为空':'原字段不存在或为空'};
      return meaning[fixed[1]]+'：'+path(fixed[2])+'。';
    }
    if (/^需要 field 与合法 op/.test(s)) return '须指定字段，并选择设为、增加或按倍数调整。';
    if (/^未知工具: /.test(s)) return '本轮请求了不可用的工具。';
    if (/^当前剧本没有 map\.regions，无法改/.test(s)) return '本卷舆图没有可编辑的地块，无法'+(s.endsWith('归属')?'调整归属。':'更改地名。');
    if (s.startsWith('史实人物缺五常(wuchangOverride 仁义礼智信) ')) return s.replace('(wuchangOverride 仁义礼智信)','（仁、义、礼、智、信）').replace('——履职系统消费·史实人物须定位。','。');
    if (s.startsWith('人物 factionId 与 faction 名串不一致 ')) return s.replace('factionId 与 faction 名串','的势力编号与名称').replace('(绑定双锚应对齐·非子势力前缀)','，请核对名册。');
    if (s.startsWith('人物 ') && / 的 factionId「.*」不在 factions$/.test(s)) return s.replace('的 factionId','的势力编号').replace(/不在 factions$/,'未在名册中找到');
    if (/^\d+ 个官职 holder /.test(s)) return s.replace('官职 holder','官职的任职者');
    if (/^\d+ 个角色缺 name/.test(s)) return s.replace('缺 name','缺少姓名');
    if (s.startsWith('缺剧本名称 name')) return '缺少剧本名，无法正确显示标题或命名存档。';
    if (s.startsWith('没有任何势力 factions')) return '尚未录入势力，无法开局。';
    if (s==='没有任何角色 characters') return '尚未录入人物，无法开局。';
    if (s.startsWith('没有标记 isPlayer 的玩家角色')) return '尚未选定玩家扮演的人物。';
    if (s.startsWith('严格人物关系边悬空引用 ')) return s.replace('严格人物关系边悬空引用','须关联在册人物的关系出现断链').replace('（strictRefs=true 且 from/to 不在人物名册）','（一方或双方未在名册）').replace(/——人物改名用 renameEntity.*$/,'。请先核对或修补关联。');
    if (s.startsWith('关系自环(from=to)')) return s.replace('关系自环(from=to)','关系两端指向同一人物');
    if (s.startsWith('完全重复关系边(from+to+type 同)')) return s.replace('完全重复关系边(from+to+type 同)','双方与关系性质均重复');
    if (s.startsWith('作者确认的开局人物为「')) return s.replace('isPlayer、playerInfo.characterName 和 characterId','玩家标记、开局姓名和人物编号');
    return s;
  }
  function revision(input) {
    const s=String(input??'');
    const fixed={'scenario foundation':'剧本总览','reference source':'参考资料','ai authoring':'推演制作设置','scenario':'剧本'};
    if (own(fixed,s)) return fixed[s];
    // 仅识别修订器附在末尾的卷内路径，正文、姓名、史料标题和技术数据不作全局替换。
    const m=s.match(/^(.*?)([A-Za-z][\w-]*(?:(?:\.([A-Za-z0-9_-]+)|\[\d+\]))+)([ ·：:]|$)(.*)$/);
    if (m && (m[1]==='' || m[1].endsWith(' · ')) && own(roots,parts(m[2])[0])) return m[1]+path(m[2])+m[4]+m[5];
    return own(roots,s)||s;
  }
  function reason(result={}) {
    const code=result.errorCode||result.code;
    const fixed={
      'tool-not-authorized':'本轮没有使用该工具的权限。','web-unavailable':'本轮没有启用联网读资料。',
      'web-denied':'未授权从该站点读取资料。','steer-pending':'有新的交办要求，国师需先处理。',
      'external-modified':'正文在最近一次查阅后已被修改，本次未写入。',
      'invalid-completion-status':'结束状态应为已完成、部分完成或受阻。',
      'unresolved-writes':'还有未成功的拟改，暂不能确认本轮已完成。','todos-pending':'还有任务未完成。',
      'image-api-missing':'尚未配置生图服务。','workbench-context-required':'该工具只用于已保存案卷的制作台。'
    };
    return own(fixed,code)||validation(result.reason || result.error);
  }
  const text=(v,limit=120)=>{const s=String(v??'');return s.length>limit?s.slice(0,limit)+'…':s;};
  function print(v,p,sc,depth=0) {
    if (v!==null && typeof v==='object') {
      if (Array.isArray(v)) {
        if (!v.length) return '没有条目';
        if (depth>=1 || v.length>5) return v.length+' 项';
        return v.map((x,i)=>print(x,p+'.'+i,sc,depth+1)).join('、');
      }
      const keys=Object.keys(v);
      if (!keys.length) return '没有资料';
      if (depth>=1) return [v.name,v.title].find(proper)||keys.length+' 个字段';
      return keys.slice(0,5).map(k=>field(k)+'：'+print(v[k],p+'.'+k,sc,depth+1)).join('；')+(keys.length>5?' 等':'');
    }
    return text(value(p,v));
  }
  function receipt(step,sc) {
    const name=step?.name, i=step?.input||{}, r=step?.result||{}, inputs=[], outputs=[];
    const add=(rows,k,v)=>{if (v!=='' && v!=null) rows.push([k,text(v,220)]);};
    const take=(keys,label,v)=>add(keys,label,v);
    const place=p=>path(p,sc);
    const p=i.path||r.path||'', failure=r.ok===false;
    const paramPaths=['path','from','to','collection','field','groupBy'];
    for (const k of Object.keys(i).slice(0,14)) {
      const v=i[k];
      if (paramPaths.includes(k) && typeof v==='string') {
        const usePath=k!=='from'&&k!=='to'||name==='copyField';
        take(inputs,parameter(k),usePath?place(v):text(v));
      } else if (k==='paths' && Array.isArray(v)) take(inputs,'字段位置',v.slice(0,5).map(place).join('、')+(v.length>5?' 等 '+v.length+' 处':''));
      else if ((k==='tools'||k==='names') && name==='requestTools' && Array.isArray(v)) take(inputs,'所申请工具',v.map(k=>tool(k)).join('、'));
      else if (k==='status') take(inputs,parameter(k),own(status,v)||plainKey(v,'未识别状态'));
      else if (k==='op') take(inputs,parameter(k),own(ops,v)||plainKey(v,'自定义操作'));
      else if (k==='group') take(inputs,parameter(k),own(groups,v)||plainKey(v,'专用项目'));
      else if (k==='kind' && typeof v==='string') take(inputs,parameter(k),field(v,{fallback:'其他条目'}));
      else if (k==='todos' && Array.isArray(v)) take(inputs,'任务',v.slice(0,5).map(x=>text(x?.content,40)+'（'+(own(status,x?.status)||'待核对')+'）').join('；'));
      else if (k==='candidateIds' && Array.isArray(v)) take(inputs,'候选人物',v.length+' 人');
      else if (k==='id' && name==='rollbackCheckpoint') take(inputs,parameter(k),'指定草稿留底');
      else if (k==='value') take(inputs,parameter(k),print(v,p,sc));
      else if (own(params,k) && ['string','number','boolean'].includes(typeof v)) take(inputs,parameter(k),value('',v));
      else if (own(params,k) && Array.isArray(v)) take(inputs,parameter(k),v.length+' 项');
    }
    if (failure) take(outputs,'未完成',reason(r)||'请核对请求或技术详情。');
    if (r.ok===true) take(outputs,'处理结果','成功');
    for (const [k,label] of Object.entries({count:'条目数',total:'合计',shown:'已列出',matched:'匹配条目',changed:'涉及改动',added:'新增',updated:'更新',applied:'拟改',groups:'分组数'}))
      if (Number.isFinite(r[k])) take(outputs,label,r[k]);
    if (name==='getField' && r.ok!==false && Object.hasOwn(r,'value')) take(outputs,place(r.path||p),print(r.value,r.path||p,sc));
    if (Array.isArray(r.values)) for (const row of r.values.slice(0,8)) if (row?.path) take(outputs,place(row.path),row.found===false?'未找到':print(row.value,row.path,sc));
    if (Array.isArray(r.matches)) for (const row of r.matches.slice(0,8)) if (row) take(outputs,'匹配条目',[row.name||place(row.path),row.faction].filter(Boolean).join(' · '));
    if (Array.isArray(r.refs)) for (const row of r.refs.slice(0,8)) if (row) take(outputs,'名册条目',row.name||place(row.path));
    if (Array.isArray(r.requiredMissing)) take(outputs,'必需缺项',r.requiredMissing.length+' 项');
    if (Array.isArray(r.optionalMissing) && r.optionalMissing.length) take(outputs,'可选缺项',r.optionalMissing.length+' 项');
    if (typeof r.bootable==='boolean') take(outputs,'能否开局',r.bootable?'通过开局预检':'存在阻断项');
    for (const k of ['violations','blockers','warnings']) if (Array.isArray(r[k]) && r[k].length)
      take(outputs,k==='warnings'?'提示':'待核对',r[k].slice(0,3).map(x=>typeof x==='string'?validation(x):validation(x?.message||x?.reason)).filter(Boolean).join('；') || r[k].length+' 项');
    if (r.truncated) take(outputs,'显示范围','另有条目未在此展开。');
    return {inputs,outputs};
  }
  // 只为普通界面的开放类别添加选择捷径；真正的输入控件仍持有原值并走原有校验。
  function choices(p,raw,suggestions) {
    if (raw!=null && typeof raw!=='string') return null;
    const all=[...new Set([raw||'',...suggestions])].filter(x=>typeof x==='string' && x!=='');
    if (!all.some(x=>enumLabel(p,x)) && !(machineKey(raw)&&enums.some(([pat])=>pat.test(canonical(p))))) return null;
    const table=all.filter(x=>enumLabel(p,x)||(!machineKey(x)&&x!==raw)).slice(0,60);
    if (raw && !table.includes(raw)) table.unshift(raw);
    const known=[['','未填写'],...table.map(x=>[x,enumLabel(p,x)||plainKey(x,'原有类别')])];
    return {known, selected:raw||''};
  }
  function choiceHTML({id,label,choices:pick,content,E,p}) {
    if (!pick) return content;
    return '<div class="scrollDisplayChoice"><select id="'+id+'-display" data-scroll-choice data-choice-for="'+E(p)+'" aria-label="'+E(label)+'">'+
      pick.known.map(([key,caption],index)=>'<option value="'+index+'" data-choice-key="'+E(key)+'"'+(key===pick.selected?' selected':'')+'>'+E(caption)+'</option>').join('')+
      '<option value="custom">手填或查看原值…</option></select>'+
      '<div class="scrollChoiceRaw" hidden>'+content+'</div></div>';
  }
  function choose(control,flush) {
    if (!control.hasAttribute('data-scroll-choice')) return false;
    const box=control.closest('.scrollDisplayChoice'), rawBox=box?.querySelector('.scrollChoiceRaw'), raw=rawBox?.querySelector('[data-path]');
    if (!raw) return true;
    if (control.value==='custom') {
      rawBox.hidden=false;raw.focus();raw.select?.();
      return true;
    }
    const option=control.selectedOptions[0], key=option?.dataset.choiceKey;
    if (key===undefined) return true;
    raw.value=key;
    if (flush(raw)) rawBox.hidden=true;
    else {rawBox.hidden=false;control.value='custom';raw.focus();}
    return true;
  }
  function reset(input) {
    const select=input.closest('.scrollDisplayChoice')?.querySelector('[data-scroll-choice]');
    if (!select) return;
    const option=Array.from(select.options).find(o=>o.dataset.choiceKey===input.value);
    select.value=option?.value||'custom';
  }
  TM.ScrollLocale={field,path,value,enumLabel,system,bucket,tool,parameter,validation,revision,reason,receipt,choices,choiceHTML,choose,reset,machineKey};
})(typeof window!=='undefined'?window:globalThis);
