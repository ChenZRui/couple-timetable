import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { Course, ScheduleSettings } from './types'
import { courseTime, coursesOn, weekOf, weekdayOf } from './schedule'

export interface ReminderEvent {
  id: number
  at: Date
  title: string
  body: string
}

/** 计算未来 days 天内对方的上下课提醒 */
export function buildReminders(
  courses: Course[],
  s: ScheduleSettings,
  name: string,
  opt: { notifyEnd: boolean; notifyStart: boolean; startAhead: number },
  now = new Date(),
  days = 7,
): ReminderEvent[] {
  const out: ReminderEvent[] = []
  for (let d = 0; d < days; d++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d)
    const week = weekOf(s.termStart, day)
    if (week < 1) continue
    const list = coursesOn(courses, week, weekdayOf(day))
    list.forEach((c, i) => {
      const t = courseTime(c, s.periods, day)
      if (!t) return
      const base = (day.getMonth() + 1) * 100000 + day.getDate() * 1000 + c.start * 10
      if (opt.notifyStart) {
        const at = new Date(t.start.getTime() - opt.startAhead * 60000)
        if (at > now) out.push({ id: base + 1, at, title: `${name} 快上课啦`, body: `${opt.startAhead} 分钟后：${c.name}${c.room ? ' @ ' + c.room : ''}` })
      }
      // 连堂课（下一节紧接着）时不提醒"下课"
      const next = list[i + 1]
      const nextT = next ? courseTime(next, s.periods, day) : null
      const continuous = nextT && nextT.start.getTime() - t.end.getTime() <= 20 * 60000
      if (opt.notifyEnd && t.end > now && !continuous) {
        out.push({ id: base + 2, at: t.end, title: `${name} 下课啦 💗`, body: `${c.name} 结束了，可以找 TA 聊天了～` })
      }
    })
  }
  return out
}

export async function scheduleReminders(events: ReminderEvent[]) {
  if (!Capacitor.isNativePlatform()) return
  const perm = await LocalNotifications.checkPermissions()
  if (perm.display !== 'granted') {
    const r = await LocalNotifications.requestPermissions()
    if (r.display !== 'granted') return
  }
  const pending = await LocalNotifications.getPending()
  if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) })
  if (!events.length) return
  await LocalNotifications.schedule({
    notifications: events.slice(0, 60).map((e) => ({
      id: e.id,
      title: e.title,
      body: e.body,
      schedule: { at: e.at, allowWhileIdle: true },
    })),
  })
}
