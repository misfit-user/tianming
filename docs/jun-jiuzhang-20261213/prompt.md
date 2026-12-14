# 任务：军的旧账——减法与修补（一期）

## 一、为什么做

仓主 12-13 说：**有些机制完全是冗余，会影响 AI 发挥和玩家游玩，需要做减法。**

这件活管「军」这一摊：一支军的记录（兵数、兵种、驻地、主帅、掌控、品质、装备、军没了怎么记），募兵和增兵，交战结果怎么落账，以及从军队派生出来的兵表。这摊账有四类毛病：

- **同一件事记了好几份**：兵数记三份，主帅记十二份。各处写的时候只改其中几份，读的时候又各读各的。打光了的军账面上还有兵，再来一点援军就整支「复活」。
- **只从玩家那一方看**：仓主 12-07 定过，**别的势力和玩家那一方一样对待**，以后玩家可以换扮任何一方。现在别家募兵不花钱；换扮成别家以后，付募兵钱的还是原来那方；认不出哪方是玩家时，谁也募不了兵；别家首领战死只打个标记，不办身后事。（没写归谁的新军算玩家的那条，#116 已改成拒，见 B1。）
- **照字眼认**：增兵是募来的还是从别处拨来的，照「理由」里有没有「募」字判。写成「援军抵达」，兵就凭空多出来，不花钱，也不从哪支军扣。（#116 以后来路不明的增兵拒了，可理由里带「援军、调入」这类字的照旧白给，见 C1。）
- **死代码、第二条路、派生表**：没有剧本打开的单位系统、补给系统每月还在跑；电脑自算的战斗已经没有来源；征兵诏把兵加进一张每回合被重算覆盖的派生表，兵不进任何一支军。

所以这件活**先做减法，再修补**：能删的删，重了的并成一份，剩下的再修。

另有一位在做「推演两分」的裁判写口。接下来要做的写口「军」（调往、换帅、改隶、募兵、裁撤、折损、立军、整顿、交战）都经这摊账落下。第六节列了它要依赖的接口，改到那些接口要照第六节办。

## 二、动手前先读

- 仓根 `CLAUDE.md`（硬规矩）、`AGENTS.md`、`CONTRIBUTING.md`，以及 `web/docs/arch-guards.md`。
- 前一件「势力之间的旧账」已经合进 main（#111）。它的盘点 `docs/shili-jiuzhang-20261213/plan.md` 就是刀一要交的样子，照它的格式写。
- 下面的行号是 12-13 main（`1ab3baef`）上的。动手前自己再核一遍，核出来不一样以代码为准。
  - 12-14 照 main 上的 #116（`7484842c`：募兵照军籍认、扣钱，战果与改军减员去重）重核过一遍：#116 动到的 A1、A6、B1～B3、C1、C2、D1～D3、E3 照现码重跑、改了说法和行号，B 节添了 B8；回写那两段、落账器那段的行号也核了。
  - `tm-ai-change-army.js` 从 858 行长到 1147 行，别的条目（A2～A5、B4～B7、C3～C5、D4～D9、E1、E2、E4、E5、G）引它和别的文件的行号多半挪了，没逐条重核，动手前自己核。
- 第三节标「跑过」的，是 12-13 用 vm 装真文件跑出来的：装 `tm-ai-change-pathutils.js`、`tm-ai-change-army.js`、`tm-military.js`、`tm-battle-contract.js`，桩一个 `FiscalEngine.spendFromGuoku` 记下调用（装法照 `web/scripts/smoke-enemy-casualty-routing.js`）。写复现测试可以从这里起步。标「读代码」的没跑过，刀一里要跑一遍坐实。
- 开工前、还没改任何东西的时候，先在 main 上（在 `web/` 下）跑三样，都要 PASS：
  - `node scripts/verify-writeback-golden.js`
  - `node scripts/verify-runmain-golden.js`
  - `node scripts/run-smokes.js --grep referee`

  不是 PASS 就停下，贴输出原文汇报。不许自己改金样脚本，也不许重录。

## 三、现状（已查实）

下面是 grep 出来、读过代码的。不全，第五节刀一要你自己搜全。

### A. 一支军记了好几份

1. **兵数三份**：`soldiers`、`size`、`strength`。交战那头还认第四个名字 `troops`（`tm-military.js` 的 `_applyCasualty` :613、`_armyFieldOf` :701）。
   - 三份一起改的：募兵改军（`tm-ai-change-army.js` :788–790）、亲征结仗（`tm-battle-turn.js` :172、:177、:314）、边患（`tm-border-invasion.js` :47）、民变（`tm-revolt-band.js` :103）、问天改数（`tm-game-loop-wentian-hardchange.js` :897）。
   - 只改 `soldiers` 的：战果落账（`_applyCasualty`，`tm-military.js` :613）、电脑自算的战斗（:1402–1403）、战术（:250）、围城损耗（:1847）、单位系统（:2283）、断粮减员（`tm-feudal.js` :753、:763）、势力军事行动平摊伤亡（`tm-endturn-followup.js` :1247，见 D2）。回写两段的旧落法 #116 改成不改兵数、记落空（见 D1）。界面改兵（`tm-military-ui.js` :91）改了两份，漏了 `strength`。
   - 读的地方有 47 处写成 `soldiers || size || strength`（25 个文件）。`soldiers` 是 0 时，这样写就退回去读旧的那份。还有先读 `size` 的：`tm-state.js` :153 的 `totalTroops`、`tm-military-ui.js` :76、:119。
   - **后果（跑过）**：战果把关宁军 8000 人打光，`soldiers` 成了 0，`size`、`strength` 还是 8000。接着一条「援军抵达，+100」，改军那段照 `soldiers || size` 起算（`tm-ai-change-army.js` :786），关宁军成了 8100（12-14 重跑照旧）。派生兵表也照 8000 算它（见 D6）。
   - 另有 `composition[].count`（各兵种人数）。新建时照增兵数记一条（:415），之后改兵数时有的路跟着改、有的不改，刀一查清。
2. **兵种三份**：`type`、`armyType`、`branch`，有的地方还读 `kind`。新建时三份写成一样（:395–397），之后各读各的：派生兵表照 `branch || type || kind || armyType` 归类（`tm-military.js` :2957），募兵单价照 `type || branch || armyType` 认（`tm-ai-change-army.js` :105）。
3. **驻地三份**：`location`、`garrison`、`garrisonRegionName`，另有地块绑定（`TMMapLocations`）。新建、移驻时两份一起写（:409–410、:603–604），开局照 `location` 补 `garrison`（`tm-patches-start.js` :1718）。
4. **掌控两份**：`control`（朝廷掌控）和 `controlLevel`（私兵度）互为 100 的补数（:390、:407–408、:559–570）。一份就能推出另一份。
   - 剧本里这两份是各写各的，并不互补（跑过）：天启 48 支两份都写的有 47 支加起来不是 100（关宁军主力 78/75），崇祯 7 支全不是，晚唐 266 支有 265 支不是；绍宋只写 `control`。读的也各读各的：给模型的世界照 `control` 写「掌控」（`tm-world.js` :736），私兵的标记、势力里数私兵照 `controlLevel` ≥ 60（`tm-three-systems-ui.js` :213、`tm-faction-index.js` :152）。改军时一改掌控，就照补数把私兵度改写了（:568）：关宁军 78/75 掌控 +5 落下来是 83/17，私兵的标记翻了，剧本写的私兵度没了。归一前先定以哪份为准、另一份怎么折，别照补数把剧本写的那份冲掉。裁判的整顿先不动掌控，等这里归一。
5. **主帅十二份**：`_syncArmyCommanderAliases`（`tm-ai-change-army.js` :264）一次写 `commander`、`commanderName`、`commanderDisplayName`、`commander_name`、`general`、`generalName`、`leader`、`leaderName`、`commandingOfficer`、`chiefCommander`、`chiefGeneral`、`mainGeneral`，另记 `commanderId`。交战那头认主帅编号又读四个名字（`commanderId || commanderCharacterId || generalId || leaderId`，`tm-military.js` :915）。
   - 品质七份（`_syncArmyQualityAliases` :293：`quality`、`grade`、`eliteLevel`、`troopQuality`、`armyQuality`、`unitQuality`、`qualityLabel`）。
   - 装备状况六份（`_syncArmyEquipmentAliases` :306：`equipmentCondition`、`equipmentStatus`、`equipmentLevel`、`equipmentSummary`、`equipmentDesc`、`equipmentText`）。
6. **「军没了」五种记法**，读的地方各认各的：
   - `destroyed = true`：改军把兵数减到 0（`tm-ai-change-army.js` :799）。回写旧落法那一处 #116 删了。
   - `disbanded = true` 加 `state = 'disbanded'`：战果（`tm-military.js` :907、:911）、边患（`tm-border-invasion.js` :45）。
   - `disbanded = true` 加 `state = 'surrendered'`：亲征（`tm-battle-turn.js` :173）。
   - 只有 `disbanded = true`：哗变溃散（`tm-class-mobility.js` :406）。
   - 从 `GM.armies` 里删掉：民变（`tm-revolt-band.js` :300）。
   - 电脑自算的战斗打到 0 人，什么也不标（`tm-military.js` :1402）。
   - 读 `destroyed` 的有 37 个文件，读 `disbanded` 的有 12 个；照 `destroyed` 滤军队列表的 8 处都不看 `disbanded`。
   - **后果（跑过）**：战果打光的军 `disbanded` 是 true、`destroyed` 没有，派生兵表（只跳过 `destroyed`）照旧算它的兵。
7. **两个字段名说同一件事**：AI 写回里的 `military_changes` 和 `army_changes` 都照改军落（`modules/ai-change-applier/core.js` :1297–1309）。

### B. 只认玩家那一方的

1. **没写归谁的新军，算玩家那一方的——#116 已修**：募兵、立军先过 `_headcountTarget`（`tm-ai-change-army.js` :137），新军必须写明归谁；只有建军诏（`opts.source` 是 `edict.build_army`）可以不写，不写的归下诏那方（:180）。
   - 12-14 重跑：「某部义军，起兵，3000」没写势力，拒了，回「募兵的军号、军名或所属势力不明或冲突，未增兵、未扣款」，大事记记一条「军事待核」。
   - 还剩（12-14 跑过）：不过这道关的路（`opts.authoritative`）建新军，没写所属时照旧拿 `_playerFactionNameForArmy`（:84）顶（:664）。世界编辑器立军就走这条（`tm-agent-world-editor.js` :40、:50）：不写所属立「某部义军」，建出来归大明朝廷。刀一查还有哪些地方这样调，定这条路要不要也必须写明归谁。
2. **只有玩家那一方募兵花钱**：`_chargeRecruitment`（:197）开头就跳过不是玩家的军（:201；`_isPlayerOwnedArmy` :132，#116 起照军籍认）。
   - **后果（跑过，12-14 重跑照旧）**：后金「募兵 5000」分文不花；大明「募兵 5000」扣银一万、粮五千。
   - 后金这样能无限扩军，模型看到的各方兵力也就失真。
   - **换扮以后认的还是原来那方**（12-14 跑过）：`TM.Player.possess` 换扮成皇太极以后，运行时的玩家是皇太极，`GM.playerInfo.factionName` 是后金（`tm-player-possess.js` :410）。可改军那本认玩家先读 `P.playerInfo`（:87），再比势力上的 `isPlayer`（`_playerRecruitFaction` :126），这两样换扮都不改。结果后金（这时是玩家）募兵不花钱，明（这时归电脑）募兵扣钱。认玩家几处各认各的，见 `docs/renwu-jiuzhang-20261214/prompt.md` 的 C6。B2 修成哪方的军扣哪方的账，这里就不用再认玩家。
3. **模型报的募兵开销，一律从玩家国库扣——#116 已删**：军事子调用的 `recruitment_costs` 那段删了，募兵钱只照实募的兵数在改军那本结（见 B2）。12-14 仓里已 grep 不到 `recruitment_costs`。
4. **别家主帅战死，只打个标记**（跑过）：战果里主帅 `killed`，只写 `alive = false`（`tm-military.js` :922、:1029）。
   - 玩家本人另走一条：`_routePlayerCommanderFate`（:654）调 `adjudicatePlayerDeath`。
   - 正路 `applyCharacterDeaths`（`tm-ai-apply-deaths.js` :28）会记 `dead`、死期，卸官，首领死了办继承，把军上的主帅卸下。战果这条路全绕开了。
   - **后果**：皇太极在战果里阵亡，`alive` 是 false、`dead` 没记、死期没记；后金首领还是皇太极；两黄旗的主帅还是皇太极。
   - 被俘也是两套字段：玩家记 `_captured`、`_capturedBy`（:670–671），别人记 `capturedBy`（:923、:1030）。
5. **武库只有一本，只给玩家那一方用**：武库挂在 `GM.guoku.armory`（`tm-armory.js` 头注 :2）。募兵领装备只在玩家的军募兵时走（经 B2 那一关）。战损坏装备只坏玩家的军（:453）。
6. **欠饷账的付款方，缺省是玩家那一方**：`tm-military-arrears.js` :12 的 `payerId` 在军上没写归谁时取玩家。根子跟 B1 一样：军都该写明归谁。
7. **打胜仗加皇威，只算玩家那一方**（`modules/ai-change-applier/reconcile.js` :1538–1563）。皇威是天子的，别家有没有对应的那个数、要不要对称，列进盘点，由仓主定。
   - 胜仗主将记功（`tm-battle-contract.js` :263 `honorOne`）已经是各方一样的，不用动。
8. **认不出玩家那一方，谁也募不了兵**（12-14 跑过，#116 带进来的）：`_headcountTarget`（:137）对加兵要先认出玩家那一方（:139–140，`_playerRecruitFaction` :126），认不出就整条拒，不看是谁的军。
   - 认不出的三种：没有玩家那一方；两方都标了 `isPlayer`；`P.playerInfo` 写的那方跟标了 `isPlayer` 的不是一方。三种都试过：后金「募兵 5000」、后金写明所属的立军都拒了。
   - 回的话是「募兵的军号、军名或所属势力不明或冲突」，说的不是真缘由。
   - 裁判要裁天下，也会有不设玩家那一方的局；那时谁也募不了兵。玩家那一方只用在建军诏没写所属时归谁，别处不该要它。

### C. 照字眼认的

1. **募来的还是拨来的，照字眼判**（跑过；#116 修了一半）。改军加兵时：
   - 理由或 action 里有「募、征兵、招兵、招募、抽丁」，才过驻地兵源池的上限（`tm-ai-change-army.js` :772）。
   - 有「募、征兵、招兵、招募、抽丁、建军、扩编」（`isRecruit` :575）或本回合新建，才扣钱、领装备、冲淡老兵历练（:791）。
   - #116 起，既有的军加兵，理由里既没有募兵的字、也没有「调防、合军、援军、援兵、增援、调入、并入、转隶、归建、归队」这类字的，拒了（:656–658，「增兵来源不明，未增兵、未扣款」）。12-14 重跑：两黄旗「各旗合兵来援，+20000」拒了，两黄旗还是三万。
   - 还剩：带这类字的照旧白给，不扣钱，不过兵源上限，也不从哪支军扣。注释说「调防/合军/援军不扣」，可是拨来的兵也没从原来那支军里减掉。
   - **后果**（12-14 跑过）：两黄旗「援军抵达，+20000」，两黄旗从三万变五万，天下总兵数多出两万，没花一文。还是照字眼判，只是换了一张字表。
2. **募兵单价照兵种的字眼认**：`_recruitUnitCost`（:103–109）用正则看兵种文字里有没有「骑、火器、水师」。
3. **征兵诏没写数，当一万**：`_executeConscriptionPolicy`（`tm-edict-parser.js` :436）。
4. **败将照字眼认**：主帅结局里有「败、挫、溃、俘、降、逃、伤」，才记 `_defeatTurn`（`reconcile.js` :1532）。
5. **战果认不出军，就拿该势力的军顶**：
   - `_findArmy`（`tm-military.js` :599–600）：名、编号都对不上时，该势力只有一支军就认它。
   - 电脑自算那条路的 `_battleArmy`（:1350–1352）：编号、名都对不上时，取该势力的随便一支。

### D. 第二条路、派生表、死代码

1. **回写里改军的旧落法**：主推演的 `army_changes`（`tm-endturn-apply.js` :2143 起），军事子调用的 `supplementary_army_changes`（`tm-endturn-followup.js` :1209–1225）。
   - `applyAIArmyChange` 经 AI 改动落账器（`modules/ai-change-applier`）的旧接口挂到全局，这两段总是先调它就返回，后面的旧落法走不到。
   - 万一走到：#116 起不改兵数，记一条落空「军队写口未加载，未改兵数」（`tm-endturn-apply.js` :2158，`tm-endturn-followup.js` :1218–1220）；士气、训练、去处照旧直写，不看地块。
   - 这两段调它时**回的结果还是不看**：主推演那段只拿它给诏令回执记兵数（:2147–2153），子调用那段全不看（`tm-endturn-followup.js` :1213）。#116 以后落不了的分三样（12-14 跑过）：
     - 减员认不出军、或跟战果对不上的，改军那本自己记进落空（`_holdArmyLoss`，`tm-ai-change-army.js` :483）。
     - 加兵拒了的（所属不明、来路不明，见 B1、C1），大事记记一条「军事待核」，不进落空清单。
     - 别的落不了的（认不出军、只写了去处，去处认不出，调不动），回 `{ok:false, reason}` 就丢了。例：「不存在军，移防沈阳」回 `army not found`，落空、大事记都没有。落空清单只接落账器回的（`tm-endturn-apply-stages.js` 的 `_surfaceUnappliedChanges`）。给模型的规矩说舆图上认不出的去处「退回」（`tm-endturn-ai-context.js` :138），其实模型、玩家都不知道。
   - 这两段只认 `name`（:2145、`tm-endturn-followup.js` :1211），写成 `armyName`、`army` 的整条跳过；`applyAIArmyChange` 本身认这几种写法（`tm-ai-change-army.js` :554），落账器那段（`modules/ai-change-applier/core.js` :1303–1309）照它认、没落的记进落空。同一条，过回合丢、诏令问对落。（读代码）
2. **「势力军事行动」报了伤亡，平摊到该势力每一支军**（`tm-endturn-followup.js` :1239–1248）：远在千里外的军也减员，只减 `soldiers`，减到 0 也不标没了。
   - #116 起，写了战果编号、对得上本回合已结的那一仗的，不平摊（`reportedFactionLoss` :29）。没写编号的照旧：先减去本回合战果已落的伤亡，余下的平摊。（读代码）
3. **同一仗两处各扣——#116 大体已修**：
   - 给模型的规矩改成「交战伤亡只写 `battleResult`，每场唯一 `battleId`；疾病、行军、裁汰这类独立减员才写 `army_changes`，带 `sourceKind:"attrition"`，另给与战果不同的编号」（`tm-endturn-prompt.js` :3752）。
   - 改军那本减员先过 `_armyLossReceipt`（`tm-ai-change-army.js` :404）：跟本回合战果同数重报的不重扣；跟战果对不上、或没写来路的不落，记进落空（`_holdArmyLoss` :483）。
   - 还剩：没写编号的战果报两遍（E3），「势力军事行动」没写编号的平摊（D2）。
4. **电脑自算的战斗那条路**：`BattleEngine.resolveAllBattles`（`tm-military.js` :1359–1432），结算 `GM.activeBattles`。
   - 现在没有地方再往 `GM.activeBattles` 里放仗。民变 11-15 收口以后不再放，旧档里没结的由 `tm-revolt-band.js` :825–828 撤掉。
   - 只剩旧档带着的会走这里。不开御驾亲征时只减 `soldiers`（:1402–1403），不记主帅结局、不推战争积分、不记功、不标没了。开了亲征才转去 `applyBattleResult`（`tm-battle-contract.js` :194 `dispatchComputedBattle`）。
   - 也就是说，一个玩家那一方的设置，决定所有仗走哪条结算。
5. **单位系统、补给系统没有剧本打开**：
   - 由 `P.unitSystem.enabled`、`P.supplySystem.enabled` 开关。六个官方剧本都没写这两样，编辑器也没有开它的地方。
   - 可每月结算照样登记了这两步（`tm-feudal-warfare.js` :1391–1392）。
   - 涉及的代码：
     - 单位系统运行时：`tm-military.js` :2181–2334（`initUnitSystem` 到 `calculateArmyCombatPowerByUnits`）。
     - 补给系统：`tm-military.js` :2335–2388，以及 `tm-feudal.js` :642–768 的 `updateSupplySystem`（产补给、断粮减员、兵变）。
     - 索引：`tm-indices.js` :630–651。
   - 注意：编辑器的「战斗设置」（`renderBattleConfigEditor` 等，`tm-military.js` :2000–2180）编辑器在用，不算死代码。
6. **派生兵表 `GM.population.military.types`**：`syncMilitarySources`（`tm-military.js` :2946–2995）把天下所有势力的军混在一起，照兵种加总。
   - 只跳过 `destroyed`，兵数照 `soldiers || size || strength` 读，所以打光了的军照算（见 A1、A6）。
   - **后果（跑过）**：后金两黄旗三万，大明关宁军八千被打光；同步以后，表上「募兵」记三万八。
   - 读它的：
     - `_initMilitaryBranches`（`tm-huji-deep-fill.js` :414）照固定比例拆成几个兵种，数是编的。
     - `_tickMilitarySupply`（:438）：FixedExpense 这两回合没跑时，照这张表扣**玩家国库**的饷粮，敌军的兵也算在里头；扣不起就在这张表上减员（:460），下回合同步又被盖掉，逃亡是假的。注释（:441–444）已经写明它跟 FixedExpense 重复，只在 FixedExpense 跑过时让位。
     - **给模型看的**：户口摘要里「兵：……」那一行（`tm-huji-engine.js` :2907–2914，经 `tm-mechanics-memory.js` :733–734 进提示词）就是这张表。敌我的兵混在一起，打光的也算在里头，模型会当成自己这边的兵。
     - 顶栏的兵制面板（`tm-topbar-vars.js` :553、:1105）。
7. **征兵诏的兵不进任何一支军**：`_executeConscriptionPolicy`（`tm-edict-parser.js` :431–452）把人数加进上面那张派生表。
   - 下回合同步把 `strength` 盖掉；`soldiers` 一直累加，没人清。
   - 「建军」诏（`tm-endturn-edict.js` :765–790）是经改军落的真军。两道诏，一道真一道假。
8. **吞错**：
   - `tm-ai-change-army.js`：整个募兵扣费（:121–170，出错回 null 当没扣）、领装备（:166）、改隶（:427–435、:531）、兵源上限（:503）、刷新界面六处（:189–198）。
   - `tm-military.js`：战争积分（:695）、战果核伤亡（:843）。
9. **`typeof` 绕过本该在的模块**：`_syncCommanderBattleMemory` 在 `CharFullSchema` 不在时自己另写一份认识状态（`tm-military.js` :767–805）；`_findChar` 在 `TMBattleAdapter` 不在时另找一遍（:621–624）。

### E. 落账的小毛病

1. **没记的值，各条路照不同的数起算**：
   - 训练：新建照 45（`tm-ai-change-army.js` :403），改军照 50（:545）。
   - 补给：改军照 75（:402、:550），战果照 70（`tm-military.js` :902），派生表照 50（:2967）。
   - 军心：改军照 60（:404、:555），战果照 50（`tm-military.js` :899）。
2. **有的改了不留痕**：改军时训练、补给、军心、掌控变了，既不进本回合军报（`_turnReport`），也不调 `recordChange`（:544–570）。士气只调 `recordChange`、不进军报。兵数、主帅、品质、装备、驻地两样都有。
3. **同一仗没写编号，报两遍扣两遍**（跑过）：两条一样的战果，都没写 `battleId`，关宁军被扣两遍伤亡（8000 → 6000）。去重只认编号（`findSettledBattle`，`tm-battle-contract.js` :151–154），没编号的各自领一个新编号（`ensureBattleId` :11–17）。12-14 重跑照旧。#116 给模型的规矩已写「每场唯一 battleId，重报沿用」（见 D3），模型不写时照旧落两遍。
4. **剧本里没写兵数的军，开局记 1000**（`tm-patches-start.js` :1715–1717）。这个数是编的。
5. **战死的主帅不从军上卸下**（跑过，见 B4）。卸帅的口 `vacateArmiesByCommander`（`tm-ai-change-army.js` :748）现成，战果那条路没调它。

### F. 跟别处相干的（只列进刀一的盘点，不归你修）

- **钱**归「各方的账」（`docs/gefang-zhangben-20261207/prompt.md`）。
  - 现有按势力的账口：`FiscalEngine.getFactionAccountRef`、`FiscalEngine.trySpendFromAccount`（`tm-fiscal-engine.js` :3019、:3027）。NPC 那头另有 `fac.treasury`（`tm-faction-npc-guoku.js`）。
  - 修 B2、B5、B6 时：**哪方的军扣哪方的账**。现有账口对 NPC 走不通的，停下记进盘点、注明「归各方的账」，不在军这边另造一本账。
- **欠饷账** `tm-military-arrears.js` 是 12-13 刚合进来的（`e78d0aa0`），不重构，只动 B6 那一处缺省。
- **行军**：`tm-army-march.js` 11-23 已经收成一本账（`GM.marchOrders`），不动。`tm-military.js` 的 `MarchSystem` 是没地块的剧本用的，不动。
- **人死**：`applyCharacterDeaths` 是正路。B4 改成走它，不改它本身。
- **战争积分**：`_ty_updateWarFromBattle`（`tm-military.js` :627–651）推的是战事那本账，「势力旧账」刚收过。改到它要跟 `docs/shili-jiuzhang-20261213/plan.md` 的口径对上。
- `tm-military.js` :2389 起的建筑、地方经济、行政区划、后宫居所不是军的账，不动，盘点里注一句就行。

### G. 军令承接（晚唐，`tm-command-authority.js`）

晚唐 31 支军的 `commandChain.mode` 是 `receipt`：调兵、换帅、改隶要发令，候掌兵的人回报（令记在 `GM.commandOrders`）。裁判的写口 army 12-13 接上了：发令、回报都经 `applyAIArmyChange` 落。接的时候查出这几条：

1. **拟任的主将殁了、下狱、被俘，那道令回不了，也作废不了**（跑过）。
   - `prepare`（:106）在认回报之前，先查拟任的主将在不在；不在就回「候着」，什么也不改。
   - 这道令就一直挂着候复，奉行、请缓、拒绝都落不下。裁判的写口眼下拦下不回。
2. **一道令奉行了，这支军别的候复的令全作废**（跑过）。
   - 令记着发令时的 `basis`（所属、掌兵的人、主帅、去处、驻地，:36）；回报时跟现状不一样，就作废（:113）。
   - 例：先发换帅，又发调往。调往奉行以后去处变了，换帅那道回报时就作废。两道令本不相干。
3. **在途的军，候复的令过一块地就作废**（读代码）。
   - 行军每过一块地，`TMMapLocations.moveArmy` 都照地名改写驻地的字（`tm-map-locations.js` 的 `sync`），`basis` 跟着变。
   - 所以发给在途军的令，使程在一回合以上的，候到回书之期必作废。
4. **掌兵的本人自己下令，改军那条路原先不认**（读代码；12-13 裁判那边已接上，不归你修，盘点里注一句）。
   - `prepare` 有「掌兵的人独掌、亲自下令照办」那条路（:109–110），要 `opts.actorId`、`opts.factionId`。落账器的 `army_changes` 那段（`modules/ai-change-applier/core.js` :1302）原先不传，河朔三镇、昭义镇的首领调自己的兵也得发令、候自己回报。
   - 现在：裁判的写口 army 写下令的人（`by`）；掌兵的人只一位、他本人下令的调往、换帅，那一批设 `_armyActor`，落账器那段把它的 `actorId`、`factionId` 并进 opts 传给改军那本，照办、不立令。主写回不设，照旧。
5. **政事动作那条路传的所属，跟军令承接认的写法反着**（读代码）。
   - `tm-political-actions.js` :199 传 `factionId: army.factionId || army.faction`；`prepare` 比的是 `a.faction || a.factionId`（:15、:110）。
   - 势力编号和名号不一样时（改隶过的军，`assignArmy` 把 `faction` 写成名号、`factionId` 写成编号），亲自下令那条路就认不上。
   - 晚唐的势力编号就是名号，眼下不出事。
6. **掌兵的人独掌，他本人下令改隶，也立令、候自己回报**（跑过）。
   - `prepare` 那条路（:110）要 `!wanted.faction`：改归别方一概立令。节度使本人要举镇归附别方，也得给自己发令、等自己的回书。
   - 是照办（他独掌、本是他的意思），还是该另设一道关（比如军中众将从不从，照军心定），刀一里写提议、等仓主定。眼下裁判那边照规矩立令，回执写明。

## 四、一期做完是这个样子

1. **一支军的每样只记一份**：兵数一份，兵种一份，驻地一份（加地块绑定），掌控一份，主帅记编号加一个名，品质一份，装备一份。
   - 别处要用就读这一份，或者从它推出来。
   - 退掉的读档时迁一次（幂等），之后不再写。
2. **兵数只经一个口改**：所有改兵数的地方都调同一个写口，它同时管「打到 0 就算没了」。
3. **「军没了」一种记法，读处一种滤法**；没了的军卸下主帅。
4. **各方一样**：
   - 新军必须写明归谁，不再缺省归玩家；
   - 募兵哪方的军扣哪方的账；
   - 主帅战死走 `applyCharacterDeaths`，玩家本人照旧走裁决器——裁决器怎么接这条路，刀一出方案。
5. **增兵分清来路**：募来的扣钱、过兵源上限；拨来的从原来那支军扣下。不再照理由的字眼判，改成 change 上明写的一项（写法刀一出方案，仓主定）。给模型的规矩跟着改。
6. **死代码、第二条路删掉**。派生兵表要么删，要么只读不写：谁也不往里加兵，它也不扣谁的钱。
7. 第三节 A～E、G 列的毛病，修掉或照仓主定的办，每条配一支能复现它的测试，改前红、改后绿。

## 五、分刀

一刀一事，每刀一个提交。做完一刀就停下，照第八节汇报，等回复再开下一刀。

### 刀一：盘点与减法方案（只读，不改代码）

把第三节 A～G 每一条、再加你自己在这摊账里搜出来的，做成一张表，写进 `docs/jun-jiuzhang-20261213/plan.md`。每一样写清这几栏：

| 栏 | 写什么 |
|---|---|
| 是什么 | 字段或机制，在哪（文件:行） |
| 谁写 | 每一处写它的地方（文件:行） |
| 谁读 | 每一处读它的地方（文件:行），哪些读处会进给模型的提示词，哪些会显示给玩家 |
| 模型看到什么 | 贴出给模型的那段原文（`tm-endturn-prompt.js` 里讲 `army_changes`、`battleResult` 的几段）。不起作用的、自相矛盾的，标出来 |
| 玩家看到什么 | 哪个界面、显示成什么 |
| 提议 | 删 / 并成一份 / 修 / 留，写理由 |
| 改了玩法变不变 | 变的写清变前变后，标「待仓主定」 |
| 存档 | 旧档要不要迁、怎么迁 |
| 裁判那边 | 动不动第六节的接口 |

标「读代码」的几条（D1 末条、D2、G3 等），刀一里写个小测试跑一遍，坐实或推翻，结果写进表里。

表后面写分刀：照下面刀二起的草稿改。觉得草稿不对，就照你的盘点重排，写明理由。

**写完停下，等仓主定**。这一刀不改任何代码。

### 刀二起（草稿：刀一定了以后照定的做）

- **刀二：删死路**（D1、D4、D5，D9 一并）。
  - 先做这刀：最小，又能少掉后面几刀要迁的写处（单位系统、断粮减员、旧落法都在写兵数）。
  - 电脑自算的战斗那条路：旧档里还挂着的仗怎么办（撤掉，或转 `applyBattleResult` 结掉），刀一定。
  - 删回写那两段的旧落法时，回的结果接进落空清单，写法认得跟 `applyAIArmyChange` 一样（D1 后两条）。
- **刀三：兵数一份，只经一个口改**（A1、E4）。
  - 立一个写口（新文件），所有改兵数的地方改调它，读的地方读同一份。
  - 读档时把 `size`、`strength`、`troops` 迁成一份。
  - 可以照 `lint-gm-writes` 的样子加一支棘轮 lint，拦新的 `.soldiers =` 直写；加不加刀一定。
- **刀四：「军没了」一种记法**（A6、E5）。滤军队列表的地方统一一种滤法；没了的军卸帅。
- **刀五：别名归一**（A2–A5、A7）。兵种、驻地、掌控、主帅、品质、装备各留一份；`military_changes` 并进 `army_changes`。
- **刀六：各方一样**（B1 剩下的那条、B2、B5、B6、B8；B7 照仓主定）。钱的去处见 F 节。
- **刀七：增兵分清来路**（C1–C3、D2、D3）。
  - 拨来的从原来那支军扣；
  - 平摊伤亡改成落到真打仗的军上，或者删掉这一路；
  - 同一仗的折损只落一处；
  - 给模型的规矩跟着改。
- **刀八：交战**（B4、C4、C5、E3）。
  - 战死走 `applyCharacterDeaths`；被俘一套字段；
  - 认不出军就退回，不拿同势力的军顶；
  - 没编号的战果要有编号才落。
- **刀九：派生兵表与小毛病**（D6、D7、D8、E1、E2）。
  - 派生兵表删，或者只读；征兵诏改成落到真军上，或者并进「建军」诏；
  - 吞错改成报出来；
  - 缺值照原样，不各编各的数；
  - 改了的都留痕。
- **刀十：军令承接**（G1–G3、G5）。
  - 拟任的主将不在了的令，不许一直挂着：作废，或者照常认回报、奉行时退回。刀一里写提议。
  - `basis` 比什么：只比跟这道令相干的几样（例：在途的军驻地变了，调往以外的令不作废）。刀一里写清比法，等仓主定。
  - 两处认所属照一个写法。

## 六、接口约定（裁判写口要用，改到这些要照这里办）

裁判那边的「军」写口（`web/tm-referee-write-army.js`：调往、换帅、改隶、整顿、军令回报）已在用，经下面这些落账、读现值；交战、募兵那几种随后接上。改实现可以；**名字、参数、返回的样子、语义要照旧**。真要改，先在汇报里写清改成什么、为什么，等仓主定；裁判那边跟着改。

```
// 改军、立军：change 照现行写法；opts 认 world、armyId、commanderId、source、reason、recordChange、failed、preview、authoritative、silentEB，
//   actorId、factionId（下令的人和此军记的所属原样，军令承接那本认「掌兵的人独掌、亲自下令」）
// 回 {ok, army, created, changed, duplicate, pending, orderId, reason, placeRejected}；落不了回 {ok:false, reason}，不抛错吞掉
TM.AIChange.Army.applyAIArmyChange(change, opts)
TM.AIChange.Army.findArmyForAIChange(G, name)            // 认对象：名、编号，认不出照主帅找（裁判的认对象在用）
TM.AIChange.Army.vacateArmiesByCommander(name, opts) / reconcileArmyCommanders(opts) / bindCommanderFromAppointment(char, post, opts)
TM.AIChange.Army.chargeRecruitment(G, army, added, change, reason, source)

// 交战
MilitarySystems.applyBattleResult(br, G)                 // tm-battle-contract.js 包过的那个：认编号去重、接战规矩、记功
MilitarySystems.validateBattleResult / consumeBattleResults / findSettledBattle / battleParticipants / ensureBattleId / turnBattleCasualties

// 调动、军令、改隶
TM.ArmyMarch.usable / start / nearby / contact
TM.ArmyMarch.plan(army, to, game) / activeOrder(army, game) / daysLeft(order)   // 裁判先算路（只算不写）、读在途的令和还要走几日
TMMapLocations.enabled(map) / read(entity, 'army', game)                    // 裁判读军驻在哪块
TM.CommandAuthority.prepare / commit / withoutCommand
TM.CommandAuthority.enabled(army)                                           // 裁判认哪支军要经军令承接
TM.CommandAuthority.holders(army) / basis(army)                             // 裁判读传令经谁；令发出以后军情变没变（照令上记的 basis 比）
GM.commandOrders                                                            // 裁判照 armyId（军的编号，没编号的用名字）认哪支军的令，读 id、requested、
                                                                            //   status、replyNotBeforeTurn、basis、report、executedTurn、text
// 发令、回报都经 applyAIArmyChange 落：发令照改军那条写（落账那段立候复的令）；回报在那条里带
// commandReceipt {orderId, decision: 'accepted'|'delayed'|'refused', by: [掌兵的人的编号], report}
// 落账器 applyAITurnChanges 的批开关 _armyActor {actorId, factionId}：army_changes 那段把它并进改军那本的 opts（裁判的写口用；
//   主写回的批照白名单拼，不带它；排未来兑现时去掉下划线开头的批开关，模型写了不作数）
TM.FactionMembership.assignArmy(army, faction, opts)
```

- 刀三、刀五并字段时，给一个读军现值的口（比如兵数、主帅、驻地各一个读法，或者一个 `view(army)`），在汇报里写明；裁判那边改去调它。你不改裁判的文件。
- 刀七改了 change 的写法（增兵分来路）、刀八改了战果的要求（要编号），在汇报里写清新写法；裁判那边跟着写。
- 每一刀都要跑 `node scripts/run-smokes.js --grep referee`，必须全过。
  - 裁判的测试因为你**有意**改了语义而红的，停下汇报：哪一支、哪一条断言、变前变后各是什么。
  - 不许改裁判的测试去迁就。

## 七、硬规矩（违反任何一条，这刀不算完）

1. 先减后修。重了的并成一份，不许再加一份来「同步」别的几份。没人读的删掉，不许留着「以后可能有用」。
2. 不加开关，不留两套：不加「默认关、零回归」的 flag，不让旧写法和新写法并存。退掉的字段读档时迁一次，之后不再写。
3. 各方一样：不许新写只认玩家那一方的逻辑。玩家那一方的现有玩法要变的，刀一里写明，等仓主定。
4. 不许把错藏起来：
   - 不写 `try{…}catch(_){}` 吞错；catch 住只打一行 `console.warn` 也不行。
   - 本来就该在的模块，不用 `typeof X === 'function'` 绕过。缺了就该报错。
   - 不用 `|| 0`、`|| 60`、`|| {}` 把「记的是 0」「没有这一项」混成一样。是数的照原数，没记的另说。
5. 存档：迁移要幂等。改过以后，存档、读档、再存，前后两份逐字相同；读一个旧档迁一次之后，再读再存不再变。旧档用天启、晚唐、绍宋三个官方剧本开的局各验一遍。
6. 测试要把代码跑起来（vm 装真文件，或 require），断言算出来的结果。每个修的毛病配一支能复现它的测试：改前红、改后绿，汇报里贴改前红的那次输出。下面这些都不许：
   - 读源码断言「里面有某段字」（`lint-smoke-source-pins` 会拦）。删掉旧写法、要证明它不再出现的，写成否定式 `ok(!src.includes(…))`。
   - 把游戏逻辑抄进测试，再测那份抄本。
   - 为了过而改旧测试的期望。旧期望真错了，在汇报里逐条说明为什么错。
   - 往 `web/scripts/arch-baselines/smoke-skip.json` 加跳过，或者 WAIVE。
   - 用 `--update` / `--record` 放宽或重录任何基线、金样。棘轮只许收紧。
7. 金样：`verify-writeback-golden.js`、`verify-runmain-golden.js` 不重录、全过。真要让它们变，停下汇报：哪一条、变前变后各是什么、为什么该变，等仓主定。
8. 新逻辑放新文件。新文件加进 `web/index.html` 的脚本区，然后在仓根跑 `node scripts/regen-derived.js` 更新派生文件。派生文件不手改。
9. 不碰这些：
   - `web/tm-referee*.js`、`web/scripts/smoke-referee-*.js`、`web/scripts/lib-referee-stub.js`、`web/scripts/lib/referee-census.js`（裁判那边在做）；
   - `docs/guanben-roleplay-20260930/`（只读）；
   - 「各方的账」那边的活（F 节），以及 `web/tm-faction-books.js`；
   - `web/tm-army-march.js`（行军已收，F 节）；
   - 官方剧本 JSON（剧本数据只出方案）；
   - 发版、热更、ship，一律不碰。
10. 中文名不翻成英文；不用 sed 整文件改写；不动行尾（`.gitattributes` 是 `* -text`，有的文件是 CRLF，比如 `tm-feudal.js`、`tm-feudal-warfare.js`、`tm-endturn-apply.js`）。改完数一下只有 LF 的行数，前后要一样。改含中文的段落，改前改后各数一次中文字数。
11. 读随便，写走账：`lint-gm-writes` 只认得 `GM.x = …` 这种写法，看不见 `army.soldiers = …`、`army.size = …`。所以退掉的字段，要贴 grep 命令和输出，证明仓里再也没有写它的地方（迁移那一处除外）。
12. 说「完成」之前，把第八节的命令实跑一遍，贴输出原文。不许写「应该没问题」「理论上能过」。

## 八、每刀的汇报格式

汇报用中文。

1. 提交号、分支。
2. 改了哪些文件（文件:行），各用一句话说改了什么。
3. 删了、并了哪些（字段或机制），各自的读处、写处怎么处理的。
4. 改了玩法的（哪怕一点点）：变前变后，仓主定过的注明哪一回定的。
5. 修的毛病各配哪支测试，贴改前红的输出。
6. 没做的、做不了的，为什么。真没有就写「无」。
7. 命令的输出原文（在 `web/` 下跑，注明的除外）：
   - `node scripts/lint-arch-all.js`
   - `node scripts/verify-writeback-golden.js`
   - `node scripts/verify-runmain-golden.js`
   - `node scripts/run-smokes.js --grep referee`，以及 `--grep army`、`--grep battle`、`--grep military`、`--grep recruit`、`--grep command`、`--grep march`、`--grep arrears`、`--grep armory`、`--grep revolt`、`--grep save`
   - `node scripts/ci-smokes.js --jobs 2`（全量，贴最后的汇总行）
   - `node scripts/regen-derived.js --check`（在仓根跑）
   - 退掉的字段：grep 命令和输出
8. 下一刀打算怎么做，写一两句，然后停下等回复。

## 九、分支与提交

- 从最新 main 开一条分支，比如 `codex/jun-jiuzhang`。一刀一个提交，提交信息照 `CONTRIBUTING.md` 第七节的「战报体」写。
- 不直接推 main，不 force-push，不用 `--no-verify`。合不合并由仓主定。
