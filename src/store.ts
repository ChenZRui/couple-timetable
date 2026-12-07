import { reactive, computed, ref } from 'vue'
import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js'
import type { Course, Couple, Milestone, Period, Profile, ScheduleSettings } from './lib/types'
import type { SchoolConfig } from './lib/adapters'
import { loadCachedSchools, syncCloudSchools } from './lib/schools'
import { APP_VERSION, APP_VERSION_CODE } from './lib/version'
import { type ReleaseUpdate, readUpdateSnooze, shouldShowUpdateModal, writeUpdateSnooze } from './lib/updater'
import { Capacitor } from '@capacitor/core'
import { FEEDBACK_EMAIL, formatFeedbackMail, type FeedbackCategory } from './lib/feedback'
import { normalizeOcrResult, type NormalizedOcrTimetable } from './lib/ocr'
import { mergeCourses } from './lib/nuist'
import { NUIST_DEFAULT_PERIODS, colorFor, termStartFromCurrentWeek, uid } from './lib/schedule'
import { demoCourses, demoPartnerCourses } from './lib/demo'

const CACHE_KEY = 'ct.cache.v1'
const CONFIG_KEY = 'ct.supabase'
const TIMETABLE_BG_KEY = 'ct.week.bg.v1'

export type { ReleaseUpdate }

interface CloudConfig {
  url: string
  key: string
}

export interface AppState {
  ready: boolean
  mode: 'cloud' | 'local'
  syncing: boolean
  error: string
  auth: {
    email: string | null
    username: string | null
    isAnonymous: boolean
  }
  me: Profile
  partner: Profile | null
  couple: Couple | null
  myCourses: Course[]
  partnerCourses: Course[]
  schools: SchoolConfig[]
  latestRelease: ReleaseUpdate | null
  updateInfo: ReleaseUpdate | null
  /** 本地专用偏好 */
  prefs: {
    notifyEnd: boolean
    notifyStart: boolean
    startAhead: number
    demo: boolean
    anniversary: string | null
    milestones: Milestone[]
    pinnedMilestoneId: string
    mergedMeColor: string
    mergedTaColor: string
    timetableBgOpacity: number
  }
}

export function defaultMilestones(togetherDate = ''): Milestone[] {
  return [
    { id: 'together', title: '在一起的日子', date: togetherDate, builtin: true },
    { id: 'first_met', title: '第一次认识的日子', date: '', builtin: true },
  ]
}

export function normalizeMilestones(list: Milestone[] | null | undefined, fallbackTogether?: string | null): Milestone[] {
  const src = Array.isArray(list) ? list : []
  const byId = new Map(src.map((m) => [m.id, m]))
  const togetherDate = byId.get('together')?.date || fallbackTogether || ''
  const firstMetDate = byId.get('first_met')?.date || ''
  const builtins: Milestone[] = [
    { id: 'together', title: '在一起的日子', date: togetherDate, builtin: true },
    { id: 'first_met', title: '第一次认识的日子', date: firstMetDate, builtin: true },
  ]
  const customs = src
    .filter((m) => m.id !== 'together' && m.id !== 'first_met' && m.title?.trim())
    .map((m) => ({ id: m.id || uid(), title: m.title.trim(), date: m.date || '' }))
  return [...builtins, ...customs]
}

function defaultProfile(): Profile {
  return {
    id: 'local',
    nickname: '我',
    avatar: '🐰',
    theme: 'pink',
    coupleId: null,
    termStart: termStartFromCurrentWeek(13),
    periods: NUIST_DEFAULT_PERIODS,
  }
}

export const state = reactive<AppState>({
  ready: false,
  mode: 'local',
  syncing: false,
  error: '',
  auth: { email: null, username: null, isAnonymous: true },
  me: defaultProfile(),
  partner: null,
  couple: null,
  myCourses: [],
  partnerCourses: [],
  schools: loadCachedSchools(),
  latestRelease: null,
  updateInfo: null,
  prefs: {
    notifyEnd: true,
    notifyStart: true,
    startAhead: 10,
    demo: true,
    anniversary: null,
    milestones: defaultMilestones(),
    pinnedMilestoneId: 'together',
    mergedMeColor: '',
    mergedTaColor: '',
    timetableBgOpacity: 0.34,
  },
})

let sb: SupabaseClient | null = null
let channel: RealtimeChannel | null = null
let reloadTimer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

export function onDataChanged(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emit() {
  saveCache()
  listeners.forEach((f) => f())
}

// ---------- 计算属性 ----------
export const mySettings = computed<ScheduleSettings>(() => ({
  termStart: state.me.termStart || termStartFromCurrentWeek(1),
  periods: state.me.periods?.length ? state.me.periods : NUIST_DEFAULT_PERIODS,
}))

export const partnerSettings = computed<ScheduleSettings>(() => ({
  termStart: state.partner?.termStart || mySettings.value.termStart,
  periods: state.partner?.periods?.length ? state.partner.periods : mySettings.value.periods,
}))

export const isDemoPartner = computed(() => state.mode === 'local' && state.prefs.demo && !state.partner?.coupleId)

/** 展示用的另一半（未配对时在演示模式下给一个示例） */
export const partnerView = computed<{ profile: Profile; courses: Course[] } | null>(() => {
  if (state.partner) return { profile: state.partner, courses: state.partnerCourses }
  if (isDemoPartner.value) {
    return {
      profile: { ...defaultProfile(), id: 'demo', nickname: 'TA（示例）', avatar: '🐻' },
      courses: demoPartnerCourses(),
    }
  }
  return null
})

// ---------- 缓存 ----------
function saveCache() {
  const { me, partner, couple, myCourses, partnerCourses, prefs } = state
  localStorage.setItem(CACHE_KEY, JSON.stringify({ me, partner, couple, myCourses, partnerCourses, prefs }))
}

function loadCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY)
    if (!raw) return false
    const c = JSON.parse(raw)
    Object.assign(state, {
      me: { ...defaultProfile(), ...c.me },
      partner: c.partner ?? null,
      couple: c.couple ?? null,
      myCourses: c.myCourses ?? [],
      partnerCourses: c.partnerCourses ?? [],
      prefs: { ...state.prefs, ...c.prefs },
    })
    return true
  } catch {
    return false
  }
}

export function getCloudConfig(): CloudConfig | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url && key) return { url, key }
  try {
    const c = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null')
    if (c?.url && c?.key) return c
  } catch {
    /* ignore */
  }
  return null
}

export function setCloudConfig(cfg: CloudConfig | null) {
  if (cfg) localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg))
  else localStorage.removeItem(CONFIG_KEY)
}

// ---------- 行映射 ----------
type Row = Record<string, any>

function rowToProfile(r: Row): Profile {
  return {
    id: r.id,
    nickname: r.nickname || '',
    avatar: r.avatar || '',
    theme: r.theme || 'pink',
    coupleId: r.couple_id ?? null,
    termStart: r.term_start ?? null,
    periods: r.periods ?? null,
  }
}

function rowToCourse(r: Row): Course {
  return {
    id: r.id,
    name: r.name,
    teacher: r.teacher || '',
    room: r.room || '',
    weekday: r.weekday,
    start: r.start_section,
    end: r.end_section,
    weeks: r.weeks || [],
    color: r.color || colorFor(r.name),
  }
}

function courseToRow(c: Course, owner: string): Row {
  return {
    id: c.id,
    owner_id: owner,
    name: c.name,
    teacher: c.teacher,
    room: c.room,
    weekday: c.weekday,
    start_section: c.start,
    end_section: c.end,
    weeks: c.weeks,
    color: c.color ?? null,
  }
}

function fail(e: unknown): never {
  let msg = (e as { message?: string })?.message || String(e)
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    msg = '无法连接云端服务器，请检查网络或切换手机热点重试'
  } else if (/invalid login credentials/i.test(msg)) {
    msg = '用户名或密码错误'
  } else if (/user already registered/i.test(msg)) {
    msg = '该用户名已被注册，请直接登录或换一个用户名'
  }
  state.error = msg
  throw new Error(msg)
}

// ---------- 初始化 ----------
export async function init() {
  loadCache()
  const cfg = getCloudConfig()
  if (!cfg) {
    state.mode = 'local'
    if (!state.myCourses.length && state.prefs.demo) state.myCourses = demoCourses()
    state.ready = true
    emit()
    return
  }
  state.mode = 'cloud'
  state.ready = true
  try {
    sb = createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } })
    checkLatestRelease(false).catch(() => {})
    const { data } = await sb.auth.getSession()
    let userId = data.session?.user.id
    if (!userId) {
      const r = await sb.auth.signInAnonymously()
      if (r.error) fail(r.error)
      userId = r.data.user!.id
    }
    // 确保 profile 存在（首次登录时把本地设置带上去）
    const { data: existing } = await sb.from('profiles').select('id').eq('id', userId).maybeSingle()
    if (!existing) {
      const local = state.me
      const ins = await sb.from('profiles').insert({
        id: userId,
        nickname: local.nickname === '我' ? '' : local.nickname,
        avatar: local.avatar,
        theme: local.theme,
        term_start: local.termStart,
        periods: local.periods,
      })
      if (ins.error) fail(ins.error)
      // 本地已有的课（非演示）上传
      if (state.myCourses.length && !state.prefs.demo) {
        await sb.from('courses').insert(state.myCourses.map((c) => courseToRow({ ...c, id: uid() }, userId!)))
      }
    }
    await reload()
    subscribe()
    syncCloudSchools(sb).then((list) => {
      state.schools = list
    }).catch(() => {})
  } catch (e) {
    state.error = '云端连接失败：' + ((e as Error).message || e) + '（已使用本地缓存）'
  }
}

export async function reload() {
  if (!sb) return
  state.syncing = true
  try {
    const { data: u } = await sb.auth.getUser()
    const me = u.user?.id
    if (!me) return
    const meta = (u.user?.user_metadata || {}) as Record<string, string>
    const rawEmail = u.user?.email ?? null
    const isSynth = !!rawEmail && (rawEmail.endsWith('@u.coupletimetable.app') || rawEmail.endsWith('@coupletimetable.com'))
    state.auth = {
      email: isSynth ? null : rawEmail,
      username: meta.username || (isSynth ? rawEmail!.split('@')[0] : null),
      isAnonymous: u.user?.is_anonymous ?? (!rawEmail && !meta.username),
    }
    const p = await sb.from('profiles').select('*').eq('id', me).maybeSingle()
    if (p.error) fail(p.error)
    if (!p.data) {
      const ins = await sb.from('profiles').insert({
        id: me,
        nickname: '',
        avatar: '🐰',
        theme: 'pink',
        term_start: termStartFromCurrentWeek(13),
        periods: NUIST_DEFAULT_PERIODS,
      }).select('*').single()
      if (ins.error) fail(ins.error)
      state.me = rowToProfile(ins.data)
    } else {
      state.me = rowToProfile(p.data)
    }
    const mc = await sb.from('courses').select('*').eq('owner_id', me)
    if (mc.error) fail(mc.error)
    state.myCourses = mc.data.map(rowToCourse)

    if (state.me.coupleId) {
      const [c, pp] = await Promise.all([
        sb.from('couples').select('*').eq('id', state.me.coupleId).maybeSingle(),
        sb.from('profiles').select('*').eq('couple_id', state.me.coupleId).neq('id', me).maybeSingle(),
      ])
      state.couple = c.data
        ? {
            id: c.data.id,
            code: c.data.code,
            anniversary: c.data.anniversary,
            milestones: Array.isArray(c.data.milestones) ? c.data.milestones : null,
          }
        : null
      state.partner = pp.data ? rowToProfile(pp.data) : null
      if (state.partner) {
        const pc = await sb.from('courses').select('*').eq('owner_id', state.partner.id)
        state.partnerCourses = (pc.data || []).map(rowToCourse)
      } else state.partnerCourses = []
    } else {
      state.couple = null
      state.partner = null
      state.partnerCourses = []
    }
    state.error = ''
    emit()
  } finally {
    state.syncing = false
  }
}

function scheduleReload() {
  clearTimeout(reloadTimer)
  reloadTimer = setTimeout(() => reload().catch(() => {}), 400)
}

function subscribe() {
  if (!sb) return
  channel?.unsubscribe()
  channel = sb
    .channel('ct-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'courses' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, scheduleReload)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'couples' }, scheduleReload)
    .subscribe()
}

// ---------- 修改操作 ----------
export async function updateProfile(patch: Partial<Pick<Profile, 'nickname' | 'avatar' | 'theme' | 'termStart' | 'periods'>>) {
  Object.assign(state.me, patch)
  emit()
  if (!sb) return
  const row: Row = { updated_at: new Date().toISOString() }
  if ('nickname' in patch) row.nickname = patch.nickname
  if ('avatar' in patch) row.avatar = patch.avatar
  if ('theme' in patch) row.theme = patch.theme
  if ('termStart' in patch) row.term_start = patch.termStart
  if ('periods' in patch) row.periods = patch.periods
  const r = await sb.from('profiles').update(row).eq('id', state.me.id)
  if (r.error) fail(r.error)
}

export async function replaceMyCourses(list: Course[]) {
  state.prefs.demo = false
  state.myCourses = list.map((c) => ({ ...c, id: uid(), color: c.color || colorFor(c.name) }))
  emit()
  if (!sb) return
  const del = await sb.from('courses').delete().eq('owner_id', state.me.id)
  if (del.error) fail(del.error)
  if (state.myCourses.length) {
    const ins = await sb.from('courses').insert(state.myCourses.map((c) => courseToRow(c, state.me.id)))
    if (ins.error) fail(ins.error)
  }
}

export async function saveCourse(c: Course, syncSameNameColor = false) {
  state.prefs.demo = false
  const i = state.myCourses.findIndex((x) => x.id === c.id)
  if (i >= 0) state.myCourses.splice(i, 1, c)
  else state.myCourses.push(c)
  const affected: Course[] = [c]
  if (syncSameNameColor && c.color) {
    for (const item of state.myCourses) {
      if (item.id !== c.id && item.name === c.name && item.color !== c.color) {
        item.color = c.color
        affected.push(item)
      }
    }
  }
  emit()
  if (!sb) return
  const r = await sb.from('courses').upsert(affected.map((item) => courseToRow(item, state.me.id)))
  if (r.error) fail(r.error)
}

export async function recolorCourse(id: string, color: string, syncSameName = true) {
  const target = state.myCourses.find((x) => x.id === id)
  if (!target) return
  const affected: Course[] = []
  for (const item of state.myCourses) {
    if (item.id === id || (syncSameName && item.name === target.name)) {
      item.color = color
      affected.push(item)
    }
  }
  emit()
  if (!sb || !affected.length) return
  const r = await sb.from('courses').upsert(affected.map((item) => courseToRow(item, state.me.id)))
  if (r.error) fail(r.error)
}

export async function deleteCourse(id: string) {
  state.myCourses = state.myCourses.filter((c) => c.id !== id)
  emit()
  if (!sb) return
  const r = await sb.from('courses').delete().eq('id', id)
  if (r.error) fail(r.error)
}

function needCloud(): SupabaseClient {
  if (!sb) throw new Error('需要先在「我的 → 云同步」里填写 Supabase 配置')
  return sb
}

export async function createCouple(): Promise<string> {
  const r = await needCloud().rpc('create_couple')
  if (r.error) fail(r.error)
  await reload()
  return r.data as string
}

export async function joinCouple(code: string) {
  const r = await needCloud().rpc('join_couple', { p_code: code })
  if (r.error) fail(r.error)
  await reload()
}

export async function leaveCouple() {
  const r = await needCloud().rpc('leave_couple')
  if (r.error) fail(r.error)
  await reload()
}

export function accountToAuthEmail(account: string): { authEmail: string; username: string | null } {
  const clean = account.trim()
  if (clean.includes('@')) return { authEmail: clean.toLowerCase(), username: null }
  const lower = clean.toLowerCase()
  const safe = /^[a-z0-9._-]{3,32}$/.test(lower)
    ? lower
    : 'u_' + Array.from(new TextEncoder().encode(clean)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 48)
  return { authEmail: `${safe}@coupletimetable.com`, username: clean }
}

/** 用户名或邮箱注册（自动兼容无会话/匿名原地升级，并保留本机课表与设置） */
export async function registerAccount(
  account: string,
  password: string,
  keepGuestData: boolean,
): Promise<{ needConfirm: boolean }> {
  const client = needCloud()
  const { authEmail, username } = accountToAuthEmail(account)
  const data = username ? { username } : {}

  // 备份当前本机资料和课表，防止切新号时丢失
  const snapshotProfile = { ...state.me }
  const snapshotCourses = state.myCourses.map((c) => ({ ...c }))

  const { data: sessData } = await client.auth.getSession()
  if (keepGuestData && sessData.session && state.auth.isAnonymous) {
    // Supabase GoTrue 升级匿名用户时，拆成两步避免 Email address "" is invalid
    const step1 = await client.auth.updateUser({ email: authEmail, data })
    if (!step1.error) {
      const step2 = await client.auth.updateUser({ password })
      if (!step2.error) {
        const u = step2.data.user
        const needConfirm = !u?.email || (!!u.new_email && u.email !== authEmail)
        if (!needConfirm) {
          if (username && !state.me.nickname) await updateProfile({ nickname: username }).catch(() => {})
          await reload()
          subscribe()
        }
        return { needConfirm }
      }
    }
    // 若原地升级不被当前 Auth 配置允许，则自动回退到 signUp 并迁移本机资料与课表
  }

  const r = await client.auth.signUp({ email: authEmail, password, options: { data } })
  if (r.error) fail(r.error)
  const needConfirm = !r.data.session
  if (!needConfirm && r.data.user) {
    const newId = r.data.user.id
    if (keepGuestData) {
      await client.from('profiles').upsert({
        id: newId,
        nickname: snapshotProfile.nickname && snapshotProfile.nickname !== '我' ? snapshotProfile.nickname : (username || ''),
        avatar: snapshotProfile.avatar || '🐰',
        theme: snapshotProfile.theme || 'pink',
        term_start: snapshotProfile.termStart,
        periods: snapshotProfile.periods,
      })
      if (snapshotCourses.length && !state.prefs.demo) {
        const { data: existingCourses } = await client.from('courses').select('id').eq('owner_id', newId).limit(1)
        if (!existingCourses?.length) {
          await client.from('courses').insert(snapshotCourses.map((c) => courseToRow({ ...c, id: uid() }, newId)))
        }
      }
    }
    await reload()
    subscribe()
  }
  return { needConfirm }
}

export async function loginAccount(account: string, password: string): Promise<void> {
  const client = needCloud()
  const { authEmail } = accountToAuthEmail(account)
  const r = await client.auth.signInWithPassword({ email: authEmail, password })
  if (r.error) fail(r.error)
  await reload()
  subscribe()
}

export async function signOutAccount(): Promise<void> {
  const client = needCloud()
  channel?.unsubscribe()
  await client.auth.signOut()
  localStorage.removeItem(CACHE_KEY)
  state.me = defaultProfile()
  state.partner = null
  state.couple = null
  state.myCourses = []
  state.partnerCourses = []
  state.auth = { email: null, username: null, isAnonymous: true }
  const anon = await client.auth.signInAnonymously()
  if (!anon.error && anon.data.user) {
    await reload()
    subscribe()
  }
}

export async function deleteMyAccount(): Promise<void> {
  const client = needCloud()
  if (state.couple) {
    try { await client.rpc('leave_couple') } catch { /* ignore */ }
  }
  const rpc = await client.rpc('delete_my_account')
  if (rpc.error) {
    await client.from('courses').delete().eq('owner_id', state.me.id)
  }
  await signOutAccount()
}

let lastReleaseCheckAt = 0

/**
 * 检查已确认发布（status = 'published'）的新版本；
 * draft 草稿版本不会被普通用户查到。
 */
export async function checkLatestRelease(manual = false): Promise<{ hasUpdate: boolean; info?: ReleaseUpdate }> {
  if (!sb) return { hasUpdate: false }
  const now = Date.now()
  if (!manual && now - lastReleaseCheckAt < 20_000) {
    return state.latestRelease ? { hasUpdate: true, info: state.latestRelease } : { hasUpdate: false }
  }
  lastReleaseCheckAt = now
  try {
    const { data, error } = await sb
      .from('app_releases')
      .select('version_code, version, download_url, notes, force_update')
      .eq('status', 'published')
      .order('version_code', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error || !data) return { hasUpdate: false }
    const code = Number(data.version_code) || 0
    if (code <= APP_VERSION_CODE) {
      state.latestRelease = null
      return { hasUpdate: false }
    }
    const downloadUrl = String(data.download_url || '')
    // iOS 无法直接安装 .apk，跳过安卓安装包弹窗
    if (Capacitor.getPlatform() === 'ios' && /\.apk(\?|$)/i.test(downloadUrl)) {
      return { hasUpdate: false }
    }
    const info: ReleaseUpdate = {
      versionCode: code,
      version: String(data.version || ''),
      downloadUrl,
      notes: String(data.notes || ''),
      forceUpdate: Boolean(data.force_update),
    }
    state.latestRelease = info
    if (shouldShowUpdateModal({ currentCode: APP_VERSION_CODE, release: info, snooze: readUpdateSnooze(), manual, now })) {
      state.updateInfo = info
    }
    return { hasUpdate: true, info }
  } catch {
    return { hasUpdate: false }
  }
}

export function dismissUpdate() {
  if (state.updateInfo && !state.updateInfo.forceUpdate) {
    writeUpdateSnooze(state.updateInfo.versionCode)
    state.updateInfo = null
  }
}

export function openUpdateModal() {
  if (state.latestRelease) {
    state.updateInfo = state.latestRelease
  }
}

export async function setAnniversary(date: string | null) {
  const list = milestones.value.map((m) => (m.id === 'together' ? { ...m, date: date || '' } : { ...m }))
  await saveMilestones(list)
}

export const milestones = computed<Milestone[]>(() => {
  const cloud = state.couple?.milestones
  const anniv = state.couple?.anniversary ?? state.prefs.anniversary
  return normalizeMilestones(cloud?.length ? cloud : state.prefs.milestones, anniv)
})

export const pinnedMilestone = computed<Milestone | null>(() => {
  const dated = milestones.value.filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.date))
  if (!dated.length) return null
  return dated.find((m) => m.id === state.prefs.pinnedMilestoneId) ?? dated[0]
})

export async function saveMilestones(list: Milestone[]) {
  const norm = normalizeMilestones(list)
  const togetherDate = norm.find((m) => m.id === 'together')?.date || null
  state.prefs.milestones = norm
  state.prefs.anniversary = togetherDate
  if (state.couple) {
    state.couple.anniversary = togetherDate
    state.couple.milestones = norm
  }
  emit()
  if (!sb || !state.couple) return
  const r = await sb.from('couples').update({ anniversary: togetherDate, milestones: norm }).eq('id', state.couple.id)
  if (r.error) {
    // 兼容尚未新增 milestones 列的旧库：至少把在一起的日子同步上去
    const fb = await sb.from('couples').update({ anniversary: togetherDate }).eq('id', state.couple.id)
    if (fb.error) fail(fb.error)
  }
}

export function setPinnedMilestone(id: string) {
  state.prefs.pinnedMilestoneId = id
  emit()
}

export function cyclePinnedMilestone() {
  const dated = milestones.value.filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.date))
  if (dated.length <= 1) return
  const idx = dated.findIndex((m) => m.id === pinnedMilestone.value?.id)
  const next = dated[(idx + 1) % dated.length]
  state.prefs.pinnedMilestoneId = next.id
  emit()
}

export const anniversary = computed<string | null>(() => milestones.value.find((m) => m.id === 'together')?.date || null)

export function savePrefs() {
  emit()
}

export function setMergedSideColor(side: 'me' | 'ta', color: string) {
  const clean = color.trim()
  if (side === 'me') state.prefs.mergedMeColor = clean
  else state.prefs.mergedTaColor = clean
  emit()
}

function readTimetableBg(): string {
  try {
    return localStorage.getItem(TIMETABLE_BG_KEY) || ''
  } catch {
    return ''
  }
}

export const timetableBg = ref<string>(readTimetableBg())

export function setTimetableBg(dataUrl: string) {
  const clean = dataUrl.trim()
  timetableBg.value = clean
  try {
    if (clean) localStorage.setItem(TIMETABLE_BG_KEY, clean)
    else localStorage.removeItem(TIMETABLE_BG_KEY)
  } catch {
    throw new Error('图片体积过大，请换一张小一点的图片')
  }
}

export function setTimetableBgOpacity(val: number) {
  const clamped = Math.min(1, Math.max(0.12, Number(val) || 0.34))
  state.prefs.timetableBgOpacity = Number(clamped.toFixed(2))
  emit()
}

export function periodsOrDefault(p: Period[] | null | undefined) {
  return p?.length ? p : NUIST_DEFAULT_PERIODS
}

export async function submitFeedback(params: {
  category: FeedbackCategory
  content: string
  contact?: string
}): Promise<{ savedToCloud: boolean; emailedByCloud: boolean; to: string; subject: string; body: string }> {
  const cleanContent = params.content.trim()
  if (cleanContent.length < 2) throw new Error('请填写具体的问题或建议内容')
  const cleanContact = (params.contact || '').trim()
  const nickname = state.me.nickname || '我'
  const account = state.auth.username || state.auth.email || '游客'
  const platform = Capacitor.getPlatform()

  const mail = formatFeedbackMail({
    category: params.category,
    content: cleanContent,
    contact: cleanContact,
    nickname,
    account,
    appVersion: APP_VERSION,
    platform,
  })

  if (!sb) {
    return { savedToCloud: false, emailedByCloud: false, ...mail }
  }

  let savedToCloud = false
  let emailedByCloud = false

  try {
    const ins = await sb.from('feedbacks').insert({
      category: params.category,
      content: cleanContent,
      contact: cleanContact,
      nickname,
      account,
      app_version: APP_VERSION,
      platform,
      target_email: FEEDBACK_EMAIL,
    })
    if (!ins.error) savedToCloud = true
  } catch {
    /* ignore */
  }

  try {
    const fn = await sb.functions.invoke('send-feedback', {
      body: {
        to: FEEDBACK_EMAIL,
        subject: mail.subject,
        body: mail.body,
        category: params.category,
        content: cleanContent,
        contact: cleanContact,
        nickname,
        account,
        appVersion: APP_VERSION,
        platform,
      },
    })
    if (!fn.error && fn.data && (fn.data as { sent?: boolean }).sent) {
      emailedByCloud = true
    }
  } catch {
    /* Edge Function 未部署时静默跳过 */
  }

  return { savedToCloud, emailedByCloud, ...mail }
}

export async function appendMyCourses(extra: Course[]): Promise<void> {
  const merged = mergeCourses([...state.myCourses, ...extra])
  await replaceMyCourses(merged)
}

export async function recognizeTimetableImage(params: {
  base64: string
  mimeType?: string
  hint?: string
  customApiKey?: string
}): Promise<NormalizedOcrTimetable & { model?: string; remainingQuota?: number | null }> {
  const cfg = getCloudConfig()
  if (!sb && !cfg) {
    throw new Error('未检测到云端服务配置，无法调用智能识图')
  }

  const body = {
    image: params.base64,
    mimeType: params.mimeType || 'image/jpeg',
    hint: params.hint || '',
    customApiKey: params.customApiKey || '',
  }

  let payload: {
    ok?: boolean
    error?: string
    model?: string
    remainingQuota?: number | null
    data?: unknown
  } | null = null

  if (sb) {
    const { data, error } = await sb.functions.invoke('ocr-timetable', { body })
    if (error) {
      // 尝试读取 Edge Function 返回的 JSON 错误体
      let detail = error.message || '调用云端识图失败'
      try {
        const ctx = (error as { context?: Response }).context
        if (ctx && typeof ctx.json === 'function') {
          const errJson = await ctx.json()
          if (errJson?.error) detail = String(errJson.error)
        }
      } catch {
        /* ignore */
      }
      if (/failed to fetch|networkerror|load failed/i.test(detail)) {
        detail = '网络连接异常，请检查网络或切换流量后重试'
      }
      throw new Error(detail)
    }
    payload = data as typeof payload
  } else if (cfg) {
    const r = await fetch(`${cfg.url}/functions/v1/ocr-timetable`, {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })
    payload = await r.json().catch(() => null)
    if (!r.ok && payload?.error) throw new Error(payload.error)
  }

  if (!payload?.ok || !payload.data) {
    throw new Error(payload?.error || '未能从图片中识别出课程信息')
  }

  const normalized = normalizeOcrResult(payload.data)
  if (!normalized.courses.length) {
    throw new Error('图片里没有识别到有效课程，请确保截图包含清晰的星期与节次表头')
  }

  return {
    ...normalized,
    model: payload.model,
    remainingQuota: payload.remainingQuota,
  }
}
