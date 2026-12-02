<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { dismissUpdate, state } from './store'
import { isImageAvatar, resolveAvatarSrc } from './lib/avatars'
import { APP_VERSION } from './lib/version'
import { openExternalUrl } from './lib/widget'
import { toast, toastMsg } from './ui'

watchEffect(() => {
  document.documentElement.dataset.theme = state.me.theme || 'pink'
})

async function startDownloadUpdate() {
  const info = state.updateInfo
  if (!info?.downloadUrl) return toast('未配置下载链接，请联系开发者')
  const ok = await openExternalUrl(info.downloadUrl)
  if (ok) {
    toast('正在打开浏览器下载新版安装包…', 3500)
  } else {
    copyUpdateLink()
  }
}

function laterUpdate() {
  dismissUpdate()
  toast('已稍后提醒，也可在「我的 → 检查更新」随时更新', 3000)
}

function copyUpdateLink() {
  const url = state.updateInfo?.downloadUrl
  if (url) navigator.clipboard?.writeText(url).then(() => toast('下载链接已复制，可粘贴到浏览器下载'))
}

/** 底部「我的」图标：已配对情侣用对方头像，单人用自己头像 */
const meTabAvatar = computed(() => {
  if (state.partner) return state.partner.avatar || '🐻'
  return state.me.avatar || '🐰'
})
const meTabSrc = computed(() => resolveAvatarSrc(meTabAvatar.value))
const meTabIsPhoto = computed(() => isImageAvatar(meTabAvatar.value))
</script>

<template>
  <router-view v-if="state.ready" />
  <nav class="tabbar">
    <router-link to="/today"><span class="ic">💗</span>今天</router-link>
    <router-link to="/week"><span class="ic">📅</span>课表</router-link>
    <router-link to="/courses"><span class="ic">📚</span>课程</router-link>
    <router-link to="/me">
      <span class="ic">
        <img v-if="meTabSrc" :src="meTabSrc" alt="me" :class="meTabIsPhoto ? 'ic-img' : 'ic-svg'" />
        <template v-else>{{ meTabAvatar }}</template>
      </span>
      我的
    </router-link>
  </nav>
  <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>

  <!-- 新版本更新居中弹窗（仅当管理员确认发布 published 后才会弹出） -->
  <div v-if="state.updateInfo" class="upd-mask" @click.self="!state.updateInfo.forceUpdate && laterUpdate()">
    <div class="upd-dialog">
      <div class="upd-head">
        <span class="upd-icon">🎉</span>
        <div>
          <h3 style="margin: 0; font-size: 18px">发现新版本</h3>
          <div class="upd-ver">v{{ APP_VERSION }} → v{{ state.updateInfo.version }}</div>
        </div>
        <span class="upd-badge">新版本</span>
      </div>
      <div class="upd-notes">
        {{ state.updateInfo.notes || '包含体验优化与问题修复，建议更新。' }}
      </div>
      <div class="upd-actions">
        <button v-if="!state.updateInfo.forceUpdate" class="btn ghost grow" @click="laterUpdate">稍后更新</button>
        <button class="btn grow" @click="startDownloadUpdate">⬇️ 立即更新</button>
      </div>
      <button class="upd-copy-link" @click="copyUpdateLink">无法自动下载？复制安装包链接</button>
    </div>
  </div>
</template>

<style scoped>
.ic-img {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  object-fit: cover;
  display: inline-block;
  vertical-align: middle;
  border: 1.5px solid var(--c1);
}
.ic-svg {
  width: 24px;
  height: 24px;
  object-fit: contain;
  display: inline-block;
  vertical-align: middle;
}
.upd-badge {
  margin-left: auto;
  font-size: 11px;
  color: var(--c2);
  background: var(--soft);
  padding: 3px 9px;
  border-radius: 999px;
  font-weight: 700;
}
.upd-mask {
  position: fixed;
  inset: 0;
  z-index: 160;
  background: rgba(34, 22, 28, 0.45);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.upd-dialog {
  width: min(360px, 100%);
  background: var(--card);
  border: 1.5px solid var(--line);
  border-radius: 22px;
  padding: 18px;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.22);
}
.upd-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.upd-icon {
  width: 42px;
  height: 42px;
  border-radius: 14px;
  background: var(--soft);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  flex-shrink: 0;
}
.upd-ver {
  margin-top: 2px;
  font-size: 12px;
  color: var(--c2);
  font-weight: 600;
}
.upd-notes {
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 12px;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  max-height: 42vh;
  overflow-y: auto;
  margin-bottom: 14px;
}
.upd-actions {
  display: flex;
  gap: 10px;
}
.upd-copy-link {
  display: block;
  margin: 10px auto 0;
  border: none;
  background: none;
  color: var(--muted);
  font-size: 12px;
  text-decoration: underline;
}
</style>
