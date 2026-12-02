<script setup lang="ts">
import { computed, ref } from 'vue'
import AvatarBadge from '../components/AvatarBadge.vue'
import {
  checkLatestRelease, createCouple, deleteMyAccount, getCloudConfig, joinCouple, leaveCouple,
  loginAccount, milestones, mySettings, partnerView, pinnedMilestone, registerAccount,
  saveMilestones, savePrefs, setCloudConfig, setPinnedMilestone, signOutAccount, state,
  updateAuxVerification, updateProfile,
} from '../store'
import { NUIST_DEFAULT_PERIODS, termStartFromCurrentWeek, uid, weekOf } from '../lib/schedule'
import { cropAvatarFile, isImageAvatar, resolveAvatarSrc } from '../lib/avatars'
import { requestPinHomeWidget } from '../lib/widget'
import { refreshWidget } from '../main'
import { APP_VERSION } from '../lib/version'
import type { Period } from '../lib/types'
import { guard, toast } from '../ui'

const AVATARS = ['🐰', '🐻', '🐱', '🐶', '🦊', '🐼', '🐨', '🐹', '🐧', '🦄', '🐥', '🐸', '🍓', '🌸', '⭐', '🍑']
const THEMES = [
  { id: 'pink', name: '樱花粉', c: '#ff7aa2' },
  { id: 'purple', name: '香芋紫', c: '#b39cff' },
  { id: 'blue', name: '天空蓝', c: '#6ec5ff' },
  { id: 'green', name: '薄荷绿', c: '#6fd3a8' },
  { id: 'peach', name: '蜜桃橘', c: '#ffab76' },
]
const EMAIL_DOMAINS = ['@qq.com', '@foxmail.com', '@163.com', '@gmail.com']

const nickname = ref(state.me.nickname)
const avatarFileInput = ref<HTMLInputElement | null>(null)
const code = ref('')
const curWeek = ref(Math.max(1, weekOf(mySettings.value.termStart, new Date())))
const periods = ref<Period[]>(mySettings.value.periods.map((p) => ({ ...p })))
const periodsOpen = ref(false)
const cloudOpen = ref(false)
const cfg = getCloudConfig()
const cloudUrl = ref(cfg?.url ?? '')
const cloudKey = ref(cfg?.key ?? '')

// 纪念日管理
const addingMilestone = ref(false)
const newMsTitle = ref('')
const newMsDate = ref('')

// 账号登录/注册 + 辅助验证
const authSheet = ref<null | 'login' | 'register'>(null)
const authAccount = ref('')
const authPass = ref('')
const keepGuestData = ref(true)
const authBusy = ref(false)
const auxOpen = ref(false)
const auxWechat = ref(state.auth.auxWechat)
const auxQQ = ref(state.auth.auxQQ)
const auxEmail = ref(state.auth.auxEmail)

// 桌面小组件引导窗口
const widgetGuideOpen = ref(false)

const paired = computed(() => !!state.couple)
const isSignedIn = computed(() => state.mode === 'cloud' && !state.auth.isAnonymous && !!(state.auth.username || state.auth.email))
const displayAccount = computed(() => state.auth.username || state.auth.email || '')

function saveName() {
  if (nickname.value !== state.me.nickname) guard(() => updateProfile({ nickname: nickname.value.trim() }), '已保存')
}
function setAvatar(a: string) { guard(() => updateProfile({ avatar: a })) }
function setTheme(t: string) { guard(() => updateProfile({ theme: t })) }

async function onAvatarUpload(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const dataUrl = await cropAvatarFile(file)
    await guard(() => updateProfile({ avatar: dataUrl }), '自定义头像已上传 ✨')
  } catch (err) {
    toast('头像处理失败：' + ((err as Error).message || err), 3500)
  }
}

function applyWeek() {
  const ts = termStartFromCurrentWeek(Number(curWeek.value) || 1)
  guard(() => updateProfile({ termStart: ts }), `已设置：开学周一是 ${ts}`)
}
function applyTermStart(e: Event) {
  const v = (e.target as HTMLInputElement).value
  if (v) {
    guard(() => updateProfile({ termStart: v }), '已保存')
    curWeek.value = Math.max(1, weekOf(v, new Date()))
  }
}
function openPeriods() {
  periods.value = mySettings.value.periods.map((p) => ({ ...p }))
  periodsOpen.value = true
}
function savePeriods() {
  const norm = periods.value.map((p) => ({ start: p.start.slice(0, 5), end: p.end.slice(0, 5) }))
  const ok = norm.every((p) => /^\d{2}:\d{2}$/.test(p.start) && /^\d{2}:\d{2}$/.test(p.end))
  if (!ok) return toast('时间格式应为 08:00')
  guard(() => updateProfile({ periods: norm }), '作息已保存')
  periodsOpen.value = false
}
function resetPeriods() { periods.value = NUIST_DEFAULT_PERIODS.map((p) => ({ ...p })) }
function addPeriod() {
  const last = periods.value[periods.value.length - 1]
  periods.value.push({ start: last?.end ?? '08:00', end: last?.end ?? '08:45' })
}

async function genCode() {
  const c = await guard(() => createCouple())
  if (c) toast(`配对码：${c}，发给 TA 吧`, 4000)
}
async function join() {
  if (!/^\d{6}$/.test(code.value.trim())) return toast('配对码是 6 位数字')
  await guard(() => joinCouple(code.value.trim()), '配对成功 💗')
  code.value = ''
}
async function unpair() {
  if (!confirm('确定解除配对吗？双方将看不到彼此课表')) return
  await guard(() => leaveCouple(), '已解除配对')
}
function copyCode() {
  if (state.couple) navigator.clipboard?.writeText(state.couple.code).then(() => toast('已复制'))
}

async function onMilestoneDateChange(id: string, e: Event) {
  const date = (e.target as HTMLInputElement).value
  const next = milestones.value.map((m) => (m.id === id ? { ...m, date } : { ...m }))
  await guard(() => saveMilestones(next), '纪念日已保存 💗')
}

async function addCustomMilestone() {
  const title = newMsTitle.value.trim()
  if (!title) return toast('请填写纪念日名称')
  if (!newMsDate.value) return toast('请选择日期')
  const item = { id: uid(), title, date: newMsDate.value }
  const next = [...milestones.value.map((m) => ({ ...m })), item]
  await guard(() => saveMilestones(next), `已添加「${title}」💗`)
  setPinnedMilestone(item.id)
  newMsTitle.value = ''
  newMsDate.value = ''
  addingMilestone.value = false
}

async function removeCustomMilestone(id: string) {
  const next = milestones.value.filter((m) => m.id !== id).map((m) => ({ ...m }))
  await guard(() => saveMilestones(next), '已删除纪念日')
}

function pinMilestone(id: string, hasDate: boolean) {
  if (!hasDate) return toast('先填好这个纪念日的日期再设为首页展示哦')
  setPinnedMilestone(id)
  toast('已设为首页展示 ⭐')
}

function saveCloud() {
  if (!cloudUrl.value.startsWith('https://') || cloudKey.value.length < 20) return toast('请填写正确的 Project URL 和 anon key')
  setCloudConfig({ url: cloudUrl.value.trim(), key: cloudKey.value.trim() })
  toast('已保存，正在重启…')
  setTimeout(() => location.reload(), 800)
}
function clearCloud() {
  setCloudConfig(null)
  location.reload()
}

function openAuth(mode: 'login' | 'register') {
  if (state.mode !== 'cloud') {
    toast('请先在下方「云同步」配置 Supabase 后即可使用账号登录', 3500)
    cloudOpen.value = true
    return
  }
  authSheet.value = mode
}
function openAux() {
  auxWechat.value = state.auth.auxWechat
  auxQQ.value = state.auth.auxQQ
  auxEmail.value = state.auth.auxEmail
  auxOpen.value = true
}
function appendAuxEmailDomain(d: string) {
  auxEmail.value = auxEmail.value.split('@')[0].trim() + d
}
async function saveAux() {
  await guard(
    () => updateAuxVerification({ auxWechat: auxWechat.value, auxQQ: auxQQ.value, auxEmail: auxEmail.value }),
    '辅助验证信息已保存 🛡️',
  )
  auxOpen.value = false
}

async function submitAuth() {
  const acc = authAccount.value.trim()
  const pass = authPass.value
  if (acc.length < 3) return toast('用户名至少 3 个字符')
  if (pass.length < 6) return toast('密码至少 6 位')
  authBusy.value = true
  try {
    if (authSheet.value === 'login') {
      await loginAccount(acc, pass)
      authSheet.value = null
      authPass.value = ''
      toast('登录成功，课表已同步 🎉')
    } else {
      const { needConfirm } = await registerAccount(acc, pass, keepGuestData.value)
      authSheet.value = null
      authPass.value = ''
      toast(
        needConfirm
          ? '若使用用户名注册，请在 Supabase 关闭 Confirm email；若用邮箱请查收验证链接'
          : '注册并登录成功 🎉',
        5000,
      )
    }
  } catch (e) {
    toast((e as Error).message, 4200)
  } finally {
    authBusy.value = false
  }
}

async function doSignOut() {
  if (!confirm('退出登录后本机将切回游客状态，确定退出吗？')) return
  await guard(() => signOutAccount(), '已退出登录')
}
async function doDeleteAccount() {
  if (!confirm('确定注销账号吗？将清空你在云端的全部课表并解除配对，此操作不可恢复！')) return
  await guard(() => deleteMyAccount(), '账号数据已清空')
}

async function pinWidget() {
  refreshWidget()
  const res = await requestPinHomeWidget()
  if (res.supported && res.requested) {
    toast('已向系统发起添加请求，请在弹窗中点“添加” ✨', 3500)
  } else {
    toast('当前系统桌面不支持一键添加，请按下方步骤手动添加', 3500)
  }
}

function syncWidgetNow() {
  refreshWidget()
  toast('已立即同步最新课表到桌面小组件 🔄')
}

async function checkUpdate() {
  const res = await checkLatestRelease(true)
  if (!res.hasUpdate) toast(`当前 v${APP_VERSION} 已是最新版本 ✨`)
}

function toggleDemo() {
  state.prefs.demo = !state.prefs.demo
  savePrefs()
}
</script>

<template>
  <div class="page">
    <div class="page-title">我的</div>

    <!-- 账号登录/注册 -->
    <div class="card">
      <div v-if="isSignedIn">
        <div class="row between">
          <div class="row grow">
            <AvatarBadge :value="state.me.avatar" fallback="🐰" :size="48" />
            <div class="grow">
              <div class="auth-name">{{ state.me.nickname || displayAccount }} <span class="badge-ok">已登录</span></div>
              <div class="muted">账号：{{ displayAccount }}</div>
            </div>
          </div>
          <div class="row" style="gap: 6px">
            <button class="btn ghost small" @click="doSignOut">退出</button>
            <button class="btn danger small" @click="doDeleteAccount">注销</button>
          </div>
        </div>
        <div class="aux-bar row between">
          <div class="muted grow">
            🛡️ 辅助验证：
            <span v-if="state.auth.auxWechat || state.auth.auxQQ || state.auth.auxEmail">
              {{ [state.auth.auxWechat && '微信', state.auth.auxQQ && 'QQ', state.auth.auxEmail && '邮箱'].filter(Boolean).join(' · ') }}
            </span>
            <span v-else>可绑定微信 / QQ / 各类邮箱</span>
          </div>
          <button class="btn ghost small" @click="openAux">管理</button>
        </div>
      </div>
      <template v-else>
        <div class="row between" style="margin-bottom: 10px">
          <div class="row grow">
            <AvatarBadge :value="state.me.avatar" fallback="🐰" :size="48" />
            <div class="grow">
              <div class="auth-name">{{ state.me.nickname || '未登录游客' }}</div>
              <div class="muted">支持用户名+密码登录注册，换机不丢课表与配对</div>
            </div>
          </div>
        </div>
        <div class="row">
          <button class="btn small grow" @click="openAuth('login')">🔑 账号登录</button>
          <button class="btn ghost small grow" @click="openAuth('register')">✨ 注册账号</button>
        </div>
      </template>
    </div>

    <!-- 头像（保留第一版 16 个动物头像 + 上传自定义头像）与主题 -->
    <div class="card">
      <div class="row">
        <AvatarBadge :value="state.me.avatar" fallback="🐰" :size="54" />
        <div class="field grow" style="margin: 0">
          <label>昵称</label>
          <input v-model="nickname" class="input" placeholder="给自己起个名字" @blur="saveName" />
        </div>
        <button class="btn ghost small" style="margin-top: 18px" @click="avatarFileInput?.click()">📷 传头像</button>
        <input ref="avatarFileInput" type="file" accept="image/*" style="display: none" @change="onAvatarUpload" />
      </div>
      <div v-if="isImageAvatar(state.me.avatar)" class="muted" style="margin-top: 8px">
        当前使用自定义上传头像，点下方任意动物图标可随时切回：
      </div>
      <div class="avs">
        <button v-for="a in AVATARS" :key="a" class="av" :class="{ on: state.me.avatar === a }" @click="setAvatar(a)">
          <img v-if="resolveAvatarSrc(a)" :src="resolveAvatarSrc(a)!" :alt="a" class="av-svg" />
          <template v-else>{{ a }}</template>
        </button>
      </div>
      <div class="field" style="margin-top: 10px; margin-bottom: 0">
        <label>主题色</label>
        <div class="chips">
          <button v-for="t in THEMES" :key="t.id" class="chip" :class="{ on: state.me.theme === t.id }" :style="state.me.theme === t.id ? { background: t.c, borderColor: t.c } : {}" @click="setTheme(t.id)">{{ t.name }}</button>
        </div>
      </div>
    </div>

    <div class="card">
      <h3>💑 情侣配对</h3>
      <template v-if="state.mode !== 'cloud'">
        <p class="muted">配对需要云同步。先在下方「云同步」里填好 Supabase 配置。</p>
      </template>
      <template v-else-if="paired">
        <div v-if="state.partner" class="row">
          <AvatarBadge :value="state.partner.avatar" fallback="🐻" :size="50" />
          <div class="grow"><b>{{ state.partner.nickname || 'TA' }}</b><div class="muted">已绑定，课表实时同步中</div></div>
        </div>
        <div v-else class="muted">等待 TA 输入配对码…</div>
        <div class="row" style="margin-top: 10px">
          <div class="code" @click="copyCode">{{ state.couple!.code }}</div>
          <span class="muted grow">配对码（点击复制）</span>
          <button class="btn danger small" @click="unpair">解除</button>
        </div>
      </template>
      <template v-else>
        <button class="btn block" @click="genCode">生成我的配对码</button>
        <div class="muted" style="text-align: center; margin: 8px">或者输入 TA 的配对码</div>
        <div class="row">
          <input v-model="code" class="input grow" inputmode="numeric" maxlength="6" placeholder="6 位数字" />
          <button class="btn" @click="join">绑定</button>
        </div>
      </template>
      <div class="ms-box">
        <div class="row between" style="margin-bottom: 8px">
          <b style="font-size: 14px">💖 纪念日（点星标选主页展示）</b>
          <button class="btn ghost small" @click="addingMilestone = !addingMilestone">{{ addingMilestone ? '取消' : '+ 添加' }}</button>
        </div>
        <div v-for="m in milestones" :key="m.id" class="ms-row">
          <div class="row between" style="margin-bottom: 5px">
            <span class="ms-title">{{ m.title }}</span>
            <div class="row" style="gap: 4px">
              <button
                class="chip"
                :class="{ on: pinnedMilestone?.id === m.id }"
                style="padding: 2px 8px; font-size: 11px"
                @click="pinMilestone(m.id, !!m.date)"
              >{{ pinnedMilestone?.id === m.id ? '⭐ 主页展示中' : '☆ 设为主页' }}</button>
              <button v-if="!m.builtin" class="btn danger small" style="padding: 2px 8px; font-size: 11px" @click="removeCustomMilestone(m.id)">×</button>
            </div>
          </div>
          <input type="date" class="input" :value="m.date" @change="onMilestoneDateChange(m.id, $event)" />
        </div>
        <div v-if="addingMilestone" class="ms-add">
          <input v-model="newMsTitle" class="input" placeholder="纪念日名称（如：第一次看电影 / TA生日）" style="margin-bottom: 6px" />
          <div class="row">
            <input v-model="newMsDate" type="date" class="input grow" />
            <button class="btn small" @click="addCustomMilestone">添加</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 桌面小组件一键添加与引导 -->
    <div class="card">
      <div class="row between" style="margin-bottom: 6px">
        <h3 style="margin: 0">📌 桌面小组件</h3>
        <button class="btn ghost small" @click="widgetGuideOpen = true">添加引导</button>
      </div>
      <p class="muted" style="margin-top: 0">在手机/平板桌面直接查看今天待上的课与 TA 此刻上课状态。</p>
      <div class="row">
        <button class="btn small grow" @click="pinWidget">✨ 一键添加到桌面</button>
        <button class="btn ghost small" @click="syncWidgetNow">🔄 刷新数据</button>
      </div>
    </div>

    <div class="card">
      <h3>🗓️ 学期设置</h3>
      <div class="row">
        <div class="field grow">
          <label>本周是第几周</label>
          <input v-model.number="curWeek" type="number" min="1" max="30" class="input" />
        </div>
        <button class="btn small" style="margin-top: 8px" @click="applyWeek">设置</button>
      </div>
      <div class="field">
        <label>或者直接选第 1 周的周一</label>
        <input type="date" class="input" :value="mySettings.termStart" @change="applyTermStart" />
      </div>
      <button class="btn ghost block small" @click="openPeriods">⏰ 作息时间（{{ mySettings.periods.length }} 节）</button>
    </div>

    <div class="card">
      <h3>🔔 提醒（关于 TA）</h3>
      <label class="row between sw"><span>TA 下课时提醒我</span><input v-model="state.prefs.notifyEnd" type="checkbox" @change="savePrefs" /></label>
      <label class="row between sw"><span>TA 上课前提醒我</span><input v-model="state.prefs.notifyStart" type="checkbox" @change="savePrefs" /></label>
      <label class="row between sw">
        <span>提前</span>
        <select v-model.number="state.prefs.startAhead" class="input" style="width: 110px" @change="savePrefs">
          <option :value="5">5 分钟</option><option :value="10">10 分钟</option><option :value="15">15 分钟</option><option :value="30">30 分钟</option>
        </select>
      </label>
      <p class="muted" style="margin-bottom: 0">提醒在本机预约，TA 改了课表后需要你打开一次 App 才会更新。</p>
    </div>

    <div class="card">
      <h3>☁️ 云同步</h3>
      <div class="row between">
        <span>{{ state.mode === 'cloud' ? '已连接 Supabase' : '本地模式（未配置）' }}</span>
        <span class="muted">{{ state.syncing ? '同步中…' : '' }}</span>
      </div>
      <label v-if="state.mode === 'local'" class="row between sw">
        <span>显示示例数据（未配对时预览用）</span>
        <input type="checkbox" :checked="state.prefs.demo" @change="toggleDemo" />
      </label>
      <button class="btn ghost small block" style="margin-top: 8px" @click="cloudOpen = !cloudOpen">{{ cloudOpen ? '收起' : '配置' }}</button>
      <template v-if="cloudOpen">
        <div class="field" style="margin-top: 10px"><label>Project URL</label><input v-model="cloudUrl" class="input" placeholder="https://xxxx.supabase.co" /></div>
        <div class="field"><label>anon public key</label><input v-model="cloudKey" class="input" placeholder="eyJhbGciOi..." /></div>
        <div class="row">
          <button v-if="state.mode === 'cloud'" class="btn danger small" @click="clearCloud">断开</button>
          <button class="btn grow" @click="saveCloud">保存并连接</button>
        </div>
      </template>
    </div>

    <p class="muted" style="text-align: center">
      恋爱课表 v{{ APP_VERSION }} · 给 {{ state.me.nickname || '你' }} 和 {{ partnerView?.profile.nickname || 'TA' }} 💗
      <br />
      <button class="link-btn" @click="checkUpdate">检查更新</button>
    </p>

    <!-- 账号登录/注册弹窗 -->
    <div v-if="authSheet" class="sheet-mask" @click.self="authSheet = null">
      <div class="sheet">
        <div class="row between" style="margin-bottom: 12px">
          <div class="seg">
            <button :class="{ on: authSheet === 'login' }" @click="authSheet = 'login'">账号登录</button>
            <button :class="{ on: authSheet === 'register' }" @click="authSheet = 'register'">注册账号</button>
          </div>
          <button class="btn ghost small" @click="authSheet = null">关闭</button>
        </div>
        <div class="field">
          <label>用户名（也可直接填邮箱）</label>
          <input v-model="authAccount" class="input" placeholder="如：xiaoming2026 或 123456@qq.com" />
        </div>
        <div class="field">
          <label>密码（至少 6 位）</label>
          <input v-model="authPass" type="password" class="input" placeholder="输入密码" />
        </div>
        <label v-if="authSheet === 'register' && state.auth.isAnonymous" class="row" style="margin-bottom: 10px; font-size: 13px">
          <input v-model="keepGuestData" type="checkbox" />
          <span>保留本机现有的课表、作息和情侣配对关系</span>
        </label>
        <p class="muted" style="margin-top: 0">注册登录后可在「辅助验证」里补充绑定微信、QQ 或各类邮箱。</p>
        <button class="btn block" :disabled="authBusy" @click="submitAuth">
          {{ authBusy ? '处理中…' : authSheet === 'login' ? '立即登录' : '完成注册' }}
        </button>
      </div>
    </div>

    <!-- 辅助验证弹窗 -->
    <div v-if="auxOpen" class="sheet-mask" @click.self="auxOpen = false">
      <div class="sheet">
        <div class="row between" style="margin-bottom: 10px">
          <h3 style="margin: 0">🛡️ 辅助验证方式</h3>
          <button class="btn ghost small" @click="auxOpen = false">关闭</button>
        </div>
        <p class="muted">可自由绑定微信号、QQ 号或常用邮箱，用于账号核验与找回。</p>
        <div class="field"><label>微信号</label><input v-model="auxWechat" class="input" placeholder="选填" /></div>
        <div class="field"><label>QQ 号</label><input v-model="auxQQ" class="input" inputmode="numeric" placeholder="选填" /></div>
        <div class="field">
          <label>辅助邮箱（QQ / 163 / Foxmail / Gmail）</label>
          <input v-model="auxEmail" type="email" class="input" placeholder="选填，如 123456@qq.com" />
          <div class="chips" style="margin-top: 4px">
            <button v-for="d in EMAIL_DOMAINS" :key="d" type="button" class="chip" @click="appendAuxEmailDomain(d)">{{ d }}</button>
          </div>
        </div>
        <button class="btn block" style="margin-top: 8px" @click="saveAux">保存辅助验证</button>
      </div>
    </div>

    <!-- 桌面小组件添加引导弹窗 -->
    <div v-if="widgetGuideOpen" class="sheet-mask" @click.self="widgetGuideOpen = false">
      <div class="sheet">
        <div class="row between" style="margin-bottom: 10px">
          <h3 style="margin: 0">📌 如何添加桌面小组件</h3>
          <button class="btn ghost small" @click="widgetGuideOpen = false">关闭</button>
        </div>
        <button class="btn block" style="margin-bottom: 12px" @click="pinWidget">✨ 点此尝试一键添加到桌面</button>
        <div class="card">
          <div class="guide-item"><b>小米 / 澎湃 OS（含小米平板）</b><div class="muted">桌面双指捏合 → 添加小部件 → 划到最底部点「<b>支持安卓小部件 / 传统小部件</b>」→ 找到「恋爱课表」。</div></div>
          <div class="guide-item"><b>华为 / 荣耀（HarmonyOS / MagicOS）</b><div class="muted">桌面双指捏合 → 服务卡片 → 划到底部点「<b>窗口小工具</b>」→ 找到「恋爱课表」。</div></div>
          <div class="guide-item"><b>OPPO / 一加 / vivo / iQOO</b><div class="muted">桌面长按空白处 → 插件/原子组件 → 底部「<b>安卓插件 / 经典小组件</b>」→ 选择「恋爱课表」。</div></div>
          <div class="guide-item"><b>数据没刷新？</b><div class="muted">点「🔄 刷新数据」或在系统电池设置里允许「恋爱课表」后台自启动，即可定时自动更新。</div></div>
        </div>
        <button class="btn ghost block" @click="widgetGuideOpen = false">我知道了</button>
      </div>
    </div>

    <!-- 作息时间弹窗 -->
    <div v-if="periodsOpen" class="sheet-mask" @click.self="periodsOpen = false">
      <div class="sheet">
        <div class="row between"><h3 style="margin: 0">作息时间</h3><button class="btn ghost small" @click="resetPeriods">恢复南信大默认</button></div>
        <p class="muted">默认值来自南信大作息表，其他学校可对照本校作息自由修改。</p>
        <div v-for="(p, i) in periods" :key="i" class="row prow">
          <b class="pidx">第{{ i + 1 }}节</b>
          <input v-model="p.start" type="time" class="input" />
          <span>-</span>
          <input v-model="p.end" type="time" class="input" />
          <button class="btn danger small" @click="periods.splice(i, 1)">×</button>
        </div>
        <button class="btn ghost small block" @click="addPeriod">+ 添加一节</button>
        <div class="row" style="margin-top: 12px">
          <button class="btn ghost grow" @click="periodsOpen = false">取消</button>
          <button class="btn grow" @click="savePeriods">保存</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.auth-name { font-weight: 700; font-size: 16px; display: flex; align-items: center; gap: 6px; }
.badge-ok { font-size: 11px; color: #2b9b64; background: #e6f9f0; padding: 1px 7px; border-radius: 999px; font-weight: 600; }
.aux-bar { margin-top: 10px; padding-top: 10px; border-top: 1px dashed var(--line); }
.avs { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; margin-top: 12px; }
.av { border: 2px solid transparent; background: var(--bg); border-radius: 12px; font-size: 22px; padding: 6px 0; display: grid; place-items: center; }
.av-svg { width: 28px; height: 28px; object-fit: contain; display: block; }
.av.on { border-color: var(--c1); background: var(--soft); }
.code { font-size: 22px; font-weight: 800; letter-spacing: 4px; color: var(--c2); background: var(--soft); padding: 4px 12px; border-radius: 10px; }
.sw { padding: 8px 0; border-bottom: 1px solid var(--line); }
.sw input[type='checkbox'] { width: 20px; height: 20px; accent-color: var(--c2); }
.prow { margin-bottom: 8px; gap: 6px; }
.prow .pidx { width: 52px; flex: none; white-space: nowrap; font-size: 13px; }
.prow .input { padding: 6px; }
.guide-item { padding: 8px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
.guide-item:last-child { border-bottom: none; padding-bottom: 0; }
.ms-box { margin-top: 12px; padding-top: 12px; border-top: 1px dashed var(--line); }
.ms-row { padding: 8px 0; border-bottom: 1px solid var(--line); }
.ms-row:last-of-type { border-bottom: none; }
.ms-title { font-size: 13px; font-weight: 600; }
.ms-add { margin-top: 8px; padding: 10px; background: var(--bg); border-radius: 12px; border: 1px dashed var(--c1); }
.link-btn { background: none; border: none; color: var(--c2); font-size: 12px; padding: 4px 8px; text-decoration: underline; }
</style>
