<template>
  <div class="app">
    <header class="topbar">
      <h1>DF3 横版战场</h1>
      <div class="status">{{ statusText }}</div>
    </header>
    <main class="stage">
      <div ref="gameHost" class="game-host"></div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { startGame, destroyGame } from './game/main'

const gameHost = ref<HTMLDivElement>()
const statusText = ref('加载中...')

onMounted(() => {
  if (gameHost.value) {
    startGame(gameHost.value)
    statusText.value = '战斗中'
  }
})

onBeforeUnmount(() => {
  destroyGame()
})
</script>

<style>
* { box-sizing: border-box; }
html, body, #app { margin: 0; padding: 0; height: 100%; }
body {
  font-family: -apple-system, "PingFang SC", sans-serif;
  background: #1a1a1a;
  color: #eee;
}
.app { display: flex; flex-direction: column; height: 100vh; }
.topbar {
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  background: #222;
  border-bottom: 1px solid #333;
}
.topbar h1 { font-size: 16px; margin: 0; }
.status { font-size: 13px; color: #8f8; }
.stage { flex: 1; display: flex; }
.game-host { flex: 1; }
</style>
