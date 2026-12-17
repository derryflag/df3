<template>
  <div class="skillbar">
    <div v-for="s in slots" :key="s.key" class="slot" :title="`${s.name}（技能系统开发中）`">
      <span class="glyph">{{ s.glyph }}</span>
      <span class="key">{{ s.key }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
// 底部技能栏占位：仅展示，暂无交互；后续阶段接入技能系统时替换
const slots = [
  { key: 'Q', glyph: '斩', name: '斩击' },
  { key: 'W', glyph: '冲', name: '冲锋' },
  { key: 'E', glyph: '射', name: '齐射' },
  { key: 'R', glyph: '守', name: '结阵' }
]
</script>

<style scoped>
.skillbar {
  position: absolute;
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  display: flex;
  gap: 10px;
  pointer-events: auto;
}
.slot {
  position: relative;
  width: 54px;
  height: 54px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(180deg, rgba(56, 66, 80, 0.82), rgba(22, 26, 32, 0.92));
  border: 1px solid rgba(255, 255, 255, 0.18);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.08);
  cursor: default;
}
.slot::after {
  content: '';
  position: absolute;
  inset: 3px;
  border-radius: 9px;
  border: 1px dashed rgba(255, 255, 255, 0.1);
  pointer-events: none;
}
.glyph {
  font-size: 22px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.42);
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
}
.key {
  position: absolute;
  right: 5px;
  bottom: 3px;
  padding: 0 4px;
  font-size: 10px;
  font-weight: 700;
  line-height: 14px;
  color: rgba(255, 255, 255, 0.7);
  background: rgba(0, 0, 0, 0.5);
  border-radius: 4px;
}
</style>
