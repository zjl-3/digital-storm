# 开发指南（DEVELOPMENT）

## 1. 环境要求

| 项 | 版本 / 说明 |
| --- | --- |
| Node.js | ≥ 20（开发验证使用 v22.23.4） |
| npm | ≥ 10（开发验证使用 10.9.9） |
| 开发依赖 | `typescript@5.9.3`、`esbuild@0.24.2`、`@types/node@22.20.8`（仅开发期，运行时零依赖） |
| 可选 | Microsoft Edge（仅 `scripts/shot.mjs` 截图验证用） |

```bash
npm install
```

## 2. 常用脚本

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 构建 Web 版并启动本地静态服务（默认 `http://127.0.0.1:5173`，可用 `PORT=xxxx` 修改） |
| `npm run typecheck` | `tsc --noEmit` 严格类型检查（覆盖 `src` 与 `tests`） |
| `npm test` | 用 esbuild 打包 `tests/*.test.ts` 到 `.test-build/`，再由 Node 内置测试运行器执行 |
| `npm run build:web` | 生成 `dist/web/app.js` 并复制 `index.html` |
| `npm run build:douyin` | 生成 `dist/douyin/game.js`、`game.json`、`project.config.json` |
| `npm run build` | 同时构建 Web 与抖音产物 |
| `npm run verify` | `typecheck + test + build`，提交前必须全绿 |
| `node scripts/shot.mjs <场景>` | 开发辅助：Edge 无头 + CDP 截图（需要先启动 `npm run dev`） |

## 3. 本地调试

1. `npm run dev`，浏览器打开 `http://127.0.0.1:5173`。
2. 打开开发者工具的设备模拟（如 390×844 / 375×667），刷新页面即可看到移动端等比布局。
3. 控制台可通过 `window.__digitalStorm` 访问应用实例（`profile`、`session`、`current`、`screens`、`platform` 等），便于排查：
   - `__digitalStorm.session.board` 当前棋盘
   - `__digitalStorm.current.name` 当前页面
   - `__digitalStorm.platform.storage.getItem('digital-storm:profile')` 档案原文
4. 清除本地数据：`__digitalStorm.clearLocalData()` 或设置页「清除本地成绩」。

### 截图/交互验证脚本（可选）

`scripts/shot.mjs` 会启动无头 Edge，通过 CDP 设置移动端视口并执行点击/滑动/刷新等步骤后截图到 `.shots/`（已 gitignore）：

```bash
node scripts/shot.mjs home          # 首页
node scripts/shot.mjs classic       # 开始挑战 → 移动 → 暂停 → 恢复 → 通关 → 结算 → 分享卡
node scripts/shot.mjs input         # 真实指针输入：点击相邻方块 + 滑动
node scripts/shot.mjs resume        # 中断恢复：走一步后刷新，应恢复为暂停态
node scripts/shot.mjs daily | rush | leaderboard | stats | settings | rushGame
VIEW_W=375 VIEW_H=667 node scripts/shot.mjs classic   # 小屏检查
```

Edge 不在默认路径时通过 `EDGE_PATH` 指定；端口冲突时修改脚本内 `PORT`。

## 4. 代码约定

### 4.1 分层红线

- `src/core/**`、`src/game/**`：**禁止**出现 `document`、`window`、`localStorage`、`tt`、`requestAnimationFrame`。
- **禁止**在 `core`/`game` 中直接调用 `Math.random()` 或 `Date.now()`：
  - 随机必须由显式种子经 `createRng` 产生；一次性种子只在 `ui` 层用 `freshSeed()` 生成。
  - 时间必须通过注入的 `clock`（`Stopwatch` 构造参数 / `GameSession` 的 `options.clock`）；UI 层统一用 `app.now()`。
- 平台差异只能写在 `src/platform/*`；其余代码只依赖 `Platform` 接口。
- 新增平台 API 调用前先确认官方文档并做 `typeof` 特性检测；不得凭猜测调用不存在的接口。

### 4.2 新增页面

1. 在 `src/ui/screens/` 新建类实现 `Screen`：`name`、`render(ctx, w, h)`、`onPointerDown/Up`、可选 `enter/exit/update`。
2. 在 `App.screens` 注册，并把名字加入 `ScreenName`。
3. 所有可点区域在 `render` 中通过 `HitList.add(id, rect)` 登记；**不要**在输入处理里手写坐标范围。
4. 使用 `drawPageHeader` / `drawPrimaryButton` / `drawOutlineButton` 等统一组件与 `COLORS`/`FONTS` token，不要自造颜色与字号体系。
5. 页面状态在 `enter()` 中重置；如依赖会话事件，在 `enter` 订阅、`exit` 退订。

### 4.3 新增难度 / 模式参数

- 难度：修改 `src/config/difficulty.ts` 的 `DIFFICULTIES`（并保证 `BoardSize` 仍为 3/4/5，若扩展尺寸需同步 `board.ts` 的可解性规则与测试）。
- 极速限时：`RUSH_OPTIONS` 在 `src/config/constants.ts`；页面文案在 `screens/rush.ts`。
- 每日挑战常量：`DAILY_SIZE`、`DAILY_DEPTH`（`constants.ts`）——修改会改变所有日期的题目，需在发布说明中注明。

### 4.4 修改数据结构 / 存储

- 必须提升 `PROFILE_VERSION` 并在 `migrateProfile` 中写迁移逻辑（保留旧版本兼容分支）。
- 同步更新 `tests/profile.test.ts` 的脏数据与迁移用例。
- 新增存储键统一定义常量并在文档中登记。

### 4.5 动画与输入

- 模型即时生效；任何视觉过渡都基于 `app.now()` 的插值时间戳，不阻塞模型更新。
- 不允许用「等动画结束再处理输入」的写法；连续输入必须在同一帧或下一帧被全部消费。

### 4.6 视觉规范

- 颜色只用 `COLORS` 中的 token：主黑 `#101010`、白 `#FFFFFF`、浅灰 `#E8E8E8`、中灰 `#A0A0A0`、竞技绿 `#B7FF45`、错误红 `#FF4D4F`。
- 绿色只用于关键状态与成绩强调；红色只用于错误反馈；不要引入渐变、粒子或装饰性插画。
- 计时、步数等数字统一使用 `font: 'mono'`（等宽数字），不跳动。
- 布局以 390×844 为基准设计，并确保 375×667 不重叠、不溢出。

## 5. 测试要求

- 任何 `core`/`game`/`data` 改动都必须有对应单测；修 bug 先写能复现的测试。
- 当前测试文件与关注点：

| 文件 | 关注点 |
| --- | --- |
| `tests/board.test.ts` | 目标排列、合法/非法移动、相邻判定、可解性、滑动方向映射 |
| `tests/shuffle.test.ts` | 可复现、可解、非完成态、无原路返回、深度控制、多尺寸多种子 |
| `tests/timer.test.ts` | 时间差计时、暂停/恢复、冻结、格式化、帧抖动无关性 |
| `tests/session.test.ts` | 状态机、非法移动不启动计时、连续输入不丢失、暂停/切后台、通关、快照恢复与损坏拒绝 |
| `tests/rush.test.ts` | 未开始不计时、完成一盘换盘、种子序列可复现、time_up/manual_stop、截止瞬间移动、暂停、60 秒档 |
| `tests/daily.test.ts` | 日期键/编号、确定性题目、跨日不同、篡改检测、每日结果校验、倒计时 |
| `tests/profile.test.ts` | 存档往返、损坏回退与备份、未来版本、字段清洗、v0 迁移、成绩写入语义、最近记录上限、设置、存储容错 |

- 运行：`npm test`（63 项，约 1 秒内完成）。

## 6. 提交前检查清单

1. `npm run verify` 通过（类型检查 0 错误、测试全绿、两个产物构建成功）。
2. 改动涉及 UI 时，用 `scripts/shot.mjs` 检查 390×844 与 375×667 两个尺寸，无控制台错误。
3. 阶段结束时更新：`README.md` 进度与功能表、`docs/STAGE_REPORT.md`（阶段结果与遗留问题）、`docs/TEST_REPORT.md`（如有新增测试/验证）。
4. 提交信息使用 `feat:` / `fix:` / `docs:` / `test:` / `chore:` 前缀，一次提交聚焦一件事。
5. 不提交 `node_modules/`、`dist/`、`.test-build/`、`.shots/`（已在 `.gitignore`）。

## 7. 技术可行性评估（阶段一前置结论）

| 项 | 结论 | 说明 |
| --- | --- | --- |
| TypeScript + Canvas 2D | 可行 | 纯 2D 网格 + 文字排版，无需引擎；esbuild 单文件产物约 135KB |
| 抖音小游戏运行环境 | 基本可行，待真机验证 | 小游戏运行时提供 `tt.createCanvas`、Canvas 2D、`tt.onTouch*`、同步存储、`tt.onShow/onHide` 等；**没有 DOM**，因此 UI 全部手写 Canvas，指针事件由适配层统一 |
| 与 Web 共用代码 | 可行 | 通过 `Platform` 接口隔离差异，源码同一份，仅构建入口参数不同 |
| 自动化测试 | 可行 | 核心逻辑无平台依赖，用 Node 内置测试运行器即可毫秒级执行 |
| 风险 | 中 | `tt.*` 具体签名与行为（触摸坐标、分享、相册保存、音频）未经真机验证；`game.json`/`project.config.json` 字段需按最新官方模板核对 |

**结论**：技术路线可行，进入实施。将「抖音真机验证」列为阶段六唯一阻塞项，不在未核对文档/未真机测试前宣称已通过。

## 8. 阶段一实施计划（已完成）

1. 建立 `src/{config,core,game,data,platform,ui,utils}`、`assets/{audio,images,fonts}`、`tests`、`scripts`、`docs` 目录结构。✅
2. 配置 TypeScript 严格模式、esbuild 构建（web/douyin）、测试脚本与本地静态服务。✅
3. 实现基础渲染（DPR 适配、390 逻辑宽度、页面路由、主循环、命中区域）。✅
4. 建立核心游戏模块骨架（棋盘、随机、打乱、计时、会话状态机）。✅
5. 配置自动化测试并跑通首批核心用例。✅

## 9. 当前阶段进度

| 阶段 | 状态 | 说明 |
| --- | --- | --- |
| 一 工程初始化 | ✅ | 目录、构建、测试、基础渲染就绪 |
| 二 核心游戏 | ✅ | 4×4 及 3×3/5×5 全流程可玩；63 项单测覆盖核心算法 |
| 三 视觉与交互 | ✅ | 9 个页面统一视觉；点击/滑动输入、动画、暂停、音效（Web） |
| 四 玩法扩展 | ✅ | 3/5 阶、极速 30/60 秒、每日挑战、个人成绩与记录 |
| 五 竞技系统 | ✅（演示数据） | 排行榜三榜界面（明示演示）、成绩分享卡、平台接口；真实数据/服务端未接入 |
| 六 抖音适配 | ⚠️ 进行中 | 适配层与产物就绪；**待办**：填写 appid、导入抖音开发者工具、真机验证触摸/存储/生命周期/分享、核对 `game.json` 与 `project.config.json` 字段 |

## 10. 下一步建议（阶段六收尾）

1. 在抖音开放平台创建小游戏，取得 `appid` 写入 `project.config.json`，导入 `dist/douyin` 运行。
2. 真机逐项验证：触摸坐标（`clientX/clientY` 是否含状态栏偏移）、`tt.getStorageSync` 返回空值行为、`tt.onShow/onHide` 触发时机、`tt.shareAppMessage` 参数、`tt.vibrateShort`、`tt.onShareAppMessage`。
3. 根据真机结果修正 `DouyinPlatform` 并补充记录到 `docs/TEST_REPORT.md`。
4. 接入真实排行榜与每日挑战服务端（见 `ARCHITECTURE.md` 第 9 节）。
