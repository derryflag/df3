<template>
  <div class="minimap">
    <span class="minimap-label">小地图</span>
    <canvas
      ref="canvasEl"
      class="minimap-canvas"
      title="点击 / 拖拽跳转视角"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
    ></canvas>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, watchEffect } from 'vue'
import { hud, panCameraToWorld } from './hudState'

// 小地图画布逻辑尺寸（宽高比与相机活动范围约 2.22 : 1 对齐）
const MAP_W = 204
const MAP_H = 92
const TAU = Math.PI * 2

const canvasEl = ref<HTMLCanvasElement>()
let ctx: CanvasRenderingContext2D | null = null
let dragging = false

function setupCanvas(): void {
  const el = canvasEl.value
  if (!el) return
  const dpr = window.devicePixelRatio || 1
  el.width = MAP_W * dpr
  el.height = MAP_H * dpr
  ctx = el.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
}

// 读取响应式 hud 状态重绘：背景、中央土路、双方光点（武将带白圈）、相机视野框
function draw(): void {
  const c = ctx
  if (!c) return
  const { world, camera, dots } = hud

  c.clearRect(0, 0, MAP_W, MAP_H)
  c.fillStyle = 'rgba(24, 42, 26, 0.86)'
  c.fillRect(0, 0, MAP_W, MAP_H)
  if (world.w <= 0 || world.h <= 0) return

  // 中央土路
  c.fillStyle = 'rgba(156, 140, 96, 0.28)'
  c.fillRect(MAP_W / 2 - 7, 0, 14, MAP_H)

  // 单位光点
  for (const d of dots) {
    const x = ((d.x - world.x) / world.w) * MAP_W
    const y = ((d.y - world.y) / world.h) * MAP_H
    if (x < -3 || x > MAP_W + 3 || y < -3 || y > MAP_H + 3) continue
    if (d.hero) {
      c.beginPath()
      c.fillStyle = '#ffffff'
      c.arc(x, y, 3, 0, TAU)
      c.fill()
      c.beginPath()
      c.fillStyle = d.side === 'left' ? '#ff4d4d' : '#4da3ff'
      c.arc(x, y, 2, 0, TAU)
      c.fill()
    } else {
      c.beginPath()
      c.fillStyle = d.side === 'left' ? 'rgba(255, 96, 96, 0.95)' : 'rgba(96, 176, 255, 0.95)'
      c.arc(x, y, 1.4, 0, TAU)
      c.fill()
    }
  }

  // 相机视野框
  const cx = ((camera.x - world.x) / world.w) * MAP_W
  const cy = ((camera.y - world.y) / world.h) * MAP_H
  const cw = (camera.w / world.w) * MAP_W
  const ch = (camera.h / world.h) * MAP_H
  c.fillStyle = 'rgba(255, 255, 255, 0.1)'
  c.fillRect(cx, cy, cw, ch)
  c.strokeStyle = 'rgba(255, 255, 255, 0.95)'
  c.lineWidth = 1.5
  c.strokeRect(cx, cy, cw, ch)
}

// 指针位置 → 世界坐标 → 请求相机把视野中心移到该处
function panFromEvent(e: PointerEvent): void {
  const el = canvasEl.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const fx = (e.clientX - rect.left) / rect.width
  const fy = (e.clientY - rect.top) / rect.height
  panCameraToWorld(hud.world.x + fx * hud.world.w, hud.world.y + fy * hud.world.h)
}

function onPointerDown(e: PointerEvent): void {
  if (e.button !== 0) return
  dragging = true
  canvasEl.value?.setPointerCapture(e.pointerId)
  panFromEvent(e)
}

function onPointerMove(e: PointerEvent): void {
  if (dragging) panFromEvent(e)
}

function onPointerUp(e: PointerEvent): void {
  dragging = false
  if (canvasEl.value?.hasPointerCapture(e.pointerId)) {
    canvasEl.value.releasePointerCapture(e.pointerId)
  }
}

onMounted(() => {
  setupCanvas()
  // 依赖 hud.camera / hud.dots / hud.world，任一变化自动重绘
  watchEffect(draw)
})
</script>

<style scoped>
.minimap {
  position: absolute;
  left: 14px;
  bottom: 14px;
  pointer-events: auto;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.22);
  background: rgba(12, 18, 12, 0.55);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
}
.minimap-canvas {
  display: block;
  width: 204px;
  height: 92px;
  cursor: pointer;
  touch-action: none;
}
.minimap-label {
  position: absolute;
  left: 6px;
  top: 4px;
  font-size: 10px;
  letter-spacing: 1px;
  color: rgba(255, 255, 255, 0.55);
  pointer-events: none;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}
</style>
