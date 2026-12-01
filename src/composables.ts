import { onMounted, onUnmounted, ref } from 'vue'

/** 每 interval 毫秒刷新一次的当前时间 */
export function useNow(interval = 20000) {
  const now = ref(new Date())
  let t: ReturnType<typeof setInterval> | undefined
  onMounted(() => (t = setInterval(() => (now.value = new Date()), interval)))
  onUnmounted(() => clearInterval(t))
  return now
}
