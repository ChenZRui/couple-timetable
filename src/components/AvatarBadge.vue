<script setup lang="ts">
import { computed } from 'vue'
import { isImageAvatar, resolveAvatarSrc } from '../lib/avatars'

const props = withDefaults(defineProps<{ value?: string | null; fallback?: string; size?: number }>(), {
  value: '',
  fallback: '🐰',
  size: 46,
})

const effective = computed(() => (props.value || '').trim() || props.fallback)
const imgSrc = computed(() => resolveAvatarSrc(effective.value))
const isCustomPhoto = computed(() => isImageAvatar(effective.value))
</script>

<template>
  <span class="av-badge" :style="{ width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.56) + 'px' }">
    <img v-if="imgSrc" :src="imgSrc" alt="avatar" :class="isCustomPhoto ? 'av-img' : 'av-svg'" />
    <span v-else>{{ effective }}</span>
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
  box-shadow: 0 2px 8px rgba(255, 110, 155, 0.16);
  border: 2px solid #fff;
}
.av-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.av-svg {
  width: 76%;
  height: 76%;
  object-fit: contain;
  display: block;
}
</style>
