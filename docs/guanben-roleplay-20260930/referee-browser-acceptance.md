# 裁判正式浏览器离线验收

这是验证准备，不是在生产 Pages 运行、不是启用联网试办，也不是调用真实模型。缺任何前置就停止，不拿原生或轻量模拟当浏览器通过。

## 允许运行的准备物

- 在已获授权的同一台 Linux 主机上运行静态服务和浏览器。确认版本：Node 24.x；Debian 13 / Ubuntu 24.04 x86-64 可由 [Playwright 系统要求](https://playwright.dev/docs/intro#system-requirements) 交叉核对。需能正常使用 Chromium sandbox、本地回环，建议开跑前至少有约 4.8 GiB 可用内存，并保留足够磁盘容纳浏览器、图素和解包产物。不要为验收关闭系统安全保护。
- 驱动固定微软发布的 [playwright-core 1.66.1](https://github.com/microsoft/playwright/releases/tag/v1.66.1)，官方 [Chrome for Testing 161.0.8219.4，revision 1260](https://raw.githubusercontent.com/microsoft/playwright/v1.66.1/packages/playwright-core/browsers.json)。请先确认允许安装，在独立临时工具目录准备该精确 npm 包，再用包里的 CLI 本机安装 Chromium：`node "$REFEREE_BROWSER_TOOLS/node_modules/playwright-core/cli.js" install --no-shell chromium`。这是准备说明，不是本次执行记录。Linux 库缺失时按 [官方 CLI 说明](https://playwright.dev/docs/test-cli#install-system-dependencies) 先诊断；改动系统依赖需另获许可。验收脚本本身不下载、不安装、不接管现有登录浏览器。
- 仅用天命自己的 [New UI Runtime Assets v1](https://github.com/misfit-user/tianming/releases/tag/newui-assets-v1)。`newui-assets.tar.gz` 为 [发行资产](https://github.com/misfit-user/tianming/releases/expanded_assets/newui-assets-v1)，发布 SHA-256 为 `f449bc920e538e2ffe1abac09ca941ac3e030e7cef739a305442364ce2d3873e`。获准下载后，先对照摘要，再解包到独立目录（其下直接是 `map/`、`fonts/` 等），把路径交给 `REFEREE_NEWUI_ASSETS`。正式环境可按仓库 Pages 的资产流程准备，但本验收不能触发部署工作流；本地预演只读取已核过的 63 件 NewUI 运行图素与该提交实际入库的游戏文件，不从随机 CDN 找替补。
- 使用同一已推分支经独立复核的完整 40 位提交，保证跟踪文件无改。脚本另校验该回合所选官方内置剧本的真实脚本大小、SHA-256 和受控文件路径。

## 命令与通过线

在准许运行的本地准备物齐全后，设置 `REFEREE_ACCEPT_SHA`、`REFEREE_BROWSER_TOOLS`、必要时设置 `REFEREE_NEWUI_ASSETS`。先运行：

```sh
node web/scripts/verify-referee-rehearsal-browser.js --preflight sc-jianyan1-1127-shaosong
```

预检输出只证明输入可用，**不启动浏览器**。正式离线点验删掉 `--preflight`。需要先验确实有真人选择的闭环时，优先绍宋；支持另外指定 `sc-tianqi7-1627` 或 `sc-tang840-840`，不能以别的模拟页代替正式开卷。应留证实际新界面本位开局、真人确认原议、固定答复且无外部请求、过三期逐轮日序与原主镜两槽、原档重新打开后另一次明确确认并实际推进；不能只以一个画面或第 4 回合标题当通过。真正供应商、费用及数据目的地需另行批准，本离线验收不包含它们。

现有 Dot 执行端查到 Debian 13 x86-64 与 Node 24，但没有可运行的正式浏览器成品或本地完整发行图素；独立云浏览器不与该执行端共用回环。未安装或下载任何东西，未运行完整浏览器验收。
