# 剧本工坊舆图底图

此图仅供读图。准入须通过正式游戏 TMShanheRuntime.projection 现有配准规则的当前图检查。未逐地登记经纬的卷，须有明确地理投影且与实际画幅一致；
无可信地图坐标、配准不合、底图缺失，仍保留可编辑的纸面政区图，不按图名猜位置。
不从此图推导疆界、治所、河道归属或行政区划；这些仍以当前剧本的矢量编辑记录为准。

- 高程：**Terrain Tiles (Mapzen / Amazon Web Services Open Data) — SRTM, GMTED2010, ETOPO1**。使用正式新 UI 的 dem.png，原图 4200×3080，范围东经 55° 至 160°、北纬 67° 至南纬 10°；来源见 web/ui/assets/map/NOTICE.md。
- 江河、湖泊：**Natural Earth 50m physical data**（公有领域），取项目现有 web/ui/scene/map/trunks.js 及其来源 web/preview/img/east-asia-basemap-data.js。用的是地形资料，不是该年代河流走向。
- 设色：正式新 UI 的 LOOK_QINGLV 及 politics.js。工坊在等经纬底图采用固定打光和较轻的今设色，远看势力、近看地形；不运行游戏相机，保留可精确点击的绘图几何。
- 底图由 tools/ui-art/map/build_workshop_relief.py 离线生成；生成器校验原高程图 SHA256。成品为 2100×1540 单幅 WebP，不引入正式游戏的 WebGL、完整地形网格或网络请求。
