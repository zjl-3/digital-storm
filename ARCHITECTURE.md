# 架构设计（ARCHITECTURE）

## 1. 设计目标

1. **正确优先**：核心算法（打乱、合法性、胜利检测、计时、计步）可独立测试、可证明正确。
2. **严格分层**：游戏逻辑、视觉渲染、平台接口完全分离；换平台不改玩法。
3. **零运行时依赖**：只用 TypeScript 与 Canvas 2D；打包工具 esbuild 仅在开发期使用。
4. **可迭代**：为排行榜、每日挑战服务端、抖音开放能力预留清晰接口。

## 2. 分层与依赖方向

```
┌────────────────────────────────────────────────────────────┐
│ ui/            Canvas 渲染 · 输入路由 · 页面（screens/）       │
│                app.ts 持有档案、当前会话、页面路由与主循环        │
└───────────────▲────────────────────────────┬───────────────┘
                │ 读取状态/发起操作             │ 调用平台能力
┌───────────────┴────────────┐  ┌────────────▼───────────────┐
│ platform/  适配接口 Platform │  │ data/  本地档案 · 每日 · 榜单  │
│  web.ts（浏览器）            │  └────────────▲───────────────┘
│  douyin.ts（全局 tt）        │               │
└────────────────────────────┘  ┌────────────┴───────────────┐
                ▲               │ game/session.ts 对局状态机   │
                │               └────────────▲───────────────┘
                │                            │
                └──────────────  core/  纯算法（board / shuffle / random / timer）
```

- `core/`：不依赖任何其他模块（除类型），纯函数 + `Stopwatch` 类。
- `game/`：只依赖 `core/` 与自身类型；不接触 DOM、Canvas、存储、`tt`。通过事件回调通知外部。
- `data/`：依赖 `core/`、`game/session.ts` 的 `SessionResult` 类型；通过 `KVStorage` 接口读写。
- `platform/`：唯一接触 `window` / `document` / `tt` 的层；向上暴露 `Platform` 接口。
- `ui/`：依赖以上全部，但只通过接口交互；每个页面是一个 `Screen`（`enter/exit/update/render/onPointer*`）。

## 3. 目录与模块职责

| 模块 | 职责 | 关键导出 |
| --- | --- | --- |
| `src/core/types.ts` | 共享类型 | `Board` `BoardSize` `GameMode` `MoveInfo` `Direction` |
| `src/core/random.ts` | 可复现随机数 | `hashSeed`（FNV-1a）、`createRng`（mulberry32）、`deriveSeed`、`freshSeed` |
| `src/core/board.ts` | 棋盘规则纯函数 | `createSolvedBoard` `canMove` `applyMove` `isSolved` `isSolvable` `tileIndexForSwipe` |
| `src/core/shuffle.ts` | 合法滑动打乱 | `generateBoard(size, {seed, depth})` |
| `src/core/timer.ts` | 时间差计时与格式化 | `Stopwatch` `formatTime` `formatShortTime` `formatReadable` |
| `src/game/session.ts` | 对局状态机（经典/极速/每日共用） | `GameSession` `normalizeSnapshot` `validateSessionConfig` |
| `src/data/storage.ts` | 存储抽象与容错 | `KVStorage` `MemoryStorage` `SafeStorage` |
| `src/data/profile.ts` | 档案模型、迁移、成绩写入 | `loadProfile` `saveProfile` `migrateProfile` `applyResult` `startAttempt` |
| `src/data/daily.ts` | 每日挑战确定性配置与校验 | `dateKeyOf` `dailyConfigFor` `createDailyBoard` `verifyDailyBoard` `verifyDailyResult` |
| `src/data/leaderboard.ts` | 排行榜提供方接口与演示数据 | `LeaderboardProvider` `DemoLeaderboardProvider` `getDemoLeaderboard` |
| `src/platform/types.ts` | 平台接口定义 | `Platform` `KVStorage` `PointerHandlers` `SharePayload` |
| `src/platform/web.ts` | 浏览器实现（指针事件、DPR、localStorage、Web Share、下载） | `WebPlatform` |
| `src/platform/douyin.ts` | 抖音小游戏实现（`tt.*`，全部特性检测） | `DouyinPlatform` `detectDouyinTT` |
| `src/platform/sfx.ts` | 音效反馈（WebAudio 合成 / 空实现） | `createSfx` `WebAudioSfx` `NullSfx` |
| `src/ui/app.ts` | 应用控制器：档案、会话、路由、主循环、快照恢复、分享文案 | `App` `describeSession` |
| `src/ui/draw.ts` | Canvas 绘制原语 | `drawText` `fillRoundRect` `strokeRoundRect` `easeOutCubic` |
| `src/ui/widgets.ts` | 命中区域管理 | `HitList` |
| `src/ui/components.ts` | 通用 UI 组件 | `drawPageHeader` `drawPrimaryButton` `drawOutlineButton` `drawSwitch` `drawBadge` |
| `src/ui/shareCard.ts` | 成绩卡绘制（基准 288×384，可缩放导出） | `drawShareCard` `buildShareCardData` |
| `src/ui/screens/*` | 9 个页面 | `home` `game` `result` `daily` `rush` `leaderboard` `stats` `settings` `share` |
| `src/config/*` | 常量、难度、主题 token | `DIFFICULTIES` `COLORS` `FONTS` `DESIGN_WIDTH` |

## 4. 对局状态机

```
                 tryMove(合法)              isSolved
   ready ───────────────────────► playing ──┬──────────► won（经典/每日）
     │                              │       └─ rush：completedBoards++，换新盘，仍在 playing
     │ pause()                      │ pause()/handleHide()
     ▼                              ▼
  paused ◄──────────────────── paused ── resume() ──► playing
                                   │
                                   ├─ stop() 或 rush 超时 ──► ended（manual_stop / time_up）
                                   └─ （经典/每日 won 后为终态）

 triedMove 在任何非 ready/playing 状态被拒绝：返回 { accepted:false, reason }
```

- 每次合法移动发出 `move` 事件；极速完成一盘发出 `boardCleared`；经典/每日通关发出 `won`；极速结束发出 `ended`；暂停/恢复发出 `paused`/`resumed`。
- 对外通过 `onEvent(listener)` 订阅，UI 只响应事件，不轮询内部字段。
- `serialize()` / `GameSession.restore(snapshot)` 支持中断恢复；`normalizeSnapshot` 对版本、配置、棋盘形状、可解性、状态枚举、数值范围逐项校验，任何异常返回 `null`。
- 恢复后状态约定：`playing → paused`（避免读档偷跑计时），`ready` 保持 `ready`，`won/ended` 保持终态。

## 5. 关键算法论证

### 5.1 合法滑动打乱（`generateBoard`）

- 起点为完成态（必然可解）。每次打乱只执行一次合法移动（空白格与相邻方块交换）。
- **可解性不变量**：3×3/5×5 合法移动不改变逆序数奇偶；4×4 合法移动使「逆序数 + 空白自底向上行号」奇偶不变。因此从完成态出发任意合法移动得到的棋盘一定可解。
- **避免立即原路返回**：记录上一步空白位置 `previousBlank`，下一步候选邻居排除它。
- **不生成完成态**：主循环跑满 `depth` 步后若恰好回到完成态，继续合法滑动直到不是完成态（最多 200 次防御上限）。
- **失败即抛错**：生成后用 `isSolvable` 与 `isSolved` 断言；不满足直接抛异常，绝不静默产出坏棋盘。
- **随机源**：`mulberry32(hash("digital-storm:shuffle:" + size + ":" + seed))`，只依赖 `(size, seed, depth)`，跨设备完全可复现。
- 测试：3 种尺寸 × 4 档深度 × 12 个种子全部可解、未完成、形状合法；深度 2 时不回到原点；实测 63 项单测覆盖。

### 5.2 可解性通用判定（`isSolvable`）

- 奇数宽度：逆序数为偶数。
- 偶数宽度：`(逆序数 + 空白格自底向上的行号) % 2 === 1`。
- 先校验棋盘形状（长度、元素范围、无重复），避免脏输入得出错误结论。

### 5.3 计时（`Stopwatch`）

- 状态：`accumulated`（已累计毫秒）+ `startedAt`（当前段起点，暂停时为 `null`）。
- 读取 `elapsedMs = accumulated + (now − startedAt)`：读取不改变状态，掉帧/低帧率不影响结果。
- 暂停把 `now − startedAt` 并入 `accumulated`；恢复记录新的 `startedAt`；暂停间隔天然被排除。
- `restore(elapsedMs)` 用于快照恢复：写入累计值并保持暂停态。
- 注入 `clock` 便于测试：单测用 `FakeClock` 精确控制毫秒；精度测试证明结果只依赖总时间差。

### 5.4 即时模型 + 输入不丢失

- 传统做法「等动画结束再更新模型」会丢失动画期间输入或产生状态错乱。
- 本项目做法：`tryMove` 立即更新模型（步数、计时、棋盘）；UI 在 `move` 事件里为被移动的方块登记插值动画（从当前视觉位置到目标格，70ms easeOutCubic）。同一方块再次被快速移动时，新动画从它当前的插值位置出发，不会跳变。
- 渲染时按方块「数字值」查动画表：静止方块正常绘制，动画中的方块最后绘制浮在上层。
- 单测：连续 8 次合法移动（时钟不推进）全部被接受并计步。

### 5.5 每日挑战

- `dateKeyOf(date)` → 本地 `YYYY-MM-DD`；`dailyId = "DS-" + 去掉横杠`。
- `seed = hashSeed("digital-storm:daily:" + dateKey)`；`size = 4`、`depth = 80` 为常量。
- `verifyDailyBoard(dateKey, board)` 现场重算期望棋盘逐格比对；`verifyDailyResult` 同时要求起始盘为官方盘、声称胜利时终局必须完成。
- 局限：无服务端时只能做到本地一致性校验；服务端方案见第 9 节。

## 6. 数据模型与持久化

存储键（均为字符串，`KVStorage` 接口）：

| 键 | 内容 |
| --- | --- |
| `digital-storm:profile` | 档案 JSON（`Profile`，`version: 1`） |
| `digital-storm:profile:corrupt` | 损坏/超前版本数据备份 |
| `digital-storm:session` | 进行中对局快照（`SessionSnapshot`，恢复后或结束时清除） |
| `digital-storm:last-size` | 首页上次选择的难度 |

`Profile` 结构：

```ts
interface Profile {
  version: 1;
  stats: Record<'classic' | 'rush' | 'daily' + ':' + '3|4|5', ModeStats>; // attempts/completions/plays/bestTimeMs/bestMoves/bestBoards
  recent: RecentGame[];   // 最多 20 条
  daily: Record<dailyId, DailyRecord>; // bestTimeMs/bestMoves/completions/dateKey
  settings: { sound: boolean; vibration: boolean; animations: boolean };
}
```

容错与版本兼容（`migrateProfile`）：

1. 非对象或 JSON 解析失败 → 备份原文到 `:corrupt`，返回默认档案。
2. `version > 1`（来自更新版本）→ 不尝试解析，备份后回退默认。
3. `version === 1` → 字段级清洗：非法 key 丢弃、负数/NaN 归零或置空、非法 recent 条目过滤、非法设置项回退默认、recent 截断到 20 条。
4. `version === 0`（旧结构，例如 `{classic: {...}}`）→ 迁移为 `stats['classic:4']`。

存储异常（隐私模式、配额、平台接口差异）：`SafeStorage` 捕获异常并退回内存镜像，游戏流程不中断。

## 7. 渲染与输入

- **逻辑设计宽度 390**：所有页面按 390 宽坐标系布局；运行时 `scale = 屏幕CSS宽 / 390`，`designHeight = 屏幕CSS高 / scale`；绘制前 `ctx.setTransform(dpr*scale, …)`，指针坐标 `css / scale` 转设计坐标。因此 375×667、390×844 及刘海屏都能等比适配。
- **DPR**：`canvas.width = cssWidth * min(3, dpr)`，保证高分屏清晰。
- **命中区域**：每页每帧渲染时向 `HitList` 登记按钮矩形，指针抬起时用最近一帧命中表判定；命中区与绘制位置永远一致。遮罩层按钮后登记、优先命中，且遮罩期间只响应遮罩按钮。
- **同页面重入**：`App.setScreen(name)` 统一 `exit → enter`，页面在 `enter` 中重置本地状态并重新订阅当前会话事件。
- **页面列表**：`home`、`game`、`result`、`daily`、`rush`、`leaderboard`、`stats`、`settings`、`share`。
- **主循环**：`requestAnimationFrame` 驱动（抖音环境无 rAF 时退化为 16ms 定时器）；每帧 `update → 清背景 → 当前页 render → toast`；整帧异常被捕获上报，不中断后续帧。

### 游戏页动画与状态

- `TileAnim { fromRow, fromCol, toRow, toCol, start, duration }` 按方块数字值存储。
- 关闭「滑动动画」设置时 `duration = 0`，方块直接出现于目标格。
- 非法点击：`invalid = { index, until }` 200ms 红色边框 + 错误音 + 震动（受设置控制）。
- 极速完成一盘：清空动画表，棋盘中央闪现「完成 +1」520ms；棋盘随即切换为新盘。
- 通关：棋盘外框变绿，计时冻结；`WIN_DELAY_MS`（420ms）后调用 `app.completeSession(session)` 写成绩并跳转结算页。

## 8. 平台适配

`Platform` 接口统一抽象：时钟、屏幕度量、帧调度、指针事件、前后台回调、存储、震动、分享、复制文本、保存图片、离屏画布、主画布与 2D 上下文。

| 能力 | Web（`WebPlatform`） | 抖音小游戏（`DouyinPlatform`） | 验证状态 |
| --- | --- | --- | --- |
| 画布 | `<canvas id="game">`，监听 resize | `tt.createCanvas()` + `tt.getSystemInfoSync()` | Web 已实测；抖音未真机验证 |
| 触摸/指针 | Pointer Events（鼠标+触摸统一） | `tt.onTouchStart/Move/End/Cancel` | Web 已实测（鼠标点击+滑动）；抖音未验证 |
| 存储 | `localStorage`（可用性探针 + SafeStorage） | `tt.getStorageSync/setStorageSync/removeStorageSync` | Web 已实测；抖音未验证 |
| 前后台 | `visibilitychange` | `tt.onShow/onHide` | 抖音未验证 |
| 分享 | Web Share API，回退复制文案 | `tt.shareAppMessage` + `tt.onShareAppMessage` | Web 回退路径已实现；抖音未验证 |
| 震动 | `navigator.vibrate` | `tt.vibrateShort` | 抖音未验证 |
| 复制文本 | `navigator.clipboard`，回退 `execCommand` | `tt.setClipboardData` | 抖音未验证 |
| 保存图片 | `<a download>` 下载 PNG | 返回 `false`（不支持，提示复制文案） | 明确不支持 |
| 离屏画布 | `document.createElement('canvas')` | `tt.createCanvas()`（非首个即离屏） | 抖音未验证 |
| 音效 | WebAudio 合成（无资源文件） | 静默（`NullSfx`） | — |

> 所有 `tt.*` 调用前均检查函数存在性；缺失时安全降级。`dist/douyin/project.config.json` 的 `appid` 为空、`game.json` 为最小可用配置，发布前需按抖音开放平台最新文档补全并在真机验证。

## 9. 扩展点与后续方案

1. **真实排行榜**：实现新的 `LeaderboardProvider`（抖音开放数据域 / 服务端接口），替换 `createLeaderboardProvider()` 的返回值；界面自动失去 `demo` 标记前需要显式调整提示条逻辑（当前页面直接读取 `getDemoLeaderboard`，接入时应改为读取 provider 的返回并依据 `board.demo` 决定是否展示演示提示）。
2. **每日挑战服务端化**：`dailyConfigFor` 改为从服务端获取 `{ dailyId, dateKey, seed, depth, deadline }`；提交成绩时附带 `dailyId + 步数 + 时间 + 操作序列/校验哈希`，服务端复算裁决。`verifyDailyResult` 可作为客户端前置校验保留。
3. **抖音云 / 后端**：成绩上报、防作弊校验、好友榜、每日榜、总榜。
4. **音频资源**：在 `assets/audio` 放置音效文件后，为 `DouyinPlatform` 注入基于 `tt.createInnerAudioContext` 的 `Sfx` 实现。
5. **图片保存**：抖音端接入官方相册保存能力后，替换 `DouyinPlatform.saveImage` 实现即可，页面无需改动。
6. **新页面**：实现 `Screen` 接口并在 `App.screens` 注册；新玩法：优先复用 `GameSession`，必要时新增模式枚举与对应 `data/` 记录维度。

## 10. 设计决策记录（ADR 摘要）

| 编号 | 决策 | 理由 |
| --- | --- | --- |
| D1 | 只用 TypeScript + Canvas 2D，不引入游戏引擎 | 轻量、可控、包体小（约 135KB 未压缩）；需求是 2D 网格与文字排版，引擎收益低 |
| D2 | 模型即时更新、渲染插值动画 | 彻底消除「动画期间输入丢失/状态错乱」，且逻辑可完全单测 |
| D3 | 打乱只走合法滑动（而非随机排列 + 可解性修正） | 天然可解、可复现、实现与证明都简单 |
| D4 | 计时用时间差而非帧累加 | 不受掉帧与后台挂起影响，精度稳定到毫秒 |
| D5 | 每日挑战第一阶段用本地确定性算法 | 不依赖后端即可保证「同日同题」；同时界面与文档明确标注后续由服务端接管 |
| D6 | 排行榜演示数据显式标注，并在类型上携带 `demo: true` | 质量要求明确禁止用演示数据冒充真实数据 |
| D7 | 自定义极简 Canvas UI 框架（HitList + Screen）而非 DOM | 抖音小游戏没有 DOM；同一套渲染代码覆盖 Web 与抖音 |
| D8 | 测试用 Node 内置测试运行器 + esbuild 打包 TS | 零额外测试框架依赖、安装快、执行快（63 项 < 1 秒） |
| D9 | 存储统一走 `KVStorage` + `SafeStorage` | 平台差异集中在一处，存储故障不导致白屏或卡死 |
