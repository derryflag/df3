import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  // 部署在 /df3/ 子路径下，所有资源 URL 都会带上这个前缀
  base: '/df3/',
  server: {
    host: '127.0.0.1',
    port: 8090,
    open: false
  },
  preview: {
    host: '127.0.0.1',
    port: 8090,
    open: false
  }
})
