<template>
  <div class="hud">
    <!-- 顶部：双方血条 / 兵力 / 倒计时 -->
    <div class="top">
      <div class="team">
        <span class="name red">红方</span>
        <div class="hp-track" :title="`总血量 ${hud.left.hp} / ${hud.left.maxHp}`">
          <div class="hp-fill red" :style="{ width: barWidth(hud.left) }"></div>
        </div>
        <span class="count"><b>{{ hud.left.alive }}</b>/{{ hud.left.total }}</span>
      </div>

      <div class="timer">
        <span class="timer-value" :class="{ urgent: hud.phase === 'fighting' && hud.remainSec <= 10 }">
          {{ remainText }}
        </span>
        <span class="timer-label">{{ phaseLabel }}</span>
      </div>

      <div class="team reverse">
        <span class="name blue">蓝方</span>
        <div class="hp-track" :title="`总血量 ${hud.right.hp} / ${hud.right.maxHp}`">
          <div class="hp-fill blue" :style="{ width: barWidth(hud.right) }"></div>
        </div>
        <span class="count"><b>{{ hud.right.alive }}</b>/{{ hud.right.total }}</span>
      </div>
    </div>

    <!-- 左下：小地图（与相机联动） -->
    <Minimap />

    <!-- 底部中央：技能栏占位 -->
    <SkillBar />

    <!-- 右下：操作提示 -->
    <div class="hint">
      方向键 / WASD 平移 · Shift 加速 · 鼠标靠边滚动 · 拖拽画面 · 点击小地图跳转 · G 网格
    </div>

    <!-- 结算横幅 -->
    <transition name="banner">
      <div v-if="hud.phase === 'finished'" class="result">
        <div class="result-title" :class="resultClass">{{ hud.resultText }}</div>
        <div class="result-sub">{{ hud.resultSub }}</div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { hud, formatClock, type HudSide } from './hudState'
import Minimap from './Minimap.vue'
import SkillBar from './SkillBar.vue'

const barWidth = (side: HudSide) => `${Math.max(0, Math.min(1, side.hpRatio)) * 100}%`

// 倒计时向上取整（开局显示满额，归零显示 00:00）
const remainText = computed(() => formatClock(Math.ceil(hud.remainSec)))

const phaseLabel = computed(() => {
  if (hud.phase === 'loading') return '准备中'
  if (hud.phase === 'fighting') return '战斗中'
  return '战斗结束'
})

const resultClass = computed(() => {
  if (hud.resultText.includes('红方')) return 'red'
  if (hud.resultText.includes('蓝方')) return 'blue'
  return 'draw'
})
</script>

<style scoped>
.hud {
  position: absolute;
  inset: 0;
  z-index: 10;
  pointer-events: none;
  color: #fff;
  user-select: none;
}

/* ===== 顶部信息栏 ===== */
.top {
  position: absolute;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  width: min(94%, 880px);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 14px;
  /* 拦截指针事件：鼠标扫过信息栏时不会触发画布边缘滚动 / 拖拽 */
  pointer-events: auto;
  background: linear-gradient(180deg, rgba(12, 16, 22, 0.8), rgba(12, 16, 22, 0.55));
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 12px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(3px);
}

.team {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.team.reverse { flex-direction: row-reverse; }

.name {
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 1px;
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
}
.name.red { color: #ff7a6b; }
.name.blue { color: #6fb6ff; }

.hp-track {
  flex: 1;
  height: 12px;
  min-width: 60px;
  display: flex;
  background: rgba(0, 0, 0, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 6px;
  overflow: hidden;
}
/* 蓝方血条从右往左缩短（镜像） */
.team.reverse .hp-fill { margin-left: auto; }
.hp-fill {
  height: 100%;
  border-radius: 5px;
  transition: width 0.15s linear;
}
.hp-fill.red { background: linear-gradient(180deg, #ff8674, #d92f2f); }
.hp-fill.blue { background: linear-gradient(180deg, #7cc4ff, #2b6fd6); }

.count {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.72);
  white-space: nowrap;
}
.count b { color: #fff; font-size: 14px; }

.timer {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 74px;
  padding: 2px 10px;
  border-left: 1px solid rgba(255, 255, 255, 0.12);
  border-right: 1px solid rgba(255, 255, 255, 0.12);
}
.timer-value {
  font-size: 21px;
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: 1px;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.6);
}
.timer-value.urgent { color: #ff5b5b; }
.timer-label {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.6);
  letter-spacing: 2px;
  margin-top: 1px;
}

/* ===== 操作提示 ===== */
.hint {
  position: absolute;
  right: 14px;
  bottom: 14px;
  /* 给居中的技能栏（246px）让出空间，任何宽度下都不与技能格重叠 */
  max-width: calc(50% - 152px);
  font-size: 11px;
  line-height: 1.55;
  text-align: right;
  color: rgba(255, 255, 255, 0.6);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.7);
}

/* ===== 结算横幅 ===== */
.result {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.34), rgba(0, 0, 0, 0) 62%);
}
.result-title {
  font-size: 46px;
  font-weight: 800;
  letter-spacing: 6px;
  text-shadow: 0 3px 10px rgba(0, 0, 0, 0.75), 0 0 24px rgba(0, 0, 0, 0.4);
}
.result-title.red { color: #ff7362; }
.result-title.blue { color: #6fb6ff; }
.result-title.draw { color: #f1f1f1; }
.result-sub {
  font-size: 15px;
  letter-spacing: 1px;
  color: rgba(255, 255, 255, 0.88);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.8);
}

.banner-enter-active,
.banner-leave-active {
  transition: opacity 0.35s ease;
}
.banner-enter-from,
.banner-leave-to {
  opacity: 0;
}
</style>
