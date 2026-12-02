<script setup lang="ts">
import { computed } from 'vue'
import { isImageAvatar } from '../lib/avatars'

const props = withDefaults(defineProps<{ value?: string | null; fallback?: string; size?: number }>(), {
  value: '',
  fallback: '我',
  size: 46,
})

const imgSrc = computed(() => {
  const v = (props.value || '').trim()
  return isImageAvatar(v) ? v : null
})

const textLabel = computed(() => {
  const v = (props.value || '').trim()
  if (!v || v.startsWith('anime:')) return props.fallback
  return v.slice(0, 2)
})
</script>

<template>
  <span class="av-badge" :style="{ width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.46) + 'px' }">
    <img v-if="imgSrc" :src="imgSrc" alt="avatar" class="av-img" />
    <span v-else class="av-txt">{{ textLabel }}</span>
  </span>
</template>

<style scoped>
.av-badge {
  display: inline-grid;
  place-items: center;
  border-radius: 50%;
  background: linear-gradient(135deg, #2d2326, #1b1719);
  color: #f0d7b8;
  font-weight: 700;
  overflow: hidden;
  flex: none;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.35);
  border: 2px solid rgba(217, 178, 130, 0.65);
}
.av-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.av-txt { line-height: 1; }
</style>
