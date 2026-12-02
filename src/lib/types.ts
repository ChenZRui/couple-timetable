export interface Course {
  id: string
  name: string
  teacher: string
  room: string
  /** 1 = 周一 ... 7 = 周日 */
  weekday: number
  /** 起始节次（含） */
  start: number
  /** 结束节次（含） */
  end: number
  /** 上课周次 */
  weeks: number[]
  color?: string
}

export interface Period {
  /** "08:00" */
  start: string
  end: string
}

export interface ScheduleSettings {
  /** 第 1 周周一，yyyy-mm-dd */
  termStart: string
  periods: Period[]
}

export interface Profile {
  id: string
  nickname: string
  avatar: string
  theme: string
  coupleId: string | null
  termStart: string | null
  periods: Period[] | null
}

export interface Milestone {
  id: string
  title: string
  /** yyyy-mm-dd，空字符串表示尚未填写 */
  date: string
  /** 常驻内置纪念日（在一起 / 第一次认识）不可删除 */
  builtin?: boolean
}

export interface Couple {
  id: string
  code: string
  anniversary: string | null
  milestones?: Milestone[] | null
}

export type NowStatus =
  | { kind: 'in-class'; course: Course; endsAt: Date; next?: { course: Course; startsAt: Date } }
  | { kind: 'between'; next: { course: Course; startsAt: Date } }
  | { kind: 'done' }
  | { kind: 'no-class' }
