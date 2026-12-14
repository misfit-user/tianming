# 各方账本与官册：第一阶段只读接口

本阶段能回答“钱在哪本账、职位归哪方、由谁担任”。它不代替经办权限，不把玩家当皇帝，不随附身调换国库或官树。唯一附带修正是旧式换方附身后的官册同步。旧任免、AI 记账与死亡清位入口均未切换；不要拿读数正确当成已经能跨方写入。

## 在已开局的正式运行时使用

示例只适用于对应剧本，返回值是独立快照，改快照不会改存档。请在内部核对时使用，不把全知查询结果直接拼进人物界面、消息或模型上下文。

```js
// 晚唐：看朝廷与魏博两份实账，不需要先把玩家切到魏博。
const B = TM.FactionBooks;
B.statement(GM, '唐朝廷', 'guoku', 'money');
B.statement(GM, '唐·魏博镇', 'guoku', 'money');
TM.Factions.inspectLedgers(GM, '唐朝廷', ['京兆府·长安']);

// 绍宋：查两国同名官；已有编号时，用同一组织编号和职位编号复查。
const O = TM.FactionOffices;
const song = O.seat(GM, {faction:'fac_song', position:'吏部尚书'});
const viet = O.seat(GM, {faction:'fac_daiviet', position:'吏部尚书'});
if (song.ok && song.seat.positionId) {
  O.seat(GM, {faction:'fac_song', positionId:song.seat.positionId});
}
if (song.ok && song.seat.holders.length) {
  O.assignments(GM, song.seat.holders[0].characterId);
}
```

- **控制、归属、目标分开。** `B.playerFactionId(G)` 沿用 `_tmPlayerFaction`，明确无所属返回 null。`B.storageOwner(G)` 查原生开局绑定，或旧式开局地方目录、唯一标志、实体账号声明、附身前记录等证据；冲突或无法核定则不以当前人物反推。离线世界如须提供本局配置，用最后一个参数 `cfg`，不借另一局的全局配置。`B.resolve(G, ref)` 支持编号和唯一全名；传 `{id}` 或 `{factionId}` 强制按号，冲突不改用名字。
- **实账与期流。** `B.account(G, ref, target)` 支持 `guoku`、`neitang`、`province:地方编号或全名`。地方按实际地块绑定和现属优先，不拿活动范围或任职地点当所有权。原生只认实际开户的资源，不读可能自行建账的余额 getter。`B.statement(G, ref, target, resource)` 给出库主、来源、银粮布中一种的库存、实收、实付、欠额及来源去向；未知流水是 null。同方本回合唯一一条 NPC 结算的应收应支、增欠和还欠另列 `npcPeriod`，不二次叠加。剧本真实的 0 和负库存按原值读；缺库、缺资源、旧单一数字分别为 `no-account`、`unknown-balance`、`legacy-scalar`，数字保留在 `legacyValue`，不猜币种或换算。`B.stock` 查不到会抛带 code 的错误。
- **官位与身份。** `O.factionOf(G, who)` 只说明人物所属，不是官位权限。`O.trees` 列树和职位描述，`O.positions(G, ref)` 查本方全册。沿用 `OfficeHolderState.scopes/walk/read/availability`，只投影查树需要的开局键，不改 GM、不读原生模板树。职位号必须配势力；旧位无编号则返回 null，不在查询时补号。可用唯一全名加部门或部门编号，含名只供候选。重名、重号、部门不符或身份不清均不能触发隐式替换。有效受任者在 `holders`，署理另列 `delegates`，无从确认者在 `unresolved` 或 `unrecordedCount`，死亡或失效的记录保留在 `stale`。空缺数按原登记算，不能把残占当成已腾位。
- **组合入口。** `TM.Factions.inspectLedgers(G, ref, regionIds?, cfg?)` 的 ok 仅说明势力解析成功；分别看 accounts 和 offices 的 ok、code、reason。allFound 表示请求的库和官树都找到了，不担保每项资源和任职资料齐全。

## 验收及复跑

使用仓库约定的 Node 环境和已有依赖，从仓库根目录执行：

```sh
node web/scripts/smoke-faction-queries-parity.js
node web/scripts/smoke-faction-books.js
node web/scripts/smoke-faction-offices.js
node web/scripts/smoke-faction-office-restore.js
node web/scripts/verify-faction-queries-official.js
node web/scripts/verify-writeback-golden.js
node web/scripts/verify-runmain-golden.js
node web/scripts/lint-arch-all.js
node scripts/regen-derived.js --check --after-lint --no-scenarios
```

前四支自动纳入 smoke。初始夹具取自加入只读模块之前的 1ab3bae，固定随机和时间，比较旧式三种资源的入出、预算闸门、年例与停支、调拨、任免调兼、事件、回报和原生初值。不是重新录制仓内金样。另测财政 profile、本期欠付、同名同号、无所属、地块易主、离线隔离、原生缺账、跨方共用同一库对象、死者、兼任和代行。

独立慢验收可加参数 绍宋、天启 或 晚唐，按正式脚本清单校验并装入官方包、补天启地图，调用 doActualStart；网络、模型、界面和硬盘存储用替身，财政、人事、附身、存读业务走游戏代码。每组只读前后比较完整可序列化世界散列；显式迁移、附身、死亡、读档在只读区间以外，不能混记为查询副作用。

| 剧本 | 核验点 |
|---|---|
| 绍宋 | 39 方。宋公库银 4,000,000，大越独立；28 份公库为旧数字形态，保留而不折算。初始编号 6/648。宋吏部尚书路允迪，大越同名位无人。附身李阳焕时旧入口把宋/越官位数读作 169/247，独立读口仍为 247/26。 |
| 天启 | 明公库银 850,000；未设公库的 5 方与零库存分开。初始编号 5/184。通过死亡入口处理皇太极后，检查后金记录是否残占，不让死者进入在任列表。 |
| 晚唐 | 唐公库银 2,800,000，魏博 244,529。京兆府·长安的地方库不得以魏博身份读取为本方资产。初始编号 271/271。 |

不在这里把旧式 fac.treasury 直接指向 GM.guoku。旧式两份数据可能不同，NPC 结算与附身语义也不同。在所有写者、存档重绑和首轮结算对拍完成前，只显式认账，不做别名或复制。对旧单数是否就是期初银，应先核定单位，列出 28 方的迁移差值，单独批准行为变化。

## 附身读档时发现并单独修正的问题

绍宋原始存读复现：切到李阳焕时路允迪仍在宋的吏部尚书位；保存再走 fullLoadGame 后，该位在任列表变成空。小型对照把问题进一步锁定在 tm-office-system.js 的 _offSyncHoldersFromChars：旧式附身后，甲方的实际名单仍是 [t]；_offMigrateTree 后仍是 [t]；调用与读档相同参数的同步函数却选择了乙方（realm=乙、claims=0），直接把甲的实际名单重建成 []。查询没有从官衔反推或从模板填人。

单独修正仅在旧式附身并能核实原全局树主、当前所属与原主不同时生效。读档先走原有官册迁移，再保留已经迁移的原方实册，不按观察者所属或人物籍贯重建职位。已在册的跨籍任命、任期及过期标记保持原样；未知或冲突时保留现册待核。原生及没有切换阵营的旧式恢复照旧。专项分别以原册、正式跨籍任命和过期任命作对照，另验证了未知官册归属时不重写。此处既不对真实档案批量改写，也不主张已有错误档案都能自动修复。

## 下一阶段的准入条件（未实施）

1. **统一记账再开写。** 将 fiscal-posting、财政引擎、NPC profile、公私与地方库、原生账号的实际入出收敛到同一 post；入参至少含 faction、target、resource、kind、amount、operationId、expectedOld、经办身份和权限依据。写前按号重读，核库主、账期和权限，写后核余额、实付、欠款、镜像和来源流水；别让 faction_updates 或路径字段绕过。余额 5、0、−4 各支 20、2、5，实付分别 5、0、0，欠 15、2、5。旧债镜像不相加，重放只办一次。三部官方加原生各五回合、另测 profile，逐方逐库逐资源比对；两次迁移与存读再存不能多算一次。
2. **先定位再腾位。** 复用 PoliticalActions.migrate 的号源，保留旧号；明确何时为新增和旧档缺号位补号。任免、调任、离任分别经 appoint / dismiss / transfer / leaveAll，确认原位和目标、权限、容量及稳定人号才落名册、衔级、交接、赴任和履历。不能先清旧任；无实位、满编无权替换则拒绝，虚衔另记。死者残占修复必须留历史，兼任和代行不误清，同名他人不动，补位能成功。office_assignments、personnel_changes 和 office_changes 同一事项只办一次。
3. **按真实结果放行。** 魏博支 20 只减魏博；大越任吏部尚书不能动宋；后金死者清位后可补任。无权、换人后依据已变、地块易主、旧值冲突、库或职位缺失时两边不动。严格整批遇错回滚，SC1 逐条模式保留正确条并显示错条；单笔调拨或调任内部始终原子。前两个跨方例子是拟议字段的注入验收，不是线上 AI 当前必然生成的命令。
4. **裁判等专用写口。** 财政第三、四、五步分别放收支、年例、调拨；官制一二只找位，三任免、四离任、五跨方。核实状态真的变化再生成结案回执，区分拒绝、无变化、重放和已执行。再按《推演两分》推进模式接入、三剧本各三次桩推演和获准实测。这里不新增模式、API 请求或跨方写入，也不把信息查询当成角色知情。
