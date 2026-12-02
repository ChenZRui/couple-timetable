<script setup lang="ts">
import { watchEffect } from 'vue'
import { state } from './store'
import { toastMsg } from './ui'

const VALID_THEMES = new Set(['crimson', 'slate', 'wine', 'light-crimson'])
watchEffect(() => {
  const t = state.me.theme
  document.documentElement.dataset.theme = VALID_THEMES.has(t) ? t : 'crimson'
})
</script>

<template>
  <router-view v-if="state.ready" />
  <nav class="tabbar">
    <router-link to="/today"><span class="ic">💗</span>今天</router-link>
    <router-link to="/week"><span class="ic">📅</span>课表</router-link>
    <router-link to="/courses"><span class="ic">📚</span>课程</router-link>
    <router-link to="/me"><span class="ic">🐰</span>我的</router-link>
  </nav>
  <div v-if="toastMsg" class="toast">{{ toastMsg }}</div>
</template>
