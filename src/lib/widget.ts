import { Capacitor, registerPlugin } from '@capacitor/core'
import { isImageAvatar, resolveAvatarSrc } from './avatars'
import type { Course, Milestone, Period, ScheduleSettings } from './types'

interface WidgetBridgePlugin {
  sync(options: { payload: string }): Promise<void>
  requestPin(): Promise<{ supported: boolean; requested: boolean }>
  openMail(options: { to: string; subject: string; body: string }): Promise<{ opened: boolean }>
  openUrl(options: { url: string }): Promise<{ opened: boolean }>
}

const WidgetBridge = registerPlugin<WidgetBridgePlugin>('WidgetBridge')

export interface WidgetSnapshot {
  meName: string
  meAvatar: string
  meAvatarPng?: string
  meTermStart: string
  mePeriods: Period[]
  meCourses: Pick<Course, 'name' | 'room' | 'weekday' | 'start' | 'end' | 'weeks'>[]
  hasPartner: boolean
  taName: string
  taAvatar: string
  taAvatarPng?: string
  taTermStart: string
  taPeriods: Period[]
  taCourses: Pick<Course, 'name' | 'room' | 'weekday' | 'start' | 'end' | 'weeks'>[]
  milestoneId?: string
  milestoneTitle?: string
  milestoneDate?: string
  updatedAt: number
}

const avatarPngCache = new Map<string, string>()

/**
 * 将卡通动物 SVG 或自定义上传图片渲染为 64x64 圆形 PNG Base64，
 * 供安卓原生桌面小组件 RemoteViews 直接展示高清扁平卡通头像。
 */
export async function renderAvatarPngBase64(
  avatarVal: string | null | undefined,
  fallbackEmoji: string,
): Promise<string | undefined> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return undefined
  const raw = (avatarVal || '').trim() || fallbackEmoji
  const cached = avatarPngCache.get(raw)
  if (cached) return cached
  const src = resolveAvatarSrc(raw) || resolveAvatarSrc(fallbackEmoji)
  if (!src) return undefined
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.crossOrigin = 'anonymous'
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('avatar load failed'))
      el.src = src
    })
    const size = 64
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined
    ctx.save()
    ctx.beginPath()
    ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2)
    ctx.closePath()
    ctx.clip()
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size, size)
    const pad = isImageAvatar(raw) ? 0 : 6
    ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2)
    ctx.restore()
    const dataUrl = canvas.toDataURL('image/png')
    const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : ''
    if (b64) {
      avatarPngCache.set(raw, b64)
      return b64
    }
  } catch {
    /* ignore */
  }
  return undefined
}

export function buildWidgetSnapshot(params: {
  meName: string
  meAvatar: string
  meAvatarPng?: string
  meSettings: ScheduleSettings
  meCourses: Course[]
  partner: { name: string; avatar: string; avatarPng?: string; settings: ScheduleSettings; courses: Course[] } | null
  milestone?: Milestone | null
}): WidgetSnapshot {
  const slim = (list: Course[]) =>
    list.map(({ name, room, weekday, start, end, weeks }) => ({ name, room, weekday, start, end, weeks }))
  return {
    meName: params.meName || '我',
    meAvatar: params.meAvatar || '🐰',
    meAvatarPng: params.meAvatarPng,
    meTermStart: params.meSettings.termStart,
    mePeriods: params.meSettings.periods,
    meCourses: slim(params.meCourses),
    hasPartner: !!params.partner,
    taName: params.partner?.name || 'TA',
    taAvatar: params.partner?.avatar || '🐻',
    taAvatarPng: params.partner?.avatarPng,
    taTermStart: params.partner?.settings.termStart || params.meSettings.termStart,
    taPeriods: params.partner?.settings.periods || params.meSettings.periods,
    taCourses: params.partner ? slim(params.partner.courses) : [],
    milestoneId: params.milestone?.id,
    milestoneTitle: params.milestone?.title,
    milestoneDate: params.milestone?.date,
    updatedAt: Date.now(),
  }
}

export async function syncHomeWidget(snapshot: WidgetSnapshot): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return
  try {
    await WidgetBridge.sync({ payload: JSON.stringify(snapshot) })
  } catch {
    /* 静默忽略非原生或旧容器 */
  }
}

export async function requestPinHomeWidget(): Promise<{ supported: boolean; requested: boolean }> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    return { supported: false, requested: false }
  }
  try {
    return await WidgetBridge.requestPin()
  } catch {
    return { supported: false, requested: false }
  }
}

export async function openNativeMail(to: string, subject: string, body: string): Promise<boolean> {
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    try {
      const res = await WidgetBridge.openMail({ to, subject, body })
      if (res.opened) return true
    } catch {
      /* fallback below */
    }
  }
  if (typeof document !== 'undefined') {
    const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    const a = document.createElement('a')
    a.href = href
    a.click()
    return true
  }
  return false
}

export async function openExternalUrl(url: string): Promise<boolean> {
  if (!url) return false
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    try {
      const res = await WidgetBridge.openUrl({ url })
      if (res.opened) return true
    } catch {
      /* fallback below */
    }
  }
  if (typeof window !== 'undefined') {
    window.open(url, '_blank')
    return true
  }
  return false
}
