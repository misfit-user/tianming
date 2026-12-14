// tm-referee-write-person.js — 裁判的写口：人物（推演两分·推2b-3）
//
// 人物一组一个写口 person（一个人的事），几种按刀加（规划稿推2b-3「人物怎么拆」）：参数的样子各种一样（谁、哪种、缘由），
// 其余看哪种要，写口查；别几种的参数写了的不落。这里有人物一：心性；人物二：立场（特质等特质两处记归一了再接，规划稿人物二）；
// 人物三：行止；人物四：改投；人物五：封爵、夺爵、晋爵、袭爵；人物六：授出身、加衔、记功、记过；人物七：立志、进展、遂志、弃志；人物八：俘还。
// 各方的人一样对待，玩家那一方的人也照这个写口办。
//
// 落法：折成 char_updates 的一条，设落账开关 _landCharUpdates，经 applyAITurnChanges 在一次原子写里落：落账器照开关调回写里抽出的
// 那段 landCharUpdate（tm-endturn-apply.js，过回合的回写照旧逐条调它；web/modules/ai-change-applier/reconcile.js 的 FLAGGED），
// 写口认过的人照编号认（没编号的照全名，要只有一个叫这个的），不照名字模糊找（开关 referee）。落账器本有的那段 char_updates（updates、仕途、走位）
// 各批都走，也照编号认人；这一行不带那几样，它不动。
//   心性：忠诚、野心、压力、智力、武勇、军事、政务、管理、魅力、外交、仁厚、正统几样（items），各写往哪边动（升、降）、动多少（轻、中、重、极，
//     照推演稿 5.5 的基数折成增减 2、5、10、18），写进 loyalty_delta 这几个增减。落账照增减落，一笔有上限：忠诚看推演模式（严格史实 10、
//     轻度史实 15、演义 20），经忠诚那本 adjustCharacterLoyalty 落，那本自己记变动和一条忠诚变化的记忆；野心和八样才具 15；压力、正统 20。
//     到 0、100 为止；记的已到顶、到底的那一样没有改动。同一件下同一人同一样同方向已落过一笔的，再写先不落（疑似重复），真是另一笔
//     在 again 写明。玩家所扮的人（照名字认、或标了 isPlayer，同回写）忠诚、正统落账不改（回写的规矩），写了不落；压力那本（StressSystem）
//     没装上的，压力落账不改，写了不落。
//     回写落完还拿缘由给这人记一条记忆，写口不记：人物各自的记忆裁判不写（规划稿 3.19）。
//   立场：改成什么写进 new_stance（一句短的称谓或主张，30 字以内，同剧本里记的样子：「主战」「阉党文臣」「牛党魁首」），落账照写。
//     过回合的回写先过来源闸（本回合没有诏令、司法、朝议这些出处的不落），写口这条路不过：这一笔有它办的那件，写前先看、结案核管着。
//     玩家所扮的人立场落账不改（回写的规矩：玩家自己定），写了不落。已是这个立场的没有改动。
//   行止：去哪写进 new_location（舆图上的地名），落账照行路那本（tm-hongyan-office.js 的 _tmMoveCharToward）走：两头都在舆图上的
//     上路，路上逐日一块块过去、到期才到（过回合走日子，到了另有播报）；同一块地、玩家定了调动即刻抵达的直接到。落之前先照行路那本
//     算一遍（_tmPlanCharMove，只算不写）：已在那里、已在赴那里途中的没有改动；在途的人去处就在脚下的不落（落账止不住原来那一程）。
//     舆图开着的，去处要认得出（认不出的落账即刻到，等于瞬移），不落。玩家所扮的人所在由玩家自己定（回写的规矩），不落；
//     赴任、约见途中的那一程归任官、约见那本管，不落（改任、召回归人事）。下狱、被俘的照写（押送），放还、出狱另有写法。
//     回写落了还记一条本回合变动、一条大事记；本回合变动到没到都记成「到了」（旧毛病，交人物旧账 D1），回执照落了以后的实况写。
//   改投：投哪一方（join，照认对象·势力认）、怎么改投的（how）。不经 char_updates：折成 allegiance_changes 的一条，经落账器那段
//     （core.js 的 applyAllegianceChange）落——改所属（FactionMembership.assignChar），对新主的忠诚照怎么改投的重置（反正、获救 62，
//     投奔 42，兵败降、被俘降、胁从 30，「初投待考」）。过回合的回写先过来源闸（缘由里没有战败、策反这些字眼、又查不到出处的不落），
//     写口这条路设批开关 _refereeAllegiance 不过：这一笔有它办的那件，写前先看、结案核管着。玩家所扮的人改投由玩家自己定，不落
//     （过回合的回写这里没拦，旧毛病，交人物旧账）；一方之主改投不落（先写继承立新主；举国归附的写称臣、灭亡）；已是那一方的人没有改动。
//     落账那段只改所属和忠诚：别方树上还挂着的官位（离任归各方的官那本）、掌的军（还归原来那一方）、下狱被俘这些都不跟着动，回执列出来。
//   爵位：爵记在人身上（titles：世袭的爵、不世袭的荣衔，一个爵一个名字）。不经 char_updates：折成 title_changes 的一条，设落账开关
//     _landTitleChanges，经落账器调回写里抽出的那段 landTitleChange（tm-endturn-apply.js，过回合的回写照旧逐条调它）。
//     封爵：title 写爵名、hereditary 写世袭不世袭；已有这个爵的没有改动；忠诚 +5。夺爵：title 写去哪个爵；忠诚 −15、压力 +10。
//     晋爵：was 写原来那个爵、title 写晋成什么，只去 was 那一个（过回合的回写照等第把低的一概去掉，旧毛病交人物旧账 E2）；
//     hereditary 不写的照原来那个爵；忠诚 +3。by 写哪一方封的、夺的，不写是这人所在的那一方；外方的（宗主封藩王这类）忠诚不动——
//     忠诚是对本方的。袭爵：from 写出处（已殁的那人），title 写袭哪个爵，照出处身上记的那个爵原样记上（世袭不世袭、等第、特权）；
//     那个爵不世袭的，集权不到一半照袭，不然落账不收（流爵收回）；出处在世的不袭（生前让爵的写夺爵、封爵）；那个爵已有别人
//     从同一人袭了的（死时照家里定的继承人自动袭了的也在内）不落。玩家所扮的人照落，忠诚不动（同心性的规矩），压力照动。
//     追封（已殁的人封爵）还没有写法：已殁的不落。等第（level）不写：落账照旧给缺省，没有地方照它算（剧本的爵表各写各的）。
//   功名：出身（入仕所凭：哪条路、什么等第、荣衔，出身那本 tm-gongming.js）和功过（政绩：功名 virtueMerit，升迁照它）。不经 char_updates：
//     授出身、加衔折成 gongming_grants 的一条（设落账开关 _landGongmingGrants），记功、记过折成 merit_changes 的一条（_landMeritChanges），
//     经落账器调回写里抽出的那两段 landGongmingGrant、landMeritChange（tm-endturn-apply.js，过回合的回写照旧逐条调它们）。
//     授出身：via 由哪条路（门荫、纳赀、军功、吏进、特赐 → 出身那本的五种预设），tier 等第（照出身那本的阶梯，要是那条路的；不写是缺省）；
//     出身只升不降——已是这个出身的没有改动，等第不比原有的高的不落（革去功名还没有写法）；落账整份换成新的出身，写口这条路留着原有的荣衔
//     （过回合的回写连荣衔一起换掉，旧毛病交人物旧账）。加衔：honor 写庶吉士、翰林、科道（清要的荣衔；状元、榜眼这些科名归科举那本）。
//     记功：degree 轻重折成近期功绩 2、5、10、18（落账一笔至多 20），往后按月化进功名，回执写近期功绩；近期功绩到上限为止（人物经济那本的
//     ACHIEVEMENT_CAP），已满的裁判不落（正式过回合仍留任期凭证，不再增加缓冲）。带出处号（回合·件·回执号）落账，
//     落账照号只收一次（过回合的回写没号，照「同回合同一人同缘由同数」只收一笔）。
//     记过：fault 哪种过，照升迁那本的失职表直接减功名（−60 到 −1000），到 0 为止；功名已是 0 的没有改动，不落；回执、近账、大事记都照实减数。
//     记功、记过同一件下同一人已落过一笔的，再写先不落（疑似重复），again 写明是另一笔才落。玩家所扮的人照落：出身是别人授的、功过是别人评的，
//     不是他自己定的（过回合的回写不改他——旧规矩写的是「君上功名不受 AI 改」，玩家扮臣子时功过是升迁的根——交人物旧账，照仓主定的办）。
//   目标：人记着的目标（personalGoals：至多三个，各有编号、哪类、长志、近步、进展 0～100、要紧 1～10；另有一句 personalGoal 照第一个的长志抄，
//     旧的读法读它）。规划稿人物七：演员齐了归演员（他自己的心志），过渡期裁判写。不经 char_updates：折成 goal_updates 的一条，设落账开关
//     _landGoalUpdates，经落账器调回写里抽出的那段 landGoalUpdate（过回合的回写照旧逐条调它），写口这条路落账另走一段（_tmLandGoalByReferee）。
//     立志：aim 长志、sort 哪类、step 近步（可缺）、priority 要紧（不写是 5）；编号写口定（goal_回合_回执号，不掷骰，续办重办出同一个）；
//     已有这个长志的没有改动；已有三个的不落（过回合的回写照要紧截掉，新立的也会被截——旧毛病交人物旧账），先遂志或弃志去掉一个。
//     进展：goal 哪个目标（编号；旧档有同号的写长志原话，落账照编号和原话一起认），way 进退、degree 轻重（折成 2、5、10、18，到 0、100 为止）、
//     step 新的近步、priority 新的要紧，至少一样；没变的没有改动；同一件下同一个目标同方向已落过一笔的，再写先不落，again 写明是另一笔才落。
//     进展到了 100 不自己算成，成了的写遂志。遂志（成了）、弃志（放下、作罢：过回合那条路没有这一样）去掉那一个，记一条大事记；
//     遂志不记记忆（过回合的回写记一条「达成目标」，人物各自的记忆裁判不写，规划稿 3.19）。
//     只记一句目标的旧档（绍宋几乎全是）：现值写那一句，编号 goal_0；写口落的时候落账先把它记成一个目标再落，不抹（过回合的回写改了就抹掉，
//     旧毛病交人物旧账）。玩家所扮的人的目标由玩家自己定，不落（过回合的回写照改，旧毛病交人物旧账）。
//   俘还：被俘的人回来（how：赎还、放还、逃归、救回）。不经 char_updates：折成 captive_release 的一条，设落账开关 _landCaptiveReleases，
//     经落账器调回写里抽出的那段 landCaptiveRelease（过回合的回写照旧逐条调它），写口这条路落账另走一段（_tmLandCaptiveByReferee）；
//     落账只走放还那本（tm-captive-court.js 的 TM.CaptiveCourt.release，全游戏解除被俘的唯一写口）：解除被俘、经过记进被俘的经历
//     （_captivityHistory）、人即刻到去处（放还那本的旧规矩：不走路，交人物旧账）；被俘的是君上的，监国撤、蒙尘的时政了结。
//     认被俘照放还那本认的那一处（_captured）；交战那本只记了 capturedBy 的（阵上被俘的将领）放还那本不认，两处记归一交军的旧账，不落。
//     by 写执者是哪一方（可缺）：档里记了执者的要对得上；没记的照 by 记。to 写回哪（舆图上的地名；舆图开着的要认得出）：
//     被俘的是玩家那一方的人可缺（回玩家那一方的朝廷所在：京城，京城陷着就去新君、监国那里）；别方的人要写（放还那本缺省回的是玩家那一方的朝廷）。
//     赎还：ransom 写赎金（银两、粮石、布匹），purse 写从国库还是内帑出（不写是国库），付不起的落账不收；赎金入执者那一方的库。
//     只落玩家那一方被俘的人（赎金出自玩家那一方的国库、内帑）：别的方出钱赎人还没有写法（钱归各方的账），人真放回来了写放还；
//     执者认不出是哪一方、已亡、是玩家那一方的，赎金没处入账，不落。逃归是被俘那人自己逃的：玩家所扮的人逃归，只在玩家自己要逃时写（成不成裁判判）。
//     过回合的回写落了还给他记一条记忆（陷于谁、怎么归来），写口不记（规划稿 3.19），也不记编年。
// 已殁的不落；诈死的照落（明面上殁，人还在）。没编号的旧档人物、名册里有同名的，落账分不清，不落。
// 先看后写的现值：心性、立场是「心性」一类（键 mind:编号）：这几样的现值和立场；行止是「所在」一类（键 where:编号）：在哪、在途往哪、
// 约剩几日，下狱、被俘这些。都不并进「人」那一类：常动，并进去的话别的写口写这人也要先看一遍。改投、爵位看「人」那一类（键 char:编号，
// 写着哪一方、官衔、生死、身上的爵：爵少动，并进去不碍别的写口）；袭爵连出处那人的也看。功名几种看「功名」一类（键 merit:编号）：出身、功名、
// 近期功绩，也不并进「人」（功名每回合照月涨，记功、记过也常动）。目标几种看「目标」一类（键 goal:编号）：记着的目标，不并进「心性」（进展常动）。
// 俘还看「所在」一类（被俘、执于谁记在那里）。
(function(global) {
  'use strict';
  var TM = global.TM = global.TM || {};
  var Referee = TM.Referee = TM.Referee || {};
  if (!Referee.Writes) throw new Error('tm-referee-write-person.js 要装在 tm-referee-writes.js 之后');

  var KINDS = ['心性', '立场', '行止', '改投', '封爵', '夺爵', '晋爵', '袭爵', '授出身', '加衔', '记功', '记过', '立志', '进展', '遂志', '弃志', '俘还'];
  // 几个参数各是哪几种写的：别几种的参数写了的不落（写错了种，或把两件事写成一笔）
  var OWN = { items: ['心性'], again: ['心性', '记功', '记过', '进展'], stance: ['立场'], to: ['行止', '俘还'], join: ['改投'], how: ['改投', '俘还'],
    title: ['封爵', '夺爵', '晋爵', '袭爵'], was: ['晋爵'], hereditary: ['封爵', '晋爵'], by: ['封爵', '夺爵', '晋爵', '俘还'], from: ['袭爵'],
    via: ['授出身'], tier: ['授出身'], honor: ['加衔'], degree: ['记功', '进展'], fault: ['记过'],
    aim: ['立志'], sort: ['立志'], step: ['立志', '进展'], priority: ['立志', '进展'], goal: ['进展', '遂志', '弃志'], way: ['进展'],
    ransom: ['俘还'], purse: ['俘还'] };
  // 爵位几种 → 落账那段的 action
  var TITLE_ACTION = { '封爵': 'grant', '夺爵': 'revoke', '晋爵': 'promote', '袭爵': 'inherit' };
  var HEREDITARY = ['世袭', '不世袭'], TITLE_MAX = 20;
  // 功名几种（人物六）：授出身由哪条路 → 出身那本的预设（tm-gongming.js 的 PRODUCTION_PRESETS，等第照它的阶梯）；加衔只加这几种荣衔（清要的，
  // 出身那本照它定清流、仕途天花板；状元、榜眼这些科名归科举那本）；记过哪种 → 升迁那本的失职表（TMPromotion.FAILURE_DELTA，减多少照表）
  var MERIT_KINDS = ['授出身', '加衔', '记功', '记过'];
  var VIA = { '门荫': 'menyin', '纳赀': 'nazi', '军功': 'junggong', '吏进': 'lijin', '特赐': 'enci' };
  var HONORS = ['庶吉士', '翰林', '科道'];
  var FAULTS = { '办砸': 'task_botched', '地方失政': 'admin_failure', '救灾不力': 'relief_failure', '改革失败': 'reform_failure', '冤案': 'grave_injustice',
    '贻误军机': 'delay_military', '败绩': 'military_defeat', '丧师': 'military_rout', '贪腐案发': 'corruption_exposed' };
  // 目标几种（人物七）→ 落账那段的 action（弃志 abandon 只有写口这条路认）；立志写哪类 → 记的 type：照旧的推演提示列的六类，另有其他
  // （权位、复仇两类过回合有用处：阴谋、要事的提示照它们的进展出）；进展往哪边；长志、近步各一句的字数；至多几个目标（同回写）
  var GOAL_ACTION = { '立志': 'add', '进展': 'update', '遂志': 'complete', '弃志': 'abandon' };
  var GOAL_SORT = { '权位': 'power', '财货': 'wealth', '复仇': 'revenge', '守护': 'protect', '学问': 'knowledge', '信仰': 'faith', '其他': 'custom' };
  var GOAL_WAY = { '进': 1, '退': -1 }, AIM_MAX = 40, GOAL_MAX = 3;
  // 怎么改投的 → 落账那段的 type（照它重置对新主的忠诚：反正、获救 62，投奔 42，兵败降、被俘降、胁从 30）
  var JOIN_HOW = { '投奔': 'defect', '兵败降': 'surrender', '被俘降': 'capture', '胁从': 'coerced', '反正': 'return', '获救': 'rescue' };
  var STANCE_MAX = 30, TO_MAX = 30;
  // 俘还（人物八）：怎么回来的 → 放还那本的 how（tm-captive-court.js 的 HOWS；执者亡了得脱的那一样归它每回合自己放，写口不写）；
  // 赎金从哪出 → 放还那本的 from；赎金三样（同放还那本的 RES：银两、粮石、布匹）
  var BACK_HOW = { '赎还': 'ransom', '放还': 'release', '逃归': 'escape', '救回': 'rescue' };
  var PURSE = { '国库': 'guoku', '内帑': 'neitang' };
  var RANSOM = { money: ['银', '两'], grain: ['粮', '石'], cloth: ['布', '匹'] };
  // 行路那本算的直接到、不走路的缘故（_tmPlanCharMove 回的 why）
  var NO_WALK = { instant: '玩家定了调动即刻抵达', same: '同在一块地，不算路程', nomap: '此局没有舆图，不算路程',
    unmapped: '舆图上算不出这段路', nowhere: '原无所在，算不了路程', post: '赴任途中' };
  var WAY = { '升': 1, '降': -1 };
  // 落账回的为什么没落（「…: 名字」冒号前那段），说成中文；认不得的照原样
  var SAID = { 'char not found': '认不出这个人', 'char updates did not apply': '心性没落下', 'char updates pipeline unavailable': '人物落账没装上',
    'same_faction': '已是那一方的人', 'no-source-faction(write-gate)': '来源闸拦了',
    'title changes did not apply': '爵位没落下', 'title changes pipeline unavailable': '爵位落账没装上',
    'gongming grants did not apply': '出身没落下', 'gongming grants pipeline unavailable': '出身落账没装上',
    'merit changes did not apply': '功过没落下', 'merit changes pipeline unavailable': '功过落账没装上',
    'goal updates did not apply': '目标没落下', 'goal updates pipeline unavailable': '目标落账没装上',
    'captive releases did not apply': '俘还没落下', 'captive releases pipeline unavailable': '俘还落账没装上' };

  function stop(reason) { return { stop: { ok: false, reason: reason } }; }
  function same(text) { return { stop: { ok: true, changed: false, text: text } }; }
  // 写了的几个参数（写的是空白的、空的单子不算）
  function given(input, names) {
    return names.filter(function(n) { var v = input[n]; return Array.isArray(v) ? v.length > 0 : v != null && String(v).trim() !== ''; });
  }
  function oddOf(input, kind) {
    var odd = given(input, Object.keys(OWN)).filter(function(n) { return OWN[n].indexOf(kind) < 0; });
    if (!odd.length) return '';
    return kind + '不写 ' + odd.join('、') + '（' + odd.map(function(n) { return n + ' 是' + OWN[n].join('、') + '写的'; }).join('，') + '），这笔不落';
  }
  function whyNot(failed) {
    return '落账没收，整笔没落：' + failed.map(function(f) {
      var why = String(f && (f.reason || f.code) || ''), at = why.indexOf(': ');
      if (at < 0) return SAID[why] || why;
      var head = why.slice(0, at);
      return (SAID[head] || head) + '（' + why.slice(at + 2) + '）';
    }).join('；').slice(0, 200);
  }
  // 玩家所扮的人：照回写的认法（名字对上 P.playerInfo.characterName，或标了 isPlayer）
  function played(kit, ch) {
    var P = global.P, name = kit.str(P && P.playerInfo && P.playerInfo.characterName);
    return !!ch.isPlayer || (!!name && kit.str(ch.name) === name);
  }
  // 落账了以后再认一遍（落账器在一次原子写里落，认对象照编号认回来；没编号的照全名，写之前查过只有一个）
  function againOf(kit, ch) { var at = kit.find('char', ch.id != null ? ch.id : ch.name); return at.it || ch; }

  // 写的是谁、哪种：认人、已殁、同名，落之前都查清。回 keys（写前闸照它们先看后写），或 stop
  function lookPerson(input, kit) {
    var str = kit.str, kind = str(input.kind);
    if (KINDS.indexOf(kind) < 0) return stop('哪种要写' + KINDS.join('、') + '之一，这笔不落');
    var odd = oddOf(input, kind);
    if (odd) return stop(odd);
    var at = kit.find('char', input.who, input.side);
    if (!at.it) return stop(kit.missText('char', input.who, at) + '。这笔不落');
    var ch = at.it;
    if (kit.dead(ch) && !ch._fakeDeath) return stop(kit.label(ch, true) + '已殁，' + kind + '不落');
    if ((ch.id == null || str(ch.id) === '') && at.namesakes.length) {
      return stop(kit.label(ch) + '没有编号，名册里还有同名的 ' + at.namesakes.map(function(c) { return kit.label(c, true); }).join('；') +
        '。落账照编号认人，没编号的照全名认，分不清是哪一位，这笔不落');
    }
    var reason = str(input.reason);
    if (!reason) return stop('缺缘由，这笔不落');
    var look = { keys: [kind === '行止' || kind === '俘还' ? kit.whereKey(ch) : kind === '改投' || TITLE_ACTION[kind] ? kit.keyOf(ch) : MERIT_KINDS.indexOf(kind) >= 0 ? kit.meritKey(ch) :
      GOAL_ACTION[kind] ? kit.goalKey(ch) : kit.mindKey(ch)], ch: ch, kind: kind, reason: reason };
    if (TITLE_ACTION[kind]) return lookTitle(input, kit, look);
    if (MERIT_KINDS.indexOf(kind) >= 0) return lookMerit(input, kit, look);
    if (GOAL_ACTION[kind]) return lookGoal(input, kit, look);
    if (kind === '俘还') return lookBack(input, kit, look);
    return kind === '立场' ? lookStance(input, kit, look) : kind === '行止' ? lookWhere(input, kit, look) :
      kind === '改投' ? lookJoin(input, kit, look) : lookMind(input, kit, look);
  }

  // 心性：哪几样往哪边动、动多少，轻重照推演稿 5.5 的基数折成增减；记的已到顶、到底的那一样没有改动。报增减（moves）：
  // 同一件下同一人同一样同方向已落过一笔的，框架先不落（疑似重复）
  function lookMind(input, kit, look) {
    var str = kit.str, ch = look.ch, list = input.items, names = kit.personStats.map(function(s) { return s.label; });
    if (!Array.isArray(list) || !list.length) return stop('心性要写 items：哪几样（' + names.join('、') + '）往哪边动、动多少。这笔不落');
    var items = [], stuck = [], got = {};
    for (var i = 0; i < list.length; i++) {
      var x = list[i] || {}, what = str(x.what), dir = str(x.dir), deg = str(x.degree);
      var st = kit.personStats.filter(function(s) { return s.label === what; })[0];
      if (!st) return stop('items 第 ' + (i + 1) + ' 样写的是「' + what + '」：心性只写' + names.join('、') + '，这笔不落');
      if (got[what]) return stop(what + '写了两样，一样只写一回，这笔不落');
      got[what] = true;
      if (!WAY[dir]) return stop(what + '往哪边动写「升」或「降」，这笔不落');
      var n = kit.degree(deg);
      if (n == null) return stop('写了' + what + dir + '，要写动多少：' + Referee.Writes.DEGREES.join('、') + '之一，这笔不落');
      if ((st.key === 'loyalty' || st.key === 'legitimacy') && played(kit, ch)) {
        return stop(kit.label(ch, true) + '是玩家所扮的人，忠诚、正统落账不改（回写的规矩），这笔不落；别的几样另写一笔');
      }
      if (st.key === 'stress' && !global.StressSystem) return stop('压力那本没装上，落账不改压力，这笔不落');
      var v = kit.num(ch[st.key]);
      if (v != null && (WAY[dir] > 0 ? v >= 100 : v <= 0)) { stuck.push(what + '已是 ' + v); continue; } // 到顶、到底的这一样不动
      items.push({ st: st, dir: dir, deg: deg, by: WAY[dir] * n, from: v });
    }
    if (!items.length) return same(kit.label(ch, true) + stuck.join('，') + '，没有改动');
    look.items = items; look.stuck = stuck;
    look.moves = items.map(function(x) { return { what: kit.mindKey(ch) + '·' + x.st.label, dir: WAY[x.dir], text: str(ch.name) + x.st.label + x.dir + '（' + x.deg + '）' }; });
    return look;
  }

  // 立场：改成什么。玩家所扮的人不改（回写的规矩），已是这个立场的没有改动
  function lookStance(input, kit, look) {
    var str = kit.str, ch = look.ch, to = str(input.stance);
    if (!to) return stop('立场要写 stance：改成什么立场（一句短的称谓或主张，' + STANCE_MAX + ' 字以内）。这笔不落');
    if (to.length > STANCE_MAX) return stop('立场写一句短的称谓或主张（' + STANCE_MAX + ' 字以内），前因后果写进缘由。这笔不落');
    if (played(kit, ch)) return stop(kit.label(ch, true) + '是玩家所扮的人，立场落账不改（回写的规矩：玩家自己定），这笔不落');
    if (str(ch.stance) === to) return same(kit.label(ch, true) + '立场已是「' + to + '」，没有改动');
    look.to = to; look.was = str(ch.stance);
    return look;
  }

  // 行止：去哪。玩家所扮的人不动（回写的规矩：玩家自己定）；赴任、约见那一程归各自那本管，不改；舆图开着的，去处要认得出
  // （认不出的落账即刻到，等于瞬移）。落之前照行路那本先算一遍（只算不写）：已在赴那里途中、已在那里的没有改动；
  // 在途的人去处就在脚下的，落账只改所在、止不住原来那一程，不落
  function lookWhere(input, kit, look) {
    var str = kit.str, ch = look.ch, to = str(input.to), g = kit.world(), who = kit.label(ch, true);
    if (!to) return stop('行止要写 to：去哪（舆图上的地名）。这笔不落');
    if (to.length > TO_MAX) return stop('去处写地名（' + TO_MAX + ' 字以内），为什么去写进缘由。这笔不落');
    if (played(kit, ch)) return stop(who + '是玩家所扮的人，所在由玩家自己定（回写的规矩），这笔不落');
    var going = str(ch._travelTo), post = str(ch._travelAssignPost);
    if (post) return stop(who + '正赴任' + post.replace('/', '') + '（往' + going + '），这一程归任官那本管，到了就任；改任、召回归人事。这笔不落');
    if (ch._localTravelRef) return stop(who + '正往' + going + '（' + (ch._localTravelRef.role === 'external' ? '赴任' : '赴约见') + '），这一程归约见、任官那本管。这笔不落');
    var plan = global._tmPlanCharMove;
    if (typeof plan !== 'function') return stop('行路那本没装上（_tmPlanCharMove），这笔不落');
    var L = global.TMMapLocations, map = g && (g.mapData || g.map);
    if (L && typeof L.enabled === 'function' && L.enabled(map) && !L.placeRegionIds(to, g).length) {
      return stop('舆图上认不出「' + to + '」：写舆图上的地名（府、州、县、关隘……）。认不出的落账即刻到、不走路，这笔不落');
    }
    var p = plan(ch, to);
    if (p.how === 'onway') return same(who + '已在赴' + going + '途中' + (kit.num(ch._travelRemainingDays) > 0 ? '（约剩 ' + kit.num(ch._travelRemainingDays) + ' 日）' : '') + '，没有改动');
    if (p.how === 'arrived' && going) {
      return stop(who + '正往' + going + '，「' + to + '」就在脚下：落账只改所在、止不住往' + going + '那一程，止步还没有写法。这笔不落');
    }
    if (p.how === 'arrived' && str(p.landing) === str(ch.location)) return same(who + '已在' + str(ch.location) + '，没有改动');
    if (p.how !== 'traveling' && p.how !== 'arrived') return stop('行路那本算不出怎么去「' + to + '」，这笔不落');
    look.to = to; look.plan = p; look.was = { at: str(ch.location), go: going };
    return look;
  }

  // 改投：投哪一方、怎么改投的。玩家所扮的人不改（玩家自己定）；一方之主不改（先写继承立新主）；已是那一方的人没有改动
  function lookJoin(input, kit, look) {
    var str = kit.str, ch = look.ch, who = kit.label(ch, true), how = str(input.how);
    if (!str(input.join)) return stop('改投要写 join：投哪一方（势力编号或全名）。这笔不落');
    if (!JOIN_HOW[how]) return stop('改投要写 how：怎么改投的（' + Object.keys(JOIN_HOW).join('、') + '之一），落账照它定对新主的忠诚。这笔不落');
    var at = kit.find('fac', input.join);
    if (!at.it) return stop(kit.missText('fac', input.join, at) + '。这笔不落');
    var to = at.it, from = kit.facOf(ch);
    if (played(kit, ch)) return stop(who + '是玩家所扮的人，改投由玩家自己定，这笔不落');
    if (from === to) return same(who + '已是' + kit.facLabel(to, true) + '的人，没有改动');
    var heads = (kit.world().facs || []).filter(function(f) { return f && kit.leaderOf(f) === ch; });
    if (heads.length) {
      return stop(who + '是' + heads.map(function(f) { return kit.facLabel(f, true); }).join('、') + '之主：一方之主改投，先写继承（succession）立新主；' +
        '举国归附的写称臣或灭亡。这笔不落');
    }
    look.join = to; look.how = how; look.was = { side: from, loyalty: kit.num(ch.loyalty) };
    return look;
  }

  // 俘还（人物八）：被俘的人回来。看「所在」一类（被俘、执于谁记在那里）。认被俘照放还那本认的那一处（_captured）；by 执者要对得上
  // 档里记的；别方的人要写去处（放还那本缺省回玩家那一方的朝廷）；赎还只落玩家那一方的人，执者要认得出、还在、不是玩家那一方（赎金入它的库）。
  // 玩家所扮的人照落（放还、救回、赎还是别人做的；逃归只在玩家自己要逃时写，见写口的描述）
  function lookBack(input, kit, look) {
    var str = kit.str, ch = look.ch, who = kit.label(ch, true), how = str(input.how), g = kit.world();
    if (!BACK_HOW[how]) return stop('俘还要写 how：怎么回来的（' + Object.keys(BACK_HOW).join('、') + '之一）。这笔不落');
    if (!ch._captured) {
      var seized = str(ch.capturedBy), seizer = seized ? kit.find('fac', seized).it : null;
      return stop(who + (seized ? '只在交战那本记了为「' + (seizer ? str(seizer.name) : seized) + '」所俘（capturedBy），放还那本认的是另一处（_captured）：两处记归一交军的旧账，归一以前不落'
        : '并未被俘，没有可放还的') + '。这笔不落');
    }
    var capRaw = str(ch._capturedBy), capFac = capRaw ? kit.find('fac', capRaw).it : null, by = null;
    if (str(input.by)) {
      var at = kit.find('fac', input.by);
      if (!at.it) return stop(kit.missText('fac', input.by, at) + '。这笔不落');
      by = at.it;
      if (capFac && capFac !== by) return stop('执者对不上：档里记的是' + kit.facLabel(capFac, true) + '，不是' + kit.facLabel(by, true) + '。这笔不落');
    }
    var captor = capFac || by, mine = kit.isPlayerFac(kit.facOf(ch)), to = str(input.to);
    if (to) {
      if (to.length > TO_MAX) return stop('去处写地名（' + TO_MAX + ' 字以内），怎么回来的写进缘由。这笔不落');
      var ML = global.TMMapLocations, map = g && (g.mapData || g.map);
      if (ML && typeof ML.enabled === 'function' && ML.enabled(map) && !ML.placeRegionIds(to, g).length) {
        return stop('舆图上认不出「' + to + '」：写舆图上的地名（府、州、县、关隘……）。这笔不落');
      }
    } else if (!mine) {
      return stop(who + '不是玩家那一方的人：俘还要写 to，回哪（舆图上的地名）——不写的，放还那本送回玩家那一方的朝廷所在。这笔不落');
    }
    look.how = how; look.by = by; look.captor = captor; look.capRaw = capRaw; look.to = to;
    look.was = { at: str(ch.location), place: str(ch._capturedLocation), regent: str(g._regent && g._regent.name) };
    if (how !== '赎还') {
      var extra = given(input, ['ransom', 'purse']);
      return extra.length ? stop('只有赎还写 ' + extra.join('、') + '（' + how + '不出赎金），这笔不落') : look;
    }
    if (!mine) return stop(who + '不是玩家那一方的人：别的方出钱赎人还没有写法（钱归各方的账）。人真放回来了写放还，赎金那一笔先不记。这笔不落');
    if (!captor || captor._dissolvedTurn != null || captor.destroyed === true || kit.isPlayerFac(captor)) {
      return stop('执者' + (captor ? kit.facLabel(captor, true) + (kit.isPlayerFac(captor) ? '是玩家那一方' : '已亡') : capRaw ? '「' + capRaw + '」认不出是哪一方' : '档里没记，by 也没写') +
        '：赎金没处入账，赎还不落' + (captor ? '' : '（by 写执者是哪一方）') + '。这笔不落');
    }
    var r = input.ransom, paid = {}, keys = Object.keys(RANSOM);
    if (!r) return stop('赎还要写 ransom：赎金几样（money 银两、grain 粮石、cloth 布匹）。这笔不落');
    var odd = Object.keys(r).filter(function(k) { return keys.indexOf(k) < 0; });
    if (odd.length) return stop('ransom 只写 money、grain、cloth（写了 ' + odd.join('、') + '），这笔不落');
    for (var i = 0; i < keys.length; i++) {
      var v = r[keys[i]];
      if (v == null) continue;
      if (typeof v !== 'number' || !isFinite(v) || v < 0 || Math.floor(v) !== v) return stop('ransom 的 ' + keys[i] + ' 写不小于 0 的整数，这笔不落');
      if (v > 0) paid[keys[i]] = v;
    }
    if (!Object.keys(paid).length) return stop('赎金一样都没写（都是 0）：不出赎金的写放还。这笔不落');
    var purse = str(input.purse) || '国库';
    if (!PURSE[purse]) return stop('purse 写国库或内帑，这笔不落');
    look.ransom = paid; look.purse = purse;
    return look;
  }

  // 爵位：封爵、夺爵、晋爵、袭爵。爵是人身上记的（kit.titles），照爵名认。玩家所扮的人照落（落账不动他的忠诚）
  function lookTitle(input, kit, look) {
    var str = kit.str, ch = look.ch, who = kit.label(ch, true), kind = look.kind, name = str(input.title), held = kit.titles(ch);
    var has = function(n) { return held.filter(function(t) { return str(t.name) === n; })[0] || null; };
    var list = held.length ? '（身上的爵：' + held.map(kit.titleText).join('、') + '）' : '（身上没有爵）';
    if (!name) return stop(kind + '要写 title：' + (kind === '晋爵' ? '晋成什么爵' : '哪个爵') + '（爵名，' + TITLE_MAX + ' 字以内）。这笔不落');
    if (name.length > TITLE_MAX) return stop('爵名写名字（' + TITLE_MAX + ' 字以内），前因后果写进缘由。这笔不落');
    look.title = name;
    if (kind === '袭爵') return lookInherit(input, kit, look, has(name));
    if (kind === '封爵' && has(name)) return same(who + '已有「' + name + '」，没有改动');
    if (kind === '夺爵' && !has(name)) return stop(who + '没有「' + name + '」这个爵' + list + '。这笔不落');
    if (kind === '晋爵') {
      var was = str(input.was), old = has(was);
      if (!was) return stop('晋爵要写 was：原来那个爵（晋了以后去掉它）。这笔不落');
      if (!old) return stop(who + '没有「' + was + '」这个爵' + list + '。这笔不落');
      if (was === name) return stop('晋前晋后都是「' + name + '」，这笔不落');
      if (has(name)) return stop(who + '已有「' + name + '」' + list + '，晋爵不落；要去掉「' + was + '」写夺爵');
      look.was = old;
    }
    // 哪一方封的、夺的：不写是这人所在的那一方；写的不是他所在的那一方（宗主封藩王这类），落账不动忠诚——忠诚是对本方的
    var mine = kit.facOf(ch), by = mine;
    if (str(input.by)) {
      var at = kit.find('fac', input.by);
      if (!at.it) return stop(kit.missText('fac', input.by, at) + '。这笔不落');
      by = at.it;
    }
    if (!by) return stop(who + '无所属，' + kind + '要写 by：哪一方' + (kind === '夺爵' ? '夺的' : '封的') + '。这笔不落');
    look.by = by; look.foreign = by !== mine;
    if (kind !== '夺爵') {
      var h = str(input.hereditary);
      if (h && HEREDITARY.indexOf(h) < 0) return stop('hereditary 写「世袭」或「不世袭」，这笔不落');
      if (!h && kind === '封爵') return stop('封爵要写 hereditary：世袭还是不世袭。这笔不落');
      look.hereditary = h ? h === '世袭' : !!look.was.hereditary;
    }
    return look;
  }

  // 这人身上那个爵是从 src 那里袭来的（落账、死时照家里定的继承人自动袭的记「某某(继承)」，封建那本记「某某（继承）」）
  function heirOf(kit, c, src, name) {
    var str = kit.str, mark = str(src.name);
    return kit.titles(c).some(function(t) {
      var g = str(t.grantedBy);
      return str(t.name) === name && (g === mark + '(继承)' || g === mark + '（继承）');
    });
  }

  // 袭爵：出处那人已殁、身上记着这个爵；这人已有的没有改动；那个爵已有别人从同一人袭了的不落（一个爵一人袭）。
  // 不世袭的照不照袭（集权不到一半照袭）由落账那段定，不收的回执写落账的话
  function lookInherit(input, kit, look, mine) {
    var str = kit.str, ch = look.ch, who = kit.label(ch, true), name = look.title;
    if (!str(input.from)) return stop('袭爵要写 from：袭谁的爵（已殁的那人，编号或全名）。这笔不落');
    var at = kit.find('char', input.from);
    if (!at.it) return stop(kit.missText('char', input.from, at) + '。这笔不落');
    var src = at.it, whose = kit.label(src, true);
    if (src === ch) return stop('袭爵的出处写的是' + who + '本人，这笔不落');
    if ((src.id == null || str(src.id) === '') && at.namesakes.length) {
      return stop(kit.label(src) + '没有编号，名册里还有同名的 ' + at.namesakes.map(function(c) { return kit.label(c, true); }).join('；') +
        '。落账照编号认人，没编号的照全名认，分不清袭的是哪一位，这笔不落');
    }
    if (!kit.dead(src)) return stop(whose + '在世：袭爵袭的是已殁的人的爵；生前让爵的写夺爵、封爵。这笔不落');
    var held = kit.titles(src), it = held.filter(function(t) { return str(t.name) === name; })[0];
    if (!it) return stop(whose + '身上没有「' + name + '」' + (held.length ? '（身上的爵：' + held.map(kit.titleText).join('、') + '）' : '（身上没有爵）') + '。这笔不落');
    if (mine) return same(who + '已有「' + name + '」，没有改动');
    var took = (kit.world().chars || []).filter(function(c) { return c && c !== ch && heirOf(kit, c, src, name); });
    if (took.length) {
      return stop('「' + name + '」已由' + took.map(function(c) { return kit.label(c, true); }).join('、') + '从' + str(src.name) + '那里袭了（一个爵一人袭），这笔不落');
    }
    look.keys.push(kit.keyOf(src));
    look.from = src; look.it = it;
    return look;
  }

  // 功名：授出身、加衔（出身那本）、记功、记过（功过）。看「功名」一类。玩家所扮的人照落：出身是别人授的、功过是别人评的，不是他自己定的
  // （过回合的回写不改他，旧规矩写的是「君上功名不受 AI 改」，交人物旧账）
  function lookMerit(input, kit, look) {
    var str = kit.str, ch = look.ch, who = kit.label(ch, true), kind = look.kind;
    if (kind === '授出身' || kind === '加衔') {
      var GG = global.TMGongming, now = kit.gongming(ch);
      if (!GG || !now) return stop('出身那本没装上，' + kind + '不落');
      look.was = now;
      if (kind === '加衔') {
        var honor = str(input.honor);
        if (HONORS.indexOf(honor) < 0) return stop('加衔要写 honor：' + HONORS.join('、') + '之一（状元、榜眼这些科名归科举，不在这里加）。这笔不落');
        if (!GG.HONOR_MODS || !GG.HONOR_MODS[honor]) return stop('出身那本不认得荣衔「' + honor + '」，这笔不落');
        if (now.honors.indexOf(honor) >= 0) return same(who + '已有荣衔「' + honor + '」（出身 ' + now.text + '），没有改动');
        look.honor = honor;
        return look;
      }
      var via = str(input.via), key = VIA[via], pre = key && GG.PRODUCTION_PRESETS && GG.PRODUCTION_PRESETS[key];
      if (!key) return stop('授出身要写 via：由哪条路（' + Object.keys(VIA).join('、') + '之一）。这笔不落');
      if (!pre) return stop('出身那本没有「' + via + '」这条路，这笔不落');
      var ladder = GG.activeLadder(kit.world()) || {}, rank = function(t) { return t && ladder[t] && ladder[t].tierRank != null ? ladder[t].tierRank : 0; };
      var tiers = Object.keys(ladder).filter(function(t) { return ladder[t] && ladder[t].path === pre.path; }), tier = str(input.tier) || pre.tier;
      if (tiers.indexOf(tier) < 0) return stop(via + '授的等第写' + tiers.join('、') + '之一（不写是' + pre.tier + '），这笔不落');
      if (now.path === pre.path && now.tier === tier) return same(who + '出身已是' + now.text + '，没有改动');
      if (rank(tier) <= rank(now.tier)) {
        return stop(who + '出身是' + now.text + '，' + via + '授' + tier + '不比它高：出身只升不降（革去功名还没有写法）。这笔不落');
      }
      look.via = via; look.preset = key; look.tier = tier;
      return look;
    }
    var E = global.CharEconEngine;
    if (kind === '记功') {
      if (!E || typeof E.addAchievement !== 'function' || typeof E.achievementBalance !== 'function' || typeof E.meritBalance !== 'function') return stop('人物经济那本没装上，记功不落');
      var deg = str(input.degree), n = kit.degree(deg);
      if (n == null) return stop('记功要写 degree：功有多大（' + Referee.Writes.DEGREES.join('、') + '之一，折成近期功绩 2、5、10、18）。这笔不落');
      var cap = E.ACHIEVEMENT_CAP, buf = E.achievementBalance(ch);
      if (buf == null || E.meritBalance(ch) == null) return stop(who + '近期功绩或功名不是有效数值，这笔不落');
      if (cap > 0 && buf >= cap) return same(who + '近期功绩已是 ' + cap + '（上限），记功没有改动（往后按月化进功名，化掉一些再记）');
      look.degree = deg; look.amount = n;
      look.moves = [{ what: kit.meritKey(ch) + '·功', dir: 1, text: str(ch.name) + '记功（' + deg + '）' }];
      return look;
    }
    var TP = global.TMPromotion;
    if (!E || typeof E.adjustVirtueMerit !== 'function' || typeof E.meritBalance !== 'function' || !TP || typeof TP.failureDelta !== 'function') return stop('人物经济那本、升迁那本没装上，记过不落');
    var fault = str(input.fault), type = FAULTS[fault];
    if (!type) return stop('记过要写 fault：哪种过（' + Object.keys(FAULTS).join('、') + '之一，减多少照失职表）。这笔不落');
    var by = TP.failureDelta(type);
    if (!(by < 0)) return stop('升迁那本的失职表里没有「' + fault + '」，这笔不落');
    var m = E.meritBalance(ch);
    if (m == null) return stop(who + '功名不是有效数值，这笔不落');
    if (m <= 0) return same(who + '功名已是 0，记过没有改动（到 0 为止）');
    look.fault = fault; look.type = type; look.by = by; look.meritBefore = m;
    look.moves = [{ what: kit.meritKey(ch) + '·过', dir: -1, text: str(ch.name) + '记过（' + fault + '）' }];
    return look;
  }

  // 功名：授出身、加衔折成 gongming_grants 的一条（设落账开关 _landGongmingGrants），记功、记过折成 merit_changes 的一条（_landMeritChanges），
  // 经落账器调回写里抽出的那两段落。落了以后读回来写回执。
  // 记功带一个出处号（第几回合、哪一件、哪张回执）：落账照出处号只收一次，没号的照「同回合同一人同缘由同数」认重——写口这边重不重由同件同向管，
  // 写明 again 的另一笔缘由照旧也得落；续办照日志原样重放，回执号不变
  function runMerit(kit, how) {
    var L = how.look, str = kit.str, ch = L.ch, kind = L.kind, row = { name: str(ch.name), reason: L.reason }, grant = kind === '授出身' || kind === '加衔';
    if (ch.id != null && str(ch.id) !== '') row.characterId = ch.id;
    if (kind === '授出身') { row.action = L.preset; row.tier = L.tier; }
    else if (kind === '加衔') { row.action = 'honor'; row.honor = L.honor; }
    else if (kind === '记功') {
      row.kind = 'achievement'; row.amount = L.amount;
      row.eventId = 'referee:' + str(kit.world().turn) + ':' + str(how.matter && how.matter.id) + ':' + str(how.ctx && how.ctx.receiptId);
    }
    else { row.kind = 'failure'; row.failureType = L.type; }
    var r0 = ch.resources || {}, was = { merit: kind === '记过' ? L.meritBefore : kit.num(r0.virtueMerit), buffer: kit.num(ch._recentAchievements) };
    var landed = grant ? kit.applyField('gongming_grants', JSON.parse(JSON.stringify(row)), { _landGongmingGrants: true })
      : kit.applyField('merit_changes', JSON.parse(JSON.stringify(row)), { _landMeritChanges: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, ch), r = b.resources || {}, who = { id: b.id != null ? b.id : null, name: str(b.name), side: kit.sideOf(b) };
    if (grant) {
      var g = kit.gongming(b), to = g ? g.text : '未记';
      var text = kit.label(b, true) + '·' + (kind === '加衔' ? '加衔「' + L.honor + '」' : '由' + L.via + '授' + L.tier) + '：出身 ' + L.was.text + ' → ' + to + '。' +
        (kind === '授出身' && L.was.honors.length ? '原有的荣衔' + L.was.honors.join('、') + '照留。' : '');
      return { ok: true, changed: true, text: text, entry: { who: who, kind: kind, row: row, from: { gongming: L.was.text }, to: { gongming: to } } };
    }
    var now = { merit: kit.num(r.virtueMerit), buffer: kit.num(b._recentAchievements) };
    var said = kind === '记功'
      ? '记功（' + L.degree + '）：近期功绩 ' + (was.buffer || 0) + ' → ' + now.buffer + (now.buffer < (was.buffer || 0) + L.amount ? '（到上限为止）' : '') +
        '，往后按月化进功名（功名现 ' + kit.meritText(now.merit) + '）。'
      : '记过（' + L.fault + '，失职表 ' + L.by + '）：功名 ' + kit.meritText(was.merit) + ' → ' + kit.meritText(now.merit) +
        (now.merit === 0 && was.merit != null && was.merit + L.by < 0 ? '，到 0 为止' : '') + '。';
    if (kind === '记过' && now.merit === 0 && !Number.isInteger(was.merit)) said += '实际扣减 ' + was.merit + '。';
    return { ok: true, changed: true, text: kit.label(b, true) + '·' + said, entry: { who: who, kind: kind, row: row, from: was, to: now } };
  }

  // 要紧：1～10 的整数；没写回 null，写得不对回 false
  function rankOf(input) {
    if (!Object.prototype.hasOwnProperty.call(input, 'priority')) return null;
    return Referee.Writes.goalNumbers(input, true) ? input.priority : false;
  }
  // 哪个目标：goal 写编号；编号有同号的（旧档的毛病）写长志原话。认出回 { it }，没认出回 { twins: 同号（by: id）或同话（by: text）的几个 }
  function pickGoal(kit, list, ref) {
    var str = kit.str, byId = list.filter(function(g) { return str(g.id) === ref; });
    if (byId.length === 1) return { it: byId[0] };
    var byText = list.filter(function(g) { return str(g.longTerm) === ref; });
    // 显示编号重号时，即使编号又恰是某条长志，也不能拿那条长志替编号作主。
    if (!byId.length && byText.length === 1) return { it: byText[0] };
    return byId.length > 1 ? { twins: byId, by: 'id' } : { twins: byText, by: 'text' };
  }
  // 目标（人物七）：立志、进展、遂志、弃志。看「目标」一类。玩家所扮的人的目标由玩家自己定，不落
  function lookGoal(input, kit, look) {
    var str = kit.str, ch = look.ch, who = kit.label(ch, true), kind = look.kind, list = kit.goals(ch);
    var api = TM.Endturn && TM.Endturn.AI && TM.Endturn.AI.apply;
    if (!api || typeof api.isRefereeGoalPlayer !== 'function') return stop('目标落账没装上，这笔不落');
    if (api.isRefereeGoalPlayer(ch)) return stop(who + '是玩家所扮的人，目标由玩家自己定，这笔不落');
    if (Object.prototype.hasOwnProperty.call(input, 'progress')) return stop('不直接写进展数值，要进退写 way、degree，这笔不落');
    var all = list.length ? '现有：' + list.map(kit.goalLine).join('；') : who + '没有记着的目标';
    look.legacy = list.length === 1 && list[0].legacy === true;
    if (kind === '立志') {
      var aim = str(input.aim), step = str(input.step), sort = str(input.sort), pri = rankOf(input);
      if (!aim) return stop('立志要写 aim：长远要的是什么（一句话，' + AIM_MAX + ' 字以内）。这笔不落');
      if (aim.length > AIM_MAX || step.length > AIM_MAX) return stop('长志、近步各写一句话（' + AIM_MAX + ' 字以内），前因后果写进缘由。这笔不落');
      if (!GOAL_SORT[sort]) return stop('立志要写 sort：哪类（' + Object.keys(GOAL_SORT).join('、') + '之一）。这笔不落');
      if (pri === false) return stop('要紧写 1～10 的整数（不写是 5），这笔不落');
      var had = list.filter(function(g) { return str(g.longTerm) === aim; })[0];
      if (had && !Referee.Writes.goalNumbers(had)) return stop(who + '已有这个目标，但进展或要紧无效，这笔不落');
      if (had) return same(who + '已有这个目标' + kit.goalLine(had) + '，没有改动');
      if (list.length >= GOAL_MAX) return stop(who + '已有 ' + list.length + ' 个目标（至多 ' + GOAL_MAX + ' 个），先写遂志或弃志去掉一个再立。' + all + '。这笔不落');
      look.aim = aim; look.step = step; look.sort = sort; look.priority = pri == null ? 5 : pri;
      return look;
    }
    var ref = str(input.goal);
    if (!ref) return stop(kind + '要写 goal：哪个目标（写编号；有同号的写长志原话）。' + all + '。这笔不落');
    var got = pickGoal(kit, list, ref), g = got.it;
    if (!g) {
      var tw = got.twins, t0 = tw[0];
      if (!tw.length) return stop(who + '没有「' + ref + '」这个目标。' + all + '。这笔不落');
      // 落账照编号和长志原话一起认：两样都一样的分不清
      if (tw.every(function(x) { return str(x.id) === str(t0.id) && x.longTerm === t0.longTerm; })) {
        return stop(who + '有 ' + tw.length + ' 个一模一样的目标' + kit.goalLine(t0) + '（旧档的毛病），落账分不清是哪一个，这笔不落');
      }
      return stop(who + '的目标里' + (got.by === 'id' ? '编号「' + ref + '」有 ' + tw.length + ' 个（旧档的毛病），写长志原话' : '长志「' + ref + '」有 ' + tw.length + ' 个，写编号') +
        '。' + all + '。这笔不落');
    }
    var values = Referee.Writes.goalNumbers(g);
    if (!values) return stop(who + '的目标进展或要紧无效，这笔不落');
    look.goal = g; look.was = { progress: values.progress, step: str(g.shortTerm), priority: values.priority };
    if (kind !== '进展') return look;
    var way = str(input.way), deg = str(input.degree), step2 = str(input.step), pri2 = rankOf(input), by = null, stuck = [];
    if (way || deg) {
      if (!GOAL_WAY[way]) return stop('进展往哪边写 way：进或退，这笔不落');
      var n = kit.degree(deg);
      if (n == null) return stop('写了' + way + '，要写进退多少 degree：' + Referee.Writes.DEGREES.join('、') + '之一（折成进展 2、5、10、18），这笔不落');
      by = GOAL_WAY[way] * n;
    }
    if (step2.length > AIM_MAX) return stop('近步写一句话（' + AIM_MAX + ' 字以内），这笔不落');
    if (pri2 === false) return stop('要紧写 1～10 的整数，这笔不落');
    if (by == null && !step2 && pri2 == null) return stop('进展要写进退（way、degree）、近步（step）、要紧（priority）至少一样，这笔不落');
    var was = look.was, to = by == null ? was.progress : Math.max(0, Math.min(100, was.progress + by));
    if (by != null && to === was.progress) { stuck.push('进展已是 ' + was.progress); by = null; }
    if (step2 && step2 === was.step) { stuck.push('近步已是「' + step2 + '」'); step2 = ''; }
    if (pri2 != null && pri2 === was.priority) { stuck.push('要紧已是 ' + was.priority); pri2 = null; }
    if (by == null && !step2 && pri2 == null) {
      return same(who + '的目标' + kit.goalLine(g) + '：' + stuck.join('，') + '，没有改动' + (GOAL_WAY[way] > 0 && was.progress >= 100 ? '（成了的写遂志）' : ''));
    }
    look.by = by; look.to = to; look.way = way; look.deg = deg; look.step = step2; look.priority = pri2; look.stuck = stuck;
    if (by != null) {
      look.moves = [{ what: kit.goalKey(ch) + '·' + str(g.id) + '「' + str(g.longTerm) + '」·进展', dir: GOAL_WAY[way], text: str(ch.name) + '「' + str(g.longTerm) + '」' + way + '（' + deg + '）' }];
    }
    return look;
  }

  // 目标：折成 goal_updates 的一条（设落账开关 _landGoalUpdates），经落账器调回写里抽出的那段落（写口这条路另走一段）。
  // 立志的编号写口定：goal_回合_回执号（不掷骰；续办照日志原样重放，回执号不变，重办出同一个）。进展、遂志、弃志带那个目标的编号和长志原话，
  // 落账两样一起认。落了以后读回来写回执
  function runGoal(kit, how) {
    var L = how.look, str = kit.str, ch = L.ch, kind = L.kind, rid = str(how.ctx && how.ctx.receiptId);
    var row = { name: str(ch.name), action: GOAL_ACTION[kind], reason: L.reason };
    if (ch.id != null && str(ch.id) !== '') row.characterId = ch.id;
    if (kind === '立志') {
      if (!rid) throw new Error('立志要回执号起目标的编号（ctx.receiptId）');
      row.goalId = 'goal_' + str(kit.world().turn) + '_' + rid; row.type = GOAL_SORT[L.sort]; row.longTerm = L.aim; row.priority = L.priority;
      if (L.step) row.shortTerm = L.step;
    } else {
      row.goalId = L.goal.id == null ? '' : String(L.goal.id);
      if (L.goal.longTerm != null) row.goalText = L.goal.longTerm;
      if (L.by != null) row.progress = L.to;
      if (L.step) row.shortTerm = L.step;
      if (L.priority != null) row.priority = L.priority;
    }
    var landed = kit.applyField('goal_updates', JSON.parse(JSON.stringify(row)), { _landGoalUpdates: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, ch), after = kit.goals(b), who = { id: b.id != null ? b.id : null, name: str(b.name), side: kit.sideOf(b) };
    // 显示编号可去掉首尾空白；原号可能带空格，回读同落账一样照原号和长志认。
    var it = after.filter(function(g) { return String(g.id == null ? '' : g.id) === row.goalId && (row.goalText == null || g.longTerm === row.goalText); })[0];
    var left = '现有目标 ' + after.length + ' 个（至多 ' + GOAL_MAX + ' 个）。', head = kit.label(b, true) + '·';
    if (kind === '立志') {
      return { ok: true, changed: true, text: head + '立志' + (it ? kit.goalLine(it) : '〔' + row.goalId + '〕') + '。' +
        (L.legacy ? '旧档只记的那一句照留，记成了目标〔goal_0〕。' : '') + left,
        entry: { who: who, kind: kind, row: row, goal: { id: row.goalId, aim: L.aim }, from: null, to: { sort: L.sort, step: L.step, priority: L.priority, progress: 0 } } };
    }
    var aim = str(L.goal.longTerm), ref = '〔' + (str(row.goalId) || '无编号') + '〕「' + aim + '」';
    if (kind !== '进展') {
      return { ok: true, changed: true, text: head + kind + ref + '：去掉了，记了一条大事记' + (kind === '遂志' ? '（他自己的记忆裁判不写）' : '') + '。' + left,
        entry: { who: who, kind: kind, row: row, goal: { id: row.goalId, aim: aim }, from: L.was, to: null } };
    }
    var now = Referee.Writes.goalNumbers(it), parts = [];
    if (!now) return { ok: false, reason: '目标进展或要紧读不回' };
    now.step = str(it.shortTerm);
    if (L.by != null) {
      parts.push('进展 ' + L.was.progress + ' → ' + now.progress + '（' + L.way + '·' + L.deg +
        (now.progress !== L.was.progress + L.by && (now.progress === 0 || now.progress === 100) ? '，到 ' + now.progress + ' 为止' : '') + '）');
    }
    if (L.step) parts.push('近步「' + (L.was.step || '未记') + '」→「' + now.step + '」');
    if (L.priority != null) parts.push('要紧 ' + L.was.priority + ' → ' + now.priority);
    return { ok: true, changed: true,
      text: head + ref + (L.legacy ? '（旧档只记的那一句，先记成了目标）' : '') + '：' + parts.join('；') + '。' +
        (L.stuck.length ? L.stuck.join('，') + '，没有改动。' : '') + (now.progress >= 100 ? '进展到了 100：成了的写遂志。' : ''),
      entry: { who: who, kind: kind, row: row, goal: { id: row.goalId, aim: aim }, from: L.was, to: now } };
  }

  // 改投落了以后没跟着动的几样（落账那段只改所属和忠诚）：别方树上还挂着的官位（离任归各方的官那本，写口还没有写法）、
  // 掌的军还归别方（写 army 改隶或换帅）、下狱被俘这些（被俘的回来写俘还，出狱的写法还没有）
  function looseOf(kit, b, side) {
    var str = kit.str, out = [], FO = global.TM && global.TM.FactionOffices, sid = side && side.id != null ? str(side.id) : '';
    if (FO && typeof FO.assignments === 'function' && b.id != null && str(b.id) !== '') {
      var r = FO.assignments(kit.world(), b.id);
      var posts = r && r.ok ? r.assignments.filter(function(a) { return !sid || str(a.faction) !== sid; }) : [];
      if (posts.length) {
        out.push('还挂着' + posts.map(function(a) { var f = kit.find('fac', a.faction).it; return (f ? str(f.name) + '的' : '') + str(a.position); }).join('、') +
          '（离任归各方的官那本，写口还没有写法）');
      }
    }
    var mine = (kit.world().armies || []).filter(function(a) {
      if (!a || kit.armyGone(a) || kit.facOf(a) === side) return false;
      return a.commanderId != null && a.commanderId !== '' ? str(a.commanderId) === str(b.id) : kit.commanderOf(a) === str(b.name);
    });
    if (mine.length) {
      out.push('掌的' + mine.map(function(a) { return kit.armyLabel(a, true); }).join('、') + '还归原来那一方（带兵投过去的写 army 改隶，独自走的写换帅）');
    }
    var st = kit.states(b);
    if (st.length) out.push('还记着' + st.join('、') + '（被俘的回来写俘还，出狱的写法还没有）');
    var held = kit.titles(b);
    if (held.length) out.push('身上的爵照旧记着：' + held.map(kit.titleText).join('、') + '（原来那一方夺不夺另写夺爵，by 写那一方）');
    return out;
  }

  // 改投：折成 allegiance_changes 的一条，设批开关 _refereeAllegiance（不过来源闸），经落账器那段落。落了以后读回来写回执
  function runJoin(kit, L) {
    var str = kit.str, ch = L.ch, to = L.join, was = L.was;
    var row = { character: ch.id != null && str(ch.id) !== '' ? ch.id : str(ch.name), newFaction: to.id != null && str(to.id) !== '' ? to.id : str(to.name),
      reason: L.reason, type: JOIN_HOW[L.how] };
    var landed = kit.applyField('allegiance_changes', JSON.parse(JSON.stringify(row)), { _refereeAllegiance: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, ch), side = kit.facOf(b), now = kit.num(b.loyalty), loose = looseOf(kit, b, side);
    var text = kit.label(b, true) + '·自' + (was.side ? kit.facLabel(was.side, true) : '无所属') + '改投' + (side ? kit.facLabel(side, true) : kit.sideOf(b)) +
      '（' + L.how + '），忠诚 ' + (was.loyalty == null ? '未记' : was.loyalty) + ' → ' + (now == null ? '未记' : now) + '（对新主初投待考）。' +
      (loose.length ? '没跟着动的：' + loose.join('；') + '。' : '');
    return { ok: true, changed: true, text: text,
      entry: { who: { id: b.id != null ? b.id : null, name: str(b.name), side: kit.sideOf(b) }, kind: L.kind, row: row,
        from: { side: was.side ? str(was.side.name) : '', loyalty: was.loyalty }, to: { side: kit.sideOf(b), loyalty: now }, loose: loose } };
  }

  // 爵位：折成 title_changes 的一条，设落账开关 _landTitleChanges，经落账器调回写里抽出的那段落。落了以后读回来写回执
  function runTitle(kit, L) {
    var str = kit.str, ch = L.ch, kind = L.kind, fmt = function(v) { return v == null ? '未记' : v; };
    var row = { action: TITLE_ACTION[kind], character: str(ch.name), titleName: L.title, reason: L.reason };
    if (ch.id != null && str(ch.id) !== '') row.characterId = ch.id;
    if (kind === '晋爵') row.fromTitle = str(L.was.name);
    if (kind === '封爵' || kind === '晋爵') { row.hereditary = L.hereditary; row.grantedBy = str(L.by.name); }
    if (L.foreign) row.foreign = true;
    if (kind === '袭爵') { row.from = str(L.from.name); if (L.from.id != null && str(L.from.id) !== '') row.fromId = L.from.id; }
    var was = { titles: kit.titles(ch).map(kit.titleText), loyalty: kit.num(ch.loyalty), stress: kit.num(ch.stress) };
    var landed = kit.applyField('title_changes', JSON.parse(JSON.stringify(row)), { _landTitleChanges: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, ch), now = { titles: kit.titles(b).map(kit.titleText), loyalty: kit.num(b.loyalty), stress: kit.num(b.stress) };
    var got = kit.titles(b).filter(function(t) { return str(t.name) === L.title; })[0], said = got ? kit.titleText(got) : '「' + L.title + '」';
    var what = kind === '封爵' ? str(L.by.name) + '封' + said : kind === '夺爵' ? str(L.by.name) + '夺「' + L.title + '」' :
      kind === '晋爵' ? str(L.by.name) + '晋「' + str(L.was.name) + '」为' + said : '袭' + str(L.from.name) + '的' + said;
    var bits = [];
    if (kind !== '袭爵') {
      bits.push(now.loyalty !== was.loyalty ? '忠诚 ' + fmt(was.loyalty) + ' → ' + fmt(now.loyalty)
        : L.foreign ? '外方' + (kind === '夺爵' ? '夺的' : '封的') + '，忠诚不动' : played(kit, b) ? '玩家所扮的人，忠诚不动' : '忠诚 ' + fmt(now.loyalty) + '（没动）');
    }
    if (now.stress !== was.stress) bits.push('压力 ' + fmt(was.stress) + ' → ' + fmt(now.stress));
    var text = kit.label(b, true) + '·' + what + (bits.length ? '；' + bits.join('，') : '') + '。身上的爵：' + (now.titles.length ? now.titles.join('、') : '没有了') + '。';
    return { ok: true, changed: true, text: text,
      entry: { who: { id: b.id != null ? b.id : null, name: str(b.name), side: kit.sideOf(b) }, kind: kind, row: row, from: was, to: now } };
  }

  // 俘还：折成 captive_release 的一条，设落账开关 _landCaptiveReleases，经落账器调回写里抽出的那段落（写口这条路另走一段：照编号认人，
  // 交放还那本时带着认好的人）。落了以后读回来写回执：人在哪、被俘的经历记的那一条（执者、赎金入谁的库）、监国撤没撤
  function runBack(kit, L) {
    var str = kit.str, ch = L.ch, g = kit.world(), row = { name: str(ch.name), how: BACK_HOW[L.how], reason: L.reason };
    if (ch.id != null && str(ch.id) !== '') row.characterId = ch.id;
    if (L.by) row.by = str(L.by.name);
    if (L.to) row.to = L.to;
    if (L.ransom) { row.ransom = L.ransom; row.from = PURSE[L.purse]; }
    var landed = kit.applyField('captive_release', JSON.parse(JSON.stringify(row)), { _landCaptiveReleases: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, ch), at = str(b.location), hist = Array.isArray(b._captivityHistory) ? b._captivityHistory : [];
    var last = hist[hist.length - 1] || {}, captor = str(last.by), from = captor ? '「' + captor + '」' : '敌';
    var paid = L.ransom ? Object.keys(L.ransom).map(function(k) { return RANSOM[k][0] + ' ' + L.ransom[k] + ' ' + RANSOM[k][1]; }).join('、') : '';
    var what = L.how === '赎还' ? '自' + from + '处赎还（赎金' + paid + '，出' + L.purse + (str(last.ransomTo) ? '，入「' + str(last.ransomTo) + '」的库' : '') + '）'
      : L.how === '放还' ? from + '放还' : '自' + from + '处' + L.how;
    var bits = [at && at !== L.was.at ? (L.was.at ? '自' + L.was.at : '') + '即刻到' + at + '（放还那本不走路）' : '所在照旧' + (at ? '记在' + at : '未记')];
    var regentNow = str(g._regent && g._regent.name);
    if (L.was.regent && !regentNow) bits.push('监国' + L.was.regent + '撤');
    // 一朝二主照放还那本的认法：它只当标了 isPlayer 的那位是君上（不照名字认，同名的别人不算）
    if (b.isPlayer && g._rivalEmperor && str(g._rivalEmperor.name)) bits.push('新君' + str(g._rivalEmperor.name) + '在位，一朝二主');
    var left = kit.states(b);
    if (left.length) bits.push('还记着' + left.join('、'));
    return { ok: true, changed: true, text: kit.label(b, true) + '·' + what + '；' + bits.join('；') + '。',
      entry: { who: { id: b.id != null ? b.id : null, name: str(b.name), side: kit.sideOf(b) }, kind: L.kind, row: row,
        from: { at: L.was.at, captive: true, by: L.captor ? str(L.captor.name) : L.capRaw, place: L.was.place },
        to: { at: at, captive: !!b._captured, ransomTo: L.ransom ? str(last.ransomTo) : null } } };
  }

  function runPerson(input, kit, how) {
    if (TITLE_ACTION[how.look.kind]) return runTitle(kit, how.look);
    if (MERIT_KINDS.indexOf(how.look.kind) >= 0) return runMerit(kit, how);
    if (GOAL_ACTION[how.look.kind]) return runGoal(kit, how);
    if (how.look.kind === '改投') return runJoin(kit, how.look);
    if (how.look.kind === '俘还') return runBack(kit, how.look);
    var L = how.look, str = kit.str, ch = L.ch, row = { name: str(ch.name), reason: L.reason };
    if (ch.id != null && str(ch.id) !== '') row.characterId = ch.id;
    if (L.kind === '立场') row.new_stance = L.to;
    else if (L.kind === '行止') row.new_location = L.to;
    else L.items.forEach(function(x) { row[x.st.key + '_delta'] = x.by; });
    var landed = kit.applyField('char_updates', JSON.parse(JSON.stringify(row)), { _landCharUpdates: true });
    if (!landed.ok) return { ok: false, reason: whyNot(landed.failed) };
    var b = againOf(kit, ch), who = { id: b.id != null ? b.id : null, name: str(b.name), side: kit.sideOf(b) };
    if (L.kind === '立场') { // 落了以后读记的立场
      var now = str(b.stance);
      return { ok: true, changed: true, text: kit.label(b, true) + '·立场 ' + (L.was || '未记') + ' → ' + (now || '未记') + '。',
        entry: { who: who, kind: L.kind, row: row, from: L.was, to: now } };
    }
    if (L.kind === '行止') { // 落了以后读所在、在途：上路的写约几日到，直接到的写为什么不走路
      var at = str(b.location), go = str(b._travelTo), days = kit.num(b._travelRemainingDays), was = L.was;
      var said = go ? kit.label(b, true) + '·自' + (was.at || '原处') + '动身赴' + go + (days > 0 ? '，约 ' + days + ' 日到' : '') +
          (was.go ? '（原往' + was.go + '那一程作罢）' : '') + '；路上逐日走，到了另有播报。'
        : kit.label(b, true) + '·' + (was.at ? '自' + was.at + '即刻到' : '即刻记在') + at + '（' + (NO_WALK[L.plan.why] || '不走路') + '）。';
      return { ok: true, changed: true, text: said,
        entry: { who: who, kind: L.kind, row: row, from: { at: was.at, go: was.go }, to: { at: at, go: go, days: go ? days : null } } };
    }
    // 落了以后读实数：动得比轻重少的，是到了 0、100 为止，或是落账一笔的上限
    var moved = L.items.map(function(x) {
      var to = kit.num(b[x.st.key]), short = x.from != null && to != null && Math.abs(to - x.from) < Math.abs(x.by);
      var edge = !short ? '' : to === (x.by > 0 ? 100 : 0) ? '，到 ' + to + ' 为止' : '，落账一笔最多动 ' + Math.abs(to - x.from);
      return { x: x, to: to, text: x.st.label + ' ' + (x.from == null ? '未记' : x.from) + ' → ' + (to == null ? '未记' : to) + '（' + x.dir + '·' + x.deg + edge + '）' };
    });
    var text = kit.label(b, true) + '·' + moved.map(function(m) { return m.text; }).join('；') + '。' +
      (L.stuck.length ? L.stuck.join('，') + '，' + (L.stuck.length > 1 ? '这几样' : '这一样') + '没有改动。' : '');
    return {
      ok: true, changed: true, text: text,
      entry: { who: who, kind: L.kind, row: row,
        items: moved.map(function(m) { return { what: m.x.st.label, dir: m.x.dir, degree: m.x.deg, from: m.x.from, to: m.to }; }), unchanged: L.stuck.slice() }
    };
  }

  Referee.Writes.define({
    name: 'person',
    field: 'char_updates',
    description: '一个人的事，kind 写哪种。心性：items 写几样，每样写哪样（' + Referee.Writes.PERSON_STATS.join('、') + '）、往哪边动（升、降）、' +
      '动多少（轻、中、重、极，折成增减 2、5、10、18）；落账一笔有上限：忠诚看推演模式（严格史实 10、轻度史实 15、演义 20），' +
      '野心和智力、武勇、军事、政务、管理、魅力、外交、仁厚 15，压力、正统 20；到 0、100 为止，已到顶、到底的那一样没有改动。' +
      '同一件下同一人同一样同方向已落过一笔的，再写先不落（疑似重复），真是另一笔在 again 写明缘由。' +
      '玩家所扮的人忠诚、正统落账不改，写了不落（别的几样另写一笔）。' +
      '立场：stance 写改成什么（一句短的称谓或主张，' + STANCE_MAX + ' 字以内，如「主战」「阉党文臣」「牛党魁首」），前因后果写进缘由；' +
      '已是这个立场的没有改动；玩家所扮的人的立场不改（玩家自己定），写了不落。' +
      '行止：to 写去哪（舆图上的地名，' + TO_MAX + ' 字以内），为什么去写进缘由；两头都在舆图上的上路，路上逐日走、到期才到，回执写约几日到；' +
      '同一块地、玩家定了调动即刻抵达的直接到。已在那里、已在赴那里途中的没有改动；在途的人去处就在脚下的不落（止步还没有写法）；' +
      '舆图上认不出的去处不落。玩家所扮的人所在由玩家自己定，不落；赴任、约见途中的那一程归任官、约见管，不落。下狱、被俘的人押送照写。' +
      '改投：join 写投哪一方（势力编号或全名），how 写怎么改投的（' + Object.keys(JOIN_HOW).join('、') + '），落账照它重置对新主的忠诚' +
      '（反正、获救 62，投奔 42，兵败降、被俘降、胁从 30）。已是那一方的人没有改动；玩家所扮的人改投由玩家自己定，不落；一方之主改投不落' +
      '（先写继承立新主，举国归附的写称臣或灭亡）。落账只改所属和忠诚，原任的官位、掌的军、下狱被俘、身上的爵不跟着动，回执列出来：军带不带过去另写 army。' +
      '封爵、夺爵、晋爵、袭爵：爵记在人身上（世袭的爵、不世袭的荣衔），照爵名认。封爵：title 写爵名（' + TITLE_MAX + ' 字以内），hereditary 写世袭、不世袭；' +
      '已有这个爵的没有改动；落账忠诚 +5。夺爵：title 写去哪个爵；落账忠诚 −15、压力 +10。晋爵：was 写原来那个爵、title 写晋成什么，只去 was 那一个；' +
      'hereditary 不写的照原来那个爵；落账忠诚 +3。by 写哪一方封的、夺的（势力编号或全名），不写是这人所在的那一方；写的不是他所在的那一方' +
      '（宗主封藩王这类），忠诚不动。袭爵：from 写袭谁的（已殁的那人，编号或全名），title 写哪个爵，照那人身上记的原样记上；' +
      '那个爵不世袭的，集权不到一半照袭，不然落账不收（流爵收回）；出处在世的不落（生前让爵的写夺爵、封爵）；那个爵已有人从同一人袭了的不落' +
      '（死时照家里定的继承人自动袭的也算）。玩家所扮的人照落，忠诚不动。已殁的人不封（追封还没有写法）。' +
      '授出身、加衔、记功、记过：出身是入仕所凭（哪条路、什么等第、荣衔），功名是政绩（升迁照它）。授出身：via 写由哪条路（' + Object.keys(VIA).join('、') + '），' +
      'tier 写等第，照出身那本的阶梯（不写是缺省：门荫荫生、纳赀例监、军功武举、吏进吏员、特赐进士；军功还可写武进士，特赐还可写举人、贡生、监生、生员）；' +
      '出身只升不降：已是这个出身的没有改动，不比原有的高的不落（革去功名还没有写法）；原有的荣衔照留。' +
      '加衔：honor 写' + HONORS.join('、') + '之一（科名归科举）；已有的没有改动。' +
      '记功：degree 写功有多大（轻、中、重、极，折成近期功绩 2、5、10、18，往后按月化进功名）；近期功绩有上限，已满的没有改动。' +
      '记过：fault 写哪种过（' + Object.keys(FAULTS).join('、') + '），照失职表直接减功名（办砸 −60 到丧师 −1000），到 0 为止；功名已是 0 的没有改动。' +
      '记功、记过同一件下同一人已落过一笔的，再写先不落（疑似重复），真是另一笔在 again 写明。玩家所扮的人照落（出身是别人授的、功过是别人评的）。' +
      '立志、进展、遂志、弃志：人记着的目标，至多 ' + GOAL_MAX + ' 个，各有编号、哪类、长志、近步、进展（0～100）、要紧（1～10）；只记一句目标的旧档，那一句编号 goal_0。' +
      '立志：aim 写长远要什么（一句话，' + AIM_MAX + ' 字以内），sort 写哪类（' + Object.keys(GOAL_SORT).join('、') + '），step 写眼下这一步（可缺），' +
      'priority 写要紧（不写是 5）；已有这个目标的没有改动；已有 ' + GOAL_MAX + ' 个的不落，先遂志或弃志去掉一个。' +
      '进展：goal 写哪个目标（编号；有同号的写长志原话），way 写进、退，degree 写多少（轻、中、重、极，折成进展 2、5、10、18，到 0、100 为止），' +
      'step 写新的近步，priority 写新的要紧，至少写一样；没变的没有改动；同一件下同一个目标同方向已落过一笔的，再写先不落，真是另一笔在 again 写明。' +
      '进展到了 100 不自己算成，成了的写遂志。遂志：成了；弃志：放下、作罢（事过了、人没了、心变了）；两样都去掉这个目标、记一条大事记，他自己的记忆裁判不写。' +
      '玩家所扮的人的目标由玩家自己定，不落。' +
      '俘还：被俘的人回来，how 写怎么回来的（' + Object.keys(BACK_HOW).join('、') + '）；只认放还那本记的被俘（交战那本只记了为谁所俘的阵上将领不认，不落）。' +
      'by 写执者是哪一方（势力编号或全名，可缺；档里记了执者的要对得上，没记的照它记）。to 写回哪（舆图上的地名，' + TO_MAX + ' 字以内）：' +
      '玩家那一方的人可缺（回朝廷所在：京城，京城陷着就去新君、监国那里），别方的人要写。回来即刻到（不走路），解除被俘，经过记进被俘的经历；' +
      '被俘的是玩家所扮的人，监国撤。赎还：ransom 写赎金（money 银两、grain 粮石、cloth 布匹，不小于 0 的整数，至少一样），purse 写从国库还是内帑出' +
      '（不写是国库），付不起的不落；赎金入执者那一方的库。只赎玩家那一方的人（别的方出钱赎人还没有写法：人放回来了写放还）；执者认不出是哪一方、已亡的不赎。' +
      '逃归是他自己逃的：玩家所扮的人逃归，只在玩家自己要逃时写（成不成你判）；放还、救回、赎还玩家所扮的人照落。他自己的记忆裁判不写。' +
      'who 写编号或全名，side 写哪一方（可缺，写了只在那一方里认），各方的人都认，玩家那一方也照办；已殁的不落（诈死的照落）；' +
      '没编号又有同名的分不清，不落。回执写实数。落了记在调卷开着的那件下，或 matter 写明的那件。',
    parameters: {
      type: 'object',
      properties: {
        who: { type: 'string', description: '谁：编号或全名' },
        side: { type: 'string', description: '哪一方的人（势力编号或全名）；可缺，写了只在那一方里认' },
        kind: { type: 'string', enum: KINDS, description: '哪种：' + KINDS.join('、') },
        items: {
          type: 'array', minItems: 1, maxItems: Referee.Writes.PERSON_STATS.length, description: '心性哪几样，一样一条。只有心性写',
          items: {
            type: 'object',
            properties: {
              what: { type: 'string', enum: Referee.Writes.PERSON_STATS, description: '哪样' },
              dir: { type: 'string', enum: Object.keys(WAY), description: '往哪边动' },
              degree: { type: 'string', enum: Referee.Writes.DEGREES, description: '动多少：轻、中、重、极，折成 2、5、10、18' }
            },
            required: ['what', 'dir', 'degree'],
            additionalProperties: false
          }
        },
        stance: { type: 'string', description: '立场改成什么：一句短的称谓或主张（' + STANCE_MAX + ' 字以内）。只有立场写' },
        to: { type: 'string', description: '去哪、回哪：舆图上的地名（' + TO_MAX + ' 字以内）。行止写；俘还写回哪（玩家那一方的人可缺）' },
        join: { type: 'string', description: '投哪一方：势力编号或全名。只有改投写' },
        how: { type: 'string', enum: Object.keys(JOIN_HOW).concat(Object.keys(BACK_HOW)), description: '改投：怎么改投的（' + Object.keys(JOIN_HOW).join('、') + '）；' +
          '俘还：怎么回来的（' + Object.keys(BACK_HOW).join('、') + '）。改投、俘还写' },
        title: { type: 'string', description: '爵名（' + TITLE_MAX + ' 字以内）：封爵封什么、夺爵去哪个、晋爵晋成什么、袭爵袭哪个。只有爵位几种写' },
        was: { type: 'string', description: '原来那个爵，晋了以后去掉它。只有晋爵写' },
        hereditary: { type: 'string', enum: HEREDITARY, description: '世袭还是不世袭：封爵要写；晋爵不写的照原来那个爵' },
        by: { type: 'string', description: '封爵、夺爵、晋爵：哪一方封的、夺的（势力编号或全名），不写是这人所在的那一方；俘还：执者是哪一方（可缺）' },
        from: { type: 'string', description: '袭谁的爵：已殁的那人，编号或全名。只有袭爵写' },
        via: { type: 'string', enum: Object.keys(VIA), description: '授出身由哪条路。只有授出身写' },
        tier: { type: 'string', description: '授的等第，照出身那本的阶梯（不写是那条路的缺省）。只有授出身写' },
        honor: { type: 'string', enum: HONORS, description: '加哪个荣衔。只有加衔写' },
        degree: { type: 'string', enum: Referee.Writes.DEGREES, description: '记功：功有多大，折成近期功绩 2、5、10、18；进展：进退多少，折成进展 2、5、10、18。轻、中、重、极。记功、进展写' },
        fault: { type: 'string', enum: Object.keys(FAULTS), description: '哪种过，减多少照失职表。只有记过写' },
        aim: { type: 'string', description: '长远要的是什么：一句话（' + AIM_MAX + ' 字以内）。只有立志写' },
        sort: { type: 'string', enum: Object.keys(GOAL_SORT), description: '哪类目标。只有立志写' },
        step: { type: 'string', description: '眼下这一步（近步）：一句话（' + AIM_MAX + ' 字以内）。立志可缺；进展写了就改成它' },
        priority: { type: 'integer', description: '要紧：1～10 的整数（立志不写是 5）。立志、进展写' },
        goal: { type: 'string', description: '哪个目标：编号（有同号的写长志原话）。进展、遂志、弃志写' },
        way: { type: 'string', enum: Object.keys(GOAL_WAY), description: '进展往哪边：进、退。只有进展写' },
        ransom: { type: 'object', description: '赎金：money 银两、grain 粮石、cloth 布匹，不小于 0 的整数，至少一样大于 0。只有俘还的赎还写',
          properties: { money: { type: 'integer' }, grain: { type: 'integer' }, cloth: { type: 'integer' } }, additionalProperties: false },
        purse: { type: 'string', enum: Object.keys(PURSE), description: '赎金从哪出：国库、内帑（不写是国库）。只有俘还的赎还写' },
        reason: { type: 'string', description: '缘由：这回合为什么动、为什么改，前因后果' },
        again: { type: 'string', description: '心性、记功、记过、进展：这件下已落过同一人同一样（进展是同一个目标）同方向的一笔、这笔真是另一笔的，写明缘由（又一次受赏、又一回遭贬……）' },
        matter: { type: 'string', description: '记在哪一件下（件号）；不写就记在调卷开着的那件' }
      },
      required: ['who', 'kind', 'reason'],
      additionalProperties: false
    },
    look: lookPerson,
    run: runPerson
  });
})(typeof window !== 'undefined' ? window : globalThis);
