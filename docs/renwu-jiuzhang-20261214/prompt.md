# 任务：人物的旧账——减法与修补（一期）

## 一、为什么做

仓主 12-13 说：**有些机制完全是冗余，会影响 AI 发挥和玩家游玩，需要做减法**；又说冗余的可以直接删。

这件活管「人」这一摊：一个人身上的特质、心性、所在、头衔、功名、目标、被俘、物品、有孕，以及过回合落这些的代码怎么认人。这摊账有五类毛病：

- **同一件事记两份，定义好几套**：
  - 特质在人身上记两份（`traitIds`、`traits`），定义有三套（特质库、内置缺省、剧本自带）。
  - 开局一校验，天启一半、绍宋六成的特质从其中一份里删掉了，另一份还在。模型、玩家、数值机制各读各的，同一个人的同一样特质，模型和玩家看到的名字都不一样。
  - 有孕、行路、物品也各有两三种记法；下狱、流放只写一样，读处却查五六样，其中几样从来没人写。
  - 目标记几个，又抄一句。给模型的目标那段把只记一句的当成没目标，绍宋约五百人整张列出来叫模型立，还催它重要人物每回合必改。
- **认人靠名字，还模糊认**：
  - 过回合的回写按名字找人，对不上就拿「前两个字」唯一匹配的那位顶，同名的取第一位。
  - 忠诚那本记记忆也照名字找人，同名的记到别人头上。
- **只从玩家那一方看**：仓主 12-07 定过，**别的势力和玩家那一方一样对待**，以后玩家可以换扮任何一方。现在：
  - 赎俘的钱一律从玩家那一方的库里出；
  - 记忆里的对方一律写「天子」；
  - 后宫只认玩家那一方的；监国、新君全局一份，只认玩家所扮的君上；
  - 认玩家所扮的人有好几种认法，换扮以后过回合回写还护着剧本里写的那位。
- **开关两套并存**：「人物统一底子」缺省关，17 个文件里 31 处各备两套拼法。
- **记 0 的照 50 算，出了错不吭声**：
  - 给模型看的能力，记 0 的写成 50；
  - 袭爵看集权，记 0 的照 0.5 算；
  - 功名、功过出了错，过回合那条路一声不响；功名已是 0 的记过照记一笔虚账（12-14 main 的 #120 修了，只剩旧过回合首次记过那一笔）；
  - 目标多过三个照要紧截掉，新立的也截，不说一声；只记一句目标的，过回合落一笔那句就抹了。

所以这件活**先做减法，再修补**：能删的删，重了的并成一份，剩下的再修。

另有一位在做「推演两分」的裁判写口。写口「人物」（`person`）已经有心性、立场、行止、改投、封爵、夺爵、晋爵、袭爵、授出身、加衔、记功、记过、立志、进展、遂志、弃志、俘还十七种；物品另有写口「物品」（`item`：易手）。接下来的特质也经这摊账落下。

- 第六节列了写口要依赖的接口，改到那些接口要照第六节办。
- **写口的「特质」等你把特质归一了再接**（第五节刀二）。

## 二、动手前先读

- 仓根的 `CLAUDE.md`（硬规矩）、`AGENTS.md`、`CONTRIBUTING.md`，以及 `web/docs/arch-guards.md`。
- 前两件的提示词：`docs/shili-jiuzhang-20261213/prompt.md`（势力之间的旧账）、`docs/jun-jiuzhang-20261213/prompt.md`（军的旧账）。
- 势力那件的盘点 `docs/shili-jiuzhang-20261213/plan.md` 就是刀一要交的样子，照它的格式写。
- 行号是 12-14 在分支 `claude/exciting-mccarthy-ysi9mv` 的 `e3dab393` 上取的，人物三至七几刀挪动的几处随刀重核过（人物五把回写里爵位那段、人物六把功名功过两段、人物七把目标那段抽进落法，`tm-endturn-apply.js` 那几段以后的行号都挪了；人物七那刀把这份里引 `tm-endturn-apply.js` 的行号逐个照代码重核了一遍，前几刀漏核的几处一并改了；人物八那刀和同步 main 的 #120 以后，又照每处写进这份时的那版代码逐个映射到现在的代码、对过内容，重核了一遍，#120 修掉的一条也改了说法），合进 main 后不变。动手前自己再核一遍，核出来不一样以代码为准。
- 第三节标「跑过」的，是 12-14 实际跑出来的：
  - 特质那几条：照 `web/scripts/smoke-load-roundtrip-world.js` 的装法，在 node 里装 `index.html` 的全部脚本和完整官方剧本，调 `doActualStart` 开局，然后数 `GM.chars` 上的两份特质。三部官方剧本各开一局。写复现测试可以从这个装法起步。
  - 代号的种数：读三部剧本的 JSON 和代码里的表来数；特质库用 vm 装 `tm-traits-data.js` 读出来。
  - 认人那条：vm 装 `tm-utils.js`，摆几个人，调 `_fuzzyFindChar`。
  - 忠诚记忆那条：12-13 人物一那刀跑过。
  - 爵位那几条（C4、D5、E2、E3）：照 `web/scripts/smoke-referee-write-person.js` 的装法（vm 装落账器、回写、封建那本 `tm-feudal.js`），过回合那条路直接调落法 `TM.Endturn.AI.apply.landTitleChange(行)`（不带 `how`，同回写逐条调它），封建那本调 `inheritTitle`、`grantTitle`，爵表读三部剧本的 JSON 交 `getTitleLevels`。
  - 功名那几条（C4、D6、E4、E6、E7）：同一个装法，加装出身那本 `tm-gongming.js`、升迁那本 `tm-promotion.js`、人物经济那本 `tm-char-economy-engine.js`；过回合那条路直接调落法 `landGongmingGrant(行)`、`landMeritChange(行)`（不带 `how`），出身那本直接调 `grantPreset`、`addHonor`、`ensureGongming`。E7 是在这个夹具世界里跑的，实开剧本推出来什么，刀一再跑一遍。
  - 目标那几条（C4、D7、E8）：标「金样」的是回写金样 12-14 补的十四行（`web/scripts/verify-writeback-golden.js` 的 `goal_updates`，照旧代码录的，金样冻住了钟和掷骰）录下来的；标「跑过」的照上面的装法，过回合那条路直接调落法 `landGoalUpdate(行)`（不带 `how`）；人数照三部剧本的 JSON 数。
- 标「读代码」的没跑过，刀一里要跑一遍坐实（D5 里「一个爵可能袭两回」那句、E6 的死代码那句、D7 里给模型那段整张名单那句也是）。
- 开工前、还没改任何东西的时候，先在 main 上（`web/` 下）跑三样，都要 PASS：
  - `node scripts/verify-writeback-golden.js`
  - `node scripts/verify-runmain-golden.js`
  - `node scripts/run-smokes.js --grep referee`

  不是 PASS 就停下，贴输出原文汇报。不许自己改金样脚本，也不许重录。

## 三、现状（已查实）

下面是 grep 出来、读过代码或跑过的。不全，刀一要你自己搜全。

### A. 特质：两份记，三套定义

1. **人身上记两份**：`traitIds` 和 `traits`。
   - 游戏代码里用到 `traitIds` 的有 32 个文件，用到 `traits` 的也是 32 个；两样都用的 13 个，其余各只用一样。这里不算 `generated/`、`scripts/`、剧本、`preview/`。
   - 三部官方剧本的 JSON 里：
     - 天启 200 人两份逐个相同；
     - 晚唐 64 人两份相同；
     - 绍宋 500 人里有 346 人两份是两套。例如赵构：`traitIds` 是 `ambitious、deceitful、paranoid、zealous、scarred、depressed`，`traits` 是另编的 `determined、displaced、pragmatic、burdened、decisive_under_pressure、modern_minded`。
2. **定义有三套**：
   - **特质库** `TRAIT_LIBRARY`（`tm-traits-data.js` :23）：113 条，照 CK3 那套写，有 `effects`、`aiHints`、`opposites`、`stressFromAction`。
   - **内置缺省** `P.traitDefinitions`（`tm-data-model.js` :296）：33 条，有 `dims`、`attrMod`、`opposite`、`aiHint`、`stressOn/Off`。
     - 其中 31 条跟特质库同代号，可 17 条的中文名不一样：
       - `brave` 这边叫勇猛、特质库叫勇敢；
       - `calm` 沉稳 / 冷静；
       - `zealous` 虔诚 / 狂热（意思都变了）；
       - ……
     - 另两条特质库里没有，特质库用的是别的代号：`cowardly`（怯懦，特质库是 `craven`）、`suspicious`（猜忌，特质库近的是 `paranoid` 多疑）。
   - **剧本自带的** `traitDefinitions`：
     - 天启 8 条（`east_lin_core` 东林骨干、`yan_accomplice`……）；
     - 绍宋 8 条（`trait_loyal_to_song` 忠宋……）；
     - 晚唐 33 条，就是内置那 33 条。
3. **剧本自带的定义没装进来**（跑过）：
   - 开局的 `doActualStart`（`tm-patches-start.js` :1252）把剧本的 goals、keju、playerInfo 等抄进 `P`，不抄 `traitDefinitions`。
   - 三部官方剧本开局后，`P.traitDefinitions` 都是内置那 33 条。
   - 天启、绍宋自带的那 8 条，没装进来，也没有一个人的特质用到它们，是死数据。
4. **开局把 `traitIds` 删掉一大半**（跑过）：
   - 开局时对每个人调 `validateTraits`（`tm-patches-start.js` :1785 → `tm-world.js` :74）。内置 33 条里没有的特质，它从 `traitIds` 里删掉，`traits` 不动。
   - 天启：
     - `traitIds` 633 条剩 339 条；
     - 68 人删空了，`traits` 还在；
     - 开局后 137 人两份不一样，剧本里原本全一样；
     - 朱由检丢了 `paranoid`（多疑），周皇后丢了 `chaste`（贞洁）。这两样特质库里都有。
   - 绍宋：799 条剩 301 条；313 人删空；448 人两份不一样。
   - 晚唐：4 人两份不一样。
     - 2 人剧本里只写了 `traits`；
     - 2 人开局时照 `personality` 的字眼补了 `traitIds`（`autoAssignTraitIds`，`tm-world.js` :24）。这也是照字眼认。
5. **代号大半哪套定义都没有**（跑过）：
   - 天启人物用到 109 种代号，78 种特质库里没有（`studious`、`cruel`、`valiant`……），内置 33 条里也没有。
   - 绍宋：`traits` 用到 338 种，328 种特质库里没有；`traitIds` 用到 84 种，37 种没有。
   - 史实人物档（`tm-char-historical-profiles.js` 和 12 个 `tm-char-historical-wave-*.js`）用到 39 种，33 种特质库里没有。用得多的：`rigorous` 243 处，`heroic` 232 处，`scholarly` 147 处。
   - 科举生成的人另用一套带前缀的代号：`scholar`、`martial:cavalry`、`child:prodigy`、`frail`、`high-stress`。见 `tm-keju-school-network.js` :196、`tm-keju-wuju.js` :1181、`tm-keju-tongzi.js` :199–354。
   - 认不出的代号怎么显示，各处不一样：
     - **人物档** `traitNames`（`tm-person.js` :261）：只认 `P.traitDefinitions`，认不出的纯英文代号不写。所以特质库有、内置 33 条没有的（多疑、贞洁）也不写。
     - **新界面的名册**（`ui/adapter/select.js` :714）：只认特质库，认不出的不列。
     - **过回合的提示词**：有三处把代号原样塞进去，模型读到的是英文代号——`tm-endturn-ai.js` :4030、:4257 写成「特{brave,calm}」，`tm-endturn-followup.js` :2801 也是。
6. **谁读哪份**（读代码，刀一搜全）：
   - **读 `traitIds`、查内置 33 条的**：
     - 奏疏（`tm-memorials.js` :268）、问对（`tm-wendui.js` :1649）、谋划（`tm-ai-planning.js` :439）；
     - 本地判断（`tm-npc-local-ai.js` :25）、NPC 引擎（`tm-npc-engine.js` :31、:71）；
     - 压力（`tm-mechanics.js` :1236、:1305、:1420）、属性修正 `getEffectiveAttr`（`tm-world.js` :54）；
     - 廷议（`tm-tinyi-v3-persona.js` :568、:636、:891、:1608）；
     - 玩家界面（`tm-game-ui-shell.js` :563、:593，`tm-renwu-ui.js` :775）。
     - 给模型的规矩说「每个角色的traitIds(特质)不是装饰标签，而是行为的直接驱动力」（`tm-endturn-prompt.js` :3425）。
   - **读 `traits`、查特质库的**：
     - 新界面的名册和人物志（`ui/adapter/select.js` :714、`ui/adapter/bio.js` :17）；
     - 人物窗（`tm-renwu-ui.js` :418、:733）；
     - 过回合的人物摘要（`tm-endturn-followup.js` :662）；
     - 谋划的行为倾向（`tm-ai-planning.js` :404，`getTraitBehaviorSummary`）；
     - 编辑器（`editor-crud.js` :119）。
   - **两份都读的**：
     - 人物档 `traitNames` 和性情维度 `disposition`（`tm-person.js` :261、:279）；
     - 御前（`tm-chaoyi-yuqian.js` :136、:241）；
     - `tm-player-core.js` :2364：`traitIds` 有就读它，空了读 `traits`。
   - **结果**：玩家在新界面看到的（`traits` 照特质库）和模型在奏疏、问对里读到的（`traitIds` 照内置 33 条）不是一回事。绍宋有 313 人，在后一类场合没有任何特质。
7. **谁写哪份**：
   - **过回合 `char_updates` 的 `add_traits`、`remove_traits`**（`tm-endturn-apply.js` :652–665，现在在落法 `landCharUpdate` 里）：
     - 只认特质库里有的，只改 `traits`，相冲的也只从 `traits` 里去；
     - 所以加上的特质，只读 `traitIds` 的地方看不到；去掉的特质，`traitIds` 里还在。
   - **只写 `traitIds` 的**：
     - 事件给特质（`tm-event-system.js` :254）；
     - 心伤添特质（`tm-mechanics-memory.js` :1338–1378，查内置 33 条，只留最后五个）；
     - 照性格的字眼补（`tm-world.js` :24）；
     - 民变首领（`tm-revolt-rising.js` :250）。
   - **两份一起写的**：编辑器（`editor-crud.js` :954–961）。
   - **只写 `traits` 的**：编辑器的 AI 生成（`editor-ai-gen.js` :1084）、史实人物档、科举生成的人。

### B. 认人

1. **过回合的回写模糊认人**（跑过）：
   - `_fuzzyFindChar`（`tm-utils.js` :1649）按这个顺序找：
     1. 先比全名，同名的取第一位，不报；
     2. 再去掉标点比；
     3. 再取**前两个字**，只有一位以这两字开头的，就认他；
     4. 再查别名。
   - 实测：
     - `'孙承泽'` 认成孙承宗；
     - `'袁崇焕之子'` 认成袁崇焕；
     - 有两位王在晋时，取第一位。
   - 用它的地方：
     - `char_updates`（`tm-endturn-apply.js` :604）。裁判的写口不走这条，走 :597–598 照编号认（`_tmRefereeChar`，:585–590）；
     - NPC 行动的人名、对方（:1186–1194，认得出的把名字改成认出的那位）；
     - 文事的作者（`cultural_works`，:4015）。
   - 别的段用 `findCharByName` 按名字认：爵位（落法 `_tmLandTitleChange` :714，袭爵的出处 :776）、功名（落法 `_tmLandGongmingGrant` :807）、目标（落法 `_tmLandGoalUpdate` :880）。功过（落法 `_tmLandMeritChange` :844）先照编号认，没编号的照名字。这几样裁判写口那条路都照编号认。
2. **忠诚那本记记忆，照名字认人**（跑过）：
   - `adjustCharacterLoyalty`（`tm-utils.js` :1160）落账后记一条记忆：`_recordLoyaltyMemory`（:1058）调 `NpcMemorySystem.remember(ch.name, …)`（:1068），不传 `characterId`。
   - 记忆那本是收编号的（`meta.characterId`，`tm-mechanics-memory.js` :395），没收到编号就照名字找人。
   - 实测：写〔c-wz1〕的忠诚，记忆记到了同名的〔c-wz2〕头上。
   - 同一处的本回合变动 `recordChange`（:1100）、`_manualRecordCharChange`（:1042）也照名字记。
   - 记忆那句出了错直接吞掉（:1075 `catch (_e) {}`）。
3. **过回合回写的记忆照名字记**：`char_updates` 落了以后记一条记忆（`tm-endturn-apply.js` :1915），照 `cu.name` 找人，同名的同上。

### C. 只认玩家那一方的、写死称谓的

1. **赎俘的钱只从玩家那一方出**（读代码）：
   - `TM.CaptiveCourt.release` 里付赎金的 `_payRansom`（`tm-captive-court.js` :136），一律从国库（`trySpendFromGuoku`）或内帑出，不看被俘的人是哪一方的。
   - 执者是玩家那一方、认不出、已亡时（:157–158），钱扣了，却不进谁的库。
   - 大事记写死「朝廷……赎还」「官军……救回」（:237、:240）：别方的人被救回也写「官军」。
   - 不写去处的，一律送回玩家那一方的朝廷所在（`_courtSeat` :210），别方的人也送到这边的京城。
   - 别方被俘的人，战果那条路记的是 `capturedBy`（见军的旧账 B4）；俘还这本只认 `_captured`（:285），所以别方的人俘还不了。被俘两套字段归军的旧账刀八，你这边只把俘还这本对齐。
   - 裁判写口「俘还」（12-14 人物八）那条路先拦了：赎还只落玩家那一方被俘的人（别方出钱赎人，等各方的账），执者要认得出、没亡、不是玩家那一方；别方的人要写去处。过回合那条路照旧，刀五照这里定的改。
2. **记忆的对方一律写「天子」**：
   - `char_updates` 那条记忆（`tm-endturn-apply.js` :1921）和 NPC 来信（:1612）都写死「天子」。
   - 皇太极的心性变了，记忆里的对方也是「天子」。
3. **后宫只认玩家那一方的**：`harem_events`（`tm-endturn-apply.js` :3791）只改 `GM.harem`。别方的后宫、子嗣怎么记，刀一出方案。排在后头的裁判写口「后宫」会用到。
4. **玩家所扮的人，有几样不落**：
   - 功名、功过过回合不改他（落法 `_tmLandGongmingGrant` :806、`_tmLandMeritChange` :843、:846，在 `tm-endturn-apply.js`，12-14 人物六从回写里原样抽出，过回合的回写逐条调）。功名那段还在大事记里写「AI 试图改君上功名出身，已过滤」。
   - 裁判写口那条路照落：出身是别人授的、功过是别人评的，不是他自己定的（同爵位的规矩）。两条路不一样。旧规矩的注释写「君上功名不受 AI 改」，是照玩家扮君主写的；玩家扮臣子、扮别方的人以后，他的出身、功过也是别人授、别人评的。过回合那条要不要也照落，列进盘点，由仓主定。
   - 回写删去他的忠诚增减和正统增减（:612–622）。注释只说「玩家不会对自己忠诚」，没说正统为什么不落；别方的君主正统照落。
   - 爵位那段（落法 `_tmLandTitleChange`）过回合照旧动他的忠诚（跑过：朱由检受封，忠诚 90 → 95；夺爵 −15、晋爵 +3 同样），跟 `char_updates` 那段不一致。裁判写口那条路不动（同心性的规矩）。
   - 各方一样对待的话，正统该不该照落，列进盘点，由仓主定。
   - 目标（落法 `_tmLandGoalUpdate`，`tm-endturn-apply.js` :876 起，12-14 人物七从回写里原样抽出，过回合的回写逐条调）过回合不拦他（跑过：给朱由检立「中兴大明」，落了，那一句也换成它）。给模型的目标那段把他除外了（`tm-endturn-prompt.js` :3509），模型照名字写了照落。裁判写口那条路不落：目标是他自己定的（同立场、所在的规矩）。
5. **改投不拦玩家所扮的人，也不拦一方之主**（跑过：vm 装落账器，照过回合回写的样子交一行 `allegiance_changes`，缘由写「兵败被围，力竭归降」，过了来源闸）：
   - 那段在 `modules/ai-change-applier/core.js` :1066，落在 `applyAllegianceChange`（:945）。
   - 玩家所扮的人照改：朱由检改投后金，落了，所属成了后金，明的首领还记着朱由检。`char_updates` 那段护着玩家所扮的人，立场、所在、忠诚都删掉不落（`tm-endturn-apply.js` :610–622），这段漏了。
   - 一方之主照改：皇太极改投明，落了，后金的首领还是皇太极。
   - 改投后官位、军、被俘都不跟着动（裁判写口的测试跑过）：旧主那边的官位还挂着，掌的军还归旧主，被俘的还记着被俘。官位归各方的官（G 节），军和被俘归军的旧账。
   - 裁判写口这两种都不落，回执叫写继承、称臣或灭亡。回写这段照它办：都不落，进落空清单（`applied.failed`）写明缘由。
6. **认玩家所扮的人有好几种认法，换扮以后各认各的**（12-14 合 main 后查出；跑过的标明）：
   - 附身那本（`tm-player-possess.js`，换扮用的）以 `GM.playerCharacterId` 为唯一真源，换扮时改 `isPlayer` 和 `GM.playerInfo`；运行态本人照 `TM.Player.getCharacter(GM)`（`tm-indices.js` :1577）认。
   - 过回合回写照**剧本那份** `P.playerInfo.characterName` 认（名字对上，或标了 `isPlayer`）：`char_updates`（`tm-endturn-apply.js` :595、:611）、功名 :805、功过 :837、爵位 `_tmIsPlayerChar` :707。写口 person 的 `played`（`tm-referee-write-person.js` :152）照回写的认法。
   - 放还那本只认 `isPlayer`（`tm-captive-court.js` :42 找君上，:242 监国撤、一朝二主）。裁判的目标闸照运行态本人（`isRefereeGoalPlayer`，`tm-endturn-apply.js` :931，main 的 #120 加的）。
   - **换扮以后剧本那份不跟着换**（跑过：vm 装附身那本和落账器，朱由检换扮成袁崇焕，运行态、`GM.playerInfo`、`isPlayer` 都换成袁崇焕，`P.playerInfo.characterName` 还是朱由检）：过回合给朱由检的忠诚 −10、立场改「主和」都删掉不落，已交给 AI 的朱由检照旧当玩家护着。
   - 照名字认还会把同名的别人当成玩家（12-14 写口的俘还回执就因此说错过「一朝二主」，已改照 `isPlayer`）。
   - 玩家以后要能随意切换到任何角色、势力（同志 12-07，规划稿「各方一样对待」），认法得只有一种、换扮时只改一处。刀一盘点各处，定一个认法（建议照运行态本人），其余改调它；剧本那份只给开局用。
7. **悬朝那一套全局只有一份，只认玩家所扮的君上**（读代码）：监国 `GM._regent`、新君 `GM._rivalEmperor` 全局各一份（`tm-captive-court.js` :322–360），立监国、立新君、夺门都只看玩家所扮的人被俘没有（`_player`，:39）。别方之主被俘（后金的汗、宋的二帝在金那边以外的别方）没有监国、新君这一套。各方一样对待，刀一出方案（照势力各记一份），由仓主定。

### D. 一件事几种记法

1. **行路三条路，日子各算各的**（读代码）：
   - **`char_updates.travelTo`**（`modules/ai-change-applier/core.js` :1389）：
     - 日子照 `_routeTravelDays` 算；算不出，用模型报的 `estimatedDays`；再没有，照 `_estimateTravelDays`（:1409、:2240、:2259）。
     - 记军报、大事记、起居注。
   - **`char_updates.updates.location`**（core.js :1374）和**过回合的 `new_location`**（`tm-endturn-apply.js` :671）：
     - 都调 `_tmMoveCharToward`（`tm-hongyan-office.js` :384），它照 `_tmPlanCharMove`（:365，只算不写）算的办。
     - 日子照**送信的日程**算：`calcLetterDays(…, 'normal')`（:374）。
     - 地名查不到路程的，**当场到**（:375–376 判，:406–409 落）。
   - **`new_location` 那段到没到都照记已到**：调完 `_tmMoveCharToward` 不看人到没到，照样记「所在：旧 → 新」（`recordChange`，:676）和大事记「从某地赴某地」（:677）。人还在路上，账上已经到了。
   - 另有两处也会让人启程，刀一搜全：
     - NPC 行动（`tm-endturn-apply.js` :1348、:1468）；
     - 任官赴任（core.js :445、:1461）。
   - **放还那本也挪人，不走路**（`tm-captive-court.js` :234，`ch.location = to`）：被俘的人回来，直接记在去处，不算日子。裁判写口「俘还」照它落，回执写明「即刻到某地（放还那本不走路）」。刀四归一时，回来的路上要不要走、算不算日子，刀一定。
   - `updates.location` 那条（core.js :1374）不护玩家所扮的人：过回合的 `new_location` 对他是删掉不落的（`tm-endturn-apply.js` :616），这条照挪。
2. **物品两个记法**（`tm-endturn-apply.js` :1031 起，`_tmLandItemChange`；过回合的回写在 :2226 逐条调它）：
   - `acquired`（玩家已得）和 `owner`（持有者，随手写的字：人名、官署、「为金所掠」）各改各的，可以写成「玩家已得、持有者是皇太极」。
   - 物品照名字找。
   - 开局一概记成未得（`tm-patches-start.js` :1707 给每件设 `acquired=false`），持有者是玩家所扮的人的也一样：天启朱由检手上的四宝一盔、晚唐李瀍的皇帝行玺，开局都是「未获」（物品栏 `tm-sidebar-ui.js` :601–602）。
   - 给模型的世界那段（`tm-world.js` :993–1009，主推演经 `buildAIContext(true)` 读，`tm-endturn-prompt.js` :378）只列已得的，未得的不多于 6 件才列。三部官方剧本各 26～33 件、开局全记未得，这段整段不出：模型开局看不到一件物品（跑过：天启 33 件全未得，这段不出；有一件已得，只出【已获物品】那一件）。
   - 裁判写口 `item` 那条路（:1056 起，`_tmLandItemByReferee`）只写持有者，已得跟着持有者走：落到玩家所扮的人手里是已得，别的都不是。刀六归一照这个意思并成一样（已得照持有者算、不另记，刀一定）；并了以后换扮（C6）谁算已得跟着换，不用另改。给模型的那段要不要留、怎么列，刀一一并定（减法候选：裁判照「物品」一类的现值看）。
   - 持有者只记名字，名册里同名的人分不清（写口那条路先拦了）；三部官方剧本里持有者是名册上的人的：天启 33 件里 8 件（另 6 件没记持有者），晚唐 26 件全是，绍宋 33 件里 1 件，其余记的是官署、处所、去向。
3. **有孕两种记法**（读代码）：
   - 过回合的 `harem_events` 记 `{mother, startTurn, detail}`（`tm-endturn-apply.js` :3796），生产时照 `mother` 从名单里去（:3801）。
   - `HaremSettlement.registerPregnancy` 记 `{motherName, progress, startTurn}`（`tm-mechanics-world.js` :811–817）。调它的有 `tm-endturn-apply.js` :1904、`tm-endturn-prep.js` :702。
   - 推进有孕（`tm-mechanics-world.js` :773–791）照 `motherName` 找人：前一种记法的到了日子找不到人，不出生产，也永远不从名单里去。
   - 读的地方各认一种，认错了就写成 `undefined`：
     - 读 `mother` 的：宫闱界面（`ui/adapter/gongwei.js` :55、:92）、给模型的「有孕:」（`tm-endturn-prompt.js` :2992）。后一种记法的在这里写成 `undefined`。
     - 读 `motherName` 的：人物窗（`tm-renwu-ui.js` :991）、给模型的「某某有孕中」（`tm-world.js` :1235）、`tm-endturn-prep.js` :700。前一种记法的在这里写成 `undefined`。
     - 两样都认的只有 `phase8-formal-modules.js` :1037。

4. **下狱、流放，一样写、好几样读**（读代码，数的是游戏代码里的写处、提到处）：
   - 下狱真正置成「是」的只有 `_imprisoned` 一样（`modules/ai-change-applier/core.js` :571、`tm-revolt-band.js` :227、`tm-conspiracy.js` :195 等）。
   - 读处却查一串：`_imprisoned || imprisoned || _inPrison || _jailed || _inJail || health === 'imprisoned'`（`tm-chaoyi.js` :75、`tm-chaoyi-tinyi.js` :70），各处查的还不一样多（`tm-ai-npc-memorials.js` :184 不查 `_jailed`、`_inJail`）。
   - 其中 `imprisoned`、`_inPrison` 只在赦免、迁档时置成「否」（`tm-endturn-edict.js` :872、:909，`tm-migration.js` :252），没有地方置成「是」；`_jailed`、`_inJail` 一处都没写过。
   - 流放同样：置成「是」的只有 `_exiled`（core.js :577、`tm-keju-scandal.js` :521）；`exiled`、`_banished` 只在赦免时置成「否」（`tm-endturn-edict.js` :873），读处照查。

5. **爵位几条路，各记各的**（12-14 裁判写口「爵位」那刀查出；跑过的标明）：
   - **落法 `_tmLandTitleChange`**（`tm-endturn-apply.js` :711，回写那段 12-14 原样抽出；过回合的回写逐条调，裁判写口经落账器调）：记在 `ch.titles`，一条 `{name, level, hereditary, grantedTurn, grantedBy, privileges, _suppressed}`，没有 `type`。
   - **封建那本 `grantTitle`、`inheritTitle`**（`tm-feudal.js` :391、:459）：多记 `type`、`titleClass`、`canHoldFief`；`inheritTitle` 照 `type` 找爵。
   - **人死那段**（`tm-ai-apply-deaths.js` :196 起）：世袭的自动袭给继承人——原生开局照爵上的 `heirId` 或人身上的 `designatedHeirId`；旧档照 `father`，再不然同 `family` 的第一位（叔伯兄弟也算）。记「某某(继承)」。没继承人的、不世袭的只写一句大事记（「因无继承人而废除」「由朝廷收回」），爵还记在死人身上。
   - **继承裁决**（`tm-economy.js` :642–647，人死时身上有官职才走，要调一次模型）：照模型推的继承人再袭一遍世袭的爵，调 `inheritTitle(死者, 继承人, title.type)`。落法记的爵没有 `type`，传进去的是 `undefined`，`inheritTitle` 照 `t.type === undefined` 取了第一个没有 `type` 的爵（跑过：乙身上先记太子太保（不世袭）、后记成国公（世袭），丙袭到的是太子太保，记成「乙（继承）」）。跟人死那段一前一后，一个爵可能袭两回、袭给两个人（读代码）。
   - **一致性补录**（`tm-endturn-apply-stages.js` :942–943，`court_ceremony_events`）：晋爵写成 `ch.title = newTitle`——那是官衔（裁判、界面都当官衔读），官职的显示给盖掉了；夺爵只置 `ch.titleStripped = true`，`_titleHistory` 也记一条，这两样游戏里没有地方读。
   - **不世袭的能不能袭，三处三个说法**：落法集权不到 0.5 才袭（:780，记 0 的照 0.5，见 E3）；`inheritTitle` 集权高于 0.6 不袭，没有 `eraState` 的照袭（`tm-feudal.js` :483–491）；人死那段只袭世袭的。
   - **决策的称帝、称王**（`tm-feudal-warfare.js` :1347）照英文键 `emperor`、`king` 封：剧本有爵表的（天启、绍宋），爵表里没有这两个键，封出来的爵名就是英文「emperor」（跑过）。
   - **剧本的爵表各写各的**：天启照 `level`，绍宋照 `rank`；读爵表那段（`getTitleLevels`，`tm-feudal.js` :214）只认 `level`，绍宋 11 等读出来全是 0（跑过）；晚唐没有爵表。`level` 除了过回合晋爵那段的等第过滤（E2），游戏里没有地方照它算。
   - 刀一定：留一条路（落法），别的改调它或删；`type` 留不留；不世袭的袭法定一个；人死那段和继承裁决谁袭；补录那条改走落法、别写官衔；爵表的等第留不留、绍宋怎么对。

6. **功名几阶两套算法**（跑过）：
   - 人物经济那本 `updateVirtueStage`（`tm-char-economy-engine.js` :918，阈值表 :909）照没放大的阈值（有闻 50、清誉 150、儒望 300、朝宗 500、师表 800）算阶，记在 `resources.virtueStage`。
   - 升迁那本 `stageForMerit`（`tm-promotion.js` :161，阈值表 :52）照放大 15 倍的阈值（有闻 750、清誉 2250、儒望 4500、朝宗 7500、师表 12000）。
   - 同是功名 1000：前一个记成 6 阶「师表」，后一个算 2 阶「有闻」。读 `virtueStage` 的有人物窗、给模型的提示词等（史实人物档那十几个文件写的是初值），刀一搜全。
   - 裁判的现值照升迁那本算。刀一定留哪一套，另一套删。

7. **目标两处记，类各写各的**（12-14 裁判写口「目标」那刀查出；跑过的标明，人数照三部剧本的 JSON 数）：
   - 一个人的目标记在 `personalGoals`：至多三个，各有 `id`、`type`、`longTerm`（长志）、`shortTerm`（近步）、`progress`（进展 0～100）、`priority`（要紧 1～10），模型写的还有 `context`。
   - 另有一句 `personalGoal`。落法每落一笔，把第一个的长志抄进这一句（`tm-endturn-apply.js` :925），抄的不是最要紧的那个；给模型看的「驱动目标」取的是最要紧的（`tm-endturn-prompt.js` :1147–1153）。游戏代码有 33 个文件提到这一句，谁读、读来做什么，刀一搜全。
   - 只记这一句、没有 `personalGoals` 的：绍宋 513 人里有 492 人，天启 22 人。
   - 这一句跟第一个说的不是一回事的：绍宋赵构记了四个目标（多过三个），这一句是四样的总括。过回合落一笔就被第一个的长志盖掉（跑过：改赵构第二个目标的近步，这一句成了「保全宗社」；四个照旧是四个）。
   - **类**：
     - 旧提示词（`tm-endturn-ai.js` :2205）只列六类：`power/wealth/revenge/protect/knowledge/faith`。
     - 剧本里还有 `custom`（天启 138 条里 97 条，晚唐 79 条全是）、`war`、`rescue`（绍宋）。
     - 照类起作用的只有两处，都只认复仇、权位：给模型的「阴谋潜在发起者」（`tm-endturn-prompt.js` :3702–3708，复仇进展到 40；权位到 60 且野心过 75）；NPC 事件的建议（`tm-endturn-helpers.js` :1738–1742，复仇到 50，权位到 80）。别的类只是显示。
     - 裁判写口收七类（六类加「其他」，即 `custom`），`war`、`rescue` 照原样显示。
   - **`context`**（旧提示词写「当前行动方向(1句)」）跟 `shortTerm` 说的是一件事。三部剧本没有一个目标记它，只有模型写的才有；读它的只有给模型的两处（`tm-endturn-prompt.js` :1153、:3526）。裁判写口不收它。减法候选。
   - **死读**：NPC 谋划的指纹（`tm-npc-decision-ai-driven.js` :155–160）和要不要重新谋划（:344）读 `planningDue`、`version`、`personalGoalRevision`、`personalGoalRequiresPlanning`。游戏代码没有一处写这几样，剧本里也没有。
   - **给模型的目标那段**（`tm-endturn-prompt.js` :3508–3551）：
     - 叫模型「重要人物每回合必须更新」「一般人物每2-3回合更新一次」「无目标者优先生成」，目标达成了 complete、再 add 新的。每回合都催着写一批 `goal_updates`。
     - 「尚无目标」的名单照 `personalGoals` 空不空列，只记那一句的也算没目标：绍宋开局约五百人进这张名单，约一万字。代码整张全列（:3547），末尾却照截了前 20 写「…及另外 N 人」（:3548）。（读代码；人数照剧本 JSON 数。）
     - 叫给这些人 `add`：落下去，那一句就换成了新立的，原来那句没了。
     - 这段是减法候选：目标往后归演员（他自己的心志，见规划稿第五章），过渡期由裁判照写口落。催写、整张名单这两样，刀一定删还是减。
   - 刀一定：
     - 一句和几个留哪样，或者那一句只由几个派生、不再单写；
     - 类收几种，`custom` 怎么办，只认复仇、权位的两处怎么改；
     - `context` 删不删；
     - 死读删掉；
     - 给模型的那段怎么减。

### E. 落账的小毛病

1. **给模型看的能力，记 0 的写成 50**：
   - 人物档的 `abilities`（`tm-person.js` :61–62）写的是 `ch.x || 50`。天启有武勇记 0 的四人，绍宋有智力记 0 的。
   - 这一行还漏了「管理」（`management`），八项只写了七项。
   - 落账那头的同类毛病 12-13 已经修了。
2. **晋爵把等级低于新爵的头衔一概去掉**（`tm-endturn-apply.js` :760，落法 `_tmLandTitleChange` 里过回合那条路）：
   - 注释说去「同类型的」，代码不分类型。
   - `titleLevel` 没写的照 3 算；册封没写的照 5（:722）。
   - 没写 `hereditary` 的记成不世袭（跑过：安平伯（世袭）晋安平侯，没写世袭，记成不世袭；身上的太子太保（等第 5）也一并去掉了）。
   - 裁判写口那条路只去写明的那个旧爵（`fromTitle`），世袭不写的照原来那个爵，不受这条影响。
3. **袭爵看集权，记 0 的照 0.5 算**（:780）：
   - 写法是 `(GM.eraState.centralControl || 0.5) < 0.5`。集权真到了 0，不世袭的爵反倒袭不了。
   - 袭爵也不查出处那人死没死，也不从他身上去掉这个爵（跑过：甲在世，丙袭了他的安平伯，甲身上还有）。
   - 同一个爵几个人可以各袭一份，袭的人已有的也再记一份（跑过：已殁的乙的成国公，丙袭两回、甲又袭一回，记了三份）。裁判写口那条路拦了（出处要已殁、一爵一人袭、已有的没有改动），过回合那条路没拦。
4. **功名、功过出了错，过回合那条路一声不响**：两段 12-14 抽成落法（`tm-endturn-apply.js` :801、:833），出了错、没落成都回一句话（:824、:865 等），裁判写口照它回落空；过回合的回写（:4314、:4323）不看回的，照旧一声不响，也不进落空清单。
5. **改投的忠诚直接写，不走忠诚那本**（`modules/ai-change-applier/core.js` :976）：
   - 按改投的样子直接写成 62、30 或 42。
   - 不记本回合变动，不记忠诚账，不记记忆。

6. **出身、功过的小毛病**（12-14 裁判写口「功名」那刀查出；照第二节的装法跑过，标明的读代码）：
   - **授出身整份换掉**（出身那本 `grantPreset` → `grant`，`tm-gongming.js` :347、:313）：
     - 降等：进士（庶吉士）授荫叙，成了荫生，阶 96 → 55，仕途天花板 1 → 7；
     - 荣衔丢：举人（解元）特赐进士，解元没了。
     - 裁判写口那条路只升不降（照阶梯的高低比）、留着原有的荣衔。
   - **等第、荣衔不查**：
     - `tier` 写别的路的照收：纳赀写进士，混出「例监那条路的进士」，阶 90、天花板 1、异途、浊流；
     - 阶梯里没有的等第（军功写状元）记成阶 0、天花板 14；
     - 出身那本不认得的荣衔（大学士）照记进 `honors`，什么也不加。
     - 裁判写口照阶梯认等第，荣衔只收庶吉士、翰林、科道。
   - **功名已是 0 的记过记虚账**：功名一分没动，近账 `_meritLog`、`GM._meritLedger` 照记「−60」。裁判写口不落，回执写没有改动。
     - 12-14 main 的 #120 修了大半（`adjustVirtueMerit`，`tm-char-economy-engine.js` :1916）：照实扣，扣不动的不记账，过回合那条路回「功名没有减少」（照旧一声不响，见 4）。
     - 只留一种：过回合的回写带 `legacyFirstFailure`（:4323），原先没有功名字段、推定为 0 的人头一回记过，照失职表记一笔（功名还是 0，近账记「−300」；#120 的测试「首次缺功名只在旧过回合保留原近账」钉着）。这一笔是金样那条路的旧例；要不要去掉、去掉后金样怎么重录，刀一定。
   - **升迁那本没装上时，记过掉进记功那支**（落法 :849，`mc.kind === 'failure' && window.TMPromotion` 不成立就往下走记功）：丧师记成立功 8。裁判写口那条路回「升迁那本没装上」。
   - **立功的出处登记只进不出**（`ch._achievementEvidence`，`tm-char-economy-engine.js` :1899–1910）：一回合记一功，五十回合五十一条，跟着存档走；查重用不着留这么久。
   - **死代码**（读代码）：出身那本的 `migrateAll`、`applyGongmingBias`（`tm-gongming.js` :361、:289）没有地方调，照出身给名望的偏置从没生效。
7. **出身照明清写，推定的一律走科举**（夹具世界跑过）：
   - 出身那本照官职推定出身（`inferFromOffice`，`tm-gongming.js` :160）：武职走军功；有官职的文职一律走科举，照品级分进士、举人、生员。皇帝、大汗、后金的牛录额真都推定成「科举·生员」。
   - 阶梯、荣衔只有明清那一套（举人、贡生、监生、例监、科道、庶吉士）。剧本可以整表换（`gongmingLadder`），三部官方剧本都没写，晚唐也照这一套。
   - 跨朝代通用是硬规矩（`CLAUDE.md`「内容与文案」）。一方之主、外族有没有出身，别的朝代的阶梯怎么写，刀一出方案，由仓主定。
8. **目标落账的小毛病**（落法 `_tmLandGoalUpdate`，`tm-endturn-apply.js` :876 起，过回合那条路）：
   - **编号照钟和掷骰起**（:887，`Date.now()` 加 `Math.random`）：重放出不了同一个编号。金样冻住了钟和掷骰，一回合两条没写编号的就撞成同号（韩旷两个 `goal_1700000000000_424`，金样）。
   - **多过三个照要紧截掉，不说一声**（:905）：
     - 新立的也照截（韩旷新立的「荐举门生」要紧 2，立了就没了，金样）；
     - 截的时候照要紧重排，第一个换了，那一句跟着换；
     - 改（update）不截：赵构四个照旧四个。
   - **只记一句的，改、成一笔，那句就抹了**（:882、:925）：
     - `personalGoals` 是空的，改、成都认不出（回「认不出是哪一个目标」，回写不看），末了照空的第一个把那一句写成空（周延儒「入阁辅政」→ 空，金样）；
     - 立的，把那句换成新立的。
   - **换（replace）照缺省重建**（:886–900）：没写的类成 `power`，要紧成 5，进展成 0，近步成空（跑过：亓诗教护党那条要紧 8、进展 40，换了以后成了权位、要紧 5、进展 0）。换的编号认不出的、没写编号的，照添一个（温体仁 goal_7、韩旷，金样）。
   - **改（update）不收要紧**（:916–921）：
     - 旧提示词让写 `priority`，改那支没这一项（跑过：要紧 8 写成 2，照旧是 8）；
     - 改可以写 `longTerm`，把长志整句换掉，编号不变，成了另一个目标；
     - 没写编号的，改第一个（温体仁，金样）。
   - **成（complete）照编号认，同号的去第一个**（:908）：天启魏忠贤两个目标都编 `goal_1`（剧本数据），成 `goal_1` 去掉的是排在前头的那个（跑过）。
   - **没有「弃」**：放弃了的只能写成（记成「达成」，还记一条「喜」的记忆，:911），或者写改。
   - 照名字认人（见 B1）；不拦玩家所扮的人（见 C4）。
   - 裁判写口那条路（`_tmLandGoalByReferee` :947 起）不受这几条影响：
     - 照编号认人，拦玩家所扮的人；
     - 只记一句的，先把那句记成〔goal_0〕再落，不抹；
     - 立的编号由写口定（`goal_回合_回执号`）；已有三个的不立，也不截；
     - 改、成、弃照编号和长志原话一起认，认不出、认出不止一个的都不落；
     - 成、弃只记大事记，不记记忆（人物各自的记忆裁判不写，规划稿 3.19）。
     - 过回合那条路照不照它改，刀一定。
9. **俘还落账的小毛病**（放还那本 `tm-captive-court.js`；12-14 人物八查出，标明的读代码）：
   - **记忆写「逃归归来」**（:261，`HOWS[how] + '归来'`）：逃归的多了一个「归」字（金样跑过：「陷于敌，逃归归来」）。裁判写口那条路不记记忆。
   - **没有朝廷所在时不挪人，在场状态却改成在**（:221、:232–234）：`_capital` 空、京城已陷又找不到新君和监国在哪时，去处是空的，所在照旧记「辽东·沈阳（被俘）」，在场状态改成 `present`（金样跑过：孙传庭逃归）。
   - **官衔里的「（北狩）」回来了还在**（读代码）：绍宋赵桓的官衔记「皇帝（北狩）」、赵佶「太上皇（北狩）」（剧本数据把被俘写进了官衔），放还那本不动官衔。

### F. 「人物统一底子」开关：两套拼法并存

- 开关是 `P.conf.personUnifiedEnabled`（`tm-person.js` :247–249），缺省关，在设置「新推演施工（实验）」那一栏里开。
- 17 个文件里有 31 处照它分两路：
  - 关着，各场合照旧各拼各的，各读各的特质、各写各的能力；
  - 开着，都从 `tm-person.js` 取。
- `docs/guanben-roleplay-20260930/tuiyan.md` :1184 说，关着那一路有金标准哈希守着，逐字不变。
- 开关留两套，是第七节硬规矩 2 不许的。二选一会改模型看到的东西，两条路任选其一都要仓主定：
  - 留统一底子那一路，删开关和旧拼法；
  - 或者反过来。
- 特质归一要动的读处，大半在这 31 处里，先做哪件由刀一定。

### G. 跟别处相干的（只列进刀一的盘点，不归你修）

- **被俘两套字段、主帅战死不办身后事**：归军的旧账（`docs/jun-jiuzhang-20261213/prompt.md` B4，刀八）。俘还这本（C1）照那边定下的字段对齐。
- **钱**：赎金从哪一方的账出，归「各方的账」（`docs/gefang-zhangben-20261207/prompt.md`）。
  - 现有按势力的账口：`FiscalEngine.getFactionAccountRef`、`FiscalEngine.trySpendFromAccount`（`tm-fiscal-engine.js`）。
  - 账口对 NPC 那一方走不通的，停下记进盘点，注明「归各方的账」，不在人物这边另造一本账。
- **官职、任免、履历**（`careerEvent`）：归「各方的官」（`docs/gefang-guan-20261207/`），不动。
  - 改投后旧主那边的官位不卸（C5）也归那边：那边刀四定了死、下狱、改投、流放、致仕都经 `TM.FactionOffices.leaveAll` 清这人在各方树上的位，你这边不另写。
- **人死**：`applyCharacterDeaths` 是正路，不动。
- **记忆那本**（`NpcMemorySystem`）：本身不重构，只改调它的地方，让它们传编号。
- **党派**（`new_party`）：归党派与阶层，不动。

## 四、一期做完是这个样子

1. **特质**：
   - 一个人只记一份；
   - 定义只有一套认法：一个查定义的口，给一个代号，回名字、类别、相冲、性情、压力、属性修正；
   - 剧本自带的定义装得进来；
   - 开局、读档不再删人的特质；
   - 认不出的代号，照仓主定的办；
   - 所有读处读这一份、查这一个口；退掉的那份读档时迁一次（幂等），之后不再写。
2. **认人**：
   - 落账一律照编号认；没编号的照全名，只认唯一的一位；
   - 「前两个字」的模糊认删掉；
   - 记忆、本回合变动、忠诚账都带编号。
3. **各方一样**：
   - 赎金照被俘那人所属的一方出；
   - 记忆里的对方写真的那位（谁定的、谁办的），不写死「天子」；
   - 后宫、玩家所扮之人的正统，照仓主定的办。
4. **行路一条路**：所有启程都经一个口，日子一种算法，到没到照实记。
5. **有孕、物品、下狱、流放、爵位、目标各一种记法，功名几阶一种算法**：没人写的别名，读处删掉；爵位只一条落法，袭爵一爵一人袭；授出身不降等、不丢荣衔；目标的编号重放得出、不截不抹，给模型的目标那段照仓主定的减。
6. **「人物统一底子」二选一**，照仓主定的办。
7. 第三节 A～F 列的毛病，修掉或照仓主定的办。每条配一支能复现它的测试：改前红、改后绿。

## 五、分刀

一刀一事，每刀一个提交。做完一刀就停下，照第八节汇报，等回复再开下一刀。

### 刀一：盘点与减法方案（只读，不改代码）

把第三节 A～G 每一条，再加你自己在这摊账里搜出来的，做成一张表，写进 `docs/renwu-jiuzhang-20261214/plan.md`。每一样写清这几栏：

| 栏 | 写什么 |
|---|---|
| 是什么 | 字段或机制，在哪（文件:行） |
| 谁写 | 每一处写它的地方（文件:行） |
| 谁读 | 每一处读它的地方（文件:行）。标出哪些读处会进给模型的提示词，哪些会显示给玩家 |
| 模型看到什么 | 贴出给模型的那段原文。不起作用的、自相矛盾的，标出来 |
| 玩家看到什么 | 哪个界面、显示成什么 |
| 提议 | 删 / 并成一份 / 修 / 留，写理由 |
| 改了玩法变不变 | 变的写清变前变后，标「待仓主定」 |
| 存档 | 旧档要不要迁、怎么迁 |
| 裁判那边 | 动不动第六节的接口 |

特质那一块是一期的大头，要多写这几样：

- **留哪个字段名**：`traitIds` 还是 `traits`，写理由。
- **三套定义怎么合成一套**：
  - 特质库 113 条、内置 33 条、剧本自带的，怎么合；
  - 同代号不同名的 17 条、不同代号同义的（`cowardly` / `craven`），怎么对；
  - 查定义的口叫什么、放在哪个文件。
- **认不出的代号怎么办**（A5 那几百种）：
  - 三条路：逐个对到特质库（附一张对照表草稿）；补定义；照中文名留着；
  - 三部剧本、史实人物档、科举，各数一遍。
- **剧本 JSON 改不改**：要改的话怎么改（两份并成一份、补定义），给出方案，仓主定了再改。
- **旧档怎么迁**：要幂等。
- **编辑器怎么改**：它现在两份一起写，挑特质时查的是特质库。
- **跟 F 节的开关谁先谁后**。

另外：

- 标「读代码」的几条（C1、C7、D1、D3，D5 里袭两回那句，D7 里整张名单那句），刀一里写个小测试跑一遍，坐实或推翻，结果写进表里。
- 表后面写分刀：照下面「刀二起」的草稿改。觉得草稿不对，就照你的盘点重排，写明理由。

**写完停下，等仓主定**。这一刀不改任何代码。

### 刀二起（草稿：刀一定了以后照定的做）

- **刀二：特质归一**（A1–A7）。
  - 先做这刀：裁判写口的「特质」等着它，绍宋有 313 人在奏疏、问对里没有特质。
  - 交付一个读口、一个写口（加、去、相冲时怎么办），所有读处改调它们。
  - 开局不再删特质，读档时迁一次。
  - 过回合 `add_traits`、`remove_traits` 改经新的写口落。
- **刀三：认人**（B1–B3）。
  - 删掉 `_fuzzyFindChar` 的模糊认，回写各段照编号认；
  - 忠诚账、记忆、本回合变动都带编号。
- **刀四：行路一条路**（D1）。
- **刀五：各方一样**（C1–C7；C3、C4、C7 照仓主定的办）。钱的去处见 G 节。认玩家所扮的人（C6）先做：各处改调同一个认法，后面几条照它认。
- **刀六：有孕、物品、下狱、流放、爵位、目标各一种记法，功名几阶一种算法**（D2–D7）。爵位那条照刀一定的路归一，袭爵的毛病（E2、E3）一并修；目标那条连给模型的目标那段一起减。
- **刀七：小毛病**（E1–E9；E7 照仓主定的办）。
- **刀八：人物统一底子二选一**（F，照仓主定的办）。

## 六、接口约定（裁判写口要用，改到这些要照这里办）

裁判那边的写口「人物」（`web/tm-referee-write-person.js`，现有心性、立场、行止、改投、封爵、夺爵、晋爵、袭爵、授出身、加衔、记功、记过、立志、进展、遂志、弃志、俘还十七种）经下面这些落账、读现值。特质随后接上；物品另是写口「物品」（`web/tm-referee-write-item.js`，易手），也经下面这些落账、读现值。

改实现可以；**名字、参数、返回的样子、语义要照旧**。真要改，先在汇报里写清改成什么、为什么，等仓主定，裁判那边跟着改。

```
// 人物的落法：过回合的回写逐条调它；裁判的写口经落账器的批开关 _landCharUpdates 调它
TM.Endturn.AI.apply.landCharUpdate(cu, how)
//   cu：char_updates 的一行。认的键：name、characterId、loyalty_delta、ambition_delta、stress_delta、八项能力各自的 *_delta、
//       legitimacy_delta、new_stance、new_party、new_location、add_traits、remove_traits、action_type、reason
//   how.referee：裁判写口那条路——照 characterId 认人（没编号的照全名，只认唯一的一位），立场不过来源闸
//   how.batch：来源闸读的那一批
//   认出了人回 true；缺名、认不出人回一句话（字符串）
// 批开关 _landCharUpdates 登记在 web/modules/ai-change-applier/reconcile.js 的 FLAGGED 表里

adjustCharacterLoyalty(chOrName, delta, reason, opts)   // 忠诚那本：每笔上限照推演模式，记账、记记忆（刀三让它照编号记）
_tmPlanCharMove(ch, toLoc, opts)                        // 裁判「行止」先看用：只算不写，回 {how, to, from, target, days, landing, why}
//   how：'onway' 已在赴 to 途中 | 'traveling' 要上路（days 约几日）| 'arrived' 直接到（landing 是落脚处）| '' 缺人或缺去处
//   why（直接到的为什么不走路）：instant 玩家定了即刻抵达、same 同一块地、post 赴任途中、nowhere 原无所在、unmapped 舆图算不出、nomap 没有舆图
_tmMoveCharToward(ch, toLoc, reason, opts)              // 照 _tmPlanCharMove 算的落：回 'traveling' | 'arrived' | ''。landCharUpdate 的 new_location 经它落
//   两个是一套算法：先算的就是真走的（行路那支 smoke-character-region-travel 第八节盯着）。刀四归一后照新口，名字、返回写进汇报
TM.CaptiveCourt.release(G, decl, opts)                  // 放还那本：decl 是 {name, how, by, ransom, from, to, narrative}，回 {ok, why}
//   opts（12-14 人物八加的）：ch 是认好的那个人（照编号认的，不再照名字找；已殁的不放）；memory 为 false 不记那条记忆。不给 opts 的照旧
//   赎金从玩家那一方的国库（from 是 guoku）或内帑（neitang）出、入执者的库；不写 to 的送回朝廷所在（_courtSeat）
// 改投：经落账器 applyAITurnChanges 的 allegiance_changes 那段（core.js :1066，落在 applyAllegianceChange :945）。裁判「改投」用
//   行：{character（编号或全名）, newFaction（势力编号或全名）, reason, type}
//   type 定对新主的忠诚：return、rescue、reinstate 62；surrender、capture、coerced 30；其余（裁判写 defect）42。
//       刀七让改投的忠诚走忠诚那本（E5）时，这几种落成多少照旧；要改，在汇报里写清
//   批开关 _refereeAllegiance：裁判写口那条路，不过来源闸（validators.js 的 _gateAllegianceSource）；过回合的回写照旧过
//   刀五让这段不落玩家所扮的人、一方之主（C5）时，裁判写口本来就先拦了，两边的说法对齐即可

// 爵位的落法：过回合的回写逐条调它；裁判的写口经落账器的批开关 _landTitleChanges 调它（FLAGGED 表同上）
TM.Endturn.AI.apply.landTitleChange(tc, how)
//   tc：title_changes 的一行。action：grant 封、revoke 夺、promote 晋、inherit 袭；character（全名）、titleName、reason；
//       裁判写口还带 characterId；封、晋带 hereditary（true/false）、grantedBy（哪一方封的，写势力名）；晋带 fromTitle（去掉的那个旧爵）；
//       袭带 from、fromId（出处那人）；外方封的、夺的带 foreign: true
//   how.referee：裁判写口那条路——照 characterId 认人（出处照 fromId），没编号的照全名、只认唯一的一位；晋爵只去 fromTitle 那一个；
//       玩家所扮的人、foreign 的忠诚不动（压力照动）
//   落了回 true；没落回一句话（缺爵名、已有此爵、没有这个爵、没有原来那个爵、认不出出处那人、出处那人没有这个爵、
//       这个爵不世袭……）。落账器把它记进 applied.failed，写口照它回「爵位没落下」
//   忠诚：封 +5、夺 −15（压力 +10）、晋 +3，经忠诚那本；袭不动。刀五、刀六改到这几样时照旧，要改在汇报里写清

// 功名的落法（人物六）：过回合的回写逐条调它们；裁判的写口经落账器的批开关 _landGongmingGrants、_landMeritChanges 调（FLAGGED 表同上）
TM.Endturn.AI.apply.landGongmingGrant(gg, how)
//   gg：gongming_grants 的一行。action 是 honor 的加衔（带 honor）；是 menyin、nazi、junggong、lijin、enci 的授出身（出身那本
//       PRODUCTION_PRESETS 的五种，带 tier 等第）；name（全名）、reason；裁判写口还带 characterId
//   how.referee：照 characterId 认人（没编号的照全名、只认唯一的一位）；玩家所扮的人照落；授出身留着原有的荣衔
//   落了回 true；没落回一句话（缺人或 action、认不出人、出身那本没装上、出身那本出错……），写口照它回「出身没落下」
TM.Endturn.AI.apply.landMeritChange(mc, how)
//   mc：merit_changes 的一行。kind 是 failure 的记过（带 failureType，照升迁那本的失职表减功名，到 0 为止）；其余记功（amount 至多 20，
//       进近期功绩；裁判写口带 eventId，落账照它只收一次）；name、reason；裁判写口还带 characterId
//   how.referee：同上；升迁那本没装上的记过回一句话，不往下走记功
//   落了回 true；没落回一句话，写口照它回「功过没落下」
// 出身那本（tm-gongming.js）：ensureGongming（裁判读现值时照一份副本调，不改人）、summaryLine、activeLadder（每级的 path、tierRank，
//   只升不降照 tierRank 比）、PRODUCTION_PRESETS（五种预设的 path、tier）、HONOR_MODS（认得的荣衔）
// 人物经济那本：addAchievement(ch, amount, reason, evidence)（照 evidence.eventId 查重；回 true 记上、false 查重拦了、undefined 数不是正数）、
//   adjustVirtueMerit(ch, delta, reason)、ACHIEVEMENT_CAP（近期功绩的上限）
// 升迁那本：failureDelta(type)、stageForMerit(m)、stageName(stage)——裁判的功名几阶照这两个算。刀六归一几阶（D6）、刀七修小毛病（E6）
//   改到这几样时，名字、参数、返回照旧，要改在汇报里写清

// 目标的落法（人物七）：过回合的回写逐条调它；裁判的写口经落账器的批开关 _landGoalUpdates 调它（FLAGGED 表同上）
TM.Endturn.AI.apply.landGoalUpdate(gu, how)
//   gu：goal_updates 的一行。过回合：action 是 add、replace、complete，其余照 update；name（全名）、goalId、longTerm（或 goal）、
//       shortTerm、progress、priority、context、type
//   how.referee：裁判写口那条路——照 characterId 认人（没编号的照全名，只认唯一的一位），玩家所扮的人不落；action 是 add、update、
//       complete、abandon；add 带写口定的 goalId（不掷骰）、type、longTerm、priority，可带 shortTerm；update、complete、abandon 带 goalId
//       和 goalText（长志原话），两样一起认；update 改 shortTerm、progress（0～100 为止）、priority（1～10 为止）；只记一句目标的，
//       先把那句记成 goal_0（类 custom、要紧 5、进展 0）再落；已有三个的不立、不截；成、弃只记大事记，不记记忆
//   落了回 true；没落回一句话（缺人、认不出人、玩家所扮的人、缺编号、缺长志、编号重了、已有三个目标、认不出是哪一个目标、
//       认出的目标不止一个、进展要紧不是数……），写口照它回「目标没落下」
//   personalGoal 那一句照第一个的长志抄。刀六归一目标的记法（D7）、刀七修小毛病（E8）改到这几样时，名字、参数、返回照旧，要改在汇报里写清

// 俘还的落法（人物八）：过回合的回写逐条调它；裁判的写口经落账器的批开关 _landCaptiveReleases 调它（FLAGGED 表同上）
TM.Endturn.AI.apply.landCaptiveRelease(cr, how)
//   cr：captive_release 的一行：name（全名）、how（ransom 赎还、release 放还、escape 逃归、rescue 救回）、by（执者）、
//       ransom（{money, grain, cloth}）、from（guoku、neitang）、to（去处）、narrative；裁判写口还带 characterId，不带 narrative
//   落账只走放还那本 TM.CaptiveCourt.release；过回合那条路落不成的记写回落空（recordUnappliedChange）
//   how.referee：裁判写口那条路——照 characterId 认人；赎还只落玩家那一方被俘的人，执者要认得出、没亡、不是玩家那一方；
//       别方的人要写 to；不记记忆（3.19）
//   落了回 true；没落回一句话（缺名、缺人、认不出人、此人并未被俘、执者对不上、国库付不起赎金……），写口照它回「俘还没落下」
//   刀三（认人）、刀四（行路，D1 的放还那本）、刀五（各方一样，C1）、刀七（E9）改到这几样时，名字、参数、返回照旧，要改在汇报里写清

// 物品的落法（人物九）：过回合的回写逐条调它；裁判的写口「物品」（item）经落账器的批开关 _landItemChanges 调它（FLAGGED 表同上）
TM.Endturn.AI.apply.landItemChange(ic, how)
//   ic：item_changes 的一行。过回合：name、acquired、owner、reason，照名字找物品，两样各改各的（D2）
//   how.referee：裁判写口那条路——照 itemId 认物品（没编号的照全名，只认唯一的一件）；holder 是 char 的照 characterId 认人、
//       owner 记他的名字，是 place 的照 owner 的字记；acquired 跟着持有者定（落到玩家所扮的人手里是 true，别的都是 false）
//   玩家已得变了的记一条大事记（获得、失去），两条路一样
//   落了回 true；没落回一句话（缺名、缺物品、认不出物品、缺持有者、持有者是人还是处所不明、认不出人），写口照它回「物品没落下」
//   刀六归一物品的记法（D2）改到这几样时，名字、参数、返回照旧，要改在汇报里写清
```

- **人身上这些字段，裁判直接读**（写口 person 的现值）：
  - `loyalty`、`ambition`、`stress`；
  - 八项能力：`intelligence`、`valor`、`military`、`administration`、`management`、`charisma`、`diplomacy`、`benevolence`；
  - `legitimacy`、`stance`；
  - 所在（行止的现值）：`location`；在途的 `_travelTo`、`_travelRemainingDays`、`_travelArrival`；赴任途中的 `_travelAssignPost`、约见途中的 `_localTravelRef`（行止不碰这两种行程）；
  - 身陷何处：`_imprisoned`（下狱）、`_captured` 与 `_capturedBy`/`capturedBy`（被俘、执于谁；执者记的是势力编号的，照名号写）、`_exiled`（流放）、`_retired`/`retired`（致仕）、`_fled`（逃亡）、`_fakeDeath`（诈死的不算已殁）——刀六把下狱、流放的别名归一时，在汇报里写清留哪个名字，裁判这边跟着改读；
  - 所属（改投的现值）：`faction`、`factionId`；一方之主照势力的 `leaderId`（或 `leaderCharacterId`），没编号的照 `leader` 的名字认唯一的一位；
  - 爵（「人」那一类的现值带上）：`titles` 的每一条读 `name`、`hereditary`；`grantedBy` 认谁从谁袭的——写成「某某(继承)」（落法、人死那段）或「某某（继承）」（封建那本），裁判写口照这两种拦「一爵一人袭」。刀六归一爵位的记法时，这几样的名字、意思照旧，`grantedBy` 的袭字记法要改，在汇报里写清；
  - 功名（「功名」一类的现值）：`resources.virtueMerit`（功名）、`resources.gongming`（出身那本记的出身，经 `ensureGongming` 读）、`_recentAchievements`（近期功绩）；
  - 目标（「目标」一类的现值）：`personalGoals` 每条读 `id`、`type`、`longTerm`、`shortTerm`、`progress`、`priority`；没有 `personalGoals` 的读 `personalGoal` 那一句，当成〔goal_0〕。刀六归一目标的记法时，这几样的名字、意思照旧，要改在汇报里写清；
  - 物品（「物品」一类的现值，写口 `item`）：`GM.items` 每件读 `id`、`name`、`owner`、`acquired`。刀六并成一样时，这几样的名字、意思要改的在汇报里写清；
  - 俘还（回执与账簿的明细）：`_capturedLocation`（在哪被俘）；落了以后读 `_captivityHistory` 最后一条的 `by`、`ransomTo`（放还那本写的）；世界上的 `_regent`（监国）、`_rivalEmperor`（新君）；
  - 以及 `id`、`name`、`isPlayer`、`alive`、`dead`。

  这些字段的名字、意思都照旧。
- 刀二交付特质的读口、写口时，在汇报里写清名字、参数、返回；裁判那边的「特质」照它接。你不改裁判的文件。
- 每一刀都要跑 `node scripts/run-smokes.js --grep referee`，必须全过。
  - 裁判的测试，因为你**有意**改了语义而红的，停下汇报：哪一支、哪一条断言、变前变后各是什么。
  - 不许改裁判的测试去迁就。

## 七、硬规矩（违反任何一条，这刀不算完）

1. **先减后修**。重了的并成一份，不许再加一份来「同步」别的几份。没人读的删掉，不许留着「以后可能有用」。
2. **不加开关，不留两套**。不加「默认关、零回归」的 flag，不让旧写法和新写法并存。退掉的字段读档时迁一次，之后不再写。
3. **各方一样**。不许新写只认玩家那一方的逻辑。玩家那一方的现有玩法要变的，刀一里写明，等仓主定。
4. **不许把错藏起来**：
   - 不写 `try{…}catch(_){}` 吞错；catch 住只打一行 `console.warn` 也不行。
   - 本来就该在的模块，不用 `typeof X === 'function'` 绕过。缺了就该报错。
   - 不用 `|| 0`、`|| 50`、`|| {}` 把「记的是 0」「没有这一项」混成一样。是数的照原数，没记的另说。
5. **存档**：
   - 迁移要幂等：改过以后，存档、读档、再存，前后两份逐字相同；读一个旧档迁一次以后，再读再存不再变。
   - 用天启、晚唐、绍宋三个官方剧本开的旧档各验一遍。
6. **测试要把代码跑起来**（vm 装真文件，或 require），断言算出来的结果。每个修的毛病配一支能复现它的测试：改前红、改后绿，汇报里贴改前红的那次输出。下面这些都不许：
   - 读源码断言「里面有某段字」（`lint-smoke-source-pins` 会拦）。要证明某个旧写法删掉了、不再出现的，写成否定式 `ok(!src.includes(…))`。
   - 把游戏逻辑抄进测试，再测那份抄本。
   - 为了过而改旧测试的期望。旧期望真错了，在汇报里逐条说明为什么错。
   - 往 `web/scripts/arch-baselines/smoke-skip.json` 加跳过，或者 WAIVE。
   - 用 `--update` / `--record` 放宽或重录任何基线、金样。棘轮只许收紧。
7. **金样**：`verify-writeback-golden.js`、`verify-runmain-golden.js` 不重录、全过。真要让它们变，停下汇报：哪一条、变前变后各是什么、为什么该变，等仓主定。
8. **新逻辑放新文件**：
   - 新文件加进 `web/index.html` 的脚本区，然后在仓根跑 `node scripts/regen-derived.js` 更新派生文件。派生文件不手改。
   - 改了 `web/modules/` 下的文件，在仓根跑 `node web/scripts/build-renderer-modules.js`，再加 `--check` 跑一遍。在 `web/` 下跑 `--check` 会误报「stale」。
9. **不碰这些**：
   - 裁判那边在做的：`web/tm-referee*.js`、`web/scripts/smoke-referee-*.js`、`web/scripts/lib-referee-stub.js`、`web/scripts/lib/referee-census.js`；
   - `docs/guanben-roleplay-20260930/`（只读）；
   - 军的旧账那边的活：`web/tm-ai-change-army.js`、`web/tm-military.js`、`web/tm-battle-*.js`；
   - 「各方的账」「各方的官」那边的活（G 节），以及 `web/tm-faction-books.js`；
   - 官方剧本 JSON：剧本数据只出方案，仓主定了再改。改了跑 `npm run sync:official-scenarios`，再跑 `npm run verify:official-scenarios`；不许从内置 JS 或 bundle 反向导出覆盖 JSON；
   - 发版、热更、ship，一律不碰。
10. **文字和格式**：
    - 中文名不翻成英文。改含中文的段落，改前改后各数一次中文字数。
    - 不用 sed 整文件改写。
    - 不动行尾：`.gitattributes` 是 `* -text`，有的文件是 CRLF，比如 `tm-endturn-apply.js`。改完数一下只有 LF 的行数，前后要一样。
11. **读随便，写走账**：`lint-gm-writes` 只认得 `GM.x = …` 这种写法，看不见 `ch.traitIds = …`。所以退掉的字段，要贴 grep 命令和输出，证明仓里再也没有写它的地方（迁移那一处除外）。
12. **说「完成」之前**，把第八节的命令实跑一遍，贴输出原文。不许写「应该没问题」「理论上能过」。

## 八、每刀的汇报格式

汇报用中文。

1. 提交号、分支。
2. 改了哪些文件（文件:行），各用一句话说改了什么。
3. 删了、并了哪些（字段或机制），各自的读处、写处怎么处理的。
4. 改了玩法的（哪怕一点点）：变前变后；仓主定过的，注明哪一回定的。
5. 修的毛病各配哪支测试，贴改前红的输出。
6. 没做的、做不了的，为什么。真没有就写「无」。
7. 命令的输出原文（在 `web/` 下跑，注明的除外）：
   - `node scripts/lint-arch-all.js`
   - `node scripts/verify-writeback-golden.js`
   - `node scripts/verify-runmain-golden.js`
   - `node scripts/run-smokes.js --grep referee`，以及 `--grep person`、`--grep char`、`--grep trait`、`--grep loyalty`、`--grep memory`、`--grep travel`、`--grep captive`、`--grep harem`、`--grep title`、`--grep gongming`、`--grep wendui`、`--grep memorial`、`--grep save`。一次一个主题，正则写成「a|b」的匹配不到。
   - `node scripts/ci-smokes.js --jobs 2`（全量，贴最后的汇总行）
   - `node scripts/regen-derived.js --check`（在仓根跑）
   - 退掉的字段：grep 命令和输出
8. 下一刀打算怎么做，写一两句，然后停下等回复。

## 九、分支与提交

- 从最新 main 开一条分支，比如 `codex/renwu-jiuzhang`。一刀一个提交，提交信息照 `CONTRIBUTING.md` 第七节的「战报体」写。
- 不直接推 main，不 force-push，不用 `--no-verify`。合不合并由仓主定。
