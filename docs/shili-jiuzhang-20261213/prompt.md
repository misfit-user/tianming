# 任务：势力之间的旧账——减法与修补（一期）

## 一、为什么做

仓主 12-13 说：**有些机制完全是冗余，会影响 AI 发挥和玩家游玩，需要做减法。**

这件活管的是势力之间的四本账：两方关系、战事与停战、盟约、封臣（宗藩），再加上势力生灭在过回合回写里的那几段。这几本账有三类毛病：

- **同一件事记了两三份**：几份会对不上，不同的地方读不同的那份。模型这边看到的是互相打架的数，玩家那边的界面也各说各的。
- **记了没人读，或者写给模型看、实际不起作用**：比如告诉模型宣战要「威望-25」，游戏里根本没有威望这个数，也一样都不扣。模型会照着一条假规矩去盘算。
- **只从玩家那一方看**：仓主 12-07 定过，**别的势力和玩家那一方一样对待**，以后玩家可以换扮任何一方，所以不能有只认玩家那一方的账。

所以这件活**先做减法，再修补**：能删的删，重了的并成一份，剩下的再修。

另有一位在做「推演两分」的裁判写口。裁判的写口「和战」（交好、交恶、宣战、讲和、立约、毁约、称臣、脱离、改贡）以及继承、立国、灭亡、消长，都经这几本账落下。第六节列了它依赖的接口，改到那些接口要照第六节办。

## 二、动手前先读

- 仓根 `CLAUDE.md`（硬规矩）、`AGENTS.md`、`CONTRIBUTING.md`，以及 `web/docs/arch-guards.md`。
- 裁判那边做写口时把这几本账摸过一遍，查出的毛病记在规划稿 `docs/guanben-roleplay-20260930/tuiyan-liangfen.md` 的「推2b-3」一节（1186～1196 行，继承、立国、灭亡、消长、和战各一段）。第三节就是从那里整理来的，原文更细，先读一遍。规划稿只读，不改。
- 下面的行号是 12-13 main 上的（裁判那边照 Codex 12-13 的审查修补完、合进 main 之后）。动手前自己再核一遍，核出来不一样以代码为准。
- 开工前、还没改任何东西的时候，先在 main 上（在 `web/` 下）跑三样，都要 PASS：
  - `node scripts/verify-writeback-golden.js`
  - `node scripts/verify-runmain-golden.js`
  - `node scripts/run-smokes.js --grep referee`
  
  不是 PASS 就停下，贴输出原文汇报。不许自己改金样脚本，也不许重录。

## 三、现状（已查实）

下面是 grep 出来、读过代码的。不全，第五节刀一要你自己搜全。

### A. 两方关系

1. **两份关系表**：
   - 旧表 `GM.factionRelations`：一个列表，每条 `{from, to, type, value, desc}`。
   - 新表 `GM.factionRelationsMap`：照名号两层嵌套。
   - 开局照旧表补新表（`tm-patches-start.js` :1634–1635，`tm-relations.js` 的 `syncFactionRelationsFromList` :597）。旧表一对两向都记了的，新表两向都取后一条，旧表照留两向不一。官方剧本里天启有 4 对、绍宋有 10 对是这样。
   - 落账（`tm-relations.js` 的 `setFactionRelation` :560）照新表起算，两份表两向都改成新数，旧表里那一向的数会跳。例：旧表后金→明 −40、新表 −20，交恶·中落下去，旧表成了 −25。
   - 新表那一向有格子、没记数的（旧档只记信任、敌意的），原先照 0 起算：旧表记 60 的，交好一笔落成 10。12-13 裁判那边加了读口 `factionRelationValue(a, b)`（:532）：先取新表这一向的数，没有就取旧表这一向的，再没有取反向那条，都没有回 null。落账照它起算，裁判读现值也走它。
   - 谁读哪份：
     - 读旧表的：边患、军情简报（`tm-junqing-brief.js`）、势力决策（`tm-faction-npc-llm-decision.js`、`tm-faction-action-engine.js`），以及给模型的世界（`tm-world.js`、`tm-endturn-ai.js`）。
     - 读新表的：只有三系统界面（`tm-three-systems-ui.js`）、旧 agent 的查工具（`tm-endturn-agent-read-tools.js`）、`tm-ai-planning.js`。
   - 存档另存一份新表的抄本（`tm-save-lifecycle.js` :741、:1191）。
2. **「对玩家那一方的关系」另记一份**：势力上的 `playerRelation`，只记各方对玩家那一方的一个数，和两方关系表里那一对的数各记各的。
   - 有十几个文件在读它：入寇（`tm-border-invasion.js`、`tm-border-risk.js`）、奏疏（`tm-memorials.js`）、问对（`tm-wendui.js`）、界面（`ui/adapter/realm.js`）等。
   - 这一份和「各方一样、玩家可换扮哪一方」不合：换了一方，这个数就对不上了。它该从两方关系推出来，退掉这一份。
   - 裁判的写口现在是两份一起动（一方是玩家那一方时）。
   - 记的不一定是数：天启官方剧本记了 16 个，其中 11 个是字（10 个记「未定」，明朝廷记「玩家本尊」）。拿它比大小的，「未定」比什么都不成立；拿它加减的，会把字串接上去。
     - 过回合回写的消长那段，12-13 已改成照数起算（`tm-endturn-apply.js` 的 `_tmLandFactionChanges` :380，不是数的照 0）。
     - 诏令那段（:4064 `(fObj.playerRelation || 0) + delta`）还照旧：「未定」加完成了 NaN 写进去；旧档记成「-30」的，加 5 成了「-305」，压到 −100。
3. **旧的扁平表那段**：过回合回写的 `faction_relation_changes`（`tm-endturn-apply.js` :1727 起）。
   - 它只写旧表。
   - 缺反向那条的，新建时值记成增减本身；有反向的，只动一半。
   - 然后整张旧表照后一条盖新表。
4. **落账的两个小毛病**：
   - 新建反向那条时，种类记 `neutral`，不照正向那条的（`tm-relations.js` 的 `upsertFactionRelationRecord` :543，种类写死在 :551）。
   - 落账不查两方在不在势力册里，名号对不上的照样记进两份表。裁判那边的写口查了，回写那条路没查。
5. **剧本数据**：晚唐、绍宋官方剧本的势力上都没记 `playerRelation`（天启 22 个势力里有 16 个记了，是数的只有 5 个，见 A2），程序都照 0 算。
   - 后果：入寇要低于 −50、奏疏和问对认敌也看这个数，这几处都把这两个剧本的势力当成不敌对。
   - 旧表里记的世仇、敌对也不进这一份。
6. **实力记成空串、null 的势力**：编辑器新建的势力，实力缺省是空串。消长那段判覆灭用 `fac.strength <= 0`（`tm-endturn-apply.js` :413），空串会被当成 0。
   - 后果：过回合给它任何一条消长都会把它注销，哪怕那一条只动财力、对玩家的关系。
   - 裁判的写口「消长」碰上它，落账器那头回「would fall」（:410），整批不落。

### B. 战事与停战（战事那本：`tm-feudal-warfare.js`）

1. **两套停战**：
   - 停战那本 `GM._warTruces`（`WarWeightSystem._state`，:179）：宣战的硬拦认它。
   - 盟约那本里的「停战之约」（条约种类 `truce`，:549）：宣战不认它。
   - 讲和时两样都上，长短各算：停战期照宣战时的由头算，约照条约表算。重了，该归一。
2. **停战期长短照宣战时的由头定**（:388–393 的 `truceMonths`）：无端开衅停 60 个月、边境争端停 12 个月，说不太通。
3. **应盟参战的几场和主战不连**：`declareWar` 给守方的盟友各开一场（`_ty_callAlliesToWar` :444，记 `_alliedWar`，:458）。调它的地方（:493）用 `try{…}catch(_caw){}` 把错吞了。主战讲和了，那几场照打，要各自讲和。
4. **过回合回写里写宣战的**（照 `faction_events` 的字眼转，`tm-endturn-apply.js` 的 `routeFactionEventWar` :619）：
   - 先照约查违约（:625 调 `TreatySystem.checkViolations`），两方的约一律作废、记违约，再宣战。
   - 宣战因为在停战期内没成的，约已经作废了。
   - 裁判那边的办法是：停战期内、还有约的，写明背约才宣战，宣战没成就整笔回滚。
   - 照字眼认宣战，只看有没有「宣战」「开战」，以及前头有没有「拒绝」「请求」之类（:606 的 `_TM_FE_NOWAR`）。被动的写法认不出：事件记 actor 明、action「被后金宣战」的，照 actor 当攻方，立成明对后金宣战（由头「无端开衅」），攻守反了。12-13 裁判那边只修了「拒了的、只请没答的不算」（:607–609）。
5. **补记的战事样子不一**：`record_war_events` 补记的战事（`tm-endturn-apply-stages.js` :692）和 `declareWar` 立的不一样，缺由头、缺起始回合。
6. **只写不读、还骗模型的代价**：
   - 宣战理由表有两份：`tm-feudal-warfare.js` :388–393 记着 `prestigeCost`、`legitimacyCost`，`tm-data-model.js` :188–193 记着 `legitimacyCost`。条约表的三种约（:548、:549、:555）记着 `breakPenalty`，立约时照抄进约里（:618）。这些数都没人读。
   - `declareWar` 的注释（:437）说「扣除成本」，其实不扣。
   - 给模型的战争法则写着「可用理由：…(威望-25)」（:530）。这一局根本没有势力的威望、信誉这个数。
   - 决策那段（:1159 起的 `execute`）给模型列「(威望-40)」（:1196），执行时只扣钱，扣的是 `GM.stateTreasury`。
   - 剧本里也有自带 `breakPenalty` 的（`scenarios/崇祯.json`）。
   - 裁判那边定了：毁约、背约的代价照事写（另写交恶、记谁毁的约），不另落数。
7. **战事、约照编号找**：旧档里有几场战事、几份约记同一个编号的，也有没编号的。照编号找，只找得到头一个，讲和了结的、毁掉的可能是别家那场、那份；没编号的找不到。
   - 12-13 裁判那边让 `CasusBelliSystem.endWar`、`TreatySystem.breakTreaty` 也收那场战事、那份约本身。回写的宣战、讲和、毁约已改成照对象落（`tm-endturn-apply.js` :483、:513、:546）。
   - 别处还照编号调：`tm-border-invasion.js` :115、`tm-endturn-edict.js` :1554、`tm-faction-diplomacy.js` :128、:190、`tm-military.js` :644、`tm-wendui.js` :891。
   - 两个办法选一个，刀一出方案：这几处都改成照对象调；或者读档时给重号的、没编号的补上不重的编号（迁一次），之后编号就是唯一的认法。

### C. 盟约（盟约那本：`TreatySystem`，`tm-feudal-warfare.js`）

1. **盟友抄本**：势力上的 `aiStrategy.alliances` 是盟友名单，势力决策读它（`tm-faction-npc-llm-decision.js` :1203、:1333、:1347、:1362）。它有三个来源，各管各的：
   - 盟约那本有变动时照约刷一遍（`tm-faction-diplomacy.js` 的 `refreshCaches` :195，挂在 `TreatySystem.onChange` 上；议约签成、毁约、裁判写口的立约会触发）；
   - 势力决策自己往里加（`tm-faction-action-engine.js` :999）；
   - 势力决策自己修剪（:968）。
   
   约那本立约本身不刷，到期（`cleanExpired` :694）也不刷；过回合回写照字眼立的同盟（`tm-endturn-apply.js` :632）也不刷。它该从约那本推出来，不另存一份。

   哪份约算同盟，12-13 起照 `TreatySystem.isAlliance(t)`（:709：带互防的、编号 `alliance` 的、名为「同盟」的）一个认法，刷盟友和应盟参战都照它。
2. **朝贡之约什么都不动**：
   - 条约种类里有 `tribute`（:554），立了它，贡赋、收入、自治一样都不动。
   - 过回合回写照字眼把「朝贡」转成立这份约（`tm-endturn-apply.js` :634）。
   - 立约不查重：两方之间同一种约已经有了，照样再立一份。朝贡之约不限期、不会到期清掉，回写里每回合写一回「遣使朝贡」，就多一份。
   - 朝贡真正的落处是封臣那本（`establishVassalage` 的管辖样子 `tributary`）。裁判那边已经把朝贡归封臣了：立约写朝贡的，回话叫写称臣。
3. **约那本有三种写法**（`GM.treaties`）：
   - 约那本自己（`createTreaty`）；
   - 议约签成；
   - 势力自行结约（`tm-faction-action-engine.js`，记 `title`、`status`、`expiresTurn`，不记 `active`、`expiryTurn`，而且 `type` 记的是关系种类）。
   
   12-13 裁判那边只把「读」归一了（约那本加了 `nameOf`、`endOf`）。三处的「写」还没归一。
   - 读的那头也没全归一：刷盟友（`refreshCaches` :195）和应盟参战（`_ty_callAlliesToWar` :444）只读 `t.parties`，照 `active`、`expiryTurn` 认还在不在，不走约那本的 `between`。势力自行结约的那种记 `from`、`to`，`type` 记的关系种类可能就是 `alliance`：它进不了盟友名单，也不应盟参战。
   - 势力自行结约那处每立一份约，就把整本约截到末 80 份（`tm-faction-action-engine.js` :665）。约那本立的同盟、停战之约，排在前头的会被一并截掉。

### D. 封臣（封臣那本：`tm-feudal.js`）

1. **天启开局朝鲜两属**：剧本的 `vassalSystem.vassalRelations` 里，朝鲜同时列在明朝廷、后金两家名下。开局照抄（`tm-patches-start.js` :1729–1743），后写的赢：
   - 朝鲜的 `liege` 记成后金；
   - 明朝廷的 `vassals` 抄本里仍列着朝鲜；
   - 结果岁贡两头收。
   
   封臣那本一家只有一个宗主，「两属」怎么记要先定。
2. **贡率 0 当成没记，照 30% 算**：写法是 `|| 0.3`，出现在：
   - 开局 `tm-patches-start.js` :1642（每个势力都补，不管有没有宗主）、:1735；
   - 算收入 `calculateTotalIncome` :342，月结 :462、:482，管辖自治 `deriveAutonomy` :134；
   - 过回合回写的宗藩那段（`tm-endturn-apply.js` 的 `_tmLandFactionVassal` :576、:590，写的是 `parseFloat(vc.tributeRate) || 0.3`）。裁判的写口自己查了贡率（5～80 的整数），回写那条路没查。
   - 天启的福王、瑞王剧本写的是贡率 0，开局就成了 30%。
3. **贡赋挪的是一个没人当真的数**：
   - 月结的贡赋（`updateVassalSystem` 第 2 段，:472–496）照 `calculateTotalIncome` 算。它算的是 `P.economyConfig.baseIncome` 乘地盘块数，和各方真正的账（`fac.treasury`）无关。
   - 算出来的贡赋，从藩属的 `fac.money` 挪到宗主的 `fac.money`。这个数和真正的库是两回事（见 F 节）。
   - 挪的时候只认 `fac.money` 已经是数的（:487、:493）：藩属那头不是数的，没扣，照样算给宗主；宗主那头不是数的，藩属扣了的没了下落。
   - 特权「免贡」（:459）设了 0，随后（:469）又被盖掉，不起作用。就算不盖，月结取贡率（:482）也照 `||` 把 0 当成没记。
4. **叛乱立不起战事**：叛乱那段（:407–428）先 `breakVassalage` 清掉宗主（:413），再照 `faction.liege` 找宗主开战（:417），这时已经是空的，战事从来立不起。
5. **只从玩家那一方看**：
   - `deriveAutonomy`（:97–134）只算玩家那一方的辖地：宗主不是玩家那一方的，地块上不记宗藩。它认玩家那一方照的是 `P.playerInfo.factionName`（`applyAutonomyToAllDivisions` :147、`refreshVassalAutonomy` :172），没走 `_tmPlayerFaction`（见 E5）。
   - `establishVassalage` 缺省的贡率（:251–256），以及月结的集权漂移（`updateVassalSystem` :355 起），都用玩家那一朝的 `GM.eraState`，套在所有势力的藩属上。
6. **NaN**：朝贡、羁縻的藩属，原先没记贡率的，`establishVassalage` 的 `Math.min(vassal.tributeRate, 0.15)`（:258、:260）会算成 NaN。
   - 写口、回写写了贡率的，随即照所写改掉，落不进存档；没写的就留着 NaN。
7. **宗主那头的抄本** `vassals`：宗主只该记在藩属的 `liege` 一处，这是名单抄本。
   - 读它的有 `calculateTotalIncome`（:338）和月结（:477）。
   - 第 1 条就是它和 `liege` 对不上的例子。
8. **剧本把宗藩写成关系种类，不进封臣那本**：
   - 晚唐的关系表里，`vassal` 12 对、`tributary` 5 对；
   - 绍宋 `vassal` 7、`tributary` 4、`suzerain` 6；
   - 天启 `vassal`、`suzerain` 各 1。
   
   它们都写在两方关系的种类里，不进封臣那本，方向各剧本也不一样。剧本数据的真源是仓根 `scenarios/*（官方）.json`，要不要转进封臣那本、怎么转，出方案等仓主定。
   - 晚唐另有一处：二十四块地方的管辖记成藩镇（地块上 `autonomy: {type:'fanzhen', holder:'唐·魏博镇'}` 这样），势力上不记宗主。宗藩只在地块上，封臣那本里没有。
9. **宗主亡了，藩属怎么办没定**：
   - 势力注销时（`tm-relations.js` 的 `removeFaction` :747），给了亡于谁（`transferTo`）的，别家的 `liege`、`overlord`、`suzerain` 照名号换成亡于的那一方（:843–848）。藩属就这样悄悄改奉征服者：没经 `establishVassalage`，征服者的 `vassals` 抄本里没有它（月结收不到贡），地块上的宗藩也不重推。
   - 亡于的正是它自家藩属的，那个藩属就成了自己奉自己。例：科尔沁奉后金（封臣，贡 20%）、土默特奉后金（朝贡，贡 10%），后金亡于科尔沁以后，科尔沁的 `liege` 记成科尔沁，土默特改奉科尔沁，科尔沁的 `vassals` 是空的。
   - 月结清无效宗主（`tm-feudal.js` :509–514）只把 `liege` 记成 null（:512），`relationType`、`vassalType`、贡率照留，地块上的宗藩也不重推（不走 `breakVassalage`）。
   - Codex 12-13 查过，这几样在这批合进 main 之前就有。宗主亡了，藩属是转奉、独立，还是交写口另写，刀一出方案等仓主定。

### E. 势力生灭（过回合回写那几段，`tm-endturn-apply.js`）

裁判的写口在落账器那头都拦了，过回合的回写这条路没拦：

1. **立国**（`_tmLandFactionCreate` :258）不查首领是不是已经领着别的势力。对拍里出现过一人同领三个势力。
2. **灭亡**（`_tmLandFactionDissolve` :298）的两个毛病：
   - 亡于谁认不出时，把人记到一个不存在的名号下；
   - 有同名势力时，灭头一个，两边的人都搬走。
3. **灭亡时记了没人读的标记**：出逃的人记了 `_refugee`（:346），别处没人读。人照样随大家归了亡于的那一方。
4. **原生开局只记编号的人**：只记 `factionId` 的人，势力注销、改归无所属时，编号改不掉，悬着。
5. **认玩家那一方的法子不一**：12-13 裁判那边把过回合回写的消长、灭亡，落账器的灭亡闸，以及裁判的写口，都改成照 `_tmPlayerFaction` / `_tmIsPlayerFaction` 认（`tm-utils.js` :1538、:1559：先认势力上的 `isPlayer`，没有再照存档里、剧本里玩家资料记的势力编号、名号）。别处各认各的：
   - 封臣那本照 `P.playerInfo.factionName`（`tm-feudal.js` :147、:172）；
   - 边患照 `P.playerInfo.factionName`，没有就当成「player」（`tm-border-risk.js` :74、:125、:275）；
   - `tm-relations.js` :997、`tm-border-invasion.js` :55、`tm-faction-npc-intervention.js` :31、`tm-faction-action-engine.js` :792–793 各拼了一套；`tm-endturn-followup-helpers.js` :178–228 另有一套名号单；
   - 过回合回写里还有 8 处直接读 `P.playerInfo.factionName`（`tm-endturn-apply.js` :2010、:3471、:3486、:3496、:3505、:3583、:4072、:4382）。
   
   旧档势力上没有 `isPlayer`、玩家资料只记了编号的，这几处认不出玩家那一方。这四本账和势力生灭里的，改走 `_tmPlayerFaction` / `_tmIsPlayerFaction`。全仓直接读 `P.playerInfo.factionName` 的有 57 个文件、104 处，别处的在刀一的盘点里记个数，不归这一期。

### F. 跟「各方的账」相干的（只列进刀一的盘点，不归你修）

另一位正在做「各方的账对称」（`docs/gefang-zhangben-20261207/prompt.md`）。下面两样钱的事归那边，你只在刀一的盘点里列出来、注明「归各方的账」：

- 势力上的 `fac.money`：和 `fac.treasury` 是两回事。写它的有 `tm-military.js` :2616、`tm-endturn-province.js` :428、`tm-relations.js` :1012、封臣月结（`tm-feudal.js` :487–494）；读它的有 `tm-three-systems-ext.js` :588、`tm-feudal.js` :986。
- `GM.stateTreasury`：和 `GM.guoku` 是两回事。开局抄一份（`tm-start-world.js` :578），过回合往里加（`tm-endturn-helpers.js` :2246、`tm-military.js` :2655），决策从里扣。

## 四、一期做完是这个样子

1. 同一件事只记一份，别的地方要用就从那一份推出来。
   - 两方关系一张表；
   - 对玩家那一方的关系从两方关系推出；
   - 停战一套；
   - 盟友从约推出；
   - 宗主只记藩属上的 `liege`。
   - 退掉的那几份，读档时迁一次（幂等），之后不再写。
2. 没人读、写给模型看却不起作用的，删掉，或者改成真起作用。是删还是改真，在刀一里出方案，仓主定。给模型的规矩不许再写游戏里不存在的数。
3. 只从玩家那一方看的，改成各方一样。玩家那一方现有的玩法照旧：改了行为的，要在刀一的方案里写明、等仓主定。
4. 第三节 A～E 列的毛病修掉，每一条配一支能复现它的测试，改前红、改后绿。
5. 剧本数据的事（A5、D1、D8）只出方案，不改 JSON。

## 五、分刀

一刀一事，每刀一个提交。做完一刀就停下，照第八节汇报，等回复再开下一刀。

### 刀一：盘点与减法方案（只读，不改代码）

把第三节 A～F 每一条、再加你自己在这四本账和势力生灭里搜出来的，做成一张表，写进 `docs/shili-jiuzhang-20261213/plan.md`。每一样写清这几栏：

| 栏 | 写什么 |
|---|---|
| 是什么 | 字段或机制，在哪（文件:行） |
| 谁写 | 每一处写它的地方（文件:行） |
| 谁读 | 每一处读它的地方（文件:行），哪些读处会进给模型的提示词，哪些会显示给玩家 |
| 模型看到什么 | 贴出给模型的那段原文。不起作用的、自相矛盾的，标出来 |
| 玩家看到什么 | 哪个界面、显示成什么 |
| 提议 | 删 / 并成一份 / 修 / 留，写理由 |
| 改了玩法变不变 | 变的写清变前变后，标「待仓主定」 |
| 存档 | 旧档要不要迁、怎么迁 |
| 裁判那边 | 动不动第六节的接口 |

表后面写分刀：照下面刀二起的草稿改。觉得草稿不对，就照你的盘点重排，写明理由。

**写完停下，等仓主定**。这一刀不改任何代码。

### 刀二起（草稿：刀一定了以后照定的做）

- **刀二：不起作用的代价**（B6）。
  - 给模型的提示词里不再写「威望-几」。
  - 没人读的 `prestigeCost`、`legitimacyCost`、`breakPenalty` 照刀一定的办，删掉或者改真。
  - `declareWar` 的注释跟着改。
  - 先做这刀：它最小，又直接影响模型发挥。
- **刀三：两方关系归一**（A1–A4）。
  - 一张表，读写同一份。
  - 旧的扁平表那段改走 `setFactionRelation`。
  - 读档时迁一次。
- **刀四：对玩家那一方的关系从两方关系推出**（A2），退掉 `playerRelation` 这一份。读它的十几处一处一处改，每处配测试。写它的诏令那段（A2 的 :4064）改成照两方关系落。
- **刀五：停战归一，应盟参战跟着主战**（B1、B3、B4、B5、B7）。
- **刀六：盟约**（C1–C3）。
  - 盟友从约推出。
  - 朝贡之约照刀一定的办（转封臣，或删掉这种约）。
  - 三处写约归一处。
- **刀七：封臣**（D2–D7、D9）。
  - 贡率 0 照 0；
  - 叛乱立得起战事；
  - 免贡起作用；
  - 各方一样（集权、自治、缺省贡率不再只照玩家那一朝）；
  - 不出 NaN；
  - 退掉 `vassals` 抄本，或者每回合照 `liege` 重建；
  - 宗主亡了，藩属照刀一定的办（D9）。
  - 贡赋落到哪本账，等「各方的账」交付了再接（F 节），这一刀不碰钱。
- **刀八：势力生灭的回写那条路**（E1–E5、A6），跟裁判写口那头拦一样的东西。
- **刀九：剧本数据**（A5、D1、D8）：只出方案，不改 JSON。

## 六、接口约定（裁判写口在用，改到这些要照这里办）

裁判的写口经下面这些落账、读现值。改实现可以；**名字、参数、返回的样子、语义要照旧**。真要改，先在汇报里写清改成什么、为什么，等仓主定；裁判那边跟着改。

```
// 过回合的回写与裁判的落账器都调它们：落了回 true，落不了回缘由（字符串），不抛错吞掉
TM.Endturn.AI.apply.landFactionSuccession / landFactionCreate / landFactionDissolve / landFactionChanges
TM.Endturn.AI.apply.landFactionRelationShift / landFactionWarDeclare / landFactionWarPeace
TM.Endturn.AI.apply.landFactionPactMake / landFactionPactBreak / landFactionVassal / routeFactionEventWar

// 两方关系
setFactionRelation(from, to, patch, options)        // tm-relations.js
factionRelationValue(a, b)                          // a 对 b 的关系值：是数照数，没记回 null
syncFactionRelationsFromList(list)

// 战事、停战、盟约
CasusBelliSystem.declareWar / endWar / findCB / types   // endWar 收编号，也收那场战事本身
WarWeightSystem.truceUntil / addTruce / removeTruce
TreatySystem.createTreaty / breakTreaty / checkViolations / between / types / typeOf / nameOf / endOf / isAlliance / onChange
                                                    // breakTreaty 收编号，也收那份约本身

// 封臣
establishVassalage(vassal, liege, relationType) / breakVassalage(vassal) / setVassalTerms(vassal, terms) / liegeChainOf(name)
refreshVassalAutonomy(name)                         // 宗藩改了，这一方地块上照宗藩推出的管辖重推

// 玩家那一方
_tmPlayerFaction(world, cfg) / _tmIsPlayerFaction(fac, world, cfg)   // tm-utils.js
```

- 裁判那边读两方关系的数走 `factionRelationValue(a, b)`（`web/tm-referee-writes.js` 的 `relationOf` 调它）；关系的种类还是自己照两份表读。刀三把两份表并成一份时，这个读口照留：名字、参数、语义（a 对 b 这一向的数，没记回 null）都不变，里头改读并成的那一份。种类也要一个读口的，加上，在汇报里写明，裁判那边改去调它。你不改裁判的文件。
- 每一刀都要跑 `node scripts/run-smokes.js --grep referee`，必须全过。
  - 裁判的测试因为你**有意**改了语义而红的，停下汇报：哪一支、哪一条断言、变前变后各是什么。
  - 不许改裁判的测试去迁就。

## 七、硬规矩（违反任何一条，这刀不算完）

1. 先减后修。重了的并成一份，不许再加第三份来「同步」那两份。没人读的删掉，不许留着「以后可能有用」。
2. 不加开关，不留两套：不加「默认关、零回归」的 flag，不让旧写法和新写法并存。退掉的字段读档时迁一次，之后不再写。
3. 各方一样：不许新写只认玩家那一方的逻辑。玩家那一方的现有玩法要变的，刀一里写明，等仓主定。
4. 不许把错藏起来：
   - 不写 `try{…}catch(_){}` 吞错；catch 住只打一行 `console.warn` 也不行。
   - 本来就该在的模块，不用 `typeof X === 'function'` 绕过。缺了就该报错。
   - 不用 `|| 0`、`|| 0.3`、`|| {}` 把「记的是 0」「没有这一项」混成一样。是数的照原数，没记的另说。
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
   - 官方剧本 JSON（剧本数据只出方案）；
   - 发版、热更、ship，一律不碰。
10. 中文名不翻成英文；不用 sed 整文件改写；不动行尾（`.gitattributes` 是 `* -text`，有的文件是 CRLF，改完数一下只有 LF 的行数，前后要一样）。改含中文的段落，改前改后各数一次中文字数。
11. 读随便，写走账：`lint-gm-writes` 只认得 `GM.x = …` 这种写法，看不见 `fac.liege = …`、`fac.aiStrategy.alliances.push(…)`。所以退掉的字段，要贴 grep 命令和输出，证明仓里再也没有写它的地方（迁移那一处除外）。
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
   - `node scripts/run-smokes.js --grep referee`，以及 `--grep faction`、`--grep relation`、`--grep war`、`--grep treaty`、`--grep vassal`、`--grep feudal`、`--grep save`
   - `node scripts/ci-smokes.js --jobs 2`（全量，贴最后的汇总行）
   - `node scripts/regen-derived.js --check`（在仓根跑）
   - 退掉的字段：grep 命令和输出
8. 下一刀打算怎么做，写一两句，然后停下等回复。

## 九、分支与提交

- 从最新 main 开一条分支，比如 `codex/shili-jiuzhang`。一刀一个提交，提交信息照 `CONTRIBUTING.md` 第七节的「战报体」写。
- 不直接推 main，不 force-push，不用 `--no-verify`。合不合并由仓主定。
