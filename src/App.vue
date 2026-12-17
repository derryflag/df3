<template>
  <div class="app">
    <main class="stage">
      <div ref="gameHost" class="game-host"></div>
      <BattleHud />
    </main>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { startGame, destroyGame } from './game/main'
import BattleHud from './ui/BattleHud.vue'

const gameHost = ref<HTMLDivElement>()

onMounted(() => {
  if (gameHost.value) startGame(gameHost.value)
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
  background: #14171b;
  color: #eee;
  overflow: hidden;
}
.app { display: flex; flex-direction: column; height: 100vh; }
.stage { position: relative; flex: 1; min-height: 0; overflow: hidden; background: #10151b; }
.game-host { position: absolute; inset: 0; }
</style>
