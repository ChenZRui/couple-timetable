/**
 * 多高校注册表：内置主流高校 + 支持从 Supabase `schools` 表动态拉取云端更新
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AdapterKind, SchoolConfig } from './adapters'
import type { Period } from './types'
import { NUIST_DEFAULT_PERIODS } from './schedule'

const SCHOOLS_CACHE_KEY = 'ct.schools.v1'
const SELECTED_SCHOOL_KEY = 'ct.school.selected'

/** 通用 12 节高校默认作息（8:00 上课，供未单独配置作息的高校参考） */
export const STANDARD_12_PERIODS: Period[] = [
  { start: '08:00', end: '08:45' },
  { start: '08:55', end: '09:40' },
  { start: '10:00', end: '10:45' },
  { start: '10:55', end: '11:40' },
  { start: '14:00', end: '14:45' },
  { start: '14:55', end: '15:40' },
  { start: '16:00', end: '16:45' },
  { start: '16:55', end: '17:40' },
  { start: '18:30', end: '19:15' },
  { start: '19:25', end: '20:10' },
  { start: '20:20', end: '21:05' },
  { start: '21:15', end: '22:00' },
]

export const ADAPTER_LABELS: Record<AdapterKind, string> = {
  emap: '金智 EMAP',
  zf: '正方教务',
  qz: '强智教务',
  generic: '通用网页',
}

export const BUILTIN_SCHOOLS: SchoolConfig[] = [
  {
    id: 'nuist',
    name: '南京信息工程大学',
    shortName: '南信大',
    province: '江苏',
    adapter: 'emap',
    url: 'https://jwxt.nuist.edu.cn/jwapp/sys/emaphome/portal/index.do',
    host: 'jwxt.nuist.edu.cn',
    periods: NUIST_DEFAULT_PERIODS,
    hint: '需连接校园网或校内 Wi-Fi 后登录',
  },
  {
    id: 'nju',
    name: '南京大学',
    shortName: '南大',
    province: '江苏',
    adapter: 'emap',
    url: 'https://ehallapp.nju.edu.cn/jwapp/sys/wdkb/*default/index.do',
    host: 'nju.edu.cn',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'seu',
    name: '东南大学',
    shortName: '东大',
    province: '江苏',
    adapter: 'emap',
    url: 'https://ehall.seu.edu.cn/jwapp/sys/wdkb/*default/index.do',
    host: 'seu.edu.cn',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'nuaa',
    name: '南京航空航天大学',
    shortName: '南航',
    province: '江苏',
    adapter: 'emap',
    url: 'https://ehall.nuaa.edu.cn/jwapp/sys/wdkb/*default/index.do',
    host: 'nuaa.edu.cn',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'hhu',
    name: '河海大学',
    shortName: '河海',
    province: '江苏',
    adapter: 'emap',
    url: 'https://ehall.hhu.edu.cn/jwapp/sys/wdkb/*default/index.do',
    host: 'hhu.edu.cn',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'njnu',
    name: '南京师范大学',
    shortName: '南师大',
    province: '江苏',
    adapter: 'emap',
    url: 'https://ehallapp.njnu.edu.cn/jwapp/sys/wdkb/*default/index.do',
    host: 'njnu.edu.cn',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'suda',
    name: '苏州大学',
    shortName: '苏大',
    province: '江苏',
    adapter: 'zf',
    url: 'https://jw.suda.edu.cn/jwglxt/',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'njust',
    name: '南京理工大学',
    shortName: '南理工',
    province: '江苏',
    adapter: 'qz',
    url: 'https://202.119.81.112:9080/jsxsd/',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'zju',
    name: '浙江大学',
    shortName: '浙大',
    province: '浙江',
    adapter: 'zf',
    url: 'https://zdbk.zju.edu.cn/jwglxt/',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'hust',
    name: '华中科技大学',
    shortName: '华科',
    province: '湖北',
    adapter: 'emap',
    url: 'https://hub.hust.edu.cn/',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'whu',
    name: '武汉大学',
    shortName: '武大',
    province: '湖北',
    adapter: 'zf',
    url: 'https://jwgl.whu.edu.cn/',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'csu',
    name: '中南大学',
    shortName: '中南',
    province: '湖南',
    adapter: 'qz',
    url: 'https://csujwc.its.csu.edu.cn/jsxsd/',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'uestc',
    name: '电子科技大学',
    shortName: '成电',
    province: '四川',
    adapter: 'emap',
    url: 'https://eams.uestc.edu.cn/',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'xidian',
    name: '西安电子科技大学',
    shortName: '西电',
    province: '陕西',
    adapter: 'emap',
    url: 'https://ehall.xidian.edu.cn/jwapp/sys/wdkb/*default/index.do',
    host: 'xidian.edu.cn',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'bupt',
    name: '北京邮电大学',
    shortName: '北邮',
    province: '北京',
    adapter: 'qz',
    url: 'https://jwgl.bupt.edu.cn/jsxsd/',
    periods: STANDARD_12_PERIODS,
  },
  {
    id: 'sdu',
    name: '山东大学',
    shortName: '山大',
    province: '山东',
    adapter: 'qz',
    url: 'https://bkjws.sdu.edu.cn/',
    periods: STANDARD_12_PERIODS,
  },
]

function mergeSchoolLists(base: SchoolConfig[], extra: SchoolConfig[]): SchoolConfig[] {
  const map = new Map<string, SchoolConfig>()
  for (const s of base) map.set(s.id, s)
  for (const s of extra) map.set(s.id, { ...map.get(s.id), ...s })
  return [...map.values()]
}

export function loadCachedSchools(): SchoolConfig[] {
  try {
    const raw = localStorage.getItem(SCHOOLS_CACHE_KEY)
    if (!raw) return BUILTIN_SCHOOLS
    const extra = JSON.parse(raw) as SchoolConfig[]
    if (!Array.isArray(extra)) return BUILTIN_SCHOOLS
    return mergeSchoolLists(BUILTIN_SCHOOLS, extra)
  } catch {
    return BUILTIN_SCHOOLS
  }
}

/**
 * 从 Supabase `schools` 表拉取最新高校规则（如果尚未建表或离线，静默回退到内置列表）
 */
export async function syncCloudSchools(sb: SupabaseClient | null): Promise<SchoolConfig[]> {
  const local = loadCachedSchools()
  if (!sb) return local
  try {
    const { data, error } = await sb.from('schools').select('*').eq('enabled', true)
    if (error || !Array.isArray(data) || !data.length) return local
    const remote: SchoolConfig[] = data
      .filter((r: Record<string, unknown>) => r.id && r.name && r.url)
      .map((r: Record<string, unknown>) => ({
        id: String(r.id),
        name: String(r.name),
        shortName: r.short_name ? String(r.short_name) : undefined,
        province: r.province ? String(r.province) : undefined,
        adapter: (['emap', 'zf', 'qz', 'generic'].includes(String(r.adapter)) ? String(r.adapter) : 'generic') as AdapterKind,
        url: String(r.url),
        host: r.host ? String(r.host) : undefined,
        periods: Array.isArray(r.periods) ? (r.periods as Period[]) : undefined,
        customScript: r.custom_script ? String(r.custom_script) : undefined,
        hint: r.hint ? String(r.hint) : undefined,
      }))
    localStorage.setItem(SCHOOLS_CACHE_KEY, JSON.stringify(remote))
    return mergeSchoolLists(BUILTIN_SCHOOLS, remote)
  } catch {
    return local
  }
}

export function getSelectedSchoolId(): string {
  return localStorage.getItem(SELECTED_SCHOOL_KEY) || 'nuist'
}

export function setSelectedSchoolId(id: string) {
  localStorage.setItem(SELECTED_SCHOOL_KEY, id)
}

export function searchSchools(list: SchoolConfig[], query: string): SchoolConfig[] {
  const q = query.trim().toLowerCase()
  if (!q) return list
  return list.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      (s.shortName && s.shortName.toLowerCase().includes(q)) ||
      (s.province && s.province.toLowerCase().includes(q)) ||
      s.id.toLowerCase().includes(q),
  )
}
