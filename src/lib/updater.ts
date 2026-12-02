export interface ReleaseUpdate {
  versionCode: number
  version: string
  downloadUrl: string
  notes: string
  forceUpdate: boolean
}

export interface UpdateSnooze {
  versionCode: number
  until: number
}

export const UPDATE_SNOOZE_KEY = 'ct.update.dismissed.v2'
export const SNOOZE_DURATION_MS = 12 * 60 * 60 * 1000

/**
 * 纯函数判断是否弹出「发现新版本」对话框：
 * - 新版本低于或等于当前版本：不弹
 * - 手动点击检查更新或强制更新：必弹
 * - 选择「稍后更新」后在 12 小时冷静期内自动检查不重复打扰；若后台又发布了更高版本，则立即提示
 */
export function shouldShowUpdateModal(opts: {
  currentCode: number
  release: ReleaseUpdate | null
  snooze: UpdateSnooze | null
  manual: boolean
  now?: number
}): boolean {
  const { currentCode, release, snooze, manual } = opts
  if (!release || release.versionCode <= currentCode) return false
  if (manual || release.forceUpdate) return true
  if (!snooze || snooze.versionCode < release.versionCode) return true
  const now = opts.now ?? Date.now()
  return now >= snooze.until
}

export function readUpdateSnooze(): UpdateSnooze | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = localStorage.getItem(UPDATE_SNOOZE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<UpdateSnooze>
    if (typeof parsed.versionCode === 'number' && typeof parsed.until === 'number') {
      return { versionCode: parsed.versionCode, until: parsed.until }
    }
  } catch {
    /* ignore */
  }
  return null
}

export function writeUpdateSnooze(versionCode: number, now = Date.now()): void {
  try {
    if (typeof localStorage === 'undefined') return
    const payload: UpdateSnooze = {
      versionCode,
      until: now + SNOOZE_DURATION_MS,
    }
    localStorage.setItem(UPDATE_SNOOZE_KEY, JSON.stringify(payload))
  } catch {
    /* ignore */
  }
}
