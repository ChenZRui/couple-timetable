<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { dismissUpdate, state } from './store'
import { isImageAvatar, resolveAvatarSrc } from './lib/avatars'
import { toast, toastMsg } from './ui'

watchEffect(() => {
  document.documentElement.dataset.theme = state.me.theme || 'pink'
})

function startDownloadUpdate() {
  const info = state.updateInfo
  if (!info?.downloadUrl) return toast('未配置下载链接，请联系开发者')
  window.open(info.downloadUrl, '_blank')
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

  <!-- 新版本更新弹窗（仅当管理员确认发布 published 后才会弹出） -->
  <div v-if="state.updateInfo" class="sheet-mask" @click.self="!state.updateInfo.forceUpdate && dismissUpdate()">
    <div class="sheet">
      <div class="row between" style="margin-bottom: 8px">
        <h3 style="margin: 0">🎉 发现新版本 v{{ state.updateInfo.version }}</h3>
        <span class="upd-badge">已验证发布</span>
      </div>
      <div class="card" style="white-space: pre-wrap; line-height: 1.6">
        {{ state.updateInfo.notes || '包含体验优化与问题修复，建议更新。' }}
      </div>
      <button class="btn block" @click="startDownloadUpdate">⬇️ 立即下载更新</button>
      <div class="row" style="margin-top: 8px">
        <button class="btn ghost small grow" @click="copyUpdateLink">📋 复制下载链接</button>
        <button v-if="!state.updateInfo.forceUpdate" class="btn ghost small grow" @click="dismissUpdate">稍后再说</button>
      </div>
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
  font-size: 11px;
  color: var(--c2);
  background: var(--soft);
  padding: 2px 8px;
  border-radius: 999px;
  font-weight: 600;
}
</style>
