import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'

export const IOS_SIGNING_NOTICE_KEY = 'ct.ios.signing.notice.v1'

export function shouldShowIosSigningNotice(platform: string, dismissed: boolean): boolean {
  return platform === 'ios' && !dismissed
}

export function hasDismissedIosSigningNotice(): boolean {
  if (typeof localStorage === 'undefined') return true
  try {
    return localStorage.getItem(IOS_SIGNING_NOTICE_KEY) === '1'
  } catch {
    return false
  }
}

export function markIosSigningNoticeDismissed() {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(IOS_SIGNING_NOTICE_KEY, '1')
  } catch {
    /* ignore */
  }
}

export const iosSigningNoticeOpen = ref(
  shouldShowIosSigningNotice(Capacitor.getPlatform(), hasDismissedIosSigningNotice()),
)

export function openIosSigningNotice() {
  iosSigningNoticeOpen.value = true
}

export function dismissIosSigningNotice() {
  markIosSigningNoticeDismissed()
  iosSigningNoticeOpen.value = false
}
