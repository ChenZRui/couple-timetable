import type { Course, Period } from './types'
import { colorFor, parseWeeksText, uid } from './schedule'
import { mergeCourses } from './nuist'

const CUSTOM_OCR_KEY_STORAGE = 'ct.ocr.key.v1'

export function getCustomOcrKey(): string {
  try {
    return (localStorage.getItem(CUSTOM_OCR_KEY_STORAGE) || '').trim()
  } catch {
    return ''
  }
}

export function setCustomOcrKey(key: string): void {
  try {
    const clean = key.trim()
    if (clean) localStorage.setItem(CUSTOM_OCR_KEY_STORAGE, clean)
    else localStorage.removeItem(CUSTOM_OCR_KEY_STORAGE)
  } catch {
    // ignore storage errors
  }
}

export interface CompressedOcrPhoto {
  dataUrl: string
  base64: string
  mimeType: string
  width: number
  height: number
}

/**
 * 将用户拍照或选取的课表长图等比压缩至最长边 <= 1600px 的白底 JPEG，
 * 既能保证教室号与单双周小字清晰，又把单张体积控制在 ~150-300KB。
 */
export async function compressTimetablePhoto(file: File): Promise<CompressedOcrPhoto> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('读取课表图片失败'))
    r.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('不支持该图片格式，请换 JPG/PNG 截图重试'))
    el.src = rawUrl
  })
  // 超长截图允许更高长边（最高 2000px），普通截图限制 1600px，防止长图小字糊掉
  const aspect = Math.max(img.width, img.height) / Math.max(1, Math.min(img.width, img.height))
  const maxEdge = aspect > 2.3 ? 2000 : 1600
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
  const width = Math.max(1, Math.round(img.width * scale))
  const height = Math.max(1, Math.round(img.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('当前环境不支持图片压缩')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)
  const mimeType = 'image/jpeg'
  const dataUrl = canvas.toDataURL(mimeType, 0.84)
  const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '')
  return { dataUrl, base64, mimeType, width, height }
}

function cleanField(val: unknown, prefixRe?: RegExp): string {
  let s = String(val ?? '').replace(/\s+/g, ' ').trim()
  if (prefixRe) s = s.replace(prefixRe, '').trim()
  if (/^(无|未知|待定|null|undefined|n\/a|-+)$/i.test(s)) return ''
  return s
}

function normalizeTime(val: unknown): string {
  const m = String(val ?? '').trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return ''
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return ''
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export interface NormalizedOcrTimetable {
  courses: Course[]
  periods: Period[] | null
  term: string | null
}

/**
 * 将云函数返回的模型 JSON 校验并标准化为本 App 的 Course[] 与可选 Period[]
 */
export function normalizeOcrResult(raw: unknown): NormalizedOcrTimetable {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as {
    term?: unknown
    courses?: unknown[]
    periods?: unknown[]
  }

  const termStr = cleanField(obj.term)
  const rawCourses = Array.isArray(obj.courses) ? obj.courses : []
  const list: Course[] = []

  for (const item of rawCourses) {
    if (!item || typeof item !== 'object') continue
    const r = item as Record<string, unknown>
    const name = cleanField(r.name, /^(课程名称?|科目)[:：]\s*/)
    if (!name) continue

    const teacher = cleanField(r.teacher, /^(教师|老师|授课教师)[:：]\s*/)
    const room = cleanField(r.room, /^(@|地点[:：]|教室[:：])\s*/)

    const weekday = Math.round(Number(r.weekday) || 0)
    if (weekday < 1 || weekday > 7) continue

    let start = Math.round(Number(r.start) || 0)
    let end = Math.round(Number(r.end) || start)
    if (start < 1 && end >= 1) start = end
    if (start < 1 || start > 16) continue
    if (end < 1) end = start
    if (end > 16) end = 16
    if (end < start) [start, end] = [end, start]

    let weeks: number[] = []
    const weeksText = cleanField(r.weeksText)
    if (weeksText) {
      weeks = parseWeeksText(weeksText).filter((w) => w >= 1 && w <= 30)
    }
    if (!weeks.length && Array.isArray(r.weeks)) {
      const set = new Set<number>()
      for (const w of r.weeks) {
        const n = Math.round(Number(w))
        if (n >= 1 && n <= 30) set.add(n)
      }
      weeks = [...set].sort((a, b) => a - b)
    }
    if (!weeks.length) {
      weeks = Array.from({ length: 16 }, (_, i) => i + 1)
    }

    list.push({
      id: uid(),
      name,
      teacher,
      room,
      weekday,
      start,
      end,
      weeks,
      color: colorFor(name),
    })
  }

  let periods: Period[] | null = null
  if (Array.isArray(obj.periods) && obj.periods.length >= 4) {
    const parsedPeriods = obj.periods
      .map((p, idx) => {
        const rec = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
        return {
          section: Math.round(Number(rec.section) || idx + 1),
          start: normalizeTime(rec.start),
          end: normalizeTime(rec.end),
        }
      })
      .filter((p) => p.section >= 1 && p.section <= 16 && p.start && p.end)
      .sort((a, b) => a.section - b.section)

    const dedup = new Map<number, Period>()
    for (const p of parsedPeriods) {
      if (!dedup.has(p.section)) dedup.set(p.section, { start: p.start, end: p.end })
    }
    if (dedup.size >= 4) {
      periods = [...dedup.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, val]) => val)
    }
  }

  return {
    courses: mergeCourses(list),
    periods,
    term: termStr || null,
  }
}
