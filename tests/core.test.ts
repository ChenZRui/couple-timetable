import { describe, expect, it } from 'vitest'
import {
  commonFree, describeWeeks, nowStatus, parseWeeksBits, parseWeeksText,
  termStartFromCurrentWeek, weekOf, NUIST_DEFAULT_PERIODS,
} from '../src/lib/schedule'
import { INJECT_SCRIPT, parseEmapPeriods, parseEmapRows, parseTimePlaceText } from '../src/lib/nuist'
import type { Course } from '../src/lib/types'

describe('周次解析', () => {
  it('范围 / 单双周 / 列表', () => {
    expect(parseWeeksText('1-4周')).toEqual([1, 2, 3, 4])
    expect(parseWeeksText('1-7周(单)')).toEqual([1, 3, 5, 7])
    expect(parseWeeksText('2-8双周')).toEqual([2, 4, 6, 8])
    expect(parseWeeksText('1,3,5-6周')).toEqual([1, 3, 5, 6])
    expect(parseWeeksText('1-3周,5-6周(单)')).toEqual([1, 2, 3, 5])
    expect(parseWeeksText('第10周')).toEqual([10])
  })
  it('位串', () => {
    expect(parseWeeksBits('0110100')).toEqual([2, 3, 5])
  })
  it('描述', () => {
    expect(describeWeeks([1, 2, 3, 4])).toBe('1-4周')
    expect(describeWeeks([1, 3, 5, 7])).toBe('1-7单周')
    expect(describeWeeks([1, 2, 3, 5, 6])).toBe('1-3,5-6周')
  })
})

describe('教学周', () => {
  it('weekOf', () => {
    expect(weekOf('2026-09-07', new Date(2026, 8, 7))).toBe(1)
    expect(weekOf('2026-09-07', new Date(2026, 8, 13))).toBe(1)
    expect(weekOf('2026-09-07', new Date(2026, 8, 14))).toBe(2)
    expect(weekOf('2026-09-07', new Date(2026, 11, 1))).toBe(13)
  })
  it('反推开学日', () => {
    expect(termStartFromCurrentWeek(13, new Date(2026, 11, 1))).toBe('2026-09-07')
  })
})

describe('EMAP 解析', () => {
  it('注入脚本语法正确', () => {
    expect(() => new Function(INJECT_SCRIPT)).not.toThrow()
  })
  it('标准字段 + 合并', () => {
    const rows = [
      { KCM: '高等数学', SKJS: '张三', JASMC: '明德楼101', SKXQ: '1', KSJC: '1', JSJC: '2', SKZC: '11110000' },
      { KCM: '高等数学', SKJS: '张三', JASMC: '明德楼101', SKXQ: '1', KSJC: '1', JSJC: '2', SKZC: '00001111' },
      { KCM: '大学英语', SKJS: '李四', JASMC: '文德楼202', SKXQ: 3, KSJC: 3, JSJC: 4, ZCMC: '1-8周(双)' },
    ]
    const cs = parseEmapRows(rows)
    expect(cs).toHaveLength(2)
    expect(cs[0]).toMatchObject({ name: '高等数学', weekday: 1, start: 1, end: 2, weeks: [1, 2, 3, 4, 5, 6, 7, 8] })
    expect(cs[1]).toMatchObject({ name: '大学英语', weekday: 3, weeks: [2, 4, 6, 8] })
  })
  it('时间地点文本兜底', () => {
    expect(parseTimePlaceText('1-16周 星期二 第3-4节 气象楼301')).toEqual([
      { weeks: Array.from({ length: 16 }, (_, i) => i + 1), weekday: 2, start: 3, end: 4, room: '气象楼301' },
    ])
    const cs = parseEmapRows([{ KCM: '线性代数', YPSJDD: '1-2周 星期五 第1-2节 A101;3周 星期五 第3节 A102' }])
    expect(cs).toHaveLength(2)
  })
  it('节次时间', () => {
    const p = parseEmapPeriods([
      { JC: '2', KSSJ: '0850', JSSJ: '0935' }, { JC: '1', KSSJ: '0800', JSSJ: '0845' },
      { JC: '3', KSSJ: '09:50', JSSJ: '10:35' }, { JC: '4', KSSJ: '1045', JSSJ: '1130' },
    ])
    expect(p?.[0]).toEqual({ start: '08:00', end: '08:45' })
    expect(p).toHaveLength(4)
  })
})

const mk = (o: Partial<Course>): Course => ({ id: 'x', name: 'c', teacher: '', room: '', weekday: 1, start: 1, end: 2, weeks: [1], ...o })

describe('状态与空闲', () => {
  const s = { termStart: '2026-09-07', periods: NUIST_DEFAULT_PERIODS }
  const cs = [mk({ name: 'A', start: 1, end: 2 }), mk({ name: 'B', start: 6, end: 7 })]
  it('上课中', () => {
    const st = nowStatus(cs, s, new Date(2026, 8, 7, 8, 30))
    expect(st.kind).toBe('in-class')
    if (st.kind === 'in-class') {
      expect(st.course.name).toBe('A')
      expect(st.endsAt.getHours()).toBe(9)
      expect(st.next?.course.name).toBe('B')
    }
  })
  it('课间 / 结束 / 无课', () => {
    expect(nowStatus(cs, s, new Date(2026, 8, 7, 12, 0)).kind).toBe('between')
    expect(nowStatus(cs, s, new Date(2026, 8, 7, 20, 0)).kind).toBe('done')
    expect(nowStatus(cs, s, new Date(2026, 8, 8, 9, 0)).kind).toBe('no-class')
  })
  it('共同空闲', () => {
    const b = [mk({ start: 3, end: 4 })]
    expect(commonFree(cs, b, 1, 1, 11)).toEqual([{ start: 5, end: 5 }, { start: 8, end: 11 }])
  })
})
