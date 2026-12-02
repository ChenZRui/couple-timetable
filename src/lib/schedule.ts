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

export interface TimeFreeInterval {
  startMin: number
  endMin: number
  label: string
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function formatMinutes(min: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(min)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function periodsEqual(a: Period[], b: Period[]): boolean {
  if (a.length !== b.length) return false
  return a.every((p, i) => p.start === b[i].start && p.end === b[i].end)
}

export function sameSchedule(a: ScheduleSettings, b: ScheduleSettings): boolean {
  return a.termStart === b.termStart && periodsEqual(a.periods, b.periods)
}

export function courseMinutes(c: Course, periods: Period[]): { startMin: number; endMin: number } | null {
  const ps = periods[c.start - 1]
  const pe = periods[c.end - 1] ?? periods[periods.length - 1]
  if (!ps || !pe) return null
  return { startMin: toMinutes(ps.start), endMin: toMinutes(pe.end) }
}

/** 计算跨校时间轴的整点起止范围（分钟） */
export function timelineBounds(aPeriods: Period[], bPeriods: Period[]): { startMin: number; endMin: number } {
  const all = [...aPeriods, ...bPeriods]
  if (!all.length) return { startMin: 8 * 60, endMin: 21 * 60 }
  const minS = Math.min(...all.map((p) => toMinutes(p.start)))
  const maxE = Math.max(...all.map((p) => toMinutes(p.end)))
  const startMin = Math.floor(minS / 60) * 60
  const endMin = Math.ceil(maxE / 60) * 60
  return { startMin, endMin: Math.max(endMin, startMin + 60) }
}

/**
 * 跨校分钟级共同空闲算法：
 * 分别按各自的 termStart 计算当天教学周、按各自的 periods 映射真实上下课分钟区间，
 * 求全天作息范围内的共同空闲段（默认过滤小于 20 分钟的课间碎片）。
 */
export function commonFreeIntervals(
  aCourses: Course[],
  aSettings: ScheduleSettings,
  bCourses: Course[],
  bSettings: ScheduleSettings,
  date: Date,
  minGapMinutes = 20,
): TimeFreeInterval[] {
  const allPeriods = [...aSettings.periods, ...bSettings.periods]
  if (!allPeriods.length) return []
  const dayStart = Math.min(...allPeriods.map((p) => toMinutes(p.start)))
  const dayEnd = Math.max(...allPeriods.map((p) => toMinutes(p.end)))
  if (dayEnd <= dayStart) return []

  const wd = weekdayOf(date)
  const busy: [number, number][] = []
  const collect = (list: Course[], s: ScheduleSettings) => {
    const w = weekOf(s.termStart, date)
    for (const c of coursesOn(list, w, wd)) {
      const m = courseMinutes(c, s.periods)
      if (m && m.endMin > m.startMin) busy.push([Math.max(dayStart, m.startMin), Math.min(dayEnd, m.endMin)])
    }
  }
  collect(aCourses, aSettings)
  collect(bCourses, bSettings)

  busy.sort((x, y) => x[0] - y[0] || x[1] - y[1])
  const merged: [number, number][] = []
  for (const [s, e] of busy) {
    if (!merged.length || s > merged[merged.length - 1][1]) merged.push([s, e])
    else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e)
  }

  const free: TimeFreeInterval[] = []
  let cursor = dayStart
  for (const [s, e] of merged) {
    if (s - cursor >= minGapMinutes) {
      free.push({ startMin: cursor, endMin: s, label: `${formatMinutes(cursor)} - ${formatMinutes(s)}` })
    }
    cursor = Math.max(cursor, e)
  }
  if (dayEnd - cursor >= minGapMinutes) {
    free.push({ startMin: cursor, endMin: dayEnd, label: `${formatMinutes(cursor)} - ${formatMinutes(dayEnd)}` })
  }
  return free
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

export const COURSE_COLORS = [
  '#ff8fab', '#ffa6c1', '#ff7a7a', '#ffb86b',
  '#f7c948', '#a3d977', '#7bd389', '#5fd3c4',
  '#6ec5ff', '#89b0ff', '#9fa8ff', '#b39cff',
  '#d0a3ff', '#f49ac1', '#e6a4b4', '#8ecae6',
]

export function colorFor(name: string): string {
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return COURSE_COLORS[h % COURSE_COLORS.length]
}
