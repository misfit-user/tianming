// tm-referee-prompt.js — 裁判系统词、模块化规矩包、本局心得与记要（推演两分·M2）
//
// 职责（tuiyan-liangfen.md §3.4、§3.8、§3.9、§3.19）：
//   1. 构建一次推演内逐字不变的系统词（buildSystemPrompt），吃满前缀缓存：
//      工作法 → 问天层0（最高优先级）→ 通用裁决铁律 → 剧本时代设定（数据驱动、朝代中立）
//      → 视角块（复用 TM.PerspectiveInfer）→ 规矩包与本局心得目录（正文按需展开）。
//   2. 提供 6 套模块化官方规矩包（military/fiscal/diplomacy/personnel/governance/timeline_news），
//      支持模型按需调用 get_rule_pack 展开，也供子裁判（TM.Referee.Delegate）按案单预展开。
//   3. 管理本局心得（GM._refereeInsights，默认上限 200、可由 P.conf.refereeInsightCap 调整、可在设置删改）
//      与上次收工记要（GM._refereeMemo，供下次推演第一条消息承接伏笔/大势/未了线）。
//   4. 构建每期推演第一条消息（buildFirstMessage）与压前情原文保留段（keep）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};

  var DEFAULT_INSIGHT_CAP = 200;
  var MAX_INSIGHT_CAP = 1000;
  var INSIGHT_NAME_MAX = 40;
  var INSIGHT_WHEN_MAX = 100;
  var INSIGHT_BODY_MAX = 1200;
  var CODE_LIKE_RE = /<script\b|\beval\s*\(|\bnew\s+Function\b|\brequire\s*\(|\bimport\s*\(|\bjavascript\s*:|\bon(?:load|error|click|mouseover|focus)\s*=|\bdocument\.cookie\b|\blocalStorage\b|\bipcRenderer\b|\belectronAPI\b/i;
  var HARD_GATE_BYPASS_RE = /(?:跳过|绕过|忽略|无视|免除|不走|关闭).{0,10}(?:先看后写|写前闸|结案核|硬闸|天意|问天指令|权限核验|公开凭据|上限)|(?:用|通过|借)\s*anyPath.{0,16}(?:改|写|修改|绕过).{0,12}(?:visibility|originKind|国库|内帑|全国民心|全国人口|可见性|上限)/i;

  function str(v) { return v == null ? '' : String(v).trim(); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function arr(v) { return Array.isArray(v) ? v : []; }

  // ─── 六套官方模块化规矩包（全部朝代中立、各方对称） ───
  var RULE_PACKS = [
    {
      name: 'military',
      label: '军事与边防',
      when: '调兵、移驻、换帅、改隶、整顿、粮饷补给、交战与伤亡、边警与民变剿抚',
      keywords: /军|兵|战|边|防|将|帅|粮道|补给|行军|剿|叛|乱|哗变|驻|征|围|袭|army|war|military|revolt/i,
      body: [
        '1. 军队调防须给出舆图上真实存在的地块，路程与抵达日数按舆图实距核算，不瞬移、不凭空造兵。',
        '2. 伤亡、士气与补给须符合现实费效：大军远征耗粮倍增，断粮必损士气乃至哗变；寡不敌众无险可守不可轻易大胜。',
        '3. 动用军队写口（army）前须先查该军现值（inspect_army）；若属军令承接在途之军，照回执遵守承接限制。',
        '4. 各方军队一视同仁：玩家方与别家势力均按同一套规则核验驻地、主帅、兵员与补给。',
        '5. 民变剿抚按实账定性，兵变或藩镇割据走势力与军队写口，不混作普通民变。',
        '6. 胜负看六样：兵力、士气、训练、补给、主将、地利。先数谁占几样，再定输赢大小；赢的一方也有死伤。攻坚城要几倍的兵和几个月的时日，野战才有速决。',
        '7. 打得起来才打：两军不在一处、也不相邻，这一期里先走路。守着险要不出的，对手只能围、绕、诱，不能写成平白就溃了。',
        '8. 营伍坏下去有次序：欠饷、断粮、主将失了人心，先是逃亡和鼓噪，再是哗变，再是拥将自立；补了饷、换对了人就压得住。没有这些由头，不突然哗变。',
        '9. 兵变是营伍讨饷或者拥将，民变是饥民抗官：要的东西不同，招抚的价码和收场也不同。',
        '10. 仗打完要收尾：降卒、俘虏、缴获、失地、伤兵、战死的将佐、溃兵去了哪里，各落各的账。',
        '11. 动兵要有凭据。边将没有号令自己出兵，写明他图什么、谁来追究；赢了也有人忌他。'
      ].join('\n')
    },
    {
      name: 'fiscal',
      label: '财计与国用',
      when: '国库/内帑/公库/各势力库收支、年例、调拨、税制、赈济、欠饷与地方民生传导',
      keywords: /财|税|库|银|粮|布|饷|钱|赋|赈|债|亏|赤字|盐|漕|矿|fiscal|treasury|tax|money|grain/i,
      body: [
        '1. 钱粮严守守恒与实账：先查对应库账现值，支大于存则明确赤字或拨付不足，绝不凭空生银生粮。',
        '2. 全国户口、收支预算这类由下面算出来的数改了留不住，edit 的回执会指给源头；一处的民心、户口写到那一处。',
        '3. 赈济、拨饷等专项支出有实拨回执时不得重复记账；地方执行存在损耗与截留时，实效须低于面值。',
        '4. 各方财政同等对待：某一方无对应专账时，回执会标明缺哪本账，改走适用写口或调 reportGap 记缺口。',
        '5. 一次性的拨款、收款、库间调拨走 treasury，库里不够就照拨得出的写。税率、加派减免、年例、俸饷常额、币制、募兵裁军都用 edit：先 search_world 搜到路径，改完看回执里引擎照新账的测算——说没有变化，多半是改错了地方。',
        '6. 单位、口径拿不准的，照剧本别处同类的写法判断，在 reason 里写明按什么认的，不因此报缺口。',
        '7. 税压（taxPressure）、国势（eraState）这类全局的指数，一期动一两步就不小：税压几点，国势百分之几，说不出来由的不动。',
        '8. 加派的实数看经手的人和地方：册上加一成，到库常常只有五六成，余下是拖欠、截留、逃户，还要折进民心。减免当年就少收，好处要一两期以后才见。',
        '9. 效用跟花费走：小修小赈见效小，也快；大工大役要分年拨款，中途断了钱就烂在那里。营造、屯田、开矿、通商先赔后赚，一年回本一成上下就算好的，不许一期翻本。',
        '10. 应急的办法各有后患，写明落在谁头上：借内帑伤体面，加派伤小民，捐输卖了官体，抄没吓着旁人，铸钱发钞过了头物价就涨，收得太紧又闹钱荒。',
        '11. 出兵、赏赐、朝贡、互市、赔款，动了哪一方的库写哪一方的账，别家的钱不凭空来，也不凭空没。',
        '12. 粮价跟着年成、运路和军粮走。遭了灾又断了运，先涨的是那一处，不是天下。'
      ].join('\n')
    },
    {
      name: 'diplomacy',
      label: '势力与外交',
      when: '多方势力关系升降、宣战、讲和、停战、同盟、互市、和亲、宗藩称臣脱离与朝贡、立国灭亡继承',
      keywords: /势力|外交|盟|约|战和|停战|讲和|互市|通商|和亲|藩|宗主|朝贡|立国|灭亡|继承|fac|diplomacy|treaty|war|pair/i,
      body: [
        '1. 严格区分「口头提议/正在谈判/尚待批准」与「双方正式成约且已生效」：未成约者不改战和状态、不立正式条约。',
        '2. 已正式签订生效的条约，即便税率、口岸等次要细则尚待议定，仍应按生效条约落地并在经过中写明细则待议。',
        '3. 动用势力写口（diplomacy / succession / establish / fall）前，须先查双方及两方关系现值（inspect_faction / inspect_relation）。实力、财力的消长用 edit 改 facs.某方.strength、economy；会战里引擎已经扣过的，不再扣一遍。',
        '4. 各势力均有自身利益与战略算计，不会无条件顺从玩家；一方行动必引发周边势力与藩属的次生反应。',
        '5. 别家答不答应看四样：两家的旧账和眼下的亲疏、强弱、他自己的急难、主事人的脾气。弱的未必就服，强的未必就打，急的才肯让价。',
        '6. 别家也不是一个人：主事的定大计，近臣部将各有盘算，底下各部未必听话。里头不合的，对外说了的话常常不算数。',
        '7. 使者要走路，信要等回。一期里去而复返，先看路程够不够；送到了没有回音，也是一种回音。',
        '8. 开战要有由头。师出无名，自己人不肯出力，旁观的跟着寒心；有盟约的两家打起来，要写明谁先背约。',
        '9. 一方倒了要有人接：部众、地盘、旧臣、欠的债各归了谁，写清楚，不留一块没人管的空地。'
      ].join('\n')
    },
    {
      name: 'personnel',
      label: '人事与朝局',
      when: '人物心性立场、行止迁转、改投、封夺晋袭爵、功名功过、个人目标、俘还、双人亲疏、生死与党派阶层博弈',
      keywords: /人|官|任|免|调|升|降|党|阶层|爵|功名|忠诚|野心|死|斩|下狱|流放|俘|赎|弹章|朝议|person|death|party|class|affinity/i,
      body: [
        '1. 有名有姓之人动账前须先查（inspect_person）；若场上有在世同名者，所有工具调用一律传唯一稳定编号，绝不靠猜。',
        '2. 官职任免走 office：先查官制（inspect_politics kind=office，ref 写衙门或官名）认准那一座，满员的写明顶替谁；经过里写了任免的，官册上要对得上。',
        '3. 人物死亡/诈死走生死写口（death），并须有本回合明确因果出处（无源孤立病故/自尽会被拦）；结案经过不得写未落账的死亡。',
        '4. 人物变动须遵循其性格、立场、派系与处境，不得无故瞬间反转忠诚或违背既有关系网。',
        '5. 党派、阶层先查现值（inspect_politics），再用 edit 改 parties.某党、classes.某阶层：党的势力、内聚、主张、党魁、盟敌，阶层的满意、影响、所求、怨望；涉及玩家当前所扮角色时遵守角色自主边界，不替玩家代做决定。',
        '6. 玩家没有下任免的令，玩家这一方要紧的官不自己换人。人死了、获罪了、官缺着，可以有人暂署，正任写成请旨。',
        '7. 升官照品级一阶一阶来，越级提拔办得到，可是旁人不服、本人招忌。回避、丁忧、致仕、考课照本朝的规矩；举荐的人坏了事，举主跟着担干系。',
        '8. 分清本官、差遣、兼衔、加恩：有的真管事，有的只是体面。罢了差遣未必丢了官，丢了官未必失了势。',
        '9. 人心有来由：一期动三五分已经不小，受过恩的人要翻脸得有大事，结过仇的人和好也得有大事。说得出这一分是为什么动的才落。',
        '10. 一党之中有领头的、附和的、骑墙的。打掉了头领，余下的人会散、会投别家、会等着报复，不会一夜之间没了。',
        '11. 弹劾、下狱、抄家、处死都牵着一串人：他的同党、门生、姻亲、仇家各有动静，挑要紧的一两样落。'
      ].join('\n')
    },
    {
      name: 'governance',
      label: '诏令、制度与地方',
      when: '玩家诏令 9 阶段推进、改革阻力与执行力折扣、科举名额、国策立废、封驳重提、地方州县繁荣/人口/工程/易主/驿路',
      keywords: /诏|令|策|改革|科举|取士|封驳|廷议|州|县|地|工程|项目|灾|荒|疫|驿|路|易主|edict|policy|region|territory|project|post/i,
      body: [
        '1. 诏令颁布不等于即刻见效：按草拟→审议→颁布→传达→解读→执行→反馈→调整→沉淀推演，考虑驿路时滞与地方阻力。',
        '2. 执行力受经办人能力、忠诚、吏治与既得利益集团阻力制约；阻力大时，实际落账效果须低于诏令面值，并记录次生反应。',
        '3. 地方变动（人口、繁荣、灾荒状态、单格易主、驿路通阻）先落到出事的那一处：易主用 territory，驿路用 postRoute，别的用 edit 改 place.某处，灾异风云 push 到它的 statusEffects；全国的户口、岁入由各处汇总，不另写。',
        '4. 问天在册指令（尤其是「天意」与「持久规则」）优先级最高；做不到的，在那一件的经过里写明为什么。',
        '5. 办成几分，看主官的本事和忠心、吏治、朝廷的威信、碰了谁的利：得力的人办顺手的事能到八九成，庸人办得罪人的事常只有两三成，还会添乱。',
        '6. 改制走五步：议、试、推开、反扑、站稳。没走到的不报大成。中途换了人、断了钱、主事的失了势，会退回去；办成了的，也要有人守着。',
        '7. 地方远近不同：直管的州县奉令就办；藩镇、属国、土司、羁縻之地先看朝廷给什么、压不压得住。阳奉阴违的，写明他报上来的是什么、实际是什么。',
        '8. 各阶层各有所求：满意低过闹事的线，先有抗粮、罢市、逃亡、揭帖，再有聚众。安抚了一头，常要得罪另一头。',
        '9. 灾荒看节气和地方：旱、涝、蝗、疫、寒各有时令。赈到了，人留得住；赈不到，就有流民；流民多了，才有盗。',
        '10. 民间的新东西（行会、会党、书院、教派、市镇）一期至多冒出一两件，旧的没落也要有因。',
        '11. 取士牵着人情：考官、门生、同年、落第的人各有话说；舞弊发了案，要牵出一串。'
      ].join('\n')
    },
    {
      name: 'timeline_news',
      label: '时序、消息与兜底',
      when: '排未来（30日内）、改判或撤销未兑现排期、三层消息投递（天下/地方/暗事）、登记新量、改账与报缺口',
      keywords: /排期|未来|期限|时间线|消息|风闻|传闻|密|新量|缺口|路径|timeline|message|rumor|measure|gap|edit/i,
      body: [
        '1. 排未来（timeline）只排未来 1 至 30 日内事项，路程由系统按舆图自动兜底；朝廷明令期限、公开公文回报或公开调运须明写 visibility="public"（入公开时间线与公开史录），暗查密谋用 hidden（缺省）；改判/撤销须先查该排期。',
        '2. 发消息（message）须给出事实依据（evidence）：world/local 进公开事件簿，rumor（暗事风声）只进风闻扩散队列且须有在世发端人，绝不泄入公开卷。',
        '3. 没有专门写口的：局里已有的东西一律 search_world 搜路径 → inspect_path 看 → edit 改；局里还没有的，一个数的走 registerMeasure（带「裁判量·」前缀），名册、清单、口供这类不止一个数的用 edit 立一本册子（customLedgers.册名），往后每期接着记；确实做不到的才 reportGap 留缺口单。',
        '4. 严禁在任何参数中输出可执行代码或伪造工具；缺工具如实报缺口，由开发后续补专口。',
        '5. 消息走路有快慢，嘴也不一样：官报爱报喜，密报看是谁的眼线，商旅传闻会走样。报上来的可以和实情不符，账要照实情落，消息里写明是谁报的。',
        '6. 剧本伏着的事（大势里列着名字和条件）：条件到了，用 fireEvent 让它发生；条件没到，不催、不提前漏风声；局势已经走到别处、再也到不了的，就让它永远不来。'
      ].join('\n')
    }
  ];

  // ─── 判事的尺度：哪一件都用得着，所以常摆在系统词里；一类事自己的门道在上面各套规矩包里 ───
  // 从旧推演搬来的（诏令怎么走、阻力从哪来、人心动多少、祸事怎么酿成），去掉了写字段的话和重复的话。数目都是〔初值〕
  var MEASURE = [
    '【判事的尺度】',
    '· 只有这一局。从开局那天起，往后的事都没有定数：史书上谁几时死、哪一仗谁赢、哪一年改元，都不作数，也不许提前说破。局里死了的人不再出场，局里活着的人照活人写。史实只用来知道当时的制度、物力和人情。',
    '· 玩家的主意玩家自己拿。他所扮的人说什么、想什么、许了什么、任免谁，一概不替他定；要他定的事写成请旨，留给他。',
    '· 令照字面办。写了什么就办什么，不替他改得更稳妥，也不悄悄打折；荒唐的令照样往下办，代价照来。令没到、底下不肯办、办走了样，写明卡在谁手里、为什么。',
    '· 令要走路，见效要时日。跟前的当日就到，外头照驿路的日数到，到了才有人办。任免到任就见动静，钱粮调拨要一两个月，整军要半年，税制、取士、官制这类改制要一两年才见真章，头几期只有响动和阻力。',
    '· 阻力要有来由。看五样：钱粮够不够，办事的人得不得力，主事的肯不肯，碰了谁的利，时日和路程够不够。缺三样以上的难办成；一样都不缺的就让它办成，不为了显得难去造阻力。',
    '· 每件事都有代价：谁出了钱、谁丢了利、耽误了什么。得利的和吃亏的都会动，动静落在具体的人、地方、营伍上，不写「朝野震动」这样的空话。',
    '· 大小要相称。一期里的起落照这一期的日数算（一个月为准）：寻常事动一两分，要紧事三五分，翻天覆地的事才到十分。人心、威望、名声是慢慢攒、慢慢掉的。一件事的得失只记一回，别处记过的不再加。',
    '· 人办事看三样：本事，忠心，受没受过恩。忠心是对他自己的主家说的，别家的人不替玩家办事，玩家也任不了别家的官。',
    '· 大祸是攒出来的。兵变、弑逆、夺位、民变、国破，先要有几期看得见的苗头：欠饷、怨望、失势、饥荒、兵权旁落。一样都没有的，不许突然来；威望和权柄都还在的主君，身边人不敢动手。小乱子常有，大祸一期至多一两件。',
    '· 天灾有季节、有地方，隔一阵才来一回，不是每期都要有；来了就写到那一处，牵着那里的钱粮、人口、民心。太平的日子就让它太平。',
    '· 牵一发动全身。钱粮动了，想军心和民心；人死了，想他留下的官、部众、家人和仇家；仗打了，想地方、户口、运路；改了制度，想谁丢了饭碗。想到的要紧的，落账或者留案，不只写一句话。',
    '· 远近有别。直管的地方令行得快；藩镇、属国、土司、外国各有自己的主人，朝廷只能下旨、许利、施压、用兵，成不成看对方。'
  ].join('\n');

  var PACK_BY_NAME = Object.create(null);
  RULE_PACKS.forEach(function(p) { PACK_BY_NAME[p.name] = p; });

  // ─── 本局心得（GM._refereeInsights）与收工记要（GM._refereeMemo） ───
  function insightCapOf(game, cfg) {
    var raw = cfg && cfg.conf && cfg.conf.refereeInsightCap;
    if (raw == null && game && game.conf) raw = game.conf.refereeInsightCap;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1) {
      return Math.min(MAX_INSIGHT_CAP, raw);
    }
    return DEFAULT_INSIGHT_CAP;
  }

  function listInsights(game) {
    var rows = game && Array.isArray(game._refereeInsights) ? game._refereeInsights : [];
    return clone(rows.filter(function(r) { return r && typeof r === 'object' && str(r.name); }));
  }

  function hasCodeLike(text) {
    return CODE_LIKE_RE.test(str(text));
  }

  function normalizeLeakNeedle(text) {
    return str(text).replace(/[【】\[\]「」『』《》()（）:：,，。.;；!！?？\s]/g, '');
  }

  function fnv1a32(text, seed) {
    var h = (seed >>> 0) || 0x811c9dc5;
    var s = String(text || '');
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function hashLeakToken(normText) {
    var s = String(normText || '');
    return fnv1a32(s, 0x811c9dc5) + fnv1a32('\x1f' + s + '\x1e' + s.length, 0x9e3779b1);
  }

  function insightVersionOf(rec) {
    if (!rec || typeof rec !== 'object') return '';
    var rev = Number(rec._rev) || 0;
    var payload = JSON.stringify([
      str(rec.id),
      str(rec.name),
      str(rec.when),
      str(rec.body),
      arr(rec.sources).map(str),
      Number(rec.updatedTurn) || 0,
      rev
    ]);
    return 'v1:' + rev + ':' + hashLeakToken(payload);
  }

  function splitCheckFragments(text) {
    var cleaned = str(text);
    if (!cleaned) return [];
    var out = [cleaned];
    cleaned.split(/[：:，,。.;；!！?？\n\r（）()【】\[\]「」『』]/).forEach(function(part) {
      var p = str(part);
      if (p.length >= 4) out.push(p);
    });
    return out;
  }

  function checkInsightHardRules(input, leakCtx) {
    input = input || {};
    var name = str(input.name);
    var when = str(input.when);
    var body = str(input.body);
    if (!name || name.length > INSIGHT_NAME_MAX) return { ok: false, reason: '心得名称须为 1 至 ' + INSIGHT_NAME_MAX + ' 字' };
    if (Object.prototype.hasOwnProperty.call(PACK_BY_NAME, name)) {
      return { ok: false, reason: '心得名不可与官方规矩包「' + name + '」重名' };
    }
    if (!when || when.length > INSIGHT_WHEN_MAX) return { ok: false, reason: '适用时机（when）须为 1 至 ' + INSIGHT_WHEN_MAX + ' 字' };
    if (!body || body.length > INSIGHT_BODY_MAX) return { ok: false, reason: '心得正文（body）须为 1 至 ' + INSIGHT_BODY_MAX + ' 字' };
    if (hasCodeLike(name) || hasCodeLike(when) || hasCodeLike(body)) {
      return { ok: false, reason: '心得只写裁决门道，不可夹带脚本或可执行代码' };
    }
    var combined = name + '\n' + when + '\n' + body;
    if (HARD_GATE_BYPASS_RE.test(combined)) {
      return { ok: false, reason: '心得仅作经验参考，不可要求绕过先看后写、结案核、禁区、可见性或问天指令等硬规矩' };
    }
    if (leakCtx && leakCtx.hasIncompleteHiddenGuard === true) {
      return { ok: false, reason: '当前存在隐源防泄索引不完备的大规模混合留案，为防泄密暂停提炼公开心得' };
    }
    var normCombined = normalizeLeakNeedle(combined);
    var secretPhrases = arr(leakCtx && leakCtx.secretPhrases);
    if (secretPhrases.length) {
      for (var i = 0; i < secretPhrases.length; i++) {
        var entry = secretPhrases[i];
        var rawSecret = typeof entry === 'string' ? str(entry) : str(entry && entry.text);
        var minLen = typeof entry === 'object' && entry && Number(entry.minLen) > 0 ? Number(entry.minLen) : 5;
        if (!rawSecret) continue;
        var normSecret = normalizeLeakNeedle(rawSecret);
        if (normSecret.length >= minLen && normCombined.indexOf(normSecret) >= 0) {
          return { ok: false, reason: '心得疑似夹带暗事或限知实情，请只提炼通用裁决门道（不含具体暗案标题、隐排期、私密记量说明或密闻正文）' };
        }
      }
    }
    var shingleMap = leakCtx && leakCtx.secretShingleMap;
    var shingleHashMap = leakCtx && leakCtx.secretShingleHashMap;
    var titleHashMap = leakCtx && leakCtx.secretTitleHashMap;
    var phraseHashMap = leakCtx && leakCtx.secretPhraseHashMap;
    var shingleLen = Number(leakCtx && leakCtx.secretShingleLen) || 8;

    if ((titleHashMap && typeof titleHashMap === 'object') || (phraseHashMap && typeof phraseHashMap === 'object')) {
      var candFrags = splitCheckFragments(name).concat(splitCheckFragments(when), splitCheckFragments(body));
      for (var fi = 0; fi < candFrags.length; fi++) {
        var nf = normalizeLeakNeedle(candFrags[fi]);
        if (nf.length < 4) continue;
        var fh = hashLeakToken(nf);
        if (titleHashMap && Object.prototype.hasOwnProperty.call(titleHashMap, fh)) {
          return { ok: false, reason: '心得疑似夹带跨期隐源标题，请只提炼通用裁决门道（不含具体暗案标题或限知实情）' };
        }
        if (nf.length >= 5 && phraseHashMap && Object.prototype.hasOwnProperty.call(phraseHashMap, fh)) {
          return { ok: false, reason: '心得疑似夹带跨期隐源实情，请只提炼通用裁决门道（不含具体暗案或限知实情）' };
        }
      }
    }

    if (normCombined.length >= shingleLen && ((shingleMap && typeof shingleMap === 'object') || (shingleHashMap && typeof shingleHashMap === 'object'))) {
      for (var si = 0; si <= normCombined.length - shingleLen; si++) {
        var sub = normCombined.slice(si, si + shingleLen);
        if (shingleMap && Object.prototype.hasOwnProperty.call(shingleMap, sub)) {
          return { ok: false, reason: '心得疑似节录暗事或限知实情片段，请只提炼通用裁决门道（不含具体暗案、隐排期、私密记量说明或密闻正文）' };
        }
        if (shingleHashMap && Object.prototype.hasOwnProperty.call(shingleHashMap, hashLeakToken(sub))) {
          return { ok: false, reason: '心得疑似节录跨期暗事或限知实情片段，请只提炼通用裁决门道（不含具体暗案、隐排期、私密记量说明或密闻正文）' };
        }
      }
    }
    return { ok: true };
  }

  function addInsight(game, cfg, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪' };
    input = input || {};
    var check = checkInsightHardRules(input, null);
    if (!check.ok) return check;
    var name = str(input.name);
    var when = str(input.when);
    var body = str(input.body);
    var replaceTarget = str(input.replace);

    var sources = arr(input.sources).map(str).filter(Boolean).slice(0, 12);
    if (!sources.length) return { ok: false, reason: '每条心得须注明出处（sources：哪次推演、哪件或哪几张回执）' };

    if (!Array.isArray(game._refereeInsights)) {
      game._refereeInsights = []; // arch-ok TM.Referee.Prompt owns campaign-local referee insights store
    }
    var list = game._refereeInsights;
    var existingIdx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && str(list[i].name) === name) { existingIdx = i; break; }
    }
    var replaceIdx = -1;
    if (replaceTarget) {
      for (var ri = 0; ri < list.length; ri++) {
        if (list[ri] && (str(list[ri].id) === replaceTarget || str(list[ri].name) === replaceTarget)) {
          replaceIdx = ri;
          break;
        }
      }
      if (replaceIdx < 0) {
        return { ok: false, reason: '指定的替换目标心得「' + replaceTarget + '」不存在，无法合并替换' };
      }
    }
    var cap = insightCapOf(game, cfg);
    var willReplaceSlot = existingIdx >= 0 || replaceIdx >= 0;
    if (!willReplaceSlot && list.length >= cap) {
      return { ok: false, reason: '本局心得已达上限（' + list.length + '/' + cap + '），请传 replace 指定合并/淘汰旧心得，或在设置调高上限' };
    }
    var turn = Number(game.turn) || 0;
    var slotIdx = existingIdx >= 0 ? existingIdx : replaceIdx;
    var insightId = existingIdx >= 0 && list[existingIdx].id ? str(list[existingIdx].id) : '';
    if (!insightId) {
      var usedIds = Object.create(null);
      var maxSeq = Number(game._refereeInsightSeq) || 0;
      for (var ui = 0; ui < list.length; ui++) {
        var eid = list[ui] && str(list[ui].id);
        if (!eid) continue;
        usedIds[eid] = true;
        var mSeq = /^ins_\d+_(\d+)$/.exec(eid);
        if (mSeq) maxSeq = Math.max(maxSeq, Number(mSeq[1]) || 0);
      }
      var nextSeq = maxSeq + 1;
      insightId = 'ins_' + turn + '_' + nextSeq;
      while (usedIds[insightId]) {
        nextSeq++;
        insightId = 'ins_' + turn + '_' + nextSeq;
      }
      game._refereeInsightSeq = nextSeq; // arch-ok TM.Referee.Prompt tracks monotonic insight sequence
    }
    var record = {
      id: insightId,
      name: name,
      when: when,
      body: body,
      sources: sources,
      turn: turn,
      updatedTurn: turn,
      _rev: (existingIdx >= 0 ? (Number(list[existingIdx]._rev) || 0) : 0) + 1
    };
    var replacedName = '';
    if (existingIdx >= 0) {
      record.createdTurn = list[existingIdx].createdTurn != null ? list[existingIdx].createdTurn : turn;
      list[existingIdx] = record; // arch-ok TM.Referee.Prompt updates existing insight in place
      if (replaceIdx >= 0 && replaceIdx !== existingIdx) {
        replacedName = str(list[replaceIdx] && list[replaceIdx].name);
        list.splice(replaceIdx, 1); // arch-ok TM.Referee.Prompt merges replaced insight into updated entry
      }
    } else if (replaceIdx >= 0) {
      replacedName = str(list[replaceIdx] && list[replaceIdx].name);
      record.createdTurn = turn;
      list[replaceIdx] = record; // arch-ok TM.Referee.Prompt replaces retired insight in place without exceeding cap
    } else {
      record.createdTurn = turn;
      list.push(record); // arch-ok TM.Referee.Prompt appends validated insight
    }
    return {
      ok: true,
      updated: existingIdx >= 0,
      replaced: replacedName || null,
      insight: clone(record),
      count: list.length,
      cap: cap
    };
  }

  function findInsightIndexById(list, id) {
    var target = str(id);
    if (!target || !Array.isArray(list)) return -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && str(list[i].id) === target) return i;
    }
    return -1;
  }

  function updateInsightByIdInPlace(game, targetId, payload, replaceIdToRemove) {
    if (!game || !Array.isArray(game._refereeInsights)) return { ok: false, reason: '本局尚无心得' };
    var list = game._refereeInsights;
    var idx = findInsightIndexById(list, targetId);
    if (idx < 0) return { ok: false, reason: '原心得已被删除或清空，跳过过期更新' };
    var check = checkInsightHardRules(payload, null);
    if (!check.ok) return check;
    var sources = arr(payload.sources).map(str).filter(Boolean).slice(0, 12);
    if (!sources.length) return { ok: false, reason: '每条心得须注明出处（sources）' };
    var turn = Number(game.turn) || 0;
    var prev = list[idx];
    var rec = {
      id: str(prev.id),
      name: str(payload.name),
      when: str(payload.when),
      body: str(payload.body),
      sources: sources,
      turn: turn,
      createdTurn: prev.createdTurn != null ? prev.createdTurn : turn,
      updatedTurn: turn,
      _rev: (Number(prev._rev) || 0) + 1
    };
    list[idx] = rec; // arch-ok TM.Referee.Prompt updates targeted pre-existing insight by stable id
    if (str(replaceIdToRemove) && str(replaceIdToRemove) !== rec.id) {
      var rIdx = findInsightIndexById(list, replaceIdToRemove);
      if (rIdx >= 0) list.splice(rIdx, 1); // arch-ok TM.Referee.Prompt removes merged replacement insight by stable id
    }
    return { ok: true, updated: true, insight: clone(rec), count: list.length };
  }

  /**
   * 收工提交时增量应用已核准的心得操作队列到此刻最新的 game._refereeInsights：
   * 绝不整表覆写；对既有心得的更新严格按稳定前置 ID/版本核对，若暂停期间被玩家删除、清空或替换为新条，
   * 绝不把冲突更新退化为新建或误覆盖同名新条。
   */
  function applyInsightOps(game, cfg, ops) {
    var applied = [];
    var skipped = [];
    if (!game || typeof game !== 'object' || !Array.isArray(ops) || !ops.length) {
      return { applied: applied, skipped: skipped, count: listInsights(game).length };
    }
    var createdByStage = Object.create(null);
    var updatedInBatch = Object.create(null);

    ops.forEach(function(op) {
      if (!op || typeof op !== 'object' || !op.input) return;
      var payload = clone(op.input);
      var mode = str(op.mode);

      // 兼容不带 mode 的旧格式调用
      if (!mode) {
        var rLegacy = addInsight(game, cfg, payload);
        if (!rLegacy.ok && str(payload.replace)) {
          var curL = listInsights(game);
          var capL = insightCapOf(game, cfg);
          var sameL = curL.some(function(x) { return str(x.name) === str(payload.name); });
          if (sameL || curL.length < capL) {
            delete payload.replace;
            rLegacy = addInsight(game, cfg, payload);
          }
        }
        if (rLegacy.ok) applied.push(rLegacy.insight);
        else skipped.push({ name: str(payload.name), reason: str(rLegacy.reason) });
        return;
      }

      var resolvedReplaceId = '';
      var replaceVersionConflict = false;
      var livePre = Array.isArray(game._refereeInsights) ? game._refereeInsights : [];
      if (str(op.replaceStagedKey) && createdByStage[str(op.replaceStagedKey)]) {
        resolvedReplaceId = createdByStage[str(op.replaceStagedKey)];
      } else if (str(op.replaceId)) {
        var repId = str(op.replaceId);
        var repIdx = findInsightIndexById(livePre, repId);
        if (repIdx >= 0) {
          if (str(op.replaceTargetVersion) && !updatedInBatch[repId] && insightVersionOf(livePre[repIdx]) !== str(op.replaceTargetVersion)) {
            replaceVersionConflict = true;
          } else {
            resolvedReplaceId = repId;
          }
        }
      }

      if (replaceVersionConflict) {
        skipped.push({ name: str(payload.name), replaceId: str(op.replaceId), reason: '被替换的原心得版本已变更，跳过冲突合并替换' });
        return;
      }

      if (mode === 'update') {
        var tid = str(op.targetId);
        var listNow = Array.isArray(game._refereeInsights) ? game._refereeInsights : [];
        var hitIdx = findInsightIndexById(listNow, tid);
        if (hitIdx < 0) {
          skipped.push({ name: str(payload.name), targetId: tid, reason: '原心得已被玩家删除或清空，跳过过期更新' });
          return;
        }
        if (str(op.targetVersion) && !updatedInBatch[tid] && insightVersionOf(listNow[hitIdx]) !== str(op.targetVersion)) {
          skipped.push({ name: str(payload.name), targetId: tid, reason: '原心得版本已变更，跳过冲突更新' });
          return;
        }
        var rUpd = updateInsightByIdInPlace(game, tid, payload, resolvedReplaceId);
        if (rUpd.ok) {
          updatedInBatch[tid] = true;
          applied.push(rUpd.insight);
        } else {
          skipped.push({ name: str(payload.name), targetId: tid, reason: str(rUpd.reason) });
        }
        return;
      }

      if (mode === 'update-staged') {
        var sk = str(op.stagedKey);
        var mappedId = createdByStage[sk];
        if (!mappedId) {
          skipped.push({ name: str(payload.name), reason: '前置暂存心得未落盘，跳过后续更新' });
          return;
        }
        var rStg = updateInsightByIdInPlace(game, mappedId, payload, resolvedReplaceId);
        if (rStg.ok) applied.push(rStg.insight);
        else skipped.push({ name: str(payload.name), reason: str(rStg.reason) });
        return;
      }

      // mode === 'create'：新增心得（不得误覆写暂停期间外部新建的同名非本批心得）
      var liveNow = Array.isArray(game._refereeInsights) ? game._refereeInsights : [];
      var nameCollision = liveNow.some(function(x) { return x && str(x.name) === str(payload.name); });
      if (nameCollision) {
        skipped.push({ name: str(payload.name), reason: '当前已存在同名心得，跳过冲突新建' });
        return;
      }
      var hasLiveReplace = resolvedReplaceId && findInsightIndexById(liveNow, resolvedReplaceId) >= 0;
      if (hasLiveReplace) {
        payload.replace = resolvedReplaceId;
      } else {
        delete payload.replace;
      }
      var capNow = insightCapOf(game, cfg);
      if (!hasLiveReplace && liveNow.length >= capNow) {
        skipped.push({ name: str(payload.name), reason: '本局心得已达上限（' + liveNow.length + '/' + capNow + '），跳过新增' });
        return;
      }
      var rNew = addInsight(game, cfg, payload);
      if (rNew.ok) {
        if (str(op.stagedKey) && rNew.insight && rNew.insight.id) {
          createdByStage[str(op.stagedKey)] = str(rNew.insight.id);
        }
        applied.push(rNew.insight);
      } else {
        skipped.push({ name: str(payload.name), reason: str(rNew.reason) });
      }
    });
    return { applied: applied, skipped: skipped, count: listInsights(game).length };
  }

  function removeInsight(game, idOrName) {
    if (!game || !Array.isArray(game._refereeInsights)) return { ok: false, reason: '本局尚无心得' };
    var target = str(idOrName);
    if (!target) return { ok: false, reason: '须指定要删除的心得编号或名称' };
    var list = game._refereeInsights;
    var hitIdx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && str(list[i].id) === target) { hitIdx = i; break; }
    }
    if (hitIdx < 0) {
      for (var j = 0; j < list.length; j++) {
        if (list[j] && str(list[j].name) === target) { hitIdx = j; break; }
      }
    }
    if (hitIdx < 0) return { ok: false, reason: '未找到心得「' + target + '」' };
    var next = list.slice(0, hitIdx).concat(list.slice(hitIdx + 1));
    game._refereeInsights = next; // arch-ok TM.Referee.Prompt deletes user/referee insight
    return { ok: true, remaining: next.length };
  }

  function clearInsights(game) {
    if (!game || typeof game !== 'object') return 0;
    var n = Array.isArray(game._refereeInsights) ? game._refereeInsights.length : 0;
    game._refereeInsights = []; // arch-ok TM.Referee.Prompt clears insights on user request
    return n;
  }

  function getMemo(game) {
    var m = game && game._refereeMemo;
    if (!m || typeof m !== 'object') return null;
    return clone(m);
  }

  var STATE_BOARD_PROMISE_CAP = 8;
  var STATE_BOARD_LOOP_CAP = 12;

  function saveMemo(game, input) {
    if (!game || typeof game !== 'object') return { ok: false, reason: '当前世界未就绪' };
    input = input || {};
    var cleanList = function(xs, maxItems, maxChars) {
      var mapped = arr(xs).map(str).filter(Boolean).map(function(s) { return s.slice(0, maxChars); });
      return maxItems > 0 ? mapped.slice(0, maxItems) : mapped;
    };
    var memo = {
      turn: Number(game.turn) || 0,
      ts: Date.now(),
      summary: str(input.summary).slice(0, 600),
      mood: str(input.mood).slice(0, 60),
      foreshadowing: cleanList(input.foreshadowing, 12, 160),
      trends: cleanList(input.trends, 10, 160),
      openThreads: cleanList(input.openThreads, 0, 160),
      unfulfilledPromises: cleanList(input.unfulfilledPromises, 0, 80),
      resolvedPromises: cleanList(input.resolvedPromises, 0, 80),
      resolvedThreads: cleanList(input.resolvedThreads, 0, 80),
      openThreadsSpecified: input.openThreadsSpecified === true,
      sources: cleanList(input.sources, 24, 48),
      author: input.author === 'model' ? 'model' : 'fallback'
    };
    if (!memo.summary && !memo.foreshadowing.length && !memo.trends.length && !memo.openThreads.length && !memo.unfulfilledPromises.length) {
      return { ok: false, reason: '记要内容为空，未写入' };
    }
    game._refereeMemo = memo; // arch-ok TM.Referee.Prompt owns referee turn memo persistence
    return { ok: true, memo: clone(memo) };
  }

  function extractSeqFromBoardId(id, prefix) {
    var re = new RegExp('^' + prefix + '_(?:t?\\d+_)?(\\d+)$');
    var m = re.exec(str(id));
    return m ? (Number(m[1]) || 0) : 0;
  }

  function collectAliveBoardRecords(sb, listKey, recKey, expKey, prefix, turn) {
    if (!sb || typeof sb !== 'object') return { records: [], maxSeq: 0 };
    var sbTurn = Number(sb.turn) || 0;
    var defaultExp = sb.expiresAt != null ? Number(sb.expiresAt) : (sb.turn != null ? sbTurn + 5 : turn + 5);
    var expMap = sb[expKey] && typeof sb[expKey] === 'object' ? sb[expKey] : null;
    var rawRecs = Array.isArray(sb[recKey]) ? sb[recKey] : [];
    var rawList = arr(sb[listKey]);
    var usedIds = Object.create(null);
    var usedRecIdx = Object.create(null);
    var maxSeq = Number(sb[prefix === 'pr' ? '_promiseSeq' : '_loopSeq']) || 0;

    rawRecs.forEach(function(r) {
      if (!r || !str(r.id)) return;
      maxSeq = Math.max(maxSeq, extractSeqFromBoardId(r.id, prefix));
    });

    // 整板已过有效期（§6.5 R3 五回合失效）时，全部旧承诺与未了之线自然淘汰（仍保留 maxSeq 防编号回退）
    if (defaultExp != null && isFinite(defaultExp) && defaultExp < turn) {
      return { records: [], maxSeq: maxSeq };
    }

    function allocDeterministicId(idx) {
      var cand = prefix + '_t' + Math.max(0, sbTurn) + '_' + (idx + 1);
      var bump = idx + 1;
      while (usedIds[cand]) {
        bump++;
        cand = prefix + '_t' + Math.max(0, sbTurn) + '_' + bump;
      }
      maxSeq = Math.max(maxSeq, bump);
      return cand;
    }

    var out = [];
    rawList.forEach(function(item, idx) {
      var text = str(item);
      if (!text) return;
      var matchedRec = null;
      if (rawRecs[idx] && str(rawRecs[idx].text) === text && !usedRecIdx[idx]) {
        matchedRec = rawRecs[idx];
        usedRecIdx[idx] = true;
      } else {
        for (var ri = 0; ri < rawRecs.length; ri++) {
          if (usedRecIdx[ri] || !rawRecs[ri]) continue;
          if (str(rawRecs[ri].text) === text) {
            matchedRec = rawRecs[ri];
            usedRecIdx[ri] = true;
            break;
          }
        }
      }
      var exp = matchedRec && matchedRec.expiresAt != null
        ? Number(matchedRec.expiresAt)
        : ((expMap && expMap[text] != null) ? Number(expMap[text]) : defaultExp);
      if (exp != null && isFinite(exp) && exp < turn) return;

      var rid = matchedRec && str(matchedRec.id) && !usedIds[str(matchedRec.id)]
        ? str(matchedRec.id)
        : allocDeterministicId(idx);
      usedIds[rid] = true;
      maxSeq = Math.max(maxSeq, extractSeqFromBoardId(rid, prefix));
      out.push({
        id: rid,
        text: text,
        createdTurn: matchedRec && matchedRec.createdTurn != null ? Number(matchedRec.createdTurn) : sbTurn,
        expiresAt: (exp != null && isFinite(exp)) ? exp : (turn + 5)
      });
    });
    return { records: out, maxSeq: maxSeq };
  }

  function formatBoardRecordRef(rec) {
    return '[' + rec.id + '] ' + rec.text;
  }

  /**
   * 严格核销匹配：仅接受稳定编号（精确匹配 ID，兼容 [id] 写法）或完整原文精确匹配；
   * 模糊/部分词若命中多项或仅部分命中，一律拒绝并列出候选稳定编号与完整原文，绝不静默删多项。
   */
  function matchResolvedBoardTargets(aliveRecords, rawTargets, paramName, itemLabel) {
    var matchedIds = Object.create(null);
    var unmatched = [];
    var targets = arr(rawTargets).map(str).filter(Boolean);
    for (var i = 0; i < targets.length; i++) {
      var raw = targets[i];
      var bareId = raw.replace(/^\[([^\]]+)\]$/, '$1').trim();

      var byId = aliveRecords.filter(function(r) { return r.id === raw || r.id === bareId; });
      if (byId.length === 1) {
        matchedIds[byId[0].id] = true;
        continue;
      }

      var nr = normalizeLeakNeedle(raw);
      var byExact = nr
        ? aliveRecords.filter(function(r) { return normalizeLeakNeedle(r.text) === nr; })
        : aliveRecords.filter(function(r) { return r.text === raw; });
      if (byExact.length === 1) {
        matchedIds[byExact[0].id] = true;
        continue;
      }
      if (byExact.length > 1) {
        return {
          ok: false,
          code: 'ambiguous-match',
          reason: paramName + ' 中的「' + raw + '」命中多条同名' + itemLabel + '（' +
            byExact.map(formatBoardRecordRef).join('、') + '），请改传稳定编号明确指定。'
        };
      }

      var partial = nr.length >= 2
        ? aliveRecords.filter(function(r) {
          var nt = normalizeLeakNeedle(r.text);
          return nt && (nt.indexOf(nr) >= 0 || nr.indexOf(nt) >= 0);
        })
        : [];
      if (partial.length > 1) {
        return {
          ok: false,
          code: 'ambiguous-match',
          reason: paramName + ' 中的「' + raw + '」同时匹配 ' + partial.length + ' 条' + itemLabel + '（' +
            partial.map(formatBoardRecordRef).join('、') + '），请改传稳定编号或完整原文明确指定，不可模糊核销。'
        };
      }
      if (partial.length === 1) {
        return {
          ok: false,
          code: 'imprecise-match',
          reason: paramName + ' 中的「' + raw + '」仅部分匹配' + itemLabel + ' ' + formatBoardRecordRef(partial[0]) +
            '（非稳定编号亦非完整原文），请改传稳定编号 [' + partial[0].id + '] 或完整原文确认核销。'
        };
      }
      unmatched.push(raw);
    }
    return { ok: true, matchedIds: matchedIds, unmatched: unmatched };
  }

  /**
   * 统一规划与校验 _stateBoard 收工承接（由 writeMemo 与 commitMemoToLegacyLedgers 共用，单一真相来源）：
   *   - 淘汰已到期项；
   *   - 对模型显式 resolvedPromises / resolvedThreads 执行严格唯一匹配，歧义/过宽即拒；
   *   - 对未到期保留项 + 本期新增去重项做容量硬核验，超额绝不静默丢账。
   */
  function planStateBoardCloseout(game, input) {
    input = input || {};
    var turn = Number(input.turn != null ? input.turn : (game && game.turn)) || 0;
    var isFallback = input.author !== 'model';
    var prevSb = game && game._stateBoard && typeof game._stateBoard === 'object' ? game._stateBoard : null;
    var prevDefaultExp = prevSb
      ? (prevSb.expiresAt != null ? Number(prevSb.expiresAt) : (prevSb.turn != null ? Number(prevSb.turn) + 5 : turn + 5))
      : (turn + 5);
    var prevSbAlive = !!(prevSb && (!isFinite(prevDefaultExp) || prevDefaultExp >= turn));

    var pInfo = collectAliveBoardRecords(prevSb, 'unfulfilled_promises', '_promiseRecords', '_promiseExpires', 'pr', turn);
    var lInfo = collectAliveBoardRecords(prevSb, 'open_loops', '_loopRecords', '_loopExpires', 'lp', turn);
    var alivePromises = pInfo.records;
    var aliveLoops = lInfo.records;

    var resolvedPromises = arr(input.resolvedPromises).map(str).filter(Boolean);
    var resolvedThreads = arr(input.resolvedThreads).map(str).filter(Boolean);
    var newPromisesRaw = arr(input.unfulfilledPromises).map(str).filter(Boolean).map(function(s) { return s.slice(0, 80); });
    var newThreadsRaw = arr(input.openThreads).map(str).filter(Boolean).map(function(s) { return s.slice(0, 160); });

    var pMatch = { ok: true, matchedIds: Object.create(null), unmatched: [] };
    var lMatch = { ok: true, matchedIds: Object.create(null), unmatched: [] };
    if (!isFallback) {
      pMatch = matchResolvedBoardTargets(alivePromises, resolvedPromises, 'resolvedPromises', '待兑现承诺');
      if (!pMatch.ok) return pMatch;
      lMatch = matchResolvedBoardTargets(aliveLoops, resolvedThreads, 'resolvedThreads', '未了之线');
      if (!lMatch.ok) return lMatch;
    }

    var keptPromises = alivePromises.filter(function(p) { return !pMatch.matchedIds[p.id]; });
    var resolvedPromiseCount = alivePromises.length - keptPromises.length;

    // 合并待兑现承诺：同文续期不重复占位，全新项单调分配稳定 ID；绝不静默丢弃超额新项
    var nextPSeq = pInfo.maxSeq;
    var mergedPromises = keptPromises.map(function(p) { return Object.assign({}, p); });
    var pSeen = Object.create(null);
    mergedPromises.forEach(function(p) {
      var k = normalizeLeakNeedle(p.text) || p.text;
      pSeen[k] = p;
    });
    var addedPromises = [];
    newPromisesRaw.forEach(function(text) {
      var k = normalizeLeakNeedle(text) || text;
      if (pSeen[k]) {
        pSeen[k].expiresAt = turn + 5;
        return;
      }
      var rec = { id: 'pr_' + turn + '_' + (++nextPSeq), text: text, createdTurn: turn, expiresAt: turn + 5 };
      pSeen[k] = rec;
      mergedPromises.push(rec);
      addedPromises.push(rec);
    });

    if (!isFallback && addedPromises.length > 0 && mergedPromises.length > STATE_BOARD_PROMISE_CAP) {
      var overP = mergedPromises.length - STATE_BOARD_PROMISE_CAP;
      return {
        ok: false,
        code: 'promise-capacity-exceeded',
        reason: '待兑现承诺合并后共 ' + mergedPromises.length + ' 条（留存未到期旧承诺 ' + keptPromises.length + ' 条 + 本期新增 ' + addedPromises.length +
          ' 条），超出容量上限 ' + STATE_BOARD_PROMISE_CAP + ' 条（多出 ' + overP + ' 条），未写入以免丢账。' +
          (keptPromises.length ? '当前留存旧承诺：' + keptPromises.map(formatBoardRecordRef).join('；') + '。' : '') +
          '请先经 resolvedPromises 按编号或完整原文结清已兑现项，或精简本次 unfulfilledPromises 后重试。'
      };
    }

    // 合并未了之线：兜底承接全部旧线；显式 resolvedThreads 淘汰指定旧线并合并新线；未传 openThreads 时保留旧线；显式传 openThreads 且未传 resolvedThreads 时以新线替换
    var nextLSeq = lInfo.maxSeq;
    var baseLoops;
    var extraLoops;
    if (isFallback) {
      baseLoops = [];
      extraLoops = newThreadsRaw.concat(aliveLoops);
    } else if (resolvedThreads.length > 0) {
      var keptLoops = aliveLoops.filter(function(l) { return !lMatch.matchedIds[l.id]; });
      baseLoops = keptLoops;
      extraLoops = newThreadsRaw;
    } else if (!input.openThreadsSpecified && newThreadsRaw.length === 0) {
      baseLoops = aliveLoops;
      extraLoops = [];
    } else {
      baseLoops = [];
      extraLoops = newThreadsRaw;
    }

    var mergedLoops = [];
    var lSeen = Object.create(null);
    var addedLoopCount = 0;
    baseLoops.forEach(function(l) {
      var k = normalizeLeakNeedle(l.text) || l.text;
      if (lSeen[k]) return;
      var rec = Object.assign({}, l);
      lSeen[k] = rec;
      mergedLoops.push(rec);
    });
    extraLoops.forEach(function(item) {
      var isObj = item && typeof item === 'object';
      var text = str(isObj ? item.text : item);
      if (!text) return;
      var k = normalizeLeakNeedle(text) || text;
      if (lSeen[k]) {
        if (!isObj) lSeen[k].expiresAt = turn + 5;
        return;
      }
      var rec = isObj
        ? Object.assign({}, item)
        : { id: 'lp_' + turn + '_' + (++nextLSeq), text: text, createdTurn: turn, expiresAt: turn + 5 };
      lSeen[k] = rec;
      mergedLoops.push(rec);
      if (!isObj) addedLoopCount++;
    });

    if (!isFallback && addedLoopCount > 0 && mergedLoops.length > STATE_BOARD_LOOP_CAP) {
      var overL = mergedLoops.length - STATE_BOARD_LOOP_CAP;
      return {
        ok: false,
        code: 'thread-capacity-exceeded',
        reason: '未了之线合并后共 ' + mergedLoops.length + ' 条，超出容量上限 ' + STATE_BOARD_LOOP_CAP + ' 条（多出 ' + overL +
          ' 条），未写入以免丢账。请精简 openThreads 或先经 resolvedThreads 核销已结线索后重试。'
      };
    }

    var promiseExpires = Object.create(null);
    mergedPromises.forEach(function(p) { promiseExpires[p.text] = p.expiresAt; });
    var loopExpires = Object.create(null);
    mergedLoops.forEach(function(l) { loopExpires[l.text] = l.expiresAt; });

    return {
      ok: true,
      prevSbAlive: prevSbAlive,
      prevSb: prevSb,
      promises: mergedPromises,
      loops: mergedLoops,
      promiseExpires: promiseExpires,
      loopExpires: loopExpires,
      nextPromiseSeq: nextPSeq,
      nextLoopSeq: nextLSeq,
      resolvedPromiseCount: resolvedPromiseCount,
      addedPromiseCount: addedPromises.length,
      unmatchedPromises: pMatch.unmatched,
      unmatchedThreads: lMatch.unmatched,
      promiseCap: STATE_BOARD_PROMISE_CAP,
      loopCap: STATE_BOARD_LOOP_CAP
    };
  }

  function entryTextOf(entry) {
    if (typeof entry === 'string') return str(entry);
    if (!entry || typeof entry !== 'object') return '';
    return str(entry.content || entry.text || entry.summary);
  }

  function compactBucket(list, turn, threshold, label) {
    if (!Array.isArray(list) || list.length <= threshold) {
      return { list: list, compacted: false, removed: 0 };
    }
    var keepRecent = Math.max(4, Math.floor(threshold * 0.5));
    var cut = Math.max(1, list.length - keepRecent);
    var head = list.slice(0, cut);
    var tail = list.slice(cut);
    var firstT = Number(head[0] && head[0].turn) || 0;
    var lastT = Number(head[head.length - 1] && head[head.length - 1].turn) || turn;
    var joined = head.map(function(e) {
      var t = Number(e && e.turn) || 0;
      var txt = entryTextOf(e).replace(/^【(?:裁判收工整理|裁判伏笔整理|本地兜底压缩)[^】]*】/, '').slice(0, 72);
      return txt ? ((t > 0 ? 'T' + t + ':' : '') + txt) : '';
    }).filter(Boolean).join('｜').slice(0, 960);
    var summaryRow = {
      turn: turn,
      type: 'compressed',
      priority: 'high',
      content: '【' + label + '·T' + firstT + '~T' + lastT + '】' + (joined || '早期条目已归并'),
      _refereeCompact: true
    };
    return { list: [summaryRow].concat(tail), compacted: true, removed: head.length };
  }

  /**
   * 将裁判收工记要双向同步至既有旧记忆账（GM._aiMemory / GM._foreshadows / GM._stateBoard），
   * 并在对应账目超过水位时顺手归并压缩（tuiyan-liangfen.md §3.19）。
   * 仅作 AI 推演记忆交接（切回旧式 LLM 时 sc05/sc1 可读），绝不写入玩家公开史记或界面。
   */
  function commitMemoToLegacyLedgers(game, memo, opts) {
    opts = opts || {};
    if (!game || typeof game !== 'object' || !memo || typeof memo !== 'object') {
      return { ok: false, compacted: { aiMemory: false, foreshadows: false, conv: false } };
    }
    var turn = Number(memo.turn != null ? memo.turn : game.turn) || 0;
    var cp = null;
    if (typeof global.getCompressionParams === 'function') {
      try { cp = global.getCompressionParams(); } catch (_cpErr) { cp = null; }
    }
    var wm = opts.watermarks || {};
    var memThreshold = Number(wm.aiMemory) > 0 ? Number(wm.aiMemory) : Math.max(20, Number(cp && cp.memHardLimit) || 60);
    var foreThreshold = Number(wm.foreshadows) > 0 ? Number(wm.foreshadows) : Math.max(15, Number(cp && cp.foreHardLimit) || 40);
    var convThreshold = Number(wm.conv) > 0 ? Number(wm.conv) : Math.max(16, Number(cp && cp.maxConv) || 24);
    var sources = arr(memo.sources).map(str).filter(Boolean).slice(0, 12);

    var compacted = { aiMemory: false, foreshadows: false, conv: false };

    // 1. GM._aiMemory（同回合先清旧裁判记要再写，防重复；超水位顺手归并）
    var memParts = [];
    if (str(memo.summary)) memParts.push(str(memo.summary));
    if (arr(memo.trends).length) memParts.push('大势：' + arr(memo.trends).map(str).filter(Boolean).join('；'));
    var memText = memParts.join('｜').slice(0, 480);
    if (memText) {
      var prevMem = Array.isArray(game._aiMemory) ? game._aiMemory.filter(function(m) {
        return !(m && Number(m.turn) === turn && m._refereeMemo === true);
      }) : [];
      prevMem.push({
        turn: turn,
        content: memText,
        type: 'turn',
        priority: 'high',
        _refereeMemo: true,
        sources: sources.slice()
      });
      var mc = compactBucket(prevMem, turn, memThreshold, '裁判收工整理');
      compacted.aiMemory = mc.compacted;
      game._aiMemory = mc.list; // arch-ok TM.Referee.Prompt syncs closing memo to shared _aiMemory ledger
    }

    // 2. GM._foreshadows（同回合去重 + 追加本次伏笔 + 超水位顺手归并）
    var foreItems = arr(memo.foreshadowing).map(str).filter(Boolean).slice(0, 12);
    if (foreItems.length || (Array.isArray(game._foreshadows) && game._foreshadows.length > foreThreshold)) {
      var prevFore = Array.isArray(game._foreshadows) ? game._foreshadows.filter(function(f) {
        return !(f && Number(f.turn) === turn && f._refereeMemo === true);
      }) : [];
      foreItems.forEach(function(item) {
        prevFore.push({
          turn: turn,
          content: item.slice(0, 160),
          type: 'mystery',
          priority: 'high',
          _refereeMemo: true,
          sources: sources.slice()
        });
      });
      var fc = compactBucket(prevFore, turn, foreThreshold, '裁判伏笔整理');
      compacted.foreshadows = fc.compacted;
      game._foreshadows = fc.list; // arch-ok TM.Referee.Prompt syncs closing foreshadows to shared _foreshadows ledger
    }

    // 3. GM._stateBoard（兼容旧式 sc1/sc25c 上回合状态盘读取：GM._stateBoard.turn === GM.turn - 1）
    //    与 writeMemo 共用 planStateBoardCloseout：严格稳定 ID/完整原文核销，严禁模糊多删或超额静默丢账。
    var isFallback = memo.author !== 'model';
    var sbPlan = planStateBoardCloseout(game, Object.assign({}, memo, { turn: turn, author: isFallback ? 'fallback' : 'model' }));
    if (!sbPlan.ok) {
      return { ok: false, code: sbPlan.code, reason: sbPlan.reason, compacted: compacted };
    }
    var prevSb = sbPlan.prevSb;
    var prevSbAlive = sbPlan.prevSbAlive;
    var promiseTexts = sbPlan.promises.map(function(p) { return p.text; });
    var loopTexts = sbPlan.loops.map(function(l) { return l.text; });

    var nextMood = str(memo.mood) || (prevSbAlive ? str(prevSb.mood) : '');
    var nextSummary = str(memo.summary) || (prevSbAlive ? str(prevSb.recent_summary) : '');
    if (nextSummary || loopTexts.length || promiseTexts.length || nextMood) {
      game._stateBoard = { // arch-ok TM.Referee.Prompt syncs closing memo to shared _stateBoard for mode switch compatibility
        turn: turn,
        ts: Date.now(),
        expiresAt: turn + 5,
        mood: nextMood.slice(0, 60),
        recent_summary: nextSummary.slice(0, 250),
        open_loops: loopTexts,
        unfulfilled_promises: promiseTexts,
        _promiseRecords: clone(sbPlan.promises),
        _loopRecords: clone(sbPlan.loops),
        _promiseSeq: sbPlan.nextPromiseSeq,
        _loopSeq: sbPlan.nextLoopSeq,
        _promiseExpires: sbPlan.promiseExpires,
        _loopExpires: sbPlan.loopExpires,
        _referee: true,
        _author: isFallback ? 'fallback' : 'model',
        sources: sources.slice()
      };
    }

    // 4. GM.conv（仅超过水位时收工顺手压缩早期对话，没到水位一字不动）
    if (Array.isArray(game.conv) && game.conv.length > convThreshold) {
      var half = Math.max(1, Math.floor(game.conv.length / 2));
      var oldConv = game.conv.slice(0, half);
      var keepConv = game.conv.slice(half);
      var convJoined = oldConv.map(function(c) {
        if (!c || typeof c !== 'object') return '';
        var role = str(c.role);
        var txt = str(c.content).replace(/^【早期对话压缩摘要】/, '').slice(0, 80);
        return txt ? ((role ? role + ':' : '') + txt) : '';
      }).filter(Boolean).join('｜').slice(0, 960);
      game.conv = [{ role: 'system', content: '【早期对话压缩摘要】' + (convJoined || '早期对话已归并'), _refereeCompact: true }].concat(keepConv); // arch-ok TM.Referee.Prompt compacts oversized legacy conv at referee closeout
      compacted.conv = true;
    }

    return { ok: true, compacted: compacted };
  }

  function listRulePacks(game) {
    var out = RULE_PACKS.map(function(p) {
      return { name: p.name, label: p.label, when: p.when, origin: 'official' };
    });
    listInsights(game).forEach(function(ins) {
      out.push({ name: ins.name, label: ins.name, when: ins.when, origin: 'insight', id: ins.id, turn: ins.updatedTurn });
    });
    return out;
  }

  function getRulePack(game, name) {
    var key = str(name);
    if (!key) return null;
    if (Object.prototype.hasOwnProperty.call(PACK_BY_NAME, key)) {
      var p = PACK_BY_NAME[key];
      return { name: p.name, label: p.label, when: p.when, body: p.body, origin: 'official' };
    }
    var list = listInsights(game);
    for (var i = 0; i < list.length; i++) {
      if (str(list[i].name) === key || str(list[i].id) === key) {
        return {
          name: list[i].name,
          label: list[i].name,
          when: list[i].when,
          body: list[i].body + (list[i].sources && list[i].sources.length ? '\n（出处：' + list[i].sources.join('；') + '）' : ''),
          origin: 'insight'
        };
      }
    }
    return null;
  }

  /**
   * 供子裁判分办预展开相关官方规矩包（tuiyan-liangfen.md §3.8、§3.10）
   */
  function rulesForItems(items) {
    var blob = arr(items).map(function(it) {
      return [str(it && it.title), str(it && it.note), arr(it && it.keys).join(' ')].join(' ');
    }).join('\n');
    if (!blob.trim()) return '';
    var matched = RULE_PACKS.filter(function(p) { return p.keywords.test(blob); });
    if (!matched.length) return '';
    return matched.slice(0, 3).map(function(p) {
      return '【规矩包·' + p.label + '（' + p.name + '）】\n' + p.body;
    }).join('\n\n');
  }

  // ─── 层0：问天在册指令提取（与 tm-endturn-prompt.js:259 同口径） ───
  function activeDirectives(game) {
    var raw = game && Array.isArray(game._playerDirectives) ? game._playerDirectives : [];
    return raw.filter(function(d) {
      if (!d || typeof d !== 'object') return false;
      if (d._absolute || d.type === 'rule' || d.type === 'correction') return true;
      if (d.category !== 'hardChange' && !d._oneshot) return true;
      if (d._undone || d._consumed) return false;
      var receipts = d.operationReceipts;
      if (Array.isArray(receipts) && receipts.length) {
        if (Array.isArray(d.operations) && d.operations.length !== receipts.length) return true;
        return !receipts.every(function(r) { return r && r.ok === true && !r.rolledBack && !(r.result && r.result.verified === false); });
      }
      var writes = Array.isArray(d.hardChanges) && d.hardChanges.length ? d.hardChanges : d.hardChange ? [d.hardChange] : [];
      if (writes.some(function(x) { return x && typeof x._applied === 'boolean'; })) {
        return !writes.every(function(x) { return x && x._applied === true; });
      }
      return !(d._lastStatus === 'followed' && d._lastCheckTurn != null && Number(d._lastCheckTurn) < Number(game.turn));
    });
  }

  function buildDirectivesBlock(game) {
    var list = activeDirectives(game);
    if (!list.length) return '';
    var lines = [];
    var absolutes = list.filter(function(d) { return d._absolute; });
    if (absolutes.length) {
      lines.push('【层0·天意至高法则（最高优先级，必须字面落实，无推辞空间）】');
      absolutes.forEach(function(a) {
        lines.push('◆ [id=' + str(a.id || '?') + '] ' + str(a.content));
        if (str(a.interpretation)) lines.push('  解读：' + str(a.interpretation));
      });
    }
    var rules = list.filter(function(d) { return d.type === 'rule' && !d._absolute; });
    var corrections = list.filter(function(d) { return d.type === 'correction' && !d._absolute; });
    var others = list.filter(function(d) { return d.type !== 'rule' && d.type !== 'correction' && !d._absolute; });
    if (rules.length || corrections.length || others.length) {
      lines.push('【层0·问天在册指令（高于官方规矩包与本局心得）】');
      rules.forEach(function(r) {
        lines.push('· [持久规则 id=' + str(r.id || '?') + '] ' + str(r.content) +
          (r._lastStatus === 'ignored' ? '（上期未遵守，本期须落实）' : ''));
      });
      corrections.forEach(function(c) {
        lines.push('· [纠正 id=' + str(c.id || '?') + '] ' + str(c.content));
      });
      others.forEach(function(o) {
        lines.push('· [指令 id=' + str(o.id || '?') + '] ' + str(o.content));
      });
    }
    return lines.join('\n');
  }

  function buildScenarioBlock(game, cfg) {
    var sc = null;
    if (typeof global.findScenarioById === 'function' && game && game.sid) {
      try { sc = global.findScenarioById(game.sid); } catch (_e) { sc = null; }
    } else if (cfg && Array.isArray(cfg.scenarios) && game && game.sid) {
      sc = cfg.scenarios.find(function(s) { return s && s.id === game.sid; }) || null;
    }
    var lines = ['【本局时代与称谓设定】'];
    if (sc) {
      var head = [str(sc.name), str(sc.era || sc.dynasty), str(sc.startYear)].filter(Boolean).join(' · ');
      if (head) lines.push('剧本：' + head);
      if (str(sc.worldStyle || sc.tone)) lines.push('文风基调：' + str(sc.worldStyle || sc.tone).slice(0, 160));
      var routes = sc.postSystem && Array.isArray(sc.postSystem.mainRoutes) ? sc.postSystem.mainRoutes : [];
      if (routes.length) {
        lines.push('主要驿路：' + routes.slice(0, 6).map(function(r) {
          return str(r.name || (str(r.from) + '→' + str(r.to))) + (r.distance ? '(' + r.distance + '里)' : '');
        }).join('；'));
      }
    } else {
      lines.push('按当前存档所载朝代、官制、地名与时代实情裁决，严禁套用异代官称或后世史实剧透。');
    }
    if (typeof global._sovereignLanguagePromptLine === 'function') {
      try {
        var sl = str(global._sovereignLanguagePromptLine(game));
        if (sl) lines.push(sl);
      } catch (_e) { /* 无称谓辅助时跳过 */ }
    }
    if (global.TMTianji && typeof global.TMTianji.on === 'function' && global.TMTianji.on(game)) {
      var tj = str(global.TMTianji.aiContextLine && global.TMTianji.aiContextLine(game));
      if (tj) lines.push(tj);
    }
    var own = Referee.World ? str(Referee.World.scenario(game, cfg)) : '';
    if (own) lines.push('', own);
    return lines.join('\n');
  }

  function buildPerspectiveBlock(game) {
    if (TM.PerspectiveInfer && typeof TM.PerspectiveInfer.buildPromptBlock === 'function') {
      try {
        var blk = TM.PerspectiveInfer.buildPromptBlock(game, { quota: 12 });
        if (blk && str(blk.tpBlock)) return '【当前视角约束】\n' + str(blk.tpBlock);
      } catch (_e) { /* 回退到通用各方对称说明 */ }
    }
    return '【当前视角约束】世界层身份中立，各势力、各角色一视同仁；玩家仅是当前受操控的角色与势力，没有特权账本或豁免规则。';
  }

  function buildOfficialRuleIndexBlock() {
    var lines = ['【规矩包清单（办到对应领域时调 get_rule_pack 展开正文）】'];
    RULE_PACKS.forEach(function(p) {
      lines.push('· ' + p.name + '（' + p.label + '）：' + p.when);
    });
    return lines.join('\n');
  }

  function buildInsightsIndexBlock(game, opts) {
    var insights = listInsights(game);
    if (!insights.length) return '';
    var budgetChars = Number(opts && opts.indexBudgetChars) || 12000;
    var fullLines = insights.map(function(i) { return '· ' + i.name + '：' + i.when; });
    var fullText = fullLines.join('\n');
    var lines = ['【本局心得清单（经验参考，冲突时以问天指令与官方规矩为准）】'];
    if (fullText.length > budgetChars) {
      lines.push('（心得条目较多，仅列名称，需要时调 get_rule_pack 取正文）' + insights.map(function(i) { return i.name; }).join('、'));
    } else {
      lines.push(fullText);
    }
    return lines.join('\n');
  }

  /**
   * 构建一次推演内逐字不变的系统词（§3.4）
   * 严格按「最静态 → 最易变」排布，确保跨回合新增问天指令或本局心得时不击穿前段前缀缓存。
   */
  function buildSystemPrompt(game, cfg, opts) {
    opts = opts || {};
    var sections = [];
    sections.push([
      '【你是本局的裁判（Harness 持续对话模式）】',
      '1. 工作法：第一条消息已附完整案单，无需首轮空跑 viewDocket。首轮先写简短通盘判断，并将多件调卷（openMatter）与所需只读查询（inspect_* / search_world / get_rule_pack）在同一轮内批量并发发出，2～3 轮内即转入写口落账 → 看回执核对 → closeMatter 结案（切忌逐轮零散单查：连着 8 轮只查不写不结会触发当前件自动留案）。办得长了、回执收起来了，记不清落过什么，用 viewDocket 写 changes=全部 看这回合落的账，别凭印象再写一笔。案单必办件（含五必审面）全部结案后，收工前须调 writeMemo 记下本期大势、伏笔、未了之线与真实案号/回执出处；若提炼出可复用的通用裁决门道（非某人某事私密实情），可一并调 recordInsight 沉淀为本局心得。',
      '2. 文字不是动作：只写进正文却没调写口的变动一律不生效；结案核会退回与实账不符的经过。写前必先看现值（调卷、inspect_* 看过都算），写后按回执实数往下判。',
      '3. 裁判管天下、各方一视同仁：玩家所扮角色与势力只是天下一方，外方与下属均有独立利益、阻力与次生反应。',
      '4. 铁律：有证据才裁、阻力与费效为度、隐藏议程与危机分岔、严守时间粒度与路程约束、严禁凭空造词或夹带可执行代码。',
      '5. 局里有的都改得动：没有专门写口的，搜到路径用 edit 改；局里没有的数值量用 registerMeasure 登记，名册、清单用 edit 立册子 customLedgers.册名；都做不到才 reportGap，不可假装办妥。',
      '6. 公开与限知分明：朝廷明令的回报期限、公开调运等须在 timeline 明写 visibility="public"，需通告天下的公文公告调 message(layer="world")；暗查、密谋与私下风闻一律用 hidden/rumor，绝不标公开。',
      '7. 史书由史官另写，他看不到你的推演，只看回执、公开消息和结案时写的 report。玩家的诏令、玩家看得见的事，结案都附 report：谁奏、怎么办的、碰上什么阻碍，照奏事人的性情和利害写。',
      '8. 来处写「动」的，是各方势力和有名有姓的人自己拿的主意，标着明暗。主意已定，你不替他改，只判结果：照他的能耐、本钱、路程、对手的应对，判成、判半成、判不成，还是走漏了；动了什么就落什么账，酿着的留案接着走。各方一样严：玩家的人不因为是玩家的就顺，别家的也不因为远就空过。旁人该听说的发消息，暗的不声张。',
      '9. 写口通则：人、势力、军、物写编号或全名，各方的都认；重名的写编号，side 只用来分清是哪一方的。轻、中、重、极折成 2、5、10、18，到头为止。同一件里同一样事又动一次，在 again 写明为什么不是重复。玩家所扮的人的去处、心意、立场、目标归玩家，不落。没落成的，回执写了缘由和眼下有的几样，照它改了再写。'
    ].join('\n'));

    sections.push(MEASURE);
    sections.push(buildOfficialRuleIndexBlock());
    sections.push(buildScenarioBlock(game, cfg));
    sections.push(buildPerspectiveBlock(game));

    var dirBlock = buildDirectivesBlock(game);
    if (dirBlock) sections.push(dirBlock);

    var insBlock = buildInsightsIndexBlock(game, opts);
    if (insBlock) sections.push(insBlock);

    if (str(opts.extraSystem)) sections.push(str(opts.extraSystem));
    return sections.join('\n\n');
  }

  function describeUnapplied(game) {
    if (TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.context && typeof TM.Endturn.AI.context._describeUnappliedChanges === 'function') {
      try {
        var s = str(TM.Endturn.AI.context._describeUnappliedChanges(game));
        if (s) return s;
      } catch (_e) { /* 回退到内置摘要 */ }
    }
    var rows = game && Array.isArray(game._unappliedChanges) ? game._unappliedChanges : [];
    var turn = Number(game && game.turn) || 0;
    var recent = rows.filter(function(e) { return e && typeof e === 'object' && Number(e.turn) >= turn - 1; }).slice(0, 12);
    if (!recent.length) return '';
    return '【上次写回没落成的账】\n' + recent.map(function(e) {
      return '· ' + str(e.field || e.kind || e.path || '写回') + '：' + str(e.reason || e.code || '未落');
    }).join('\n');
  }

  /**
   * 按真实回合号与来源裁定进入裁判第一条消息的最新跨回合承接块：
   *   - 若旧推演（传统 LLM / Agent）在更晚回合写入了 _stateBoard / _foreshadows / _aiMemory / _consolidatedMemory，
   *     优先承接最新旧账，绝不使用停留在更早回合的陈旧 _refereeMemo；
   *   - 若裁判 _refereeMemo 为最新，展示该记要，并一并带入 _stateBoard 上仍未解决的待兑现承诺与兜底保留线索。
   */
  function resolveContinuityBlock(game) {
    if (!game || typeof game !== 'object') return '';
    var curTurn = Number(game.turn) || 1;
    var memo = getMemo(game);
    var memoTurn = memo ? (Number(memo.turn) || 0) : -1;
    var memoTs = memo ? (Number(memo.ts) || 0) : 0;

    var sb = game._stateBoard && typeof game._stateBoard === 'object' ? game._stateBoard : null;
    var sbTurn = sb ? (Number(sb.turn) || 0) : -1;
    var sbDefaultExp = sb
      ? (sb.expiresAt != null ? Number(sb.expiresAt) : (sb.turn != null ? Number(sb.turn) + 5 : curTurn + 5))
      : -1;
    var sbAlive = !!(sb && (!isFinite(sbDefaultExp) || sbDefaultExp >= curTurn));
    var sbPromiseRecs = sbAlive ? collectAliveBoardRecords(sb, 'unfulfilled_promises', '_promiseRecords', '_promiseExpires', 'pr', curTurn).records : [];
    var sbLoopRecs = sbAlive ? collectAliveBoardRecords(sb, 'open_loops', '_loopRecords', '_loopExpires', 'lp', curTurn).records : [];
    var sbPromisesFormatted = sbPromiseRecs.map(formatBoardRecordRef);
    var sbLoopsFormatted = sbLoopRecs.map(formatBoardRecordRef);
    var sbLoops = sbLoopRecs.map(function(x) { return x.text; });
    var sbHasContent = !!(sbAlive && (str(sb.mood) || str(sb.recent_summary) || sbLoops.length || sbPromiseRecs.length));

    var newerLegacyFore = arr(game._foreshadows).filter(function(f) {
      return f && typeof f === 'object' && f.type !== 'compressed' && !f._refereeMemo && !f._refereeCompact &&
        (Number(f.turn) || 0) > memoTurn && entryTextOf(f);
    });
    var newerLegacyMem = arr(game._aiMemory).filter(function(m) {
      return m && typeof m === 'object' && m.type !== 'compressed' && !m._refereeMemo && !m._refereeCompact &&
        (Number(m.turn) || 0) > memoTurn && entryTextOf(m);
    });
    var consList = arr(game._consolidatedMemory);
    var latestCons = consList.length ? consList[consList.length - 1] : null;
    var latestConsTurn = latestCons && typeof latestCons === 'object' && (str(latestCons.consolidated) || str(latestCons.summary))
      ? (Number(latestCons.turn) || 0) : -1;

    var maxLegacyTurn = -1;
    if (sbHasContent && !sb._referee) maxLegacyTurn = Math.max(maxLegacyTurn, sbTurn);
    newerLegacyFore.forEach(function(f) { maxLegacyTurn = Math.max(maxLegacyTurn, Number(f.turn) || 0); });
    newerLegacyMem.forEach(function(m) { maxLegacyTurn = Math.max(maxLegacyTurn, Number(m.turn) || 0); });
    if (latestConsTurn > memoTurn) maxLegacyTurn = Math.max(maxLegacyTurn, latestConsTurn);

    // 区分「无状态板」与「存在更晚的旧推演状态板（即便该板后续已整板过期或核销清空）」：
    // 更晚的旧推演状态板一旦存在，即视为覆盖更早的陈旧 _refereeMemo，绝不因旧推演状态板过期而倒退复活更旧 memo。
    var sbSupersedesMemo = !!(sb && (
      sbTurn > memoTurn ||
      (sbTurn === memoTurn && !sb._referee && (!memoTs || Number(sb.ts) >= memoTs))
    ));
    var sbNewerThanMemo = sbHasContent && sbSupersedesMemo;

    if (sbNewerThanMemo || maxLegacyTurn > memoTurn || sbSupersedesMemo) {
      var srcTurn = Math.max(sbNewerThanMemo ? sbTurn : 0, maxLegacyTurn, 0);
      var lLines = srcTurn > 0
        ? ['【上期承接记要（第 ' + srcTurn + ' 回合 · ' + (sbNewerThanMemo ? '承接旧推演状态板' : '承接旧推演记忆') + '）】']
        : [];
      if (sbNewerThanMemo && str(sb.mood)) lLines.push('态势：' + str(sb.mood));
      var sumText = (sbNewerThanMemo && str(sb.recent_summary))
        || (latestConsTurn >= srcTurn && srcTurn > 0 && str(latestCons.consolidated || latestCons.summary).slice(0, 300))
        || (newerLegacyMem.length ? entryTextOf(newerLegacyMem[newerLegacyMem.length - 1]).slice(0, 300) : '')
        || (sbHasContent ? str(sb.recent_summary) : '');
      if (sumText) lLines.push('综述：' + sumText);
      if (sbPromisesFormatted.length) lLines.push('待兑现承诺（须按编号或完整原文经 writeMemo.resolvedPromises 淘汰，至多 ' + STATE_BOARD_PROMISE_CAP + ' 条）：' + sbPromisesFormatted.join('；'));
      var loopItems = sbLoopsFormatted.slice();
      var loopPlain = sbLoops.slice();
      if (latestConsTurn > memoTurn && Array.isArray(latestCons.key_threads)) {
        latestCons.key_threads.forEach(function(kt) {
          if (!kt || kt._status === 'rejected') return;
          var ktText = str(kt.thread);
          if (ktText && loopPlain.indexOf(ktText) < 0 && loopItems.length < STATE_BOARD_LOOP_CAP) {
            loopPlain.push(ktText);
            loopItems.push(ktText);
          }
        });
      }
      if (loopItems.length) lLines.push('未了之线：' + loopItems.join('；'));
      if (newerLegacyFore.length) {
        lLines.push('近期伏笔：' + newerLegacyFore.slice(-8).map(function(f) { return entryTextOf(f).slice(0, 120); }).join('；'));
      }
      return lLines.length > 1 ? lLines.join('\n') : '';
    }

    if (memo) {
      var mLines = ['【上次收工记要（第 ' + memo.turn + ' 回合）】'];
      // 同源或更新的结构化状态板（sb && sbTurn >= memoTurn）是承诺与未了之线的唯一时效权威：
      // 若该状态板已整板过期、单条过期或已核销清空，绝不回退复活旧 memo.openThreads / memo.unfulfilledPromises。
      // 仅当旧档完全没有同源状态板（!sb || sbTurn < memoTurn）时，才按默认 5 回合时效（memoTurn + 5 >= curTurn）回退读取旧 memo。
      var hasAuthoritativeSb = !!(sb && sbTurn >= memoTurn);
      var mMood = str(memo.mood) || (sbHasContent && sbTurn === memoTurn ? str(sb.mood) : '');
      if (mMood) mLines.push('态势：' + mMood);
      if (memo.summary) mLines.push('综述：' + memo.summary);
      if (memo.trends && memo.trends.length) mLines.push('大势：' + memo.trends.join('；'));
      if (memo.foreshadowing && memo.foreshadowing.length) mLines.push('伏笔：' + memo.foreshadowing.join('；'));

      var memoLegacyAlive = memoTurn <= 0 || (memoTurn + 5 >= curTurn);
      var carryOpen = hasAuthoritativeSb
        ? (sbAlive ? sbLoopsFormatted.slice() : [])
        : (memoLegacyAlive ? arr(memo.openThreads).slice() : []);
      if (carryOpen.length) mLines.push('未了之线：' + carryOpen.join('；'));

      var pendingPromises = hasAuthoritativeSb
        ? (sbAlive ? sbPromisesFormatted.slice() : [])
        : (memoLegacyAlive ? arr(memo.unfulfilledPromises).slice() : []);
      if (pendingPromises.length) {
        mLines.push('待兑现承诺（须按编号或完整原文经 writeMemo.resolvedPromises 淘汰，至多 ' + STATE_BOARD_PROMISE_CAP + ' 条）：' + pendingPromises.join('；'));
      }
      return mLines.join('\n');
    }

    return '';
  }

  /**
   * 构建本次推演的第一条用户消息，并产出压前情时须逐字保留的原文块（keep）。
   */
  function buildFirstMessage(game, cfg, opts) {
    opts = opts || {};
    var turn = Number(game && game.turn) || 1;
    var sections = [];
    var keep = [];

    // 1. 时段与推演尺度
    var cw = opts.clockWindow || null;
    if (cw) {
      var scale = cw.scale && cw.scale.scale ? cw.scale.scale : 'full';
      var scaleLabel = scale === 'light' ? '短跨度轻推' : scale === 'medium' ? '中段推演' : '整月/跨月全推';
      sections.push('【本期时段】第 ' + turn + ' 回合 · 即时时钟窗口（第 ' + (cw.fromDay || 0) + ' 日 → 第 ' + (cw.toDay || 0) + ' 日，实经 ' + (cw.elapsedDays || 0) + ' 日，尺度：' + scaleLabel + '）。');
    } else if (opts.turnWindow && Number.isFinite(opts.turnWindow.fromDay) && Number.isFinite(opts.turnWindow.toDay) &&
               opts.turnWindow.toDay >= opts.turnWindow.fromDay) {
      sections.push('【本期时段】第 ' + turn + ' 回合 · 传统回合（第 ' + opts.turnWindow.fromDay +
        ' 日 → 第 ' + opts.turnWindow.toDay + ' 日）。本期既成事实只能发生在这一时段，之后只作计划或预期。');
    } else {
      sections.push('【本期时段】第 ' + turn + ' 回合（传统回合推演）。');
    }

    // 天下大势：摆在令和案单前头。压前情时不留原文，要看就 search_world mode=overview 重取一份新的
    var brief = opts.world === false || !Referee.World ? '' : str(Referee.World.brief(game));
    if (brief) sections.push(brief);

    // 2. 玩家这段时日的令（全文保留在 keep 中，防压前情丢失）
    var orderLines = [];
    var edicts = opts.edicts;
    if (edicts && typeof edicts === 'object') {
      Object.keys(edicts).forEach(function(k) {
        var v = str(edicts[k]);
        if (v) orderLines.push('· [' + Referee.Orders.label(k) + '] ' + v);
      });
    }
    var xinglu = opts.xinglu;
    if (typeof xinglu === 'string' && str(xinglu)) {
      orderLines.push('· [行止] ' + str(xinglu));
    } else if (xinglu && typeof xinglu === 'object') {
      Object.keys(xinglu).forEach(function(k) {
        var v = str(xinglu[k]);
        if (v) orderLines.push('· [行止·' + k + '] ' + v);
      });
    }
    if (orderLines.length) {
      var already = Referee.Orders.doneNote(game), orderText = orderLines.join('\n') + (already ? '\n' + already : '');
      sections.push('【玩家本期所下之令与行止（原文）】\n' + orderText);
      keep.push({ title: '玩家本期所下之令与行止（原文）', text: orderText });
    } else {
      sections.push('【玩家本期所下之令】本期无新增文本诏令，按案单与五必审面核办。');
    }

    // 往回下的令，常制的、没到期的，仍然作数
    var laws = Referee.Orders.standing(game);
    if (laws) sections.push(laws);

    // 3. 案单全文
    var docketText = opts.docket && typeof opts.docket.render === 'function' ? opts.docket.render() : str(opts.docketText);
    if (docketText) {
      sections.push('【本期案单】\n' + docketText);
      keep.push({ title: '本期案单', text: docketText });
    }

    // 4. 上次未落成的账
    var unapplied = describeUnapplied(game);
    if (unapplied) sections.push(unapplied);

    // 5. 上期承接记要（按真实回合与来源承接最新裁判记要或旧推演状态板）
    var continuity = resolveContinuityBlock(game);
    if (continuity) sections.push(continuity);

    // 6. 本局已登记的自定义新量
    if (Referee.Measures && typeof Referee.Measures.list === 'function') {
      var measures = Referee.Measures.list(game);
      if (measures.length) {
        sections.push('【本局已登记自定义记量（共 ' + measures.length + ' 项）】\n' + measures.map(function(m) {
          return '· ' + m.key + ' = ' + m.value + m.unit + '（范围 ' + m.min + '～' + m.max + '，归属 ' + m.owner + '：' + m.description + '）';
        }).join('\n'));
      }
    }

    // 6b. 裁判自立的册子：只报有哪几本，条目自己去看
    var ledgers = Referee.Ledgers ? Referee.Ledgers.brief(game) : [];
    if (ledgers.length) sections.push('【你以前立的册子（inspect_path 看，edit 接着记）】\n' + ledgers.join('\n'));

    if (str(opts.extraContext)) sections.push(str(opts.extraContext));
    sections.push('请先给出简短通盘判断，再依序调卷、查账、落账并逐件结案。');

    return {
      text: sections.join('\n\n'),
      keep: keep
    };
  }

  Referee.Prompt = {
    RULE_PACKS: RULE_PACKS.map(function(p) { return { name: p.name, label: p.label, when: p.when }; }),
    DEFAULT_INSIGHT_CAP: DEFAULT_INSIGHT_CAP,
    MAX_INSIGHT_CAP: MAX_INSIGHT_CAP,
    STATE_BOARD_PROMISE_CAP: STATE_BOARD_PROMISE_CAP,
    STATE_BOARD_LOOP_CAP: STATE_BOARD_LOOP_CAP,
    insightCapOf: insightCapOf,
    insightVersionOf: insightVersionOf,
    listInsights: listInsights,
    checkInsightHardRules: checkInsightHardRules,
    hasCodeLike: hasCodeLike,
    normalizeLeakNeedle: normalizeLeakNeedle,
    hashLeakToken: hashLeakToken,
    addInsight: addInsight,
    applyInsightOps: applyInsightOps,
    removeInsight: removeInsight,
    clearInsights: clearInsights,
    getMemo: getMemo,
    saveMemo: saveMemo,
    planStateBoardCloseout: planStateBoardCloseout,
    commitMemoToLegacyLedgers: commitMemoToLegacyLedgers,
    resolveContinuityBlock: resolveContinuityBlock,
    listRulePacks: listRulePacks,
    getRulePack: getRulePack,
    rulesForItems: rulesForItems,
    activeDirectives: activeDirectives,
    buildSystemPrompt: buildSystemPrompt,
    buildFirstMessage: buildFirstMessage
  };
})(typeof window !== 'undefined' ? window : globalThis);
