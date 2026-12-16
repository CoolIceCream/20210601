# 我的水族箱（Aquarium）

一款手绘风格的休闲养鱼微信小游戏 / H5 网页游戏：抽鱼苗、喂鱼、配种繁育、看鱼慢慢长大，还能带着鱼去参加运动会、去鱼塘抛竿钓鱼、和 NPC 打五轮词条对战。

- **当前版本**：`1.2.3`（存档版本 `v12`）
- **代码仓库**：`git@github.com:CoolIceCream/20210601.git`
- **在线 H5**：<https://aquarium-fish.app.workbuddy.host/?sharecode=54LREH2A4J>
- **运行形态**：同一份源码同时跑在「微信小游戏」和「浏览器网页」两个容器里

---

## 玩法一览

| 模块 | 说明 |
|---|---|
| 鱼缸养成 | 多鱼缸 / 仓库，抽鱼苗、投喂、自动喂食器、离线收益、卖鱼、图鉴收集；成鱼会持续产出鱼币 |
| 鱼苗与词条 | 14 种鱼（R / SR / SSR），每条鱼可带最多数个词条（金鳞、快长、易养、亲缘、速繁、双生、神行、扶摇、拔山、龙鳞），词条分等级并影响属性与售价 |
| 繁育 | 选两条鱼配种，消耗饱食度与鱼饵，词条可遗传，鱼苗直接进鱼篓 |
| 金鲤鱼进化 | 金鲤鱼携带「龙鳞」可逐阶进化，带来更强产出与外观变化 |
| 鱼塘钓鱼 | 升级鱼塘解锁鱼塘，抛竿钓鱼小游戏（咬钩时机、珍珠、牡蛎、鱼饵） |
| 小鱼运动会 | 游泳竞速 / 鲤跃龙门 / 搏斗三类项目，按鱼的速度、成长、词条与进化阶算分，每日可参赛拿奖牌 |
| 词牌阵 · 词条对战 | 与 NPC「牌桌老龟」打 5 轮：每轮从自己的词条库 3 选 1，对手同时出牌，比当前牌阵分数记胜场，最终比总分定胜负；赢了可抽对手 1 张词条收入词库；每局送 1 条鱼苗（胜场 0–2 → R，3–4 → SR，5 → SSR，词条最多 3 条） |
| 存档 | 本机自动存档（双写主键 + 备份、H5 另有 IndexedDB 镜像）；系统面板支持**存档码**导出 / 导入换设备迁移；云存档为可选的跨设备同步 |

---

## 技术特点

- **纯 Canvas 2D**：鱼、UI、粒子、浮动文字全部用代码绘制，无图片运行时依赖；手绘描边风格统一在 `render/theme.js` 与 `render/fishart.js`。
- **零第三方运行时依赖**：只用原生 JavaScript（CommonJS 模块），Node.js 仅用于打包与测试脚本。
- **一码两端**：`platform.js` 屏蔽微信小游戏（`wx.*`）与浏览器（DOM / localStorage / IndexedDB / 剪贴板）差异；`game.js` 是唯一小游戏入口，业务装配在 `boot.js`。
- **配置与逻辑分离**：所有数值（经济、鱼种、词条、鱼塘、运动、对战等）集中在 `config/` 分表，业务代码只通过 `config/index.js` 读取。
- **存档带迁移**：`core/save.js` 负责序列化、旧键位与旧版本迁移（v2 → v12），改存档结构时递增 `config/index.js` 的 `saveVersion` 并补迁移逻辑。
- **自动化测试**：16 套 Node.js 测试脚本，共 **333 项**用例，覆盖核心逻辑、布局、渲染、触摸全流程、存档往返与浏览器端到端探针。

---

## 目录结构

```
wechat-game/
├── game.js              # 微信小游戏入口（只负责兜底启动异常）
├── game.json            # 小游戏配置（竖屏）
├── project.config.json  # 微信开发者工具工程配置
├── boot.js              # 启动装配：读档、建界面、主循环、存档调度
├── platform.js          # 容器适配层（wx / 浏览器）：存储、IndexedDB、剪贴板、屏幕、生命周期
├── config/              # 纯数据配置表
│   ├── index.js         #   配置汇总 + 版本号 / saveVersion
│   ├── economy.js       #   经济：起始资源、产出、成长、抽卡、售价、鱼缸、离线、喂食、捕食者
│   ├── species.js       #   鱼种表（14 种）
│   ├── traits.js        #   词条表（10 种）与等级 / 槽位
│   ├── items.js         #   道具
│   ├── pond.js          #   鱼塘与钓鱼
│   ├── breed.js         #   繁育
│   ├── sports.js        #   小鱼运动会
│   ├── word.js          #   词牌阵词条对战（牌型倍率、难度曲线、鱼苗稀有度）
│   └── cloud.js         #   云存档公开配置
├── core/                # 纯逻辑层（不碰画布，可 Node 直接测试）
│   ├── state.js         #   状态结构与新档初始化
│   ├── save.js          #   存档序列化 / 反序列化 / 迁移 / 双写备份
│   ├── savecode.js      #   存档码编解码（AQ1.<base64url>.<校验>）
│   ├── cloudsave.js     #   云存档（可选，微信扫码登录）
│   ├── fish.js          #   鱼的创建、成长、词条归一化、售价
│   ├── sim.js           #   主模拟：游动、投喂、产出、离线结算前置
│   ├── shop.js          #   鱼苗抽取（按稀有度随机）
│   ├── storage.js       #   仓库 / 鱼篓容量
│   ├── wallet.js        #   货币
│   ├── codex.js         #   图鉴
│   ├── breed.js         #   繁育
│   ├── dragon.js        #   金鲤鱼进化
│   ├── pond.js          #   鱼塘升级与钓鱼规则
│   ├── pondgame.js      #   抛竿钓鱼小游戏
│   ├── sports.js        #   小鱼运动会
│   ├── word.js          #   词牌阵 · 五轮词条对战（发牌、NPC 出牌、结算、抽牌、奖励鱼苗）
│   └── predation.js     #   捕食者逻辑
├── render/              # 渲染层（Canvas 2D）
│   ├── index.js         #   渲染总入口，按界面/浮层顺序绘制
│   ├── canvas.js        #   画布与视口
│   ├── theme.js         #   主题色板、字体、果冻按钮等公共绘制
│   ├── scene.js         #   鱼缸主场景
│   ├── fish.js          #   鱼的绘制与朝向动画（含掉头防抖）
│   ├── fishart.js       #   各物种外形绘制
│   ├── hud.js / frame.js / modal.js / decor.js / util.js
│   ├── sheet.js         #   底部功能面板（鱼缸 / 商店 / 背包 / 系统等入口）
│   ├── codex.js / sell.js / breed.js / chest.js / sports.js
│   ├── pondgame.js      #   钓鱼界面
│   ├── word.js          #   词牌阵对战界面
│   ├── sysmenu.js       #   系统面板（存档状态 / 云存档 / 存档码 / 清档）
│   ├── cloud.js         #   云存档浮层
│   └── code.js          #   存档码浮层
├── ui/                  # 交互层
│   ├── layout.js        #   所有界面元素的尺寸与可点矩形（分辨率自适应）
│   ├── touch.js         #   触摸命中与界面路由
│   ├── session.js       #   会话态（当前浮层、选中、toast 等）
│   ├── view.js          #   相机 / 视差
│   ├── diag.js          #   错误兜底与诊断
│   └── debug-panel.js   #   调试面板（config.debug.enabled）
├── tools/               # 构建、测试、截图与美术资产生成脚本（不打包进小游戏）
│   ├── build-preview.js #   打包源码为 preview.bundle.js
│   ├── build-web.js     #   生成单文件 H5：web/index.html
│   ├── web-shell.html   #   H5 外壳（内联字体、云 SDK、模拟 wx 环境）
│   ├── *-test.js        #   16 套测试脚本
│   ├── shot.py          #   无头浏览器截图辅助
│   └── ...              #   鱼/图标精灵表、切片、资产构建脚本
├── docs/                # 设计与评估文档（云存档、仓库界面、繁育、金鲤鱼、玩法扩展）
├── web/                 # H5 构建产物（web/index.html，单文件，已内联脚本与字体）
├── preview.html         # 浏览器预览页（加载 preview.bundle.js，按小游戏方式运行）
├── preview.bundle.js    # 源码打包产物（构建生成）
└── assets/              # 字体等静态资源
```

> `.gitignore` 忽略了 `*.bundle.js`、`.shots/`、`.tmp/`、`*.png` 等构建与临时产物；`preview.bundle.js`、`web/index.html` 可用下面命令随时重建。

---

## 运行与预览

### 1. 微信开发者工具（小游戏）

用微信开发者工具「导入项目」选择本目录（`project.config.json` 中 `compileType: "game"`，AppID `wx5cb3a4d0c6198f1d`），或直接上传：

```bash
& "C:\Program Files (x86)\Tencent\微信web开发者工具\cli.bat" upload \
  --project "<本目录绝对路径>" -v 1.2.3 --port 9420 -d "1.2.3 更新说明"
```

### 2. 浏览器预览（开发调试，直接跑小游戏源码打包版）

```bash
node tools/build-preview.js     # 生成 preview.bundle.js
# 用任意静态服务器打开 preview.html，例如：
python -m http.server 8080
# 浏览器访问 http://127.0.0.1:8080/preview.html
```

页面会模拟 `wx` 环境，和真机跑同一份逻辑与渲染。

### 3. H5 网页版（单文件）

```bash
node tools/build-web.js         # 先打包再生成 web/index.html（内联脚本与字体，约 3.6 MB）
# 本地打开：
cd web && python -m http.server 8080   # 访问 http://127.0.0.1:8080/index.html
```

`web/index.html` 可直接双击打开，或部署到任意静态托管（当前通过 App Publishing 发布到固定域名）。H5 调试时可在地址后加 `?stage=390x844` 强制指定逻辑尺寸并左上角对齐，便于截图核对。

---

## 测试

所有测试均为纯 Node.js 脚本，不依赖浏览器，直接运行即可：

```bash
node tools/anim-test.js         #   9 项：鱼朝向防抽动
node tools/boot-test.js         #   6 项：启动装配
node tools/breed-test.js        #  30 项：繁育
node tools/cloud-test.js        #  16 项：云存档与登录回调
node tools/codex-test.js        #  15 项：图鉴
node tools/dragon-test.js       #  19 项：金鲤鱼进化
node tools/headless-test.js     #  47 项：核心逻辑、存档迁移与无头模拟
node tools/localsave-test.js    #  12 项：本地存档双写 / 备份 / IDB
node tools/pond-test.js         #  49 项：鱼塘与钓鱼
node tools/savecode-test.js     #  14 项：存档码编解码与导入导出
node tools/shark-test.js        #  17 项：捕食者 / 鲨鱼相关
node tools/shell-test.js        #  15 项：H5 壳与打包
node tools/sports-test.js       #  23 项：小鱼运动会
node tools/touch-test.js        #  22 项：触摸交互全流程
node tools/view-test.js         #  23 项：布局与渲染
node tools/word-test.js         #  16 项：词牌阵词条对战
```

共 **16 套、333 项**用例，当前全部通过。也可以一次跑完：

```bash
for f in tools/*-test.js; do echo "== $f"; node "$f" | tail -1; done
```

---

## 存档说明

- **本机存档（主）**：每 6 秒自动保存一次，关键操作后立即保存，切后台 / 关闭页面前再保存一次。
  - `aquarium_save`：主存档键；`aquarium_save_bak`：备份键（主键损坏或丢失时自动恢复并回写主键）。
  - H5 额外在浏览器 IndexedDB 写入镜像，`localStorage` 被清空后也能找回。
- **存档码**：底栏「系统 → 存档码」，一键导出一串 `AQ1.` 开头的文本；可在新手机 / 新浏览器粘贴导入，自动走版本迁移校验。
- **云存档（可选）**：仅 H5 提供，用于跨设备同步；电脑浏览器扫码登录，手机端不跳转。
- **版本迁移**：当前 `saveVersion = 12`，老档（v2 / v4～v11）读档时自动升级；改动存档结构时请同步更新 `config/index.js` 的 `saveVersion` 与 `core/save.js` 迁移逻辑。

---

## 配置修改指引

只需要改数值时，修改对应的 `config/*.js` 即可，无需改业务代码：

| 想改什么 | 看哪里 |
|---|---|
| 起始鱼币、产出、成长、抽卡概率、鱼缸 / 仓库容量、离线收益、喂食 | `config/economy.js` |
| 鱼种属性、稀有度、体型、售价倍率、解锁阶段 | `config/species.js` |
| 词条效果、等级上限、槽位、龙鳞概率 | `config/traits.js` |
| 鱼塘等级、鱼饵、抛竿钓鱼参数 | `config/pond.js` |
| 繁育成本、疲劳、遗传规则 | `config/breed.js` |
| 运动会项目、NPC、奖励 | `config/sports.js` |
| 词牌阵牌型倍率、NPC 五轮难度权重、鱼苗稀有度阈值 | `config/word.js` |
| 版本号、存档版本、调试面板 | `config/index.js` |

其他目录的约定：`core/` 不依赖渲染、可在 Node 中运行；`render/` 只读状态不修改；`ui/touch.js` 负责所有点击命中与界面路由；新增界面时需同时在 `ui/layout.js`（布局）、`render/`（绘制）、`ui/touch.js`（交互）、`render/index.js`（绘制顺序）四处接入。

---

## 版本记录

| 版本 | 主要更新 |
|---|---|
| 1.2.3 | 修复鱼群抢食时朝向快速翻面 / 抽动的动画问题（死区 + 方向确认 + 掉头冷却） |
| 1.2.2 | 系统面板新增「存档码」导出 / 导入，支持换手机、换浏览器迁移本地存档 |
| 1.2.1 | 本地存档加固：主键 + 备份双写、H5 IndexedDB 镜像兜底、系统面板显示存档状态；云存档标为可选 |
| 1.2.0 | 「词牌阵」改为五轮词条对战 NPC（难度递增、胜者抽对手词条、按胜场定稀有度发鱼苗）；修复 H5 云存档登录在手机端反复跳扫码页 |
| 1.1.0 | 新增「词牌阵」玩法（每日三次选牌凑牌型的类小丑牌玩法） |
| 1.0.1 | 文案与界面统一：鱼卵全部替换为鱼苗，按钮 / 边框风格统一并居中 |
| 1.0.0 | 手绘风格换皮，新增「鱼塘抛竿钓鱼」玩法 |

更详细的设计与评估文档见 `docs/` 目录：

- `docs/云存档.md`
- `docs/仓库界面.md`
- `docs/繁育系统评估.md`
- `docs/金鲤鱼进化.md`
- `docs/玩法扩展评估与方案.md`

---

## 说明

- 本仓库是微信小游戏工程；H5 版本由同一份源码经 `tools/build-web.js` 打包生成，发布到固定域名。
- 小游戏与 H5 的发布是两条独立通道：前者通过微信开发者工具上传并由微信公众平台提交审核 / 发布，后者是网页链接。H5 链接不是小程序，两者代码容器不同。
