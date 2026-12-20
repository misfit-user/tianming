# 剧本工坊 · 新界面重做（2026-12-19）

> 范围：把「著卷」（剧本工坊 + 国师）整体搬进新界面，按新界面的器物语汇重做前端。
> 旧工坊（`web/preview/scenario-editor-reset-*`）原样保留，作为回退入口，不删不改。
> 参考：`web/docs/juben-workshop-redesign-brief.md`（范式 D：案头外壳 + 常驻国师 + 单章聚焦 + 统一草稿回路）、
> `docs/guoshi-reset-20261015/plan.md`（国师 S1–S7）、Codex 分支 `codex/workshop-removed-receipt-preview`（只取后端与舆图）。

## 一、要守住的地基（不因重做而松动）

1. **存档 clone-then-overlay**：打开时深拷贝一份运行时剧本作为工作本，一切编辑只改工作本的具体路径；
   没被编辑器认识的键（孤键、`_*Note`、新字段）原样随档走，导出即工作本本身，不经转换层。
2. **schema 1:1**：工坊不发明第二种剧本格式。天启（数组变量、字符串 globalRules、扁平区划）与
   绍宋（分类变量、数组 globalRules、递归区划）两种方言都按原样编辑，不互转。
3. **国师沙箱 + 人审才落**：国师只改草稿（`AuthoringAgent.makeDraft`），改动经「改动折子」逐条取舍，
   通过「只看新问题」的校验后，才作为一笔事务写进工作本；放行模式也走同一条提交路。
4. **运行时字段规格是完整度真源**：`RUNTIME_FIELD_SURFACES` 原样抽出（见 §五），既给界面标注，
   也直接作为 `fieldSurfaces` 交给国师。
5. **不碰运行中的模板**：官方剧本经 `TMOfficialScenarioLoader.ensure` 取到后立即深拷贝，工坊从不写回
   `P.scenarios` 里的官方条目。写回游戏只新增/替换用户卷。

## 二、为什么是「新界面里的一屏」而不是另开一页

旧工坊是独立页面，靠 localStorage/IndexedDB 交接载荷再整页跳转，大剧本的「试玩」会撞 localStorage 配额。
新工坊挂在新界面里（标题页「著卷」打开，掩卷回标题），好处：

- 与新界面共用器物库、字体、缩放、签条、设置；没有第二套样式。
- 经适配层直接拿到官方剧本懒加载、`P.scenarios`、`startGame`、桌面 `tianming.saveScenario`：
  试玩在同一页里装卷开局，不再走 URL 交接。
- 国师那几支经典脚本（provider / agent / ledger / web）在第一次开工坊时按需装载，不拖慢游戏启动。

开发与截图另有独立页 `web/ui/dev/workshop.html`：不起三维舞台，同一套代码、同一个适配层（内核不在时
适配层自行装官方剧本脚本）。

## 三、分层

```
web/ui/workshop/            界面（ES 模块；只经适配层碰内核）
  index.js                  openWorkshop()：按需装样式、挂整屏、掩卷回标题
  workshop.css              全部样式，只用 kit 的令牌（--lac-* / --paper* / --gold* / --verm* …）
  model/                    纯逻辑，node 可直接测
    labels.js               字段词典（由旧工坊一次性抽出，见 §五）
    catalog.js              九章 + 杂项的分章、条目集合的命名/新建模板、字段组
    path.js                 路径解析/读写（a.b[3].c）
    doc.js                  工作本：事务、撤销/重做、修订号与租约、改动计数、导出
    dialect.js              方言识别与变量/规则/区划的读法
    folio.js                国师改动按条目归组、字段中文名、取舍集合
  views/                    各部件：shell（外壳、键盘、存卷/试玩/写回/导出）、launch（开卷台）、chapter（章）、
                            collection（条目目录 + 详情）、tree（行政区划树）、fields（按值的形给编辑器）、finder（检索）
  agent/                    国师席。不叫 guoshi：新界面已有 screens/guoshi.js、adapter/guoshi.js，那是「国势」仪表
    dock.js                 席面：对话流、思考折叠、步子轨迹、改动折子、校验差量、权限三档、改动账
    commit.js               纯逻辑：折子上的校验判词（verdictOf）与落笔计划（planCommit），node 可测
    steps.js                工具名、路径、值的中文读法；旁白的轻量 Markdown
  atlas/                    舆图章（移植 Codex 的舆图数据层与画幅，界面重写）
web/ui/adapter/
  workshop.js               卷源（官方/工坊卷宗/本机/游戏内/导入）、存卷、导出、写回游戏、试玩
  workshop-fields.js        运行时字段规格 FIELD_SURFACES（来源里写着 GM.xxx / P.xxx 路径，按边界守卫只能放适配层）
  workshop-agent.js         国师内核桥：按需装脚本、编辑器适配器、run/abort/steer、diff/apply、改动账
  workshop-atlas.js         舆图引擎桥（ScrollAtlasModel/View 等经典脚本）
web/workshop-atlas/         舆图引擎（经典脚本，移植自 Codex 工坊分支，原名不改便于对照）：数据层、形、画幅、设色、题名、浮雕底图
```

`lint-ui-boundary`：`web/ui/workshop/**` 不得出现 `GM.`/`P.`/`TM.X`/`window.startGame` 等，一律走适配层。
`lint-ui-identity`：工坊界面文案用中立词（政令、章奏、案头、群臣），不写元首专属字。

## 四、版面

```
┌ 卷首横栏（漆）：卷名·朝代·方言印 │ 存卷 试玩 写回 导出 │ 撤销 重做 │ 掩卷 ┐
├ 章签（竖排签子） ┬ 主案（纸）                          ┬ 国师（漆 + 金线）   ┤
│ 卷首 人物 势力   │ 章题 · 本章完整度                    │ 对话流 / 思考 / 工具 │
│ 官制 舆图 钱粮   │ 条目目录（检索、筛选、新增、复制、删） │ 改动折子（逐条取舍） │
│ 兵事 纪事 法度   │ 条目详情（字段组表单，中文名 + 原键）  │ 校验差量 · 权限三档  │
│ 杂项             │                                     │ 输入（运行中可插话） │
└ 底栏：校验摘要 · 存卷状态 · 改动计数 ────────────────────────────────────────┘
```

- 开卷台（未开卷时）：官方三卷、工坊卷宗（本机 IndexedDB）、本机剧本（桌面）、游戏内自撰卷、导入 JSON、新建空白卷。
- 字段编辑器按值的形状渲染：短文本、长文本（书写笺）、数值、开关（开关钮）、标量数组（签条串）、对象（可折叠字段组）、
  对象数组（子目录 + 详情）。中文名取词典；没有中文名的键照原键显示，不藏。
- 人物、势力、事件、变量有专门的详情编排（字段组来自 `editor-reset-inventory.js` 的同一份分组）。
- 全局检索（Ctrl+K）：跨章找条目与字段。改动史：撤销栈逐笔可回。

## 五、字段词典的来源

`web/ui/workshop/model/labels.js` 由旧工坊 `scenario-editor-reset-app.js` 中 21 份字面量
（`RUNTIME_FIELD_SURFACES`、`FIELD_DESCRIPTIONS`、`FAC_LABELS`、`EVENT_LABELS` …）经 vm 求值一次性抽出，
中文逐字保留。唯一的改动：10 处元首专属词按新界面身份守卫换成中立词——诏令→政令、奏疏→章奏、
御案→案头、「可下达的圣旨与诏令」→「可颁行的政令」。

其中 `RUNTIME_FIELD_SURFACES` 一份抽到 `web/ui/adapter/workshop-fields.js`：它的 sources 列写着 `GM.xxx`、`P.xxx`
这样的内核路径，`lint-ui-boundary` 只许适配层出现这些字样。官方三卷里有、旧词典里没有中文名的 22 个顶层键
（史载覆亡之年、开局风闻、各类编者注记……）在 `catalog.js` 的 EXTRA_TITLES 里补了名。

## 六、国师

- 走 `TM.AuthoringAgent.runAuthoringLoop`，选项与旧栏一致（conventions、priorConversation、editorContext、
  exemplars、microPlanConfirm、stream/onDelta、webAsk、stateNotes、fieldSurfaces）；`caller` 可注入，测试用假模型。
- 编辑器适配器（`getScenario / captureLease / isLeaseCurrent / getFileKey / getFileLabel / openFile / getContext / commit`）
  直接包工作本：租约 = 文档身份 + 修订号；commit 只接受当前租约，写成一笔「国师」事务，可撤销。
- 结果分流：澄清 / 进谏 / 计划（批准执行或重规划）/ 未完成（还差什么 + 续做 / 从当前重来）/ 完成（改动折子 + 校验差量）。
- 应用：`applySelectedDiffs(当前, 草稿, diffs, 取舍)` → 选后复核（与旧栏同组校验，只认新问题）→ `commit`。
  冲突（国师干活期间手改过同一处）整笔不落，提示让国师按现状重做。
- 权限三档：问策（只出计划）、共审（默认，人逐条取舍）、放行（完成且无新问题即自动应用）。
- 改动账：每次应用记入 `TM.AuthoringLedger`（IndexedDB `tm-guoshi`），按卷列出，可撤回最近一笔。
- 运行中：停（abort）、插话（steer）；流式正文与思考实时显示，思考可折叠。
- 折子上的判词与落笔前的复核是同一道闸（`commit.js` 的 `verdictOf` / `planCommit` 都走 `newIssues`）：
  判词说「会拦住」的，落笔一定拦；判词说可落的，落笔不会再被新问题拦。不信内核回报的 finalValidation（可能缺）。
- 步子轨迹：一步一行（写动作朱点；写失败、收尾被拦标红，原话留在悬停提示），旁白与插话按时间穿插；
  连续同名的步子折成「×n」，超过 8 步把前面的折起。正在拟的那一步实时显示目标（从流式参数里先抠出 path / collection / name）。
- 眼下：各章视图报出 `where()`（当前集合、条目），席面据此生成 editorContext 和输入框上的「眼下」签；
  条目详情里「问国师」圈定一条，签变成「圈定：…」。
- 计划：问策出的计划等批。批了从现在的稿子动手，接着同一段对话；再问策是改计划，旧计划的钮作废；
  不批直接另说，计划作罢，另起对话。

## 七、舆图

移植 Codex 的舆图数据层与画幅（`scroll-atlas-model / shape / view / ink / relief / title-core / titles`），
其「每笔命令只产出路径清单，写回由宿主掌管」正好接工作本事务。界面按新界面器物重写（`ui/workshop/atlas/`）：
图左缘三枚层级印（天下 / 省道 / 州县），上缘三枝透镜签（势力 / 地形 / 交通），检索条；图右一张签随选区换——
天下列各方，一方列其省道，一道列其州县，一处一张表（名称、归属、地形、隶属、区划、通路）；另有「体检」。

- 放处：`web/workshop-atlas/`。不放 `web/preview/`——发版只留 preview 下的 `img/`，脚本会被剔掉。
- 底图浮雕图随移植入库，来源说明（同目录 `.md`）与生成器（`tools/ui-art/map/build_workshop_relief.py`）一并带上。
- 题名用新界面器物已装的马善政楷书、霞鹜文楷（kit/fonts.css 的 TM-MaShanZheng / TM-WenKai），不另带字体子集。
- 写回：命令回 `{ next, paths }`，工作本 `applyPaths` 照清单写一笔。清单里某路径的上级也在清单里时略过（上级整块已带上）；
  删除放最后、同一列由后往前删。数据层的冒烟（`smoke-workshop-atlas-model`）随移植带来，三卷官方舆图实跑；
  落进工作本另有 `smoke-workshop-newui-atlas`。
- 一处工坊只起一幅画（canvas、题名、浮雕都重）：章页重绘把同一幅挪进新槽，镜头与选区不丢。稿子改了（自己改、撤销重做、
  国师落笔）就重新索引，按编号找回选区——州县凭 id 与下标、道凭 key、势力凭 id，显示名从不充当选区（`atlas/pick.js`）。
- 点选的粒度随层：天下层点一方、省道层点一道、州县层点一处；什么都没选时推近拉远自动换层（与正式地图同一组远近界线，留缓冲）。
  选着一处时镜头收在它与四邻上。检索认州县名、编号与旧名（改名时引擎把旧名记进 `aliases`）。
- 改只走引擎的命令（`cell` / `circuit` / `jurisdiction` / `route`）：名字回车或移开才写，不逐字写；不成就在签顶说为什么，稿子不动。
  国师席的「眼下」随选区换（一处 → `map.regions.i`，一道 → 省道登记，一方 → 势力表）。
- 两份地图（`map`、`mapData`）都有州县时，后一份那一目只说明「舆图上两份一并改」，不另起一幅。
- 地界：形状只走引擎的命令（`draw` / `split` / `merge` / `remove` / `boundary`，铺起始图是一批 `draw`），能不能动也由引擎判
  （`canDraw`：工坊画的图，或没有多层行政树、分账合同的图；`canReshape` 另要单环、块数不多），界面不另判一套。
  - 没有地图的卷：「尚缺」里「铺开舆图」写一副白纸（与引擎起图同一副骨架）。正式运行把没有州县的图当没图，白纸无害。
  - 空图给两条路。「铺起始图」：每个势力铺一块示意的地，名取都城（撞名、缺名、与势力名相混的叫「某某治所」），各成一道
    「某某辖境」；块排成错缝的几行，相邻的共一条曲折的界，共界上的点两边逐点相同，引擎据此认接壤；整批记一笔。
    还没有势力、或势力多过 24 个时说明为什么，前者指去「势力」章。「绘地」：自己勾第一块。
  - 绘地：在图上的虚线框里一点一点点出轮廓，靠近已有界点就吸上去（要接壤，就沿共界把邻地的界点逐个点过）；点回首点或回车收笔，
    Ctrl Z / 退格撤一点（这时不撤稿子），Esc 作罢（落了三点以上要连按两回）。每落一点让引擎试一回，重叠、穿界当场在签上说。
    名称、归属、隶属（本方的道，或新设一道）、地形在签上填。没有轮廓的州县可「补绘轮廓」。
  - 一处州县的「地界」四件：分设（引擎自取一条对角切开，新块隶属同道、别道或新设一道）；并入（只列同属一方的邻块）；
    勘界（点一个界点再点它的去处，或方向键挪一像素、Shift 挪五像素，邻地共用的点一起挪；挪不成的由引擎试过后说，「落定」不亮）；
    撤除（一方最后一块、都城所在、还有依附的，引擎拒）。
  - 签换页时焦点随旧页没了，就交还给图，Esc 一路退层接得上。
- 整套的地图编辑器仍是独立的 `map-editor.html`，不在工坊里重做。

## 八、写回与试玩

- 存卷：工坊卷宗存本机 IndexedDB（库 `tm-workshop`，`meta` 存目录行、`body` 存全文），Ctrl+S；
  每两分钟、掩卷、试玩前自动暂存到 `__autosave__` 一格，下回开卷台头一项就是「续写」。桌面另可存入剧本目录。
- 写回游戏：把工作本装入 `P.scenarios` 并持久化，新界面「開卷」即可见。官方底本改出来的稿一律换新 id、
  名里去掉「（官方）」（开卷目录凭这三字认官方卷）；从游戏里开的自撰卷按原 id 覆盖。
- 试玩：同上装一份带沙盒标（`_scenarioEditorSandbox`，与旧工坊同一个标）的副本，名后标「试玩」，不落盘，
  掩卷后交给启幕的开卷流程直接开局。内核下回启动时，沙盒桥照旧清掉遗下的试玩卷。
- 导出：工作本原样 `JSON.stringify` 下载。

## 九、切片

1. 设计 + 模型层（词典、分章、路径、工作本、方言、折子归组）+ node 冒烟。
2. 工坊外壳、开卷台、各章编辑器（适配层 workshop.js）+ 标题页「著卷」接入。
3. 国师席（适配层 workshop-agent.js、席面 agent/）+ 假模型冒烟（smoke-workshop-newui-guoshi）。
4. 舆图章：先移植引擎与写回（无界面、可测），再做舆图章的界面（看、点、改属性与通路、体检），
   再做地界（铺开舆图、铺起始图、绘地、补绘、分设、并入、勘界、撤除）。
5. 校验、截图、收尾。

每刀收尾：`node web/scripts/lint-arch-all.js`、`node tools/newui/lint-ui-boundary.cjs`、`lint-ui-identity.cjs`、
`check-imports.cjs`、相关冒烟；新增 web 文件后 `npm run regen`。
