<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { state } from './store'
import { isImageAvatar, resolveAvatarSrc } from './lib/avatars'
import { toastMsg } from './ui'

watchEffect(() => {
  document.documentElement.dataset.theme = state.me.theme || 'pink'
})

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
</style>
