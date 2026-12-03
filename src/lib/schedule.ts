import type { Course, NowStatus, Period, ScheduleSettings } from './types'

/**
 * 南信大默认作息（1-4 上午，5-8 下午，9-10 晚上，App 内可修改）
 */
export const NUIST_DEFAULT_PERIODS: Period[] = [
  { start: '08:00', end: '08:45' },
  { start: '08:55', end: '09:40' },
  { start: '10:10', end: '10:55' },
  { start: '11:05', end: '11:50' },
  { start: '13:45', end: '14:30' },
  { start: '14:40', end: '15:25' },
  { start: '15:55', end: '16:40' },
  { start: '16:50', end: '17:35' },
  { start: '18:45', end: '19:30' },
  { start: '19:40', end: '20:25' },
]

export const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

const DAY_MS = 86400000

/** 解析 yyyy-mm-dd 为本地 0 点 */
export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function formatDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** 把任意日期归到所在周的周一 */
export function mondayOf(d: Date): Date {
  const s = startOfDay(d)
  const wd = (s.getDay() + 6) % 7
  return new Date(s.getFullYear(), s.getMonth(), s.getDate() - wd)
}

/** 1 = 周一 ... 7 = 周日 */
export function weekdayOf(d: Date): number {
  return ((d.getDay() + 6) % 7) + 1
}

/** 当前教学周（第 1 周起），开学前返回 <= 0 */
export function weekOf(termStart: string, date: Date): number {
  const start = mondayOf(parseDate(termStart))
  const diff = Math.round((mondayOf(date).getTime() - start.getTime()) / DAY_MS)
  return Math.floor(diff / 7) + 1
}

/** 由"今天是第 N 周"反推开学周一 */
export function termStartFromCurrentWeek(week: number, today = new Date()): string {
  const m = mondayOf(today)
  return formatDate(new Date(m.getFullYear(), m.getMonth(), m.getDate() - (week - 1) * 7))
}

export function dateOf(termStart: string, week: number, weekday: number): Date {
  const s = mondayOf(parseDate(termStart))
  return new Date(s.getFullYear(), s.getMonth(), s.getDate() + (week - 1) * 7 + weekday - 1)
}

/**
 * 解析周次描述，支持：
 * "1-16周"、"1-16周(单)"、"2-16双周"、"1,3,5-7周"、"1-8,10-16周"、"第3周"
 */
export function parseWeeksText(text: string): number[] {
  const set = new Set<number>()
  const t = text.replace(/\s/g, '').replace(/，/g, ',').replace(/[－—–~～]/g, '-')
  const groups = t.split(/[,;、]/)
  // 每段都自带"周"字时，单双周标记只作用于本段；否则视为整体标记
  const perGroup = groups.filter((g) => /\d/.test(g)).every((g) => /周/.test(g))
  const globalOdd = !perGroup && /单/.test(t) && !/双/.test(t)
  const globalEven = !perGroup && /双/.test(t) && !/单/.test(t)
  for (const g of groups) {
    const m = g.match(/(\d+)(?:-(\d+))?/)
    if (!m) continue
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    const odd = /单/.test(g) || (globalOdd && !/双/.test(g))
    const even = /双/.test(g) || (globalEven && !/单/.test(g))
    for (let w = Math.min(a, b); w <= Math.max(a, b); w++) {
      if (odd && w % 2 === 0) continue
      if (even && w % 2 === 1) continue
      set.add(w)
    }
  }
  return [...set].sort((x, y) => x - y)
}

/** "0111100..." 位串 → 周次（第 i 位为 1 表示第 i+1 周） */
export function parseWeeksBits(bits: string): number[] {
  const out: number[] = []
  for (let i = 0; i < bits.length; i++) if (bits[i] === '1') out.push(i + 1)
  return out
}

/** 周次数组 → 简短描述，如 "1-8,10-16周" / "1-15单周" */
export function describeWeeks(weeks: number[]): string {
  if (!weeks.length) return ''
  const w = [...weeks].sort((a, b) => a - b)
  const allOdd = w.every((x) => x % 2 === 1)
  const allEven = w.every((x) => x % 2 === 0)
  if (w.length > 2 && (allOdd || allEven)) {
    let ok = true
    for (let i = 1; i < w.length; i++) if (w[i] - w[i - 1] !== 2) ok = false
    if (ok) return `${w[0]}-${w[w.length - 1]}${allOdd ? '单' : '双'}周`
  }
  const parts: string[] = []
  let s = w[0]
  let p = w[0]
  for (let i = 1; i <= w.length; i++) {
    if (i < w.length && w[i] === p + 1) {
      p = w[i]
      continue
    }
    parts.push(s === p ? `${s}` : `${s}-${p}`)
    if (i < w.length) s = p = w[i]
  }
  return parts.join(',') + '周'
}

export function coursesOn(courses: Course[], week: number, weekday: number): Course[] {
  return courses
    .filter((c) => c.weekday === weekday && c.weeks.includes(week))
    .sort((a, b) => a.start - b.start)
}

function timeOn(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m)
}

export function courseTime(c: Course, periods: Period[], day: Date): { start: Date; end: Date } | null {
  const ps = periods[c.start - 1]
  const pe = periods[c.end - 1] ?? periods[periods.length - 1]
  if (!ps || !pe) return null
  return { start: timeOn(day, ps.start), end: timeOn(day, pe.end) }
}

/** 某人此刻的状态 */
export function nowStatus(courses: Course[], s: ScheduleSettings, now = new Date()): NowStatus {
  const week = weekOf(s.termStart, now)
  const today = coursesOn(courses, week, weekdayOf(now))
  if (!today.length) return { kind: 'no-class' }
  const timed = today
    .map((c) => ({ c, t: courseTime(c, s.periods, now) }))
    .filter((x): x is { c: Course; t: { start: Date; end: Date } } => !!x.t)
  const cur = timed.find((x) => x.t.start <= now && now < x.t.end)
  const nxt = timed.find((x) => x.t.start > now)
  const next = nxt ? { course: nxt.c, startsAt: nxt.t.start } : undefined
  if (cur) return { kind: 'in-class', course: cur.c, endsAt: cur.t.end, next }
  if (next) return { kind: 'between', next }
  return { kind: 'done' }
}

/** 某天被占用的节次集合 */
export function busySections(courses: Course[], week: number, weekday: number): Set<number> {
  const set = new Set<number>()
  for (const c of coursesOn(courses, week, weekday)) for (let i = c.start; i <= c.end; i++) set.add(i)
  return set
}

export interface FreeBlock {
  start: number
  end: number
}

/** 两人在某天都没课的连续节次段 */
export function commonFree(a: Course[], b: Course[], week: number, weekday: number, total: number): FreeBlock[] {
  const busy = new Set([...busySections(a, week, weekday), ...busySections(b, week, weekday)])
  const out: FreeBlock[] = []
  let s = 0
  for (let i = 1; i <= total + 1; i++) {
    const free = i <= total && !busy.has(i)
    if (free && !s) s = i
    if (!free && s) {
      out.push({ start: s, end: i - 1 })
      s = 0
    }
  }
  return out
}

export function maxWeek(courses: Course[]): number {
  let m = 16
  for (const c of courses) for (const w of c.weeks) if (w > m) m = w
  return Math.min(m, 30)
}

export function humanDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000))
  if (min < 60) return `${min} 分钟`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r ? `${h} 小时 ${r} 分` : `${h} 小时`
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}

export const TRANSPARENT_COURSE_COLOR = 'transparent'

export const COURSE_COLORS = [
  '#ff8fab', '#ffa6c1', '#ff7a7a', '#ffb86b',
  '#f7c948', '#a3d977', '#7bd389', '#5fd3c4',
  '#6ec5ff', '#89b0ff', '#9fa8ff', '#b39cff',
  '#d0a3ff', '#f49ac1', '#e6a4b4', '#8ecae6',
]

export function isTransparentCourseColor(color: string | null | undefined): boolean {
  return (color || '').trim() === TRANSPARENT_COURSE_COLOR
}

export function colorFor(name: string): string {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COURSE_COLORS[h % COURSE_COLORS.length]
}

const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

export function formatTabCalendarDate(now: Date = new Date()): { monthLabel: string; dayLabel: string } {
  return {
    monthLabel: EN_MONTHS[now.getMonth()] ?? 'Jan',
    dayLabel: `${now.getDate()}`,
  }
}

export function resolveWeekBlockColor(params: {
  mode: 'me' | 'ta' | 'both'
  side: 'me' | 'ta'
  courseColor?: string
  mergedMeColor?: string
  mergedTaColor?: string
}): string {
  if (params.mode === 'both') {
    if (params.side === 'me') return params.mergedMeColor?.trim() || 'var(--c1)'
    return params.mergedTaColor?.trim() || 'var(--partner)'
  }
  return params.courseColor || 'var(--c1)'
}

export function resolveAdaptiveTransparentStyle(params: {
  luminance?: number
  bgOpacity?: number
  hasBg: boolean
  side?: 'me' | 'ta'
  merged?: boolean
}): Record<string, string> {
  const alpha = params.hasBg ? Math.min(1, Math.max(0, params.bgOpacity ?? 0.34)) : 0
  const rawLum = Math.min(1, Math.max(0, params.luminance ?? 0.75))
  // 背景图层叠在纯白卡片 (#ffffff) 上后的实际视觉亮度
  const effectiveLum = (1 - alpha) * 1 + alpha * rawLum
  const dark = effectiveLum < 0.54

  const style: Record<string, string> = dark
    ? {
        background: 'rgba(20, 24, 32, 0.28)',
        color: '#ffffff',
        border: '1px solid rgba(255, 255, 255, 0.38)',
        textShadow: '0 1px 3px rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(5px) saturate(125%)',
        WebkitBackdropFilter: 'blur(5px) saturate(125%)',
        boxShadow: '0 2px 6px rgba(0, 0, 0, 0.18)',
      }
    : {
        background: params.hasBg ? 'rgba(255, 255, 255, 0.30)' : 'rgba(255, 255, 255, 0.62)',
        color: '#2e1f1b',
        border: '1px solid rgba(74, 53, 45, 0.22)',
        textShadow: '0 1px 2px rgba(255, 255, 255, 0.92)',
        backdropFilter: 'blur(5px) saturate(125%)',
        WebkitBackdropFilter: 'blur(5px) saturate(125%)',
        boxShadow: '0 1px 4px rgba(60, 40, 32, 0.08)',
      }

  if (params.merged) {
    style.borderLeft = params.side === 'ta' ? '3px solid var(--partner)' : '3px solid var(--c1)'
  }
  return style
}
