# 工坊舆图题名：文字排布岸线遮罩

`web/preview/scroll-atlas-title-mask.js` 是供题名排布用的岸线阈值图，从山河境的公开可编辑岸线矢量获得，不作背景图、区域边界或地块命中。它没有包含颜色、完整地形图、推进规则或用户档案。

- 对应可编辑矢量：[environment.js 固定提交](https://raw.githubusercontent.com/misfit-user/tianming/fd085c47d42d48f725f354a2c815cacab1437343/web/vendor/shanhe25d/environment.js)，SHA-256 `7a9f5ff7d4c2e53cdb067a43e3018b24092f411d7c8980cf114c2b3c7fe00b19`。
- 对应原 Canvas2D 实现：[terrain.js 固定提交](https://raw.githubusercontent.com/misfit-user/tianming/fd085c47d42d48f725f354a2c815cacab1437343/web/ui/scene/map/terrain.js)，SHA-256 `bb441b281cd72ea8648f49e08963cc39fbe441ce660b1a5ebcf05f1567765328`。整数比例 2，以 `waterMask` 的 R 通道 >=128 为 1，逐行 LSB-first 打包为 gzip。
- 复现：下载上述两份原始可编辑输入，在安装了 `playwright-core` 和 Chromium 的环境运行 `node rebuild-land-mask.cjs environment.js terrain.js out.js`；也可用 `CHROMIUM_EXECUTABLE` 选择 Chromium。本版本原浏览器为 143.0.7499.0。解压位图 SHA-256 为 `c186a014736e58e6b5f41bfaf76d1f947e78bfc69ff12e2bd5e828ff5d69488a`。绘制不访问网络。
- 岸线资料来自 [Basemap Data 2.0.0](https://pypi.org/project/basemap-data/2.0.0/) 的 GSHHG 2.3.6 / GMT 5.x。Basemap 的 GSHHG 派生岸线数据按 LGPL-3.0-or-later 提供，不是公有领域。本目录 `shoreline-licenses/` 原样保留对应的 `COPYING`、`COPYING.LESSER`、`LICENSE.mit`、`LICENSE.epsg` 和正式山河境来源说明；保留 MIT/EPSG 的原通知不表示改用那些许可证。这里不重新分发完整山河境美术包。
