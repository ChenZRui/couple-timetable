<script setup lang="ts">
import { computed } from 'vue'
import { getAnimeAvatarDataUrl } from '../lib/avatars'

const props = withDefaults(defineProps<{ value?: string | null; fallback?: string; size?: number }>(), {
  value: '',
  fallback: '🐰',
  size: 46,
})

const imgSrc = computed(() => {
  const v = (props.value || '').trim()
  if (!v) return null
  if (v.startsWith('anime:')) return getAnimeAvatarDataUrl(v)
  if (v.startsWith('data:image/') || v.startsWith('http://') || v.startsWith('https://')) return v
  return null
})
</script>

<template>
  <span class="av-badge" :style="{ width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.56) + 'px' }">
    <img v-if="imgSrc" :src="imgSrc" alt="avatar" class="av-img" />
    <span v-else>{{ value || fallback }}</span>
  </span>
</template>

<style scoped>
.av-badge {
  display: inline-grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  overflow: hidden;
  flex: none;
  box-shadow: 0 2px 8px rgba(255, 110, 155, 0.18);
  border: 2px solid #fff;
}
.av-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
</style>
