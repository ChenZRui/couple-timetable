import { describe, expect, it } from 'vitest'
import {
  commonFree, describeWeeks, formatTabCalendarDate, isTransparentCourseColor, nowStatus, parseWeeksBits, parseWeeksText,
  resolveAdaptiveTransparentStyle, resolveWeekBlockColor, termStartFromCurrentWeek, TRANSPARENT_COURSE_COLOR, weekOf, NUIST_DEFAULT_PERIODS,
} from '../src/lib/schedule'
import { INJECT_SCRIPT, parseEmapPeriods, parseEmapRows, parseTimePlaceText } from '../src/lib/nuist'
import { buildInjectScript, parseAdapterPayload, parseAnyPastedJson, parseQzOrGenericRows, parseZfRows } from '../src/lib/adapters'
import { BUILTIN_SCHOOLS, searchSchools } from '../src/lib/schools'
import { buildWidgetSnapshot } from '../src/lib/widget'
import { FEEDBACK_EMAIL, formatFeedbackMail } from '../src/lib/feedback'
import { SNOOZE_DURATION_MS, shouldShowUpdateModal } from '../src/lib/updater'
import { shouldShowIosSigningNotice } from '../src/lib/iosNotice'
import { normalizeOcrResult } from '../src/lib/ocr'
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

describe('多高校适配器、学校库与小组件快照', () => {
  it('四类适配器注入脚本语法均合法', () => {
    for (const adapter of ['emap', 'zf', 'qz', 'generic'] as const) {
      const code = buildInjectScript({ id: adapter, name: adapter, adapter, url: 'https://example.edu.cn' })
      expect(() => new Function(code)).not.toThrow()
    }
  })
  it('正方 / 强智解析与搜索', () => {
    expect(parseZfRows([{ kcmc: '数据结构', xqj: '2', jcs: '1-2', zcd: '1-8周(单)' }])[0].weeks).toEqual([1, 3, 5, 7])
    expect(parseQzOrGenericRows([{ name: 'OS', weeksText: '1-2周[03-04节]', weekday: 3, start: 1, end: 2 }])[0].start).toBe(3)
    expect(parseAnyPastedJson(JSON.stringify({ kbList: [{ kcmc: '计网', xqj: '1', jcs: '3-4', zcd: '1-2周' }] })).courses).toHaveLength(1)
    expect(parseAdapterPayload({ type: 'result', rows: [{ kcmc: '编译', xqj: '4', jcs: '5-6', zcd: '1-2周' }] }, 'emap').courses[0].name).toBe('编译')
    expect(searchSchools(BUILTIN_SCHOOLS, '南信大')[0].id).toBe('nuist')
  })
  it('桌面小组件快照与纪念日同步', () => {
    const snap = buildWidgetSnapshot({
      meName: '我', meAvatar: '🐰', meAvatarPng: 'iVBORw0KGgo=',
      meSettings: { termStart: '2026-09-07', periods: NUIST_DEFAULT_PERIODS },
      meCourses: [mk({ name: '高数', room: '明德101' })],
      partner: null,
      milestone: { id: 'together', title: '在一起的日子', date: '2025-05-20', builtin: true },
    })
    expect(snap.meCourses[0].name).toBe('高数')
    expect(snap.meAvatarPng).toBe('iVBORw0KGgo=')
    expect(snap.milestoneDate).toBe('2025-05-20')
  })
  it('问题反馈邮件格式化直指 2675150339@qq.com', () => {
    const mail = formatFeedbackMail({
      category: 'widget',
      content: '桌面小组件希望能看明天的课',
      contact: 'qq:123456',
      nickname: '小橙子',
      account: 'zhangchenrui0423',
      appVersion: '2.0.6',
      platform: 'android',
    })
    expect(mail.to).toBe('2675150339@qq.com')
    expect(FEEDBACK_EMAIL).toBe('2675150339@qq.com')
    expect(mail.subject).toContain('桌面组件/界面')
    expect(mail.body).toContain('桌面小组件希望能看明天的课')
    expect(mail.body).toContain('zhangchenrui0423')
  })
})

describe('应用内版本更新提醒', () => {
  const rel = { versionCode: 12, version: '2.0.7', downloadUrl: 'https://example.com/app.apk', notes: '更新', forceUpdate: false }
  const now = 1_700_000_000_000

  it('同版本或旧版本不弹窗，新版无冷静期弹窗', () => {
    expect(shouldShowUpdateModal({ currentCode: 12, release: rel, snooze: null, manual: false, now })).toBe(false)
    expect(shouldShowUpdateModal({ currentCode: 13, release: rel, snooze: null, manual: true, now })).toBe(false)
    expect(shouldShowUpdateModal({ currentCode: 11, release: rel, snooze: null, manual: false, now })).toBe(true)
  })

  it('选择稍后更新后 12 小时内自动不打扰，手动/到期/更高版本/强制更新立即弹窗', () => {
    const snooze = { versionCode: 12, until: now + SNOOZE_DURATION_MS }
    expect(shouldShowUpdateModal({ currentCode: 11, release: rel, snooze, manual: false, now: now + 1000 })).toBe(false)
    expect(shouldShowUpdateModal({ currentCode: 11, release: rel, snooze, manual: true, now: now + 1000 })).toBe(true)
    expect(shouldShowUpdateModal({ currentCode: 11, release: rel, snooze, manual: false, now: now + SNOOZE_DURATION_MS })).toBe(true)
    expect(shouldShowUpdateModal({ currentCode: 11, release: { ...rel, versionCode: 13, version: '2.0.8' }, snooze, manual: false, now: now + 1000 })).toBe(true)
    expect(shouldShowUpdateModal({ currentCode: 11, release: { ...rel, forceUpdate: true }, snooze, manual: false, now: now + 1000 })).toBe(true)
  })
})

describe('iOS 首次打开免费签名须知公告', () => {
  it('仅在 iOS 且未读时弹出，安卓与网页端不弹出', () => {
    expect(shouldShowIosSigningNotice('ios', false)).toBe(true)
    expect(shouldShowIosSigningNotice('ios', true)).toBe(false)
    expect(shouldShowIosSigningNotice('android', false)).toBe(false)
    expect(shouldShowIosSigningNotice('web', false)).toBe(false)
  })
})

describe('合并课表双人配色', () => {
  it('合并模式下两人各自使用专属配色并支持自定义，单人模式仍显示各课程颜色', () => {
    // 默认回退主题双色
    expect(resolveWeekBlockColor({ mode: 'both', side: 'me', courseColor: '#111111' })).toBe('var(--c1)')
    expect(resolveWeekBlockColor({ mode: 'both', side: 'ta', courseColor: '#222222' })).toBe('var(--partner)')
    // 自定义合并双色后立即生效于合并视图
    expect(resolveWeekBlockColor({
      mode: 'both', side: 'me', courseColor: '#111111', mergedMeColor: '#ff7a7a', mergedTaColor: '#5fd3c4',
    })).toBe('#ff7a7a')
    expect(resolveWeekBlockColor({
      mode: 'both', side: 'ta', courseColor: '#222222', mergedMeColor: '#ff7a7a', mergedTaColor: '#5fd3c4',
    })).toBe('#5fd3c4')
    // 各自课表仍展示每门课程自身颜色
    expect(resolveWeekBlockColor({
      mode: 'me', side: 'me', courseColor: '#111111', mergedMeColor: '#ff7a7a',
    })).toBe('#111111')
    expect(resolveWeekBlockColor({
      mode: 'ta', side: 'ta', courseColor: '#222222', mergedTaColor: '#5fd3c4',
    })).toBe('#222222')
  })
})

describe('底部课表动态日历图标', () => {
  it('按当天日期格式化英文月份缩写和日', () => {
    expect(formatTabCalendarDate(new Date(2026, 11, 3))).toEqual({ monthLabel: 'Dec', dayLabel: '3' })
    expect(formatTabCalendarDate(new Date(2026, 0, 15))).toEqual({ monthLabel: 'Jan', dayLabel: '15' })
  })
})

describe('透明自适应课程配色', () => {
  it('深色高浓度背景自动切换为白字毛玻璃，浅色或无背景自动切换为深色墨水字', () => {
    expect(isTransparentCourseColor(TRANSPARENT_COURSE_COLOR)).toBe(true)
    const onDark = resolveAdaptiveTransparentStyle({ hasBg: true, luminance: 0.12, bgOpacity: 0.85 })
    expect(onDark.color).toBe('#ffffff')
    const onLight = resolveAdaptiveTransparentStyle({ hasBg: true, luminance: 0.88, bgOpacity: 0.7 })
    expect(onLight.color).toBe('#2e1f1b')
    const noBg = resolveAdaptiveTransparentStyle({ hasBg: false })
    expect(noBg.color).toBe('#2e1f1b')
    const mergedTa = resolveAdaptiveTransparentStyle({ hasBg: false, merged: true, side: 'ta' })
    expect(mergedTa.borderLeft).toContain('var(--partner)')
  })
})

describe('AI 拍照/截图识课表结果标准化', () => {
  it('正确解析单双周/分段周、清洗教室前缀、合并重复记录并提取有效作息', () => {
    const res = normalizeOcrResult({
      term: '2026-2027学年第一学期',
      courses: [
        {
          name: '高等数学A',
          teacher: '教师：李教授',
          room: '@明德楼A201',
          weekday: 1,
          start: 2,
          end: 1,
          weeksText: '1-15单周',
          weeks: [],
        },
        {
          name: '高等数学A',
          teacher: '李教授',
          room: '明德楼A201',
          weekday: 1,
          start: 1,
          end: 2,
          weeksText: '2-16双周',
          weeks: [],
        },
        {
          name: '大学物理实验',
          teacher: '未知',
          room: '无',
          weekday: 4,
          start: 5,
          end: 6,
          weeksText: '',
          weeks: [3, 5, 7, 9],
        },
      ],
      periods: [
        { section: 1, start: '8:00', end: '08:45' },
        { section: 2, start: '08:55', end: '09:40' },
        { section: 3, start: '10:00', end: '10:45' },
        { section: 4, start: '10:55', end: '11:40' },
      ],
    })
    expect(res.term).toBe('2026-2027学年第一学期')
    expect(res.courses).toHaveLength(2)
    expect(res.courses[0]).toMatchObject({
      name: '高等数学A',
      teacher: '李教授',
      room: '明德楼A201',
      weekday: 1,
      start: 1,
      end: 2,
      weeks: Array.from({ length: 16 }, (_, i) => i + 1),
    })
    expect(res.courses[1]).toMatchObject({
      name: '大学物理实验',
      teacher: '',
      room: '',
      weekday: 4,
      start: 5,
      end: 6,
      weeks: [3, 5, 7, 9],
    })
    expect(res.periods).toEqual([
      { start: '08:00', end: '08:45' },
      { start: '08:55', end: '09:40' },
      { start: '10:00', end: '10:45' },
      { start: '10:55', end: '11:40' },
    ])
  })
})
