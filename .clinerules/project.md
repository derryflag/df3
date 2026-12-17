# df3 项目规则（Cline）

> 本文件是给 AI 助手（Cline）的项目级持久规则，每次对话自动加载。`README.md` 面向人类阅读，本文件面向后续开发会话；修改项目约定时两份同步更新。

## 1. 项目速览

Vue 3 + Vite 5 + TypeScript 5（strict）+ Phaser 4 的 2D 横版战场：红蓝各 100 人（1 武将 + 99 士兵）在 16×24 透视棋盘上自动对战，Vue 叠加 HUD，代码烘焙占位美术。当前已完成 Phase 4（commit `0de963c`，以 `git log` 为准）。

关键文件（改哪里先看哪里）：
- `src/game/scenes/BattleScene.ts`：地面/相机/单位/战斗 tick/剔除/HUD 数据/结算；**顶部常量区**是相机、倒计时、剔除余量、图层深度、`UNITS_PER_SIDE` 的唯一出处。
- `src/game/battle/layout.ts`：透视投影、`CAMERA_BOUNDS`、地面范围（ROWS/COLS/TILE_W 等）。
- `src/game/battle/formation.ts`：阵型（左右镜像）。
- `src/game/battle/UnitView.ts`：单位视图（动画/闪白/雾色/剔除/死亡淡出）。
- `src/game/battle/placeholderArt.ts`：占位单位图集烘焙（替换正式美术的入口）。
- `src/game/battle/groundArt.ts`：占位草地无缝贴图 + `seededRandom`。
- `src/ui/hudState.ts`：Vue `reactive` HUD store + 相机平移命令通道。
- `src/ui/BattleHud.vue` / `Minimap.vue` / `SkillBar.vue`：HUD 组件。
- `src/App.vue`：全屏 stage + `.game-host` + `<BattleHud />`；`src/game/main.ts`：创建/销毁 Phaser.Game。

## 2. 命令与环境

- 开发：`npm run dev` → `http://127.0.0.1:8090/df3/`（Vite `base: '/df3/'`，服务器只绑 `127.0.0.1`）。**不要停掉或占用用户的 8090 dev server**。
- 构建：`npm run build`（`vue-tsc -b && vite build`）。每次改代码后必须跑通；产物 `dist/` 已 gitignore。
- 预览：`npm run preview`。
- 依赖只有 `phaser ^4.3.0` 与 `vue ^3.4.21`；**不要擅自新增依赖**（包括测试框架），需要时先问用户。
- 仓库没有测试框架。回归验证方式：`npm run build` + 临时无头 Chrome CDP 脚本：
  - 起临时 dev server：`npx vite --port 8091 --strictPort`（后台运行，记录 pid 到 /tmp）；不要用 8090。
  - Chrome：`--headless=new --remote-debugging-port=9223 --user-data-dir=/tmp/chrome-df3-... --window-size=1000,613`，脚本放 `/tmp`，用 Node 原生 `WebSocket` 连 `http://127.0.0.1:9223/json`；通过 `window.__df3Game.scene.getScene('BattleScene')` 读场景状态。
  - 测完必须 `pkill` 临时 vite 与 chrome 进程（按端口 / user-data-dir 精确匹配），确认 8091/9223 已释放、8090 仍在。
  - 控制台 favicon 404 属正常噪声；任何其他异常/报错都要修掉。
  - 截图检查布局；HUD 不重叠检查：`.top` / `.skillbar` / `.hint` / `.minimap` 两两不相交。
  - 临时脚本不要放进仓库。
- 终端里 git 命令一律加 `--no-pager`（或 `GIT_PAGER=cat`），否则会被分页器卡住。

## 3. 代码约定

- TypeScript strict，开启 `noUnusedLocals` / `noUnusedParameters` / `noFallthroughCasesInSwitch`；不要用 `any` 绕过类型，不要留未使用的变量/参数。
- 注释用中文，解释规则与原因；文件顶部写模块职责。常量全大写蛇形（`CAMERA_PAN_SPEED`），类型/接口 PascalCase，函数 camelCase。
- Vue 组件统一 `<script setup lang="ts">` + `<style scoped>`；HUD 文案用中文。
- Phaser 4 API 注意：受击闪白用 `sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL)`，恢复用 `clearTint()`；键盘单次触发用 `Phaser.Input.Keyboard.JustDown`（keyup 后失效）；事件常量用 `Phaser.Input.Events.POINTER_DOWN/POINTER_MOVE/POINTER_UP/GAME_OUT`、`Phaser.Scenes.Events.SHUTDOWN`；`scene.make.graphics({}, false)` 烘焙后用 `generateTexture` 并 `destroy()`。
- 代码数值或文案若改动，同步更新 `README.md` 对应段落。

## 4. 架构不变量（改代码前必读）

- **HUD 单向数据流**：`BattleScene` 写 `hud`（`src/ui/hudState.ts` 的 `reactive` 单例，Vue 与 Phaser 包共享同一实例）→ Vue 组件只读渲染。Vue **不得**直接访问 Phaser 对象。唯一的反向通道是 `registerPanHandler` / `panCameraToWorld`，由 `BattleScene.setupCamera` 注册并在 `SHUTDOWN` 时清空。
- **`BattleScene.create()` 必须保留 `this.hpBars = this.add.graphics().setDepth(100000)`**（曾因误删导致第 6 帧 `drawHpBars` 崩溃、游戏循环停住）。tick / update 用到的所有字段（`hpBars`、`gridLines`、`grid`、`buckets`、`cursors`、`wasd`、`shiftKey`、`gridKey`）都必须在 `create()` / setup 中初始化。
- **tick 顺序**：重建行分桶 → 单位行动/攻击 → 按脚底 y 排序 depth → `drawHpBars()` → `updateHud(now)`（返回 `{leftAlive, rightAlive}`）→ `checkResult(...)`；倒计时归零判胜也在 `updateHud` 内。HUD 统计必须在战斗结算之后，保证与场景同 tick 一致（不要在别处另行统计）。
- **结算**：`showResult` 写 `hud.resultText / resultSub / phase='finished'` 并冻结倒计时；Phaser 侧不再画结算文字（由 Vue 横幅呈现）。
- **相机**：所有平移（键盘、边缘滚动、拖拽、小地图）只改 `targetScroll`，再 `clampTarget()`；`update()` 里用指数阻尼 `1 - Math.exp(-CAMERA_PAN_SMOOTH * dt)` 追随；除初始化外不要直接写 `cam.scrollX / scrollY`。`hud.camera` 只在变化 >0.01 时写入。
- **相机边界与地面覆盖联动**：可活动范围 = `CAMERA_BOUNDS` 外扩 `CAMERA_BOUNDS_BUFFER`(36)；地面铺底 tileSprite 四周额外 `margin`(64)、`GROUND_EXT_COLS`(40) 列、`GROUND_EXT_ROWS`(3) 行。改其中任何一个都要验证四个极限角不露底。
- **图层深度**：天空 `-30000`（scrollFactor 0）/ 远山 `-20000`（scrollFactor 0.15）/ 地面 `-10000` / 地面细节 `-9999` / 网格线 `-9998` / 远端雾 `-9500` / 单位 = 投影脚底 y（约 100~1100）/ 血条 `100000`。新增图层请沿用这个区间，不要与单位深度冲突。
- **HUD 布局/指针**：`.hud` 容器 `pointer-events: none`；`.top`、`.minimap`、`.skillbar` 必须 `pointer-events: auto`（拦截画布指针，避免扫过 HUD 触发边缘滚动或拖拽；Phaser 会收到 GAME_OUT 置 `pointerInside=false`）；`.hint` 与结算横幅保持穿透。`.hint` 的 `max-width: calc(50% - 152px)` 与居中技能栏（246px 宽）保持间距，改技能栏尺寸时同步调整并复测不重叠。
- **占位美术接口不要改签名**：`ensureUnitAnims(scene, side, kind, fogLevel)`、`ensureGrassTile(scene)`。单位图集：帧 96×64、4 列 × 3 行、帧名 `idle_0..1 / walk_0..3 / attack_0..2 / hit_0 / dead_0..1`、脚底锚点 (48,60)、`UNIT_ORIGIN_Y = 56/64`、朝 +x、右军 `flipX`、`UNIT_BODY_H = 48`、`FOG_LEVELS = 6`。草地贴图键 `ground-grass-tile`，256×256，色斑/草叶在边缘做四向复制保证无缝。
- 对局数值：`UNITS_PER_SIDE = 100`、`BATTLE_TIME_LIMIT_SEC = 120`；武将 HP 400 / 伤害 120 / 间隔 1.2s，士兵 HP 60 / 伤害 35 / 间隔 0.8s（在 `spawnUnit` / `attack` 内，尚未抽成常量）。改数值同步 README。
- `window.__df3Game` 只允许在 `import.meta.env.DEV` 下暴露，保留生产构建不可见。

## 5. 美术待补清单（用户提供资源或要求接入时对照）

- P0 单位帧序列：红 / 蓝 × 武将 / 士兵，透明 PNG；建议 idle 2–4 / walk 4–6 / attack 3–5 / hit 1–2 / dead 2–3 帧；朝向 +x；统一帧尺寸与脚底锚点。接入时先在 `BootScene` 用 `load.spritesheet` 加载并注册动画（保留帧名/尺寸或同步改常量），替换 `placeholderArt.bakeSheet`。
- P1 无缝草地贴图（替换 `GRASS_TILE_KEY` 内容）；天空 / 远山背景图。
- P2 斩击、火花、尘土等战斗特效序列；音频（BGM / 攻击 / 受击 / 阵亡）目前完全没有。
- 接入正式美术时保留雾色分档逻辑（或先与用户确认新方案）。

## 6. Git 与交付流程

- 提交信息用中文，阶段提交格式 `Phase N: 摘要`（已用 `Phase 3: …`、`Phase 4: …`），文档/小修可用 `Docs: …` / `Fix: …`。
- 只 `git add` 明确列出的文件；提交前 `git --no-pager status --short` 确认没有 `dist/`、临时脚本、未预期文件；推送 `git push origin main`，推完核对 `git rev-parse HEAD origin/main` 一致。注意：命令末尾接 `| tail` 等管道时偶尔会丢失输出或提前终止，分步执行并单独确认 push 结果。
- 部署不归仓库负责：提醒用户 `dist/` 未提交、线上需 `git pull && npm ci && npm run build`（子路径 `/df3/`）。
- 结束任务前：跑通 `npm run build`；杀掉自己启动的临时进程并确认端口释放；检查自己改过的文件内容完整。

## 7. 当前状态与后续候选（截至 2026-12-17）

- 已完成：100v100 阵型/寻敌/剔除、透视地面与占位美术、Vue HUD（血条/兵力/倒计时/小地图/技能栏占位/结算横幅）、相机键盘 + 边缘滚动 + 拖拽 + 小地图 + 边界缓冲、120s 倒计时与超时判胜。
- 未做 / 候选：技能系统（接通 `SkillBar.vue` 的 斩/冲/射/守 Q/W/E/R）、重开局入口（`resetHud()` 已备好，但尚无重开按钮/流程）、正式美术替换、音效、性能/包体优化。下一步做什么以用户给出的 Phase 定义为准。
