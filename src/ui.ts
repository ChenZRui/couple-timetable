import { ref } from 'vue'

export const toastMsg = ref('')
let t: ReturnType<typeof setTimeout> | undefined

export function toast(msg: string, ms = 2200) {
  toastMsg.value = msg
  clearTimeout(t)
  t = setTimeout(() => (toastMsg.value = ''), ms)
}

/** 包装异步操作：出错时弹提示 */
export async function guard<T>(fn: () => Promise<T>, okMsg?: string): Promise<T | undefined> {
  try {
    const r = await fn()
    if (okMsg) toast(okMsg)
    return r
  } catch (e) {
    toast((e as Error).message || String(e), 3500)
    return undefined
  }
}
