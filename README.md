# DF3 横版战场

Phaser 4 + Vue 3 + TypeScript 的 2D 战场演示：红蓝两军各 100 人（1 武将 + 99 士兵）在透视棋盘上自动对战，配有可平移的透视相机、Vue 叠加 HUD（顶部血条 / 兵力 / 倒计时、技能栏占位、小地图联动）与胜负结算。当前全部画面为代码生成的占位美术，接口已为替换正式美术预留。

## 技术栈

- Vue 3（`<script setup lang="ts">`）+ Vite 5 + TypeScript 5（`strict`）
- Phaser 4（`phaser ^4.3.0`）：`BootScene`（预留资源加载）→ `BattleScene`
- 无其他运行时依赖；仓库内没有测试框架

## 快速开始

```bash
npm ci          # 安装依赖
npm run dev     # 开发服务器 http://127.0.0.1:8090/df3/
npm run build   # vue-tsc 类型检查 + 构建到 dist/
npm run preview # 预览构建产物
```

- Vite `base` 固定为 `/df3/`，本地与线上都通过该子路径访问。
- `dist/` 已 gitignore；部署时在服务器执行 `git pull && npm ci && npm run build`，再由 Web 服务器托管 `dist/`。

## 操作说明

| 操作 | 作用 |
| --- | --- |
| 方向键 / WASD | 平移相机（900 px/s） |
| Shift | 平移加速（×1.8） |
| 鼠标贴近视口边缘 | 自动滚动（26px 触发区，最高 0.8× 速度） |
| 画布左键拖拽 | 抓取画面平移 |
| 点击 / 拖拽左下小地图 | 相机跳转到对应位置 |
| G | 显示 / 隐藏战场网格线（调试） |

顶部信息栏、小地图、技能栏会拦截指针事件，鼠标移到它们上面不会触发画布边缘滚动或拖拽；操作提示与结算横幅保持指针穿透。

## 玩法规则

- 每侧 100 人：1 名武将 + 99 名士兵，左右对称；武将位于后排第 8 行，士兵按列从阵型中央向两侧展开（`src/game/battle/formation.ts`）。
- 数值：武将 HP 400 / 伤害 120 / 攻击间隔 1.2s；士兵 HP 60 / 伤害 35 / 攻击间隔 0.8s（`BattleScene.ts` 的 `spawnUnit` / `attack`）。
- 战斗每 100ms 一个 tick：重建行分桶 → 各单位在同排寻找最近敌人；相邻则攻击，不相邻则前进一格；同排无敌人时先尝试前进，再尝试向上/下换行（换到有敌人所在行）。走一格约 1/3 秒并播放行走动画。
- 受击：闪白 140ms + 后仰帧（`hit`）；阵亡：播放 `dead` 两帧后 420ms 淡出并隐藏。
- 视野剔除：单位离开相机视口（含余量）只切换 `visible`，不销毁对象；被剔除的单位不绘制血条。武将血条常显，士兵仅受伤后显示。
- 胜负：一方全灭立即结算；否则 120 秒倒计时（`BATTLE_TIME_LIMIT_SEC`）归零时按剩余人数判胜，相等为平局。结算后倒计时冻结，Vue 横幅显示胜方与“双方剩余人数 · 用时”。

## 画面与镜头

- 逻辑分辨率 960×540，`Phaser.Scale.FIT` 自适应。
- 透视棋盘（`src/game/battle/layout.ts`）：16 行 × 24 列；行缩放 0.55 → 1.45（指数 1.15），列间距随行缩放，形成固定透视（不随相机移动变化）。地面用可平铺草地噪声贴图铺底，再叠加按透视投影的色斑、草簇、中央土路与远端雾化；远山 `scrollFactor 0.15` 形成视差，天空固定在屏幕。
- 空气透视：按行缩放量化成 6 档雾色（`FOG_LEVELS`，`fogLevelAtScale`），每档烘焙一套单位贴图。
- 相机（常量在 `BattleScene.ts` 顶部）：键盘 / 边缘滚动写入 `targetScroll`，可活动范围 = `CAMERA_BOUNDS` 外扩 36px 缓冲（`CAMERA_BOUNDS_BUFFER`），每帧指数阻尼追随（`CAMERA_PAN_SMOOTH = 12`）；初始视角对准第 8 行两军阵前。地面贴图比 `CAMERA_BOUNDS` 四周多铺 64px（`drawGround` 的 `margin`）并额外延伸列 / 行，保证滚到边界不露底。

## 目录结构

```
src/
├── main.ts                     # Vue 入口
├── App.vue                     # 全屏 stage + Phaser 宿主 + HUD 覆盖层
├── game/
│   ├── main.ts                 # 创建 / 销毁 Phaser.Game；DEV 下暴露 window.__df3Game
│   ├── config.ts               # 960×540、Scale.FIT
│   ├── scenes/
│   │   ├── BootScene.ts        # 预留资源加载，目前直接进入 BattleScene
│   │   └── BattleScene.ts      # 战场：地面 / 相机 / 单位 / 战斗 tick / 剔除 / HUD / 结算
│   └── battle/
│       ├── layout.ts           # 16×24 透视投影、CAMERA_BOUNDS、地面范围
│       ├── formation.ts        # 阵型生成（左右镜像）
│       ├── UnitView.ts         # 单位视图：动画、闪白、雾色切换、剔除、死亡淡出
│       ├── placeholderArt.ts   # 代码烘焙占位单位图集与动画
│       └── groundArt.ts        # 代码烘焙无缝草地贴图 + 确定性随机
└── ui/
    ├── hudState.ts             # Vue reactive HUD store + 相机平移命令通道
    ├── BattleHud.vue           # 顶部信息栏 / 操作提示 / 结算横幅
    ├── Minimap.vue             # 左下小地图（光点 + 相机框，点击 / 拖拽跳转）
    └── SkillBar.vue            # 底部技能栏占位（斩 / 冲 / 射 / 守 Q/W/E/R）
```

## HUD 数据流

- `BattleScene` 每个 tick（战斗结算之后）把双方存活人数、总血量、小地图光点、倒计时写入 `src/ui/hudState.ts` 的 `hud`（Vue `reactive`）；每帧仅在相机滚动值变化时写入 `hud.camera`。Vue 组件直接读取 `hud` 渲染。
- HUD → 场景只有一个通道：`Minimap.vue` 调用 `panCameraToWorld`，由 `BattleScene.setupCamera` 注册的 handler 改写 `targetScroll`（场景 `SHUTDOWN` 时注销）。Vue 不直接接触 Phaser 对象。
- 顶部血条 = 存活单位总血量 / 存活单位总上限，蓝方血条从右向左缩短；倒计时向上取整显示 `mm:ss`，剩余 ≤10s 时变红；`resetHud()` 供将来重开局使用。

## 替换正式美术

当前单位与地面均为运行时用 `Graphics` 烘焙的占位贴图，代码只依赖 `ensureUnitAnims(scene, side, kind, fogLevel)` 与 `ensureGrassTile(scene)` 两个入口：

- 单位（`placeholderArt.ts`）：每帧 96×64，12 帧按 4 列 × 3 行排在 384×192 图集；帧名 `idle_0..1 / walk_0..3 / attack_0..2 / hit_0 / dead_0..1`；脚底锚点 (48, 60)，Sprite `originY = 56/64`；人物朝 +x，右军 `flipX`；身体高 48（`UNIT_BODY_H`，血条定位用）；共 6 个雾色档。
- 地面（`groundArt.ts`）：256×256 可平铺草地贴图，键 `ground-grass-tile`。
- 换正式美术时把 `bakeSheet` 改为在 `BootScene` 加载 spritesheet（保留帧名 / 尺寸 / 锚点，或同步修改常量），其余逻辑无需改动。

### 待补资源清单

- P0 单位帧序列：红 / 蓝 × 武将 / 士兵，透明 PNG；建议 idle 2–4 / walk 4–6 / attack 3–5 / hit 1–2 / dead 2–3 帧，朝 +x，统一帧尺寸与脚底锚点。
- P1 无缝草地贴图；天空 / 远山背景图。
- P2 斩击、火花、尘土等战斗特效序列；暂无音频。

## 调试

- 开发模式下 `window.__df3Game` 指向 `Phaser.Game`（生产构建不包含），可用 `__df3Game.scene.getScene('BattleScene')` 读取场景状态。
- 控制台出现 favicon 404 属正常（未提供 favicon）。
- 常用可调常量：`BattleScene.ts` 顶部的相机 / 倒计时 / 剔除余量 / 图层深度 / `UNITS_PER_SIDE`。

## 已知限制

- 技能栏仅占位，尚无技能系统；没有重开局入口（刷新页面重开）。
- 没有音效与背景音乐。
- 生产 bundle 约 2 MB（Phaser 整包），Vite 会提示 chunk 偏大，属预期。
- 无单元测试框架；回归验证依赖 `npm run build` 与临时无头浏览器脚本。

