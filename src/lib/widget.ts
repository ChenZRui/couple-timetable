import { Capacitor, registerPlugin } from '@capacitor/core'
import type { Course, Period, ScheduleSettings } from './types'

interface WidgetBridgePlugin {
  sync(options: { payload: string }): Promise<void>
  requestPin(): Promise<{ supported: boolean; requested: boolean }>
}

const WidgetBridge = registerPlugin<WidgetBridgePlugin>('WidgetBridge')

export interface WidgetSnapshot {
  meName: string
  meAvatar: string
  meTermStart: string
  mePeriods: Period[]
  meCourses: Pick<Course, 'name' | 'room' | 'weekday' | 'start' | 'end' | 'weeks'>[]
  hasPartner: boolean
  taName: string
  taAvatar: string
  taTermStart: string
  taPeriods: Period[]
  taCourses: Pick<Course, 'name' | 'room' | 'weekday' | 'start' | 'end' | 'weeks'>[]
  updatedAt: number
}

export function buildWidgetSnapshot(params: {
  meName: string
  meAvatar: string
  meSettings: ScheduleSettings
  meCourses: Course[]
  partner: { name: string; avatar: string; settings: ScheduleSettings; courses: Course[] } | null
}): WidgetSnapshot {
  const slim = (list: Course[]) =>
    list.map(({ name, room, weekday, start, end, weeks }) => ({ name, room, weekday, start, end, weeks }))
  return {
    meName: params.meName || '我',
    meAvatar: params.meAvatar || '🐰',
    meTermStart: params.meSettings.termStart,
    mePeriods: params.meSettings.periods,
    meCourses: slim(params.meCourses),
    hasPartner: !!params.partner,
    taName: params.partner?.name || 'TA',
    taAvatar: params.partner?.avatar || '🐻',
    taTermStart: params.partner?.settings.termStart || params.meSettings.termStart,
    taPeriods: params.partner?.settings.periods || params.meSettings.periods,
    taCourses: params.partner ? slim(params.partner.courses) : [],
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
