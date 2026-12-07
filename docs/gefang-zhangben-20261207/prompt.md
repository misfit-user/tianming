# 任务：各方的账对称（一期）

## 一、为什么做

仓主 12-07 定：**别的势力和玩家那一方要一样对待**。以后玩家可以随意切换到任何角色、任何势力，所以「玩家那一方」只是「当前由玩家操控的那个势力」，不能有专属的账。

现在财政上不是这样：玩家那一方（朝廷）有一整套账，别的势力只有一个库，而且不同剧本的记法还不一样。这件活就是把各方的账做成同一个样、走同一段代码。

同时有另一位在做「推演两分」的裁判写口（推2-2「钱粮」），它会调你交付的口（第六节「接口约定」）。接口的名字和行为照约定做，不要自己改名或改语义；觉得约定不对，在汇报里提出来。

## 二、动手前先读

- 仓根 `CLAUDE.md`（硬规矩）、`AGENTS.md`、`CONTRIBUTING.md`，以及 `web/docs/arch-guards.md`。
- 下面的行号是 12-07 main（`20a1f4bf`）上的。动手前自己再核一遍，核出来不一样以代码为准。
- 先把第三节提到的每一段代码读完再动手。遇到两种做法：选让各方一样的那种，不选改动少的那种。
- 开工前、还没改任何东西的时候，先在 main 上跑两支金样（在 `web/` 下跑）：`node scripts/verify-writeback-golden.js`、`node scripts/verify-runmain-golden.js`，两支都要 PASS。这两支不在 CI 里，坏过一阵没人发现，12-07 才修好重录。不是 PASS 就停下，贴输出原文汇报；不许自己改金样脚本，也不许重录。

## 三、现状（已查实）

### 玩家那一方（朝廷）

- **公库与私库**：公库是 `GM.guoku`，私库是 `GM.neitang`。两本账挂在全局上，不挂在势力上。
  - 账本是 `ledgers.{money,grain,cloth}`，含 stock、thisTurnIn/Out、sources/sinks、deficit 等。
  - 标量 money/grain/cloth/balance 是镜像。见 `tm-fiscal-engine.js` 的 `ensureGuoku` :1110 和 `syncAccountScalars` :1131。
- **地方库**：各地块上的 `publicTreasury`，另有 `fiscal.ledgers` 做镜像。这一块已经是各方一样的：
  - 财政写回里写 `province:X` 时，会在各方的地里一起找（`tm-ai-change-pathutils.js` 的 `_findDivisionByNameFuzzy` :325）。
  - 找到后记到那块地的主人名下（`modules/ai-change-applier/fiscal-posting.js` 的 `factionFor` :31）。
- **收支写回 `fiscal_adjustments`**：落账在 `modules/ai-change-applier/core.js` :1618–1947，预检在 `reconcile.js` :1074。
  - target 只认 `guoku` / `neitang` / `province:X`，其中 guoku、neitang 写死是玩家的。
  - 别名表有三处，必须逐字一致：`core.js` :1636、:1702，`reconcile.js` :832。
  - 落账经 `fiscal-posting.js` 的 `postStock` :111，记期账、科目、对账。没有地块时，`factionFor` 取的是玩家那一方。
- **年例**：`recurring:true` 的条目挂在 guoku/neitang 的 `extraIncome`/`extraExpense` 上，每回合结一次。结的代码有两份，几乎一样：
  - `tm-guoku-engine.js` 的 `_applyRecurringFiscalEntries` :738，调用处在 :795 和 :989。
  - `tm-neitang-engine.js` 的 `_applyRecurringFiscalEntries` :433，由 `monthlySettle` :478 调用。
  - 两份有细微差别：scope 一个是 central、一个是 internal；库存为负时出账的算法也不同。
- **改税**：`tax_reforms` 调 `FiscalEngine.applyPlayerTaxReform`（`tm-fiscal-engine.js` :2933），只改玩家那一方。统一记账下它写的是 `payer.fiscalConfig.taxList`。
- **币制、央地调拨**：`currency_adjustments`、`central_local_actions` 经 `core.js` :865 的 `_applyAIStructuredPolicyActions` 交给 `EdictParser`，走的是玩家的诏令。调拨单由 `tm-fiscal-engine.js` 的 `createTransferOrderAtomic` :469 建。
- **征税之权打折**（默认关）：`reconcile.js` 的 `_applyTaxAuthorityGate` :507，只认玩家的官制。

### 别的势力

- **账**：只有一个公库 `fac.treasury`。有的势力还有私库：原生开局的叫 `fac.privateTreasury`；剧本声明了公账的叫 `fac.innerTreasury`（`tm-public-treasury.js` 的 `locate` :42）。都没有年例、税制、币制和调拨。
- **四种记法**：
  1. **旧式数字**（天启七年、绍宋官方剧本）：`fac.treasury = {money, grain, cloth, …}`，全是数字。每回合由 `tm-faction-npc-guoku.js` 的 `_computeFiscalCycle` :104 走旧式分支，直接写 `fac.treasury.money`（:118、:130）。欠账记在 `fac._fiscalDebt`，只记银。
  2. **tm-fiscal-profile/1**：同一文件的 `_runResourceFiscalCycle` :76，每回合整个换掉 `fac.treasury`（:95），欠账记在 `fac._scenarioFiscalDebt`。官方剧本里没有单用这种的，用夹具测。
  3. **统一记账**（晚唐官方剧本，`fiscalConfig.accounting.schema = tm-fiscal-ledger/2`，42 个势力都有 fiscalProfile）：以 `fac.treasury.ledgers` 为准（`_authoritativeStock`）。每回合由 `CascadeTax.settleFactionBudget`（`tm-fiscal-engine.js` :1017，`budgetAccount` :903）结。晚唐还声明了公账 `tm-public-treasury/2`（`PublicTreasury.transfer/spend`，`tm-public-treasury.js` 的 `transact` :118）。
  4. **原生开局**：`GM.nativeWorld.accounts` 指向 `f.treasury` / `f.privateTreasury` 的 ledgers；玩家那一方的账户映射成 `GM.guoku` / `GM.neitang`（`tm-native-fiscal-adapter.js` 的 `treasury` :34）。**这是现成的对称样子，照它的思路做。** `NativeFiscal.transfer` :583 只认玩家那一方。
- **直接改别的势力库的地方**（都要改走统一写口）。下面是 grep 出来的，不全，你要自己搜全，`t.money = …` 这类经别名变量的写法也要找：
  - `tm-faction-npc-guoku.js` :95、:118、:130。
  - `tm-faction-action-engine.js` :415（`_applyEdict`）、:516–520（`_applyFiscal`）。`_applyFiscal` 另写的 `fiscalPolicy.longTermIncomeDelta`、`derivedEconomy.llmIncomeDelta` 没有任何地方读，是死账。
  - `tm-faction-npc-intervention.js` :39–42。
  - `tm-faction-npc-llm-decision.js` :968、:1000。
  - `tm-captive-court.js` :159–160。
  - `tm-fiscal-engine.js` :904（`budgetAccount` 建账）。
- **绕过账本的口子**：过回合的 AI 能用 `faction_updates` 的「任何字段」整个改写别的势力的 treasury。
  - 提示词在 `tm-endturn-ai.js` :2410。
  - 落在 `core.js` :1952，经 `tm-ai-change-narrative.js` 的 `_mergeUpdatesToEntity` :820。
  - 路径禁区 `tm-ai-change-pathutils.js` 的 `_isPathBlocked` :723 没有拦 `facs.*.treasury`。
- **「谁是玩家」各处各算各的**：
  - `fiscal-posting.js` 的 `factionFor` :31。
  - `tm-public-treasury.js` 的 `playerId` :38。
  - `tm-fiscal-engine.js` 的 `budgetFaction` :651。
  - `tm-military-arrears.js` 的 `playerId` :11。
  - `tm-faction-npc-*.js` 里另有四份 `_resolvePlayerFactionNames`。

## 四、一期做完是这个样子

1. 每个势力（包括玩家那一方）都有同样的账：公库、私库、地方库。剧本没给私库的势力就是没有，要报明「没有」，不凭空造。每本账都跟 `GM.guoku` 是同一个样的账本，标量是镜像。
2. 只有一处知道「玩家那一方的公库是 `GM.guoku`、私库是 `GM.neitang`」，就是新模块 `TM.FactionBooks`。别处一律经它取账，不再各自判断谁是玩家。以后切换势力，只改这一处。
3. 写各方账的地方（收、支、调拨、年例）走同一个写口，语义跟玩家那一方现在完全一样。是同一段代码，不是抄一份。
4. 财政写回认「哪一方」；各方的年例每回合用同一段代码结；同一方的两本账之间能调拨。
5. 玩家那一方的行为逐字不变，用金样加对拍证明（见第七节第 7 条）。别的势力每回合自己结算出来的数目不变，用迁成账本前后的对拍证明。
6. 税制、币制挂到各方：一期只出方案（第六刀），不写代码。

## 五、分刀

一刀一事，每刀一个提交。做完一刀就停下，按第八节汇报，等回复再开下一刀。刀一到刀三最要紧，裁判写口等着接。

### 刀一：各方的库一个入口（只读，行为零变化）

新建 `web/tm-faction-books.js`，对外是 `TM.FactionBooks`：

- **`playerFactionId(G)`**：全仓唯一的「谁是玩家」。这刀只让新代码用它，同时写测试证明：在四种记法的剧本上，它和第三节列的那几处认出的是同一个势力（各处返回的形式不同，有的给对象、有的给名字，比的是认出的是不是同一个）。旧的那几处换不换放到后面的刀，换就一处一处换，每处配测试。
- **`resolve(G, ref)`**：按势力 id 或全名认。认不出、或同名有多个，返回 `{ok:false, code, reason}`。不做模糊匹配，不兜底成玩家。
- **`account(G, ref, code)`**：`code` 跟 `fiscal_adjustments` 的 target 是同一套写法：`guoku` | `neitang` | `province:<地名或 id>`。
  - 有这本账：返回 `{ok:true, book, isPlayer, label}`，`label` 写成「势力名·公库 / 私库 / 地名」。
  - 没有这本账（比如那一方没有私库，或那块地不属于那一方）：返回 `{ok:false, code, reason}`。
- **`stock(G, ref, code, resource)`**：读库存。账本以 stock 为准，旧式数字读数字。读不到就抛错，不返回 0。

再回答一个设计问题（只答，不做）：玩家那一方的 `fac.treasury` 要不要跟 `GM.guoku` 成同一个对象（原生开局就是这么做的，读档时重新绑）？给意见和理由。

**验收**：
- 四种记法各有一支真跑的 smoke：vm 装真文件，数据用 `scenarios/` 下的官方剧本，或现成夹具（参考 `web/scripts/smoke-native-fiscal-consumers.js`、`smoke-faction-npc-guoku.js`、`smoke-fiscal-unified-budget.js`）。断言各势力各本账的读数跟现状一致。
- `lint-arch-all` 全绿，全量 smoke 结果不变。

### 刀二：各方的账同一个样，写口统一

- **迁成账本**：每个势力的公库、私库都成账本，跟 `GM.guoku` 一个样，标量做镜像。
  - 新开局、读档时各迁一次，迁移幂等，数目一分不变。
  - 旧的欠账字段（`fac._fiscalDebt`、`fac._scenarioFiscalDebt`）跟账本的 deficit 合成一本账：迁移时搬过去，之后只记 deficit；旧字段做镜像，给还在读它们的地方用。
  - 迁过之后，存档、读档、再存，前后两份存档逐字相同；读一个旧档迁一次之后，再读再存不再变。
- **统一写口 `TM.FactionBooks.post(G, ref, code, {kind, resource, amount, tag, name})`**，`kind` 是 `'income'` 或 `'expense'`。记账语义：
  - 入账：stock、available、thisTurnIn、sources，再加 FiscalStatement 明细。
  - 出账不够：拨到见底，欠的记到 deficit 和 `sinks[tag+'_欠']`，跟 `tm-fiscal-engine.js` 的 `deductFromLedger` :1091 一个语义。
  - 做法是把那几行搬进 FactionBooks、让 FiscalEngine 调它，不是再抄一份。
- **改写各处**：第三节列的、以及你自己搜出来的，所有直接改势力库的地方都改走 `post`。四种记法的每回合结算（`tm-faction-npc-guoku.js` 的三个分支、`CascadeTax.settleFactionBudget`、原生的 `NativeFiscal.npc`）都照账本记。

**验收**：
1. **对拍**：写一个对拍脚本，用天启、绍宋、晚唐三个官方剧本和一个原生开局，各跑 5 回合的势力财政结算。改动前在 main 上录一份，改动后比：各势力的公库、私库，银、粮、布，逐回合相同。
2. **grep 清单**：仓里再也 grep 不出绕开 FactionBooks 直接写势力库的地方。贴出 grep 命令和输出；允许出现的只有 FactionBooks 本身，以及你在汇报里登记、写明理由的地方。
3. 存读档逐字相同。
4. `lint-arch-all`、全量 smoke 全绿，金样一个不动。

### 刀三：财政写回认「哪一方」

- **加 `faction`**：`fiscal_adjustments` 的每条可以带 `faction`（势力 id 或全名）。
  - 不带，或者带的就是玩家那一方：跟现在一模一样（金样加对拍证明，见第七节第 7 条）。
  - 带别的势力：`guoku`、`neitang`、`province:X` 分别落到那一方的公库、私库、地方库。走同一段代码，以下全都一样：
    - 一次性的立即入账；
    - 不够时拨到见底、记欠；
    - 裁减用度闸、金额相称闸；
    - 事件簿和 `G._turnReport`（条目带 faction）；
    - 最后落到 `FactionBooks.post`。
- **严格预检**（`_strictValidation`）要拒：认不出的势力、那一方没有这本账、地块不属于那一方。原因写明，**绝不落到玩家的库上**。
- **堵口子**：`faction_updates` 和万能路径都写不了 `facs.*.treasury` / `privateTreasury` / `innerTreasury`（改 `tm-ai-change-pathutils.js` :723、`tm-ai-change-narrative.js` :820）。被拦时，回执指向 `fiscal_adjustments`。
- **巨石不长**：
  - `core.js` 现在 2992 行，过 3000 行守卫就红。把玩家专用的那段（:1762–:1793，定目标库等）挪进模块，换成调 FactionBooks，`core.js` 只减不增。
  - `tm-fiscal-engine.js` 已经顶到增长预算（3100 行，基线 3007 加预算 100），不许再长。
- **征税之权打折**（`reconcile.js` :507）现在只认玩家的官制：这刀先让别的势力不打折，在汇报里列为二期。

**验收**：
- `verify-writeback-golden.js`、`verify-runmain-golden.js` 不重录、全过。
- `smoke-fiscal-*` 全过。
- 新 smoke：同一批里玩家一条、别的势力四种记法各一条，各落各的库，玩家的库不动。坏的（认不出、没有私库、地块不属于那一方）整批不落，原因写对。

### 刀四：各方的年例都结

- `recurring:true` 落到哪一方的哪本账，就挂在那本账的 `extraIncome`/`extraExpense` 上。每回合那一方结算时，用同一个函数结。
- 把 `tm-guoku-engine.js` :738 和 `tm-neitang-engine.js` :433 的两份 `_applyRecurringFiscalEntries` 合成一个（放 FactionBooks 或独立模块）。玩家的公库、私库，别的势力的公库、私库，地方库，都调它。两份原有的细微差别要保住，两边结果都逐字不变。
- 停年例（`action:'stop'`）各方一样。

**验收**：
- 玩家那一方的金样不变。
- 给别的势力加一条年例，连过 3 回合：每回合按「年额 / 12 × 本回合月数」入账或出账；停掉之后不再结。
- 旧式数字、统一记账、原生开局各测一遍。

### 刀五：调拨（同一方的两本账之间）

- **新字段** `treasury_transfers: [{faction?, from, to, resource, amount, reason}]`：
  - `from`/`to` 用 `guoku` | `neitang` | `province:X`，只能在同一方之内。
  - 一次原子写。库里不够就整笔不落，写明差多少（调拨不做部分落）。
  - 不带 `faction` 就是玩家那一方。
- **现有的公私互拨**：先找出玩家那一方现在的做法（`NativeFiscal.transfer` :583、诏令里的拨内帑等），能并进这一个口就并；并不了的在汇报里说明。
- **央地调拨单**（`createTransferOrderAtomic`，有在途时间）不动，二期再议。

**验收**：四种记法各测一遍。库里不够、跨势力、同一本账自己拨给自己，三种都拒，原因写对。

### 刀六：税制、币制（只出方案，不写代码）

- **先摸清**：
  - 统一记账下各势力已经有 `fiscalConfig.taxList`（`applyPlayerTaxReform` 也写 `payer.fiscalConfig`）。
  - 旧式剧本里，别的势力的收入是 `derivedEconomy` 按地盘算的，没有税目。
  - 币制（`tm-economy-engine-currency.js`）全局只有一份。
- **写方案**，写进 `docs/gefang-zhangben-20261207/`，写完停下等审：
  - 各方怎么都有税制、币制；
  - 玩家那一方的现有行为怎么保持逐字不变；
  - 分几刀，每刀怎么验收。

## 六、接口约定（裁判写口会调，名字和行为照这个做）

```
TM.FactionBooks.playerFactionId(G)            → 势力 id（字符串）
TM.FactionBooks.resolve(G, ref)               → {ok:true, faction, isPlayer} | {ok:false, code, reason}
TM.FactionBooks.account(G, ref, code)         → {ok:true, book, isPlayer, label} | {ok:false, code, reason}
                                                 code：guoku | neitang | province:X（同 fiscal_adjustments 的 target）
TM.FactionBooks.stock(G, ref, code, resource) → 数；读不到抛错

applyAITurnChanges({_strictValidation:true, fiscal_adjustments:[{faction, target, kind, resource, amount, name, reason, recurring?, action?}]})   // 刀三、刀四
applyAITurnChanges({_strictValidation:true, treasury_transfers:[{faction, from, to, resource, amount, reason}]})                                  // 刀五
```

`G._turnReport` 里：别的势力的 `fiscal_adj` 条目带 `faction`（势力 id）；玩家那一方的条目照旧，不加字段，金样不变。

## 七、硬规矩（违反任何一条，这刀不算完）

1. 认不出是哪一方，或那一方没有这本账：失败，写明原因。**绝不**默认落到玩家的库（`GM.guoku`）、第一个势力，或任何「兜底」的账上。没落就是没落：返回 `ok:false`，不许返回成功却什么也没写。
2. 不许把错藏起来：
   - 不写 `try{…}catch(_){}` 吞错；catch 住只打一行 `console.warn` 也不行。
   - 本来就该在的模块，不用 `typeof X === 'function'` 绕过。缺了就该报错。
   - 不用 `|| 0`、`|| {}` 把「没有这本账」「读不到库存」当成零或空。本期收支这类计数字段，没有时从 0 记起，不在此列。
   - 不用 `Math.max(0, …)` 悄悄夹掉超支。超支照刀二的语义记欠。
3. 不加开关，不留两套：不加「默认关、零回归」的 flag，不让旧代码和新代码两套并存。玩家专用的那段要改成调通用的那段：是改旧代码，不是在旁边另加一段。
4. 改旧代码、迁存档数据，是这件活本身，不是要回避的风险。不要因为「可能有回归」就只加新代码不改旧的，也不要停下来问要不要做。回归靠金样、对拍和测试兜住，你要做的是把它们跑全。
5. 不偷工：每刀都要覆盖到下面这些，每样都有测试：
   - 四种记法（旧式数字、fiscal-profile、统一记账加公账、原生账户），再加玩家那一方；
   - 银、粮、布三样；
   - 公库、私库、地方库。
   
   做不了的写进汇报的「没做」，说明原因，不许不提。
6. 测试要把代码跑起来（vm 装真文件，或 require），断言算出来的数。每支测试除了能落的，还要有落不了的情形（认不出、没有这本账、库里不够），断言没落、原因对、账上一个数没动。下面这些都不许：
   - 读源码断言「里面有某段字」（`lint-smoke-source-pins` 会拦）；
   - 把游戏逻辑抄进测试，再测那份抄本；
   - 为了过而改旧测试的期望。旧期望真错了，在汇报里逐条说明为什么错；
   - 往 `web/scripts/arch-baselines/smoke-skip.json` 加跳过，或者 WAIVE；
   - 用 `--update` / `--record` 放宽或重录任何基线、金样。棘轮只许收紧。
7. 玩家那一方逐字不变，金样和对拍两样都要：
   - 金样：`verify-writeback-golden.js`、`verify-runmain-golden.js` 不重录，全过（开工前先在 main 上跑过，见第二节）。
   - 金样只是一张粗网，碰不到你要改的落账。写回金样把落账器 `applyAITurnChanges` 换成了桩，夹具里那条 `fiscal_adjustments` 只记了「交给落账器 1 条」，没落到任何库上；开局金样只录 AI 那几次调用的提示词和解析结果，罐头回答里 `fiscal_adjustments` 是空的。
   - 所以玩家那一方要另做对拍。先写对拍脚本，在没改过的 main 上把玩家那一方的这些情形跑一遍，结果录成夹具：公库、私库、地方库；银、粮、布；收、支；不够时拨到见底、记欠；裁减用度闸、金额相称闸；事件簿和 `G._turnReport` 的条目；年例、停年例；公私互拨。脚本和夹具单独一个提交，在第一处改动之前，不夹带别的改动，汇报里给出这个提交号。之后每刀断言逐字一样。每刀验收里说到金样的地方，都连这支对拍一起算。
   - 真要让金样或对拍变，就停下汇报：哪一条、变前变后各是什么、为什么该变，等仓主定，不许自己重录。
8. 新逻辑放新文件。新文件加进 `web/index.html` 的脚本区，然后在仓根跑 `node scripts/regen-derived.js` 更新派生文件。派生文件不手改。
9. 不碰这些：
   - `web/tm-referee*.js`、`web/scripts/smoke-referee-*.js`、`web/scripts/lib-referee-stub.js`（裁判那边在做）；
   - `docs/guanben-roleplay-20260930/`；
   - 发版、热更、ship，一律不碰。
10. 中文名不翻成英文；不用 sed 整文件改写；不动行尾（`.gitattributes` 是 `* -text`）。改含中文的段落，改前改后各数一次中文字数。
11. 读随便，写走账：`lint-gm-writes` 只认得 `GM.x = …` 这种写法，看不见 `fac.treasury.x = …`。所以刀二的 grep 清单是验收的一部分，不是可选项。
12. 说「完成」之前，把第八节的命令实跑一遍，贴输出原文。不许写「应该没问题」「理论上能过」。

## 八、每刀的汇报格式

汇报用中文。

1. 提交号、分支。
2. 改了哪些文件（文件:行），各用一句话说改了什么。
3. 四种记法，加上玩家那一方：各自怎么落的，各对应哪支测试。
4. 没做的、做不了的，为什么。真没有就写「无」。
5. 命令的输出原文（在 `web/` 下跑，注明的除外）：
   - `node scripts/lint-arch-all.js`
   - `node scripts/verify-writeback-golden.js`
   - `node scripts/verify-runmain-golden.js`
   - 玩家那一方的对拍（第七节第 7 条）：命令和输出，外加录夹具那个提交号
   - `node scripts/run-smokes.js --grep fiscal`，以及 `--grep guoku`、`--grep treasury`、`--grep faction-npc`、`--grep native`
   - `node scripts/ci-smokes.js --jobs 2`（全量，贴最后的汇总行）
   - `node scripts/regen-derived.js --check`（在仓根跑）
   - 从刀二起：直接写势力库的 grep 命令和输出
6. 下一刀打算怎么做，写一两句，然后停下等回复。

## 九、分支与提交

- 从最新 main 开一条分支，比如 `codex/gefang-zhangben`。一刀一个提交，提交信息照 `CONTRIBUTING.md` 第七节的「战报体」写。
- 不直接推 main，不 force-push，不用 `--no-verify`。合不合并由仓主定。
