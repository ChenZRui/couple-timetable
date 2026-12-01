import type { Course } from './types'
import { colorFor, uid } from './schedule'

const all = Array.from({ length: 16 }, (_, i) => i + 1)
const odd = all.filter((w) => w % 2)

function c(name: string, teacher: string, room: string, weekday: number, start: number, end: number, weeks = all): Course {
  return { id: uid(), name, teacher, room, weekday, start, end, weeks, color: colorFor(name) }
}

export function demoCourses(): Course[] {
  return [
    c('高等数学', '王老师', '明德楼 A201', 1, 1, 2),
    c('大学英语', '李老师', '文德楼 B305', 1, 6, 7),
    c('大气科学概论', '陈老师', '气象楼 301', 2, 3, 4),
    c('程序设计基础', '赵老师', '尚贤楼 412', 3, 1, 3),
    c('高等数学', '王老师', '明德楼 A201', 3, 6, 7),
    c('大学物理', '孙老师', '明德楼 C108', 4, 3, 4),
    c('体育', '周老师', '东苑体育馆', 5, 1, 2, odd),
    c('形势与政策', '吴老师', '图书馆报告厅', 5, 9, 10, [3, 5, 7, 9]),
  ]
}

export function demoPartnerCourses(): Course[] {
  return [
    c('线性代数', '刘老师', '明德楼 A105', 1, 3, 4),
    c('会计学原理', '何老师', '文德楼 A210', 2, 1, 2),
    c('微观经济学', '郑老师', '文德楼 B101', 2, 6, 8),
    c('大学英语', '钱老师', '文德楼 B301', 3, 3, 4),
    c('统计学', '冯老师', '尚贤楼 205', 4, 6, 7),
    c('体育', '褚老师', '中苑操场', 5, 3, 4, odd),
    c('管理学', '卫老师', '文德楼 A301', 5, 6, 7),
  ]
}
