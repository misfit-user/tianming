# 任务：各方的官对称（一期）

## 一、为什么做

仓主 12-07 定：**别的势力和玩家那一方要一样对待**。以后玩家可以随意切换到任何角色、任何势力，所以「玩家那一方」只是「当前由玩家操控的那个势力」，不能有专属的官制。

现在官制上不是这样。玩家那一方（朝廷）的任免是一条路，别的势力的任免是另一条路，两条路找位的办法不同，任免带出的后果也差一截。过回合的 AI 写的任免，不管是哪一方的人，一律走朝廷那条路，于是别的势力的人会落到朝廷的位上，还会把朝廷的人挤掉（第三节「已复现的毛病」）。这件活就是把各方的任免做成同一个样、走同一段代码。

同时有另一位在做「推演两分」的裁判写口（推2-3「人事」），它会调你交付的口（第六节「接口约定」）。接口的名字和行为照约定做，不要自己改名或改语义；觉得约定不对，在汇报里提出来。

**开工条件**：main 上已经有 `TM.FactionBooks.playerFactionId`（「各方的账」刀一交付的，全仓唯一的「谁是玩家」）。本件凡要认玩家，一律调它，不另写一份。开工时 main 上还没有它，就停下汇报，等回复。

## 二、动手前先读

- 仓根 `CLAUDE.md`（硬规矩）、`AGENTS.md`、`CONTRIBUTING.md`，以及 `web/docs/arch-guards.md`。
- 下面的行号是 12-07 main（`f9e0adcc`）上的。引 `tm-endturn-apply.js` 的几处 12-14 照当时的代码重核过（那个文件前后挪了几百行，内容没变），别的文件的没重核。动手前自己再核一遍，核出来不一样以代码为准。
- 先把第三节提到的每一段代码读完再动手。遇到两种做法：选让各方一样的那种，不选改动少的那种。
- 开工前、还没改任何东西的时候，先在 main 上跑两支金样（在 `web/` 下跑）：`node scripts/verify-writeback-golden.js`、`node scripts/verify-runmain-golden.js`，两支都要 PASS。这两支不在 CI 里，坏过一阵没人发现，12-07 才修好重录。不是 PASS 就停下，贴输出原文汇报；不许自己改金样脚本，也不许重录。
- 先跑一遍本目录的两支复现脚本（在仓根跑），看清毛病是什么样子：
  - `node docs/gefang-guan-20261207/repro-zhuangming.js`
  - `node docs/gefang-guan-20261207/repro-sirenzhanwei.js`

## 三、现状（已查实）

### 各方的官存在哪

- **玩家那一方**：官制树是 `GM.officeTree`。
- **别的势力**：
  - 旧式开局（天启、绍宋、晚唐三个官方剧本都是）：在各势力自己的 `fac.officeTree` 上，由剧本的 `factions[].officeTree` 带进来。老存档里没有的，读档时补（`web/tm-political-actions.js` :333–377）。
  - 原生开局：在 `GM.nativeWorld.offices[势力 id]` 上，另有一棵 `nativeWorld.baseOfficeTree`。
- **原生开局里，玩家那一方的 `GM.officeTree` 就是 `nativeWorld.offices[玩家势力 id]`，同一个对象**（`web/tm-start-world.js` 的 `bindOffices` :365–368，开局时 :534–539）。**这是现成的对称样子，照它的思路做。**
- **读这一面已经是各方一样的**：`TM.OfficeHolderState`（`web/tm-office-holder-state.js`）。
  - `scopes` :58 把各方的树都列出来：原生开局各势力的、`GM.officeTree`（记在玩家那一方名下）、各势力的 `fac.officeTree`、原生的 base 树。
  - `positions` :72 按位的编号、按势力找；`position` :80 只认唯一的一个。
  - `scopes` 里有一段自己认「谁是玩家」（:59–63），是全仓又一份。
- **位的编号**：
  - 天启、绍宋官方剧本里，朝廷的位一个编号都没有（153 个、169 个）。
  - 别的势力：天启 13 个位里 5 个有；绍宋 570 个位里 6 个有（大金 20 个位里 15 个没有）；晚唐全有。
  - 运行时不补编号（搜过）。没编号的位，`position` 按编号指不到；只有那一方树上只此一位时，才凭「唯一」认得出（天启各外藩都只有一个位）。

### 写：朝廷那条路

- **`onAppointment`**（`web/modules/ai-change-applier/core.js` :235）：
  - 找位用 `_findOfficePos` :190。按名模糊找：全名一样、位名含写的名、写的名含位名，三者有一就算，取树上第一个（:203）。只在 `GM.officeTree` 里找（:320），不看这个人是哪一方的。
  - 先把这个人在 `GM.officeTree` 上别的位清掉（:283 起的 `_clearOldHolders`，:318 调用）。
  - 位满了就罢掉最早上任的那个（:337–361）。
  - 后果：公库绑定交接（:242–268、:401–411）；官衔（`_offAddCharOfficeTitle`）；品级（:415）；功名门槛，擢得太骤会招言官清议、损皇威（:416–435）；赴任走位（:439–469）。
  - 树上没有这个位：职种剧本里有的，只在人身上记衔；职种也没有的，当杜撰回滚（:387–400）。
- **`onDismissal`** :483、**`onTransfer`** :691（先免后任）。
- **调它们的地方**：
  - `appointments`（:1067–1071）；
  - `office_assignments`（:1428 起，:1498–1500）；
  - `personnel_changes`（:1521 起，:1559 另调了一次 `_findOfficePos`，:1568–1569）；
  - 赴任抵达后就任（:2844）；
  - 过回合 agent 的写口 `appoint_official` / `dismiss_official`（`web/tm-endturn-agent-write-tools.js` :142–160，工具说明 :678–679）；
  - 问对下狱（`web/tm-wendui-prison.js` :311）。
- **过回合回写 `office_changes`**（`web/tm-endturn-apply.js` :2745 起）：先用 `_offResolveSeat`（`web/tm-office-system.js` :1758，打分找）定位，再走树。也只认 `GM.officeTree`。
- **按名找位的函数有三个，各找各的，都只认 `GM.officeTree`**：`_findOfficePos`（core.js :190）、`_offFindPositionByName`（tm-office-system.js :505）、`_offResolveSeat`（:1758）。

### 写：别的势力那条路

- **NPC 政治行动的任免**：`office_change`（`web/tm-political-actions.js` :149–155）→ `_npcPersonnel`（`web/tm-npc-decision.js` :1298）。
  - 按位的编号找（`_npcPosition` :1273 → `OfficeHolderState.position`），哪一方的树都认。
  - 要经办人有任免之权（`_npcAuthority` :1276）。
  - 落账用 `tm-office-system.js` 里的几个底层函数：`_offAppointCharacter` :562、`_offVacatePersonSlot` :666、`_offAddCharOfficeTitle` :456、`_offRemoveCharOfficeTitle` :484。
  - 只改在任名单和官衔。不带公库交接、品级、赴任。
- **死代码**：`web/tm-faction-action-engine.js` 的 `_applyOffice` :471 调 `onAppointment`，但走不到。`applyDecision` :1317 把 `office_change` 交给政治行动那层后就 return 了。

### 离任

- **死**：
  - 原生开局：各方的树都清（`web/tm-ai-apply-deaths.js` :67–69，`_offVacateByCharId`）。
  - 旧式开局：只清 `GM.officeTree`（:71–83）。:66 调的 `PostTransfer.cascadeVacate`（`web/tm-dynamic-systems.js` :203–224）也只清 `GM.officeTree`。
- **下狱、罢官、出奔**：经 `PostTransfer.cascadeVacate`（`web/tm-endturn-apply.js` :1230、:2991，`web/tm-revolt-band.js` :530），只清 `GM.officeTree`。

### 已复现的毛病（本目录两支脚本）

1. **撞名**（`repro-zhuangming.js`）：
   - 后金孔有德任「总兵」，经 `onAppointment` 落成了明的「东江总兵」，毛文龙被当成「额满」罢掉。
   - 写全名「汉军总兵」（后金自己树上的位），后金那棵树不动，只在人身上记个衔，事件写「官制未同步」。
   - 官方剧本里会撞上大宋的位：绍宋 大越李朝 26 个位里 11 个（吏部、户部、礼部尚书，知枢密院事……），西军（关陕）13 个里 6 个（各路经略安抚使与大宋同名），大夏 3 个，高丽 3 个。天启外藩的位名不撞，但 AI 写「总兵」「巡抚」这类泛称，就撞上朝廷树上第一个含这两个字的位。
2. **死人占位**（`repro-sirenzhanwei.js`）：旧式开局里皇太极病故，后金那棵树上「后金汗」仍挂着他，读模型照算他在任。这个位因此补不了人，`_npcPersonnel` 见没有缺额就拒（:1314）。

### 其他直接写在任名单的地方

下面是 grep 出来的，不全，你要自己搜全，`pos.holder = …`、`actualHolders.push(…)`、经别名变量的写法都要找：

- 玩家的铨选面板：`web/tm-office-panel.js` :228（`_offPickerConfirm`）。
- 诏令任官：`web/tm-endturn-edict.js` :560、:616、:750。
- 科举授官：`web/tm-keju-runtime-keyi.js` :1521、:2011、:2146。
- 世袭承袭：`web/tm-economy.js` :581、:683、:711、:805、:812。
- 其余：`tm-char-autogen.js` :920，`tm-office-fallback.js` :61，`tm-patches-start.js` :2138，`tm-office-runtime.js` :1898，`tm-circuit-governor-effects.js` :86，`tm-mechanics.js` :1114、:1145，`tm-endturn-apply.js` :1364、:2243–2256、:3250–3263、:3523–3537，`tm-office-reform.js` :213。
- 官制改革（设署设职 `create_office`）也只认 `GM.officeTree`：`tm-endturn-agent-write-tools.js` :643，`tm-endturn-apply.js` :2746。

### 认「人是哪一方」

- 原生开局按 `ch.factionId`。旧式开局按 `ch.faction`，写的是势力全名。三个官方剧本里每个人的 `faction` 都是势力全名；天启 217 人里 111 人另有 `factionId`。
- 老夹具里有把党当势力的：`web/scripts/verify-writeback-golden.js` 的夹具，`facs` 里是「东林」「浙党」，都没有 id；韩旷写 `faction: '东林'`，周延儒没写 `faction`。

## 四、一期做完是这个样子

1. 找位只在「这件任免属于哪一方」的那棵树里找。别的势力的人不会落到朝廷的位上，也不会把朝廷的人挤掉。
2. 每个官位都有稳定的编号，各方的位都能按编号指到。
3. 任、免、调走同一段代码，后果各方一样算。要靠某本账才有的后果（功名门槛招来的言官清议、皇威），那一方有这本账才算；没有就在回执里写明没算、为什么，绝不算到玩家头上。
4. 人离任（死、下狱、改投、流放、致仕），各方树上的位一起清。
5. 写回认「哪一方」：任免的那一行可以写明 `faction`、`positionId`。认不出、对不上就不落，写明原因。
6. 玩家那一方的行为逐字不变，用金样加对拍证明（见第七节第 7 条）。
7. 玩家的铨选面板、诏令任官、官制改革、科举授官、世袭承袭、切换势力：一期只出方案（第六刀），不写代码。

## 五、分刀

一刀一事，每刀一个提交。做完一刀就停下，按第八节汇报，等回复再开下一刀。刀一要紧（撞名是现成的毛病，正在玩的存档会碰上）；刀三、刀五是裁判写口等着接的。

### 刀一：撞名（找位只在那一方的树里）

新建 `web/tm-faction-offices.js`，对外是 `TM.FactionOffices`：

- **`factionOf(G, who)`**：这个人是哪一方。
  - 有 `factionId` 按它认；没有就拿 `faction` 跟 `G.facs` 的 id、全名逐字比。
  - 认出来：`{ok:true, faction:<势力 id>}`。
  - `faction` 没写，或写的不是任何势力（比如党派名）：`{ok:true, faction:null, why:'未写' | '不是势力：<原文>'}`，即「无所属」。两种分开报。
  - 认出多个（同名势力）、或 `factionId` 指向不存在的势力：`{ok:false, code, reason}`。
- **`trees(G)`**：各方的树，直接用 `TM.OfficeHolderState.scopes`。`scopes` 里自己认玩家的那段（:59–63）改成调 `TM.FactionBooks.playerFactionId`。换之前先写测试，证明两者在三个官方剧本、一个原生开局、两个金样夹具上认出的是同一个势力（比的是认出的是不是同一个，不是返回的形式）；认得不一样的，停下汇报。
- **`seat(G, {faction, dept?, position})`**：只在 `faction` 那一方的树里找。
  - 找法照旧：用 `_findOfficePos` 那套（全名、含名、被含名，有 dept 先按 dept 找），只是把树换成那一方的。这样玩家那一方找出来的结果逐字不变。
  - 找到：`{ok:true, seat:{faction, positionId, dept, position, pos, node}}`。这一刀 `positionId` 可以是空的，刀二补齐。
  - 那一方没有树：`{ok:false, code:'no-tree', reason}`。
  - 找不到：`{ok:false, code:'no-seat', reason, candidates}`。candidates 先列那一方树上名字相近的位，再列别的势力树上同名的位，注明是哪一方的。
- **无所属的人，又没写哪一方**：用同一套找法（全名、含名、被含名，有 dept 先按 dept）在各方的树里各找一遍。
  - 只有一方找得到：就是那一方。
  - 几方都找得到：`{ok:false, code:'ambiguous-faction', candidates}`，各方找到的位都列出来。
  - 都找不到：`no-seat`。
  - 不许因为「没写」就当玩家那一方的事办。
  - 为什么不只认全名：现在不管哪一方的人，都是用这套找法在朝廷的树里找位。无所属的人只要改成只认全名，玩家那一方的找位结果就变了（第七节第 7 条的对拍会变）。含名、被含名会撞错位，归第六刀出方案，一期不改。

改朝廷那条路的找位，人是哪一方就在哪一方的树里找：

- `onAppointment`（core.js :318 清旧位、:320 找位）、`onDismissal`（:483）、`onTransfer`（:691）；
- `personnel_changes` 里那处（:1559）；
- 过回合回写 `office_changes`（tm-endturn-apply.js :2745 起）：`_offResolveSeat` 的打分照旧，树换成那一方的。

找到之后：

- **位在玩家那一方**：后面照旧走原来那段，逐字不变。
- **位在别的势力**：这一刀先用别的势力那条路的底层落：`_offAppointCharacter`、`_offVacatePersonSlot`、`_offAddCharOfficeTitle`、`_offRemoveCharOfficeTitle`，跟 `_npcPersonnel` 落的一样。
  - 不查经办人之权。过回合 AI 写的是已经发生的事，没有经办人。
  - 原生开局下，`_offAppointCharacter` 要过 `NativeWorld.officePermission`（tm-office-system.js :566）。怎么过，读代码后在汇报里说明，不许塞一个假经办人凑过去。
  - 朝廷才有的后果（:416–435 的言官清议、皇威），这一刀对别的势力一律不算，更不许算到玩家头上。刀三再把后果并成一样的。
- **那一方没有这个位**：照旧只在人身上记衔，或回滚杜撰的衔（:387–400 那两支）。事件和返回值写明「某方没有某位，没落官制」。**绝不落到别方的树上。**

`onAppointment` 等的返回值加上 `faction` 和 `seat`（位在哪一方、哪个位），回执要用。

**验收**（每支都是 vm 装真文件、跑出结果再断言，参考本目录两支复现脚本的装法）：

1. 后金孔有德任「总兵」：明的东江总兵还是毛文龙，没人被罢；返回写明后金没有这个位。
2. 后金孔有德任「汉军总兵」（后金树上的位）：落在后金的树上，在任名单、官衔都对；玩家的皇威、清议，一个数不动。
3. 绍宋官方剧本：大越李朝的一个人任「吏部尚书」，落在大越李朝的树上，大宋的吏部尚书不动。
4. 无所属的人任一个只有朝廷有的位：落朝廷。任一个朝廷、大越李朝都有的位：不落，候选列两方。
5. 朝廷的人任、免、调朝廷的位：跟改前逐字一样。
6. 每支都有落不了的情形，断言没落、原因对、各方树上一个字没动。
7. `verify-writeback-golden.js`、`verify-runmain-golden.js` 不重录、全过；`smoke-office-*`、`smoke-appoint*`、`smoke-personnel-*` 全过。
8. 巨石不长：`core.js` 现在 2992 行，过 3000 行守卫就红；新逻辑放 `tm-faction-offices.js`，`core.js` 只减不增。

### 刀二：每个位一个编号

- 没编号的位补编号：新开局、读档各迁一次。
  - 确定：同一份剧本、同一个存档，每次补出来的编号一样。不许用随机数和时间。
  - 幂等：已有的编号一个不动，迁两次跟迁一次一样。
  - 不撞：编号在全世界唯一，或者对外一律用「势力 + 编号」做键。选哪种，在汇报里说理由。
- `seat` 支持 `{faction, positionId}`。
- 别的势力那条路因此也指得到原来没编号的位（绍宋大金 20 个位里 15 个没编号，现在政治行动的任免指不到它们）。
- 迁过之后，存档、读档、再存，前后两份存档逐字相同；读一个旧档迁一次之后，再读再存不再变。

**验收**：三个官方剧本加一个原生开局：迁移后每个位都有编号、不重；迁两次结果一样；存读档逐字相同；绍宋大金的政治行动能按编号任到原来没编号的位（真跑一遍 `_npcPersonnel`）。

### 刀三：并成一条任免的路

- **`TM.FactionOffices.appoint / dismiss / transfer`**：任、免、调只有这一段代码。
  - `onAppointment`、`onDismissal`、`onTransfer` 改成调它。是改旧代码，让它调通用的那段，不是在旁边另抄一份。
  - `_npcPersonnel` 落账的那段也改调它。经办人之权的检查留在 `_npcPersonnel` 自己那层，不挪进来。
  - 刀一给别的势力临时用的那段删掉，改调它。
- **后果分两类**：
  1. 各方都有的：在任名单、交接记录（holderHistory）、官衔、额满罢最早上任的、公库绑定交接、品级、赴任走位。各方一样算。
  2. 要靠某本账的：功名门槛招来的言官清议和皇威。那一方有这本账才算；现在只有玩家那一方有。没有就不算，在回执的 `skipped` 里写明「某方没有皇威，不算」。
- **回执**：`{ok, changed, faction, positionId, position, before:{holders}, after:{holders}, evicted, skipped:[{what, reason}], reason}`。

**验收**：

- 玩家那一方：金样不重录、全过。
- 别的势力：任一个人，在任名单、官衔、公库绑定、赴任四样都落，皇威、清议一个数不动、`skipped` 写明；位满时罢最早上任的，被罢的人官衔也撤掉；免、调各一遍。
- 旧式开局（`fac.officeTree`）、原生开局（`nativeWorld.offices`）各测一遍。
- grep 清单：仓里不再有第二段「把人放进位、把人撤出位」的代码绕开这条路。第三节「其他直接写在任名单的地方」归第六刀出方案，不在此列，但要逐条登记。贴出 grep 命令和输出。

### 刀四：离任各方都清

- 死、下狱、改投（出奔、投敌、自立）、流放、致仕：这个人在各方树上的位一起清（`TM.FactionOffices.leaveAll`）。
- 旧式开局现在只清 `GM.officeTree`（tm-ai-apply-deaths.js :71–83，`PostTransfer.cascadeVacate` tm-dynamic-systems.js :203–224）；原生开局各树都清（:67–69）。两边并成一段，都调 `leaveAll`。
- 已存的档里，别的势力树上挂着的死人：读档迁移时清一次，幂等，每清一个记一行事件。

**验收**：

- `repro-sirenzhanwei.js` 那个情形改成测试：皇太极病故后，后金汗位空出，政治行动能任人补上。
- 三个官方剧本加一个原生开局：各方各死一个在任的人，所有树上都不再有他；下狱、改投、流放、致仕各一遍。
- 玩家那一方金样不变。

### 刀五：写回认「哪一方」

- `office_assignments` 每条可带 `faction`、`positionId`、`characterId`；`office_changes` 的任免几样（appoint、dismiss、transfer、promote、demote）同。
  - 不带 `faction`：照刀一的规矩，人是哪一方就是哪一方。
  - 带了：只在那一方的树里找。人有所属、又不是那一方的，严格预检拒，回执说「先写改投」。
  - 带了 `positionId`：按编号找，`faction` 也要对得上。
- **严格预检**（`_strictValidation`）要拒：认不出的势力、那一方没有这个位、名字在那一方撞多个位（给候选）、人不是那一方的、编号和名字对不上。原因写明，**绝不落到玩家的树上**。
- `G._turnReport` 里：别的势力的任免条目带 `faction`（势力 id）和 `positionId`；玩家那一方的条目照旧，不加字段，金样不变。
- 巨石不长：`core.js`、`tm-endturn-apply.js` 只减不增（`tm-endturn-apply.js` 现在 4667 行，看 `arch-guards` 的预算）。

**验收**：

- 新 smoke：同一批里玩家一条、别的势力两条（旧式开局、原生开局各一），各落各的树，玩家的树不动。
- 坏的（认不出的势力、没这个位、撞多个、人不是那一方的）整批不落，原因写对。
- 金样不重录、全过。

### 刀六：只出方案，不写代码

- 写进 `docs/gefang-guan-20261207/`，写完停下等审。方案要回答：
  - 玩家的铨选面板、诏令任官、官制改革（设署设职）、科举授官、世袭承袭，以及第三节其余直接写在任名单的地方，怎么都改走这一条路，怎么做到各方一样。
  - 玩家切换势力时，「玩家那一方的树」怎么跟着换（原生开局已经是同一个对象，tm-start-world.js :365–368、:534–539）。
  - 同一棵树里含名撞上多个位（写「侍郎」，礼部有左、右侍郎；写「总兵」，朝廷有十来个总兵），现在取树上第一个，可能挤掉不相干的人。一期不改，因为改了玩家那一方的找位结果会变（对拍会变）。方案里给出怎么改、对拍怎么处理。
  - 无所属的人任了某一方的官，要不要就此记为那一方的人；有所属的人被别的势力任官（先改投再任，还是任官即改投）。
  - 分几刀，每刀怎么验收。

## 六、接口约定（裁判写口会调，名字和行为照这个做）

```
TM.FactionOffices.factionOf(G, who)        → {ok:true, faction:<势力 id>|null, why?} | {ok:false, code, reason}
TM.FactionOffices.seat(G, {faction, positionId})          // 刀二起
TM.FactionOffices.seat(G, {faction, dept?, position})     // 刀一起
                                           → {ok:true, seat:{faction, positionId, dept, position, holders:[{characterId, name}], establishedCount, vacancyCount}}
                                           | {ok:false, code, reason, candidates:[{faction, positionId, dept, position}]}
TM.FactionOffices.appoint(G, seat, who, {concurrent?, acting?, reason, source})   → 回执   // 刀三
TM.FactionOffices.dismiss(G, seat, who, {reason, kind, source})                   → 回执   // 刀三
TM.FactionOffices.transfer(G, fromSeat, toSeat, who, {reason, source})            → 回执   // 刀三
TM.FactionOffices.leaveAll(G, who, {reason, kind})                                → 回执   // 刀四
  回执：{ok, changed, faction, positionId, position, before:{holders}, after:{holders}, evicted:[…], skipped:[{what, reason}], reason}

applyAITurnChanges({_strictValidation:true, office_assignments:[{faction?, characterId|name, positionId | dept+post, action:'appoint'|'dismiss'|'transfer', fromPositionId?, concurrent?, acting?, toLocation?, reason}]})   // 刀五
```

`G._turnReport` 里：别的势力的任免条目带 `faction`（势力 id）和 `positionId`；玩家那一方的条目照旧，不加字段，金样不变。

## 七、硬规矩（违反任何一条，这刀不算完）

1. 认不出是哪一方，或那一方没有这个位：失败，写明原因。**绝不**默认落到玩家的树、第一个势力，或任何「兜底」的树上。没落就是没落：返回 `ok:false`，不许返回成功却什么也没写。
2. 不许把错藏起来：
   - 不写 `try{…}catch(_){}` 吞错；catch 住只打一行 `console.warn` 也不行。
   - 本来就该在的模块，不用 `typeof X === 'function'` 绕过。缺了就该报错。
   - 不用 `|| ''`、`|| null` 把「认不出」当成「无所属」。无所属只有两种：`faction` 真没写，或写的不是任何势力。两种分开报。
   - 不用 `Math.max(0, …)` 之类悄悄夹掉对不上的数。
3. 不加开关，不留两套：不加「默认关、零回归」的 flag，不让旧代码和新代码两套并存。玩家专用的那段要改成调通用的那段：是改旧代码，不是在旁边另加一段。
4. 改旧代码、迁存档数据，是这件活本身，不是要回避的风险。不要因为「可能有回归」就只加新代码不改旧的，也不要停下来问要不要做。回归靠金样、对拍和测试兜住，你要做的是把它们跑全。
5. 不偷工：每刀都要覆盖到下面这些，每样都有测试：
   - 旧式开局（`GM.officeTree` 加 `fac.officeTree`）和原生开局（`nativeWorld.offices`）；
   - 玩家那一方，加至少一个别的势力；
   - 任、免、调三样；
   - 三个官方剧本里与这刀有关的情形（撞名的位、没编号的位、挂着死人的位）。

   做不了的写进汇报的「没做」，说明原因，不许不提。
6. 测试要把代码跑起来（vm 装真文件，或 require），断言算出来的结果。每支测试除了能落的，还要有落不了的情形（认不出、没有这个位、撞多个、人不是那一方的），断言没落、原因对、各方树上一个字没动。下面这些都不许：
   - 读源码断言「里面有某段字」（`lint-smoke-source-pins` 会拦）；
   - 把游戏逻辑抄进测试，再测那份抄本；
   - 为了过而改旧测试的期望。旧期望真错了，在汇报里逐条说明为什么错；
   - 往 `web/scripts/arch-baselines/smoke-skip.json` 加跳过，或者 WAIVE；
   - 用 `--update` / `--record` 放宽或重录任何基线、金样。棘轮只许收紧。
7. 玩家那一方逐字不变，金样和对拍两样都要：
   - 金样：`verify-writeback-golden.js`、`verify-runmain-golden.js` 不重录，全过（开工前先在 main 上跑过，见第二节）。
   - 金样只是一张粗网，碰不到你要改的找位和任免。写回金样把落账器 `applyAITurnChanges` 换成了桩，夹具里的 `office_assignments` 只记了「交给落账器 1 条」，`personnel_changes` 只原样抄进本回合的记录，树一个字没动；`office_changes` 那条也只走了找不到位的退路（夹具没装 `tm-office-system.js`，树上也没有礼部），只改了人物的官衔。开局金样只录 AI 那几次调用的提示词和解析结果，罐头回答里 `personnel_changes` 是空的。
   - 所以玩家那一方要另做对拍。先写对拍脚本，在没改过的 main 上把玩家那一方的这些情形跑一遍，结果录成夹具：任、免、调、升、降；全名、含名、被含名找位，带 dept 和不带；额满罢最早上任的；功名门槛招来的清议和皇威；死、下狱、改投、流放、致仕离任；事件簿和 `G._turnReport` 的条目；旧式开局、原生开局各一遍。脚本和夹具单独一个提交，在第一处改动之前，不夹带别的改动，汇报里给出这个提交号。之后每刀断言逐字一样。每刀验收里说到金样的地方、写「跟改前逐字一样」的地方，都连这支对拍一起算。
   - 修撞名真要让金样或对拍变，就停下汇报：哪一条、旧结果为什么错，等仓主定，不许自己重录。
8. 新逻辑放新文件。新文件加进 `web/index.html` 的脚本区，然后在仓根跑 `node scripts/regen-derived.js` 更新派生文件。派生文件不手改。
9. 不碰这些：
   - `web/tm-referee*.js`、`web/scripts/smoke-referee-*.js`、`web/scripts/lib-referee-stub.js`（裁判那边在做）；
   - `docs/guanben-roleplay-20260930/`；
   - 「各方的账」那边的文件（`web/tm-faction-books.js` 等）：只调，不改。要改，在汇报里提；
   - 发版、热更、ship，一律不碰。
10. 中文名不翻成英文；不用 sed 整文件改写；不动行尾（`.gitattributes` 是 `* -text`）。改含中文的段落，改前改后各数一次中文字数。
11. 读随便，写走账：`lint-gm-writes` 只认得 `GM.x = …` 这种写法，看不见 `pos.holder = …`、`pos.actualHolders.push(…)`。所以刀三的 grep 清单是验收的一部分，不是可选项。
12. 说「完成」之前，把第八节的命令实跑一遍，贴输出原文。不许写「应该没问题」「理论上能过」。

## 八、每刀的汇报格式

汇报用中文。

1. 提交号、分支。
2. 改了哪些文件（文件:行），各用一句话说改了什么。
3. 旧式开局、原生开局，玩家那一方、别的势力：各自怎么落的，各对应哪支测试。
4. 没做的、做不了的，为什么。真没有就写「无」。
5. 命令的输出原文（在 `web/` 下跑，注明的除外）：
   - `node scripts/lint-arch-all.js`
   - `node scripts/verify-writeback-golden.js`
   - `node scripts/verify-runmain-golden.js`
   - 玩家那一方的对拍（第七节第 7 条）：命令和输出，外加录夹具那个提交号
   - `node scripts/run-smokes.js --grep office`，以及 `--grep appoint`、`--grep personnel`、`--grep political`、`--grep npc`、`--grep native`、`--grep death`
   - `node scripts/ci-smokes.js --jobs 2`（全量，贴最后的汇总行）
   - `node scripts/regen-derived.js --check`（在仓根跑）
   - 本目录两支复现脚本（在仓根跑）：改完之后的输出
   - 从刀三起：直接写在任名单的 grep 命令和输出
6. 下一刀打算怎么做，写一两句，然后停下等回复。

## 九、分支与提交

- 从最新 main 开一条分支，比如 `codex/gefang-guan`。一刀一个提交，提交信息照 `CONTRIBUTING.md` 第七节的「战报体」写。
- 不直接推 main，不 force-push，不用 `--no-verify`。合不合并由仓主定。
