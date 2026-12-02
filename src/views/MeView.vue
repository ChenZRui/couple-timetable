<script setup lang="ts">
import { computed, ref } from 'vue'
import AvatarBadge from '../components/AvatarBadge.vue'
import {
  anniversary, bindEmailAccount, checkLatestRelease, createCouple, deleteMyAccount, getCloudConfig,
  joinCouple, leaveCouple, mySettings, partnerView, savePrefs, setAnniversary, setCloudConfig,
  signInWithEmail, signOutAccount, signUpWithEmail, state, updateProfile,
} from '../store'
import { NUIST_DEFAULT_PERIODS, termStartFromCurrentWeek, weekOf } from '../lib/schedule'
import { ANIME_AVATARS, EMOJI_AVATARS, cropAvatarFile } from '../lib/avatars'
import { AI_PRESETS, getAiConfig, setAiConfig, type AiConfig } from '../lib/aiImport'
import { APP_VERSION, APP_VERSION_CODE } from '../lib/version'
import type { Period } from '../lib/types'
import { guard, toast } from '../ui'

const THEMES = [
  { id: 'pink', name: '樱花粉', c: '#ff85a8' },
  { id: 'purple', name: '香芋紫', c: '#b39cff' },
  { id: 'blue', name: '天空蓝', c: '#6ec5ff' },
  { id: 'green', name: '薄荷绿', c: '#6fd3a8' },
  { id: 'peach', name: '蜜桃橘', c: '#ffab76' },
]
const EMAIL_DOMAINS = ['@qq.com', '@foxmail.com', '@163.com', '@gmail.com']

const nickname = ref(state.me.nickname)
const avatarTab = ref<'anime' | 'emoji'>('anime')
const avatarGender = ref<'all' | 'girl' | 'boy'>('all')
const avatarFileInput = ref<HTMLInputElement | null>(null)
const filteredAnime = computed(() =>
  avatarGender.value === 'all' ? ANIME_AVATARS : ANIME_AVATARS.filter((a) => a.gender === avatarGender.value),
)

const code = ref('')
const curWeek = ref(Math.max(1, weekOf(mySettings.value.termStart, new Date())))
const periods = ref<Period[]>(mySettings.value.periods.map((p) => ({ ...p })))
const periodsOpen = ref(false)
const cloudOpen = ref(false)
const cfg = getCloudConfig()
const cloudUrl = ref(cfg?.url ?? '')
const cloudKey = ref(cfg?.key ?? '')

const aiOpen = ref(false)
const aiCfg = getAiConfig()
const aiConfigured = ref(!!aiCfg)
const aiProvider = ref<'openai' | 'gemini'>(aiCfg?.provider ?? AI_PRESETS[0].config.provider)
const aiBaseUrl = ref(aiCfg?.baseUrl ?? AI_PRESETS[0].config.baseUrl)
const aiModel = ref(aiCfg?.model ?? AI_PRESETS[0].config.model)
const aiKey = ref(aiCfg?.apiKey ?? '')

const authSheet = ref<null | 'login' | 'register'>(null)
const authEmail = ref('')
const authPass = ref('')
const keepGuestData = ref(true)
const authBusy = ref(false)
const annivInput = ref(anniversary.value ?? '')

const paired = computed(() => !!state.couple)
const isSignedIn = computed(() => state.mode === 'cloud' && !state.auth.isAnonymous && !!state.auth.email)

function saveName() {
  if (nickname.value !== state.me.nickname) guard(() => updateProfile({ nickname: nickname.value.trim() }), '昵称已保存 ✨')
}
function setAvatar(a: string) { guard(() => updateProfile({ avatar: a }), '头像已更换 🎀') }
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
function saveAnniv() { guard(() => setAnniversary(annivInput.value || null), '已保存 🎀') }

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

function applyAiPreset(idx: number) {
  const p = AI_PRESETS[idx].config
  aiProvider.value = p.provider
  aiBaseUrl.value = p.baseUrl
  aiModel.value = p.model
}
function saveAi() {
  if (!aiBaseUrl.value.startsWith('http') || !aiKey.value.trim() || !aiModel.value.trim()) {
    return toast('请完整填写接口地址、模型名和 API Key')
  }
  const c: AiConfig = {
    provider: aiProvider.value,
    baseUrl: aiBaseUrl.value.trim(),
    apiKey: aiKey.value.trim(),
    model: aiModel.value.trim(),
  }
  setAiConfig(c)
  aiConfigured.value = true
  aiOpen.value = false
  toast('AI 识图配置已保存')
}
function clearAi() {
  setAiConfig(null)
  aiKey.value = ''
  aiConfigured.value = false
  toast('已清除 AI 配置')
}

function openAuth(mode: 'login' | 'register', prefillDomain = '') {
  if (state.mode !== 'cloud') {
    toast('请先在下方「云同步」配置 Supabase 后即可使用账号登录', 3500)
    cloudOpen.value = true
    return
  }
  authSheet.value = mode
  if (prefillDomain && !authEmail.value.includes('@')) {
    authEmail.value = authEmail.value.trim() + prefillDomain
  }
}

function appendDomain(domain: string) {
  const base = authEmail.value.split('@')[0].trim()
  authEmail.value = base + domain
}

function onSocialClick(kind: 'qq' | 'wechat') {
  if (kind === 'qq') {
    openAuth('login', '@qq.com')
    toast('输入你的「QQ号@qq.com」即可登录或注册 💙', 3200)
  } else {
    openAuth('register', '@foxmail.com')
    toast('微信一键授权待上架开放平台后开启，现可直接用 QQ/微信邮箱注册 💚', 3800)
  }
}

async function submitAuth() {
  const email = authEmail.value.trim()
  const pass = authPass.value
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('请输入正确的邮箱地址（如 123456@qq.com）')
  if (pass.length < 6) return toast('密码至少 6 位')
  authBusy.value = true
  try {
    if (authSheet.value === 'login') {
      await signInWithEmail(email, pass)
      authSheet.value = null
      authPass.value = ''
      toast('欢迎回来，课表已同步 🎉')
    } else {
      const { needConfirm } = keepGuestData.value && state.auth.isAnonymous
        ? await bindEmailAccount(email, pass)
        : await signUpWithEmail(email, pass)
      authSheet.value = null
      authPass.value = ''
      toast(needConfirm ? '验证邮件已发到邮箱，点击链接后即可登录 📬' : '注册并登录成功 🎉', 4500)
    }
  } catch (e) {
    toast((e as Error).message, 4000)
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

async function checkUpdate() {
  const res = await checkLatestRelease(APP_VERSION_CODE)
  if (!res.hasUpdate) return toast(`当前 v${APP_VERSION} 已是最新版本 ✨`)
  const msg = `发现新版本 v${res.version}${res.notes ? '\n' + res.notes : ''}`
  if (res.downloadUrl && confirm(msg + '\n\n是否前往下载？')) {
    window.open(res.downloadUrl, '_blank')
  } else {
    toast(msg, 4500)
  }
}

function toggleDemo() {
  state.prefs.demo = !state.prefs.demo
  savePrefs()
}
</script>

<template>
  <div class="page">
    <div class="page-title">🎀 我的手账档案</div>

    <!-- 账号与登录卡片（置顶醒目） -->
    <div class="card tape auth-card">
      <div v-if="isSignedIn" class="row between">
        <div class="row grow">
          <AvatarBadge :value="state.me.avatar" fallback="🐰" :size="48" />
          <div class="grow">
            <div class="auth-name">{{ state.me.nickname || '我' }} <span class="badge-ok">已登录</span></div>
            <div class="muted" style="word-break: break-all">{{ state.auth.email }}</div>
          </div>
        </div>
        <div class="row" style="gap: 6px">
          <button class="btn ghost small" @click="doSignOut">退出</button>
          <button class="btn danger small" @click="doDeleteAccount">注销</button>
        </div>
      </div>
      <template v-else>
        <div class="row between" style="margin-bottom: 10px">
          <div class="row grow">
            <AvatarBadge :value="state.me.avatar" fallback="🐰" :size="48" />
            <div class="grow">
              <div class="auth-name">{{ state.me.nickname || '未登录游客' }}</div>
              <div class="muted">登录后云端漫游，换手机不丢课表与配对 ✨</div>
            </div>
          </div>
        </div>
        <div class="row" style="margin-bottom: 10px">
          <button class="btn grow small" @click="openAuth('login')">🔑 邮箱登录</button>
          <button class="btn ghost grow small" @click="openAuth('register')">✨ 注册新账号</button>
        </div>
        <div class="social-row">
          <button class="social-btn qq" @click="onSocialClick('qq')">🐧 QQ 邮箱快捷登录</button>
          <button class="social-btn wx" @click="onSocialClick('wechat')">💬 微信 / Foxmail</button>
        </div>
      </template>
    </div>

    <!-- 形象与手账主题卡片 -->
    <div class="card">
      <h3>🎨 我的形象与手账主题</h3>
      <div class="row" style="margin-bottom: 12px">
        <AvatarBadge :value="state.me.avatar" fallback="🐰" :size="58" />
        <div class="field grow" style="margin: 0">
          <label>昵称</label>
          <input v-model="nickname" class="input" placeholder="给自己起个可爱的名字" @blur="saveName" />
        </div>
        <button class="btn ghost small" style="margin-top: 18px" @click="avatarFileInput?.click()">📷 传头像</button>
        <input ref="avatarFileInput" type="file" accept="image/*" style="display: none" @change="onAvatarUpload" />
      </div>

      <div class="row between" style="margin-bottom: 8px">
        <div class="seg">
          <button :class="{ on: avatarTab === 'anime' }" @click="avatarTab = 'anime'">二次元人物</button>
          <button :class="{ on: avatarTab === 'emoji' }" @click="avatarTab = 'emoji'">萌宠贴纸</button>
        </div>
        <div v-if="avatarTab === 'anime'" class="chips">
          <button class="chip" :class="{ on: avatarGender === 'all' }" @click="avatarGender = 'all'">全部</button>
          <button class="chip" :class="{ on: avatarGender === 'girl' }" @click="avatarGender = 'girl'">女生</button>
          <button class="chip" :class="{ on: avatarGender === 'boy' }" @click="avatarGender = 'boy'">男生</button>
        </div>
      </div>

      <div v-if="avatarTab === 'anime'" class="anime-grid">
        <button
          v-for="a in filteredAnime"
          :key="a.id"
          class="anime-item"
          :class="{ on: state.me.avatar === a.id }"
          @click="setAvatar(a.id)"
        >
          <AvatarBadge :value="a.id" :size="48" />
          <span>{{ a.name }}</span>
        </button>
      </div>
      <div v-else class="avs">
        <button v-for="a in EMOJI_AVATARS" :key="a" class="av" :class="{ on: state.me.avatar === a }" @click="setAvatar(a)">{{ a }}</button>
      </div>

      <div class="field" style="margin-top: 14px; margin-bottom: 0">
        <label>手账主题色</label>
        <div class="chips">
          <button
            v-for="t in THEMES"
            :key="t.id"
            class="chip"
            :class="{ on: state.me.theme === t.id }"
            :style="state.me.theme === t.id ? { background: t.c, borderColor: t.c } : {}"
            @click="setTheme(t.id)"
          >{{ t.name }}</button>
        </div>
      </div>
    </div>

    <div class="card tape">
      <h3>💑 情侣配对</h3>
      <template v-if="state.mode !== 'cloud'">
        <p class="muted">配对需要云同步。先在下方「云同步」里填好 Supabase 配置。</p>
      </template>
      <template v-else-if="paired">
        <div v-if="state.partner" class="row">
          <AvatarBadge :value="state.partner.avatar" fallback="🐻" :size="50" />
          <div class="grow"><b>{{ state.partner.nickname || 'TA' }}</b><div class="muted">已绑定，课表实时同步中 💗</div></div>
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
      <div class="field" style="margin-top: 12px; margin-bottom: 0">
        <label>纪念日（在一起的日子）</label>
        <div class="row">
          <input v-model="annivInput" type="date" class="input grow" />
          <button class="btn small" @click="saveAnniv">保存</button>
        </div>
      </div>
    </div>

    <div class="card">
      <h3>🗓️ 学期与作息</h3>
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
      <p class="muted" style="margin-bottom: 0">提醒在本机预约，TA 改了课表后打开一次 App 即可更新。</p>
    </div>

    <div class="card">
      <h3>🤖 AI 截图识图配置</h3>
      <div class="row between">
        <span>{{ aiConfigured ? `已配置（${aiModel}）` : '未配置（任意学校截图导课表用）' }}</span>
      </div>
      <button class="btn ghost small block" style="margin-top: 8px" @click="aiOpen = !aiOpen">{{ aiOpen ? '收起' : '配置' }}</button>
      <template v-if="aiOpen">
        <div class="chips" style="margin-top: 10px">
          <button v-for="(p, i) in AI_PRESETS" :key="p.label" class="chip" :class="{ on: aiBaseUrl === p.config.baseUrl }" @click="applyAiPreset(i)">
            {{ p.label }}
          </button>
        </div>
        <div class="field" style="margin-top: 10px"><label>接口地址 (Base URL)</label><input v-model="aiBaseUrl" class="input" placeholder="https://..." /></div>
        <div class="field"><label>视觉模型名</label><input v-model="aiModel" class="input" placeholder="qwen-vl-plus / gemini-2.5-flash" /></div>
        <div class="field"><label>API Key</label><input v-model="aiKey" type="password" class="input" placeholder="sk-... 或 AIza..." /></div>
        <div class="row">
          <button v-if="aiConfigured" class="btn danger small" @click="clearAi">清除</button>
          <button class="btn grow" @click="saveAi">保存</button>
        </div>
      </template>
    </div>

    <div class="card">
      <h3>☁️ 云同步</h3>
      <div class="row between">
        <span>{{ state.mode === 'cloud' ? '已连接云端同步' : '本地模式（未配置）' }}</span>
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

    <!-- 登录 / 注册抽屉 -->
    <div v-if="authSheet" class="sheet-mask" @click.self="authSheet = null">
      <div class="sheet">
        <div class="row between" style="margin-bottom: 12px">
          <div class="seg">
            <button :class="{ on: authSheet === 'login' }" @click="authSheet = 'login'">邮箱登录</button>
            <button :class="{ on: authSheet === 'register' }" @click="authSheet = 'register'">账号注册</button>
          </div>
          <button class="btn ghost small" @click="authSheet = null">关闭</button>
        </div>

        <div class="field">
          <label>邮箱（支持 QQ 邮箱 / 微信 Foxmail / 163）</label>
          <input v-model="authEmail" type="email" class="input" placeholder="如：你的QQ号@qq.com" />
          <div class="chips" style="margin-top: 4px">
            <button v-for="d in EMAIL_DOMAINS" :key="d" type="button" class="chip" @click="appendDomain(d)">{{ d }}</button>
          </div>
        </div>
        <div class="field">
          <label>密码（至少 6 位）</label>
          <input v-model="authPass" type="password" class="input" placeholder="输入密码" />
        </div>
        <label v-if="authSheet === 'register' && state.auth.isAnonymous" class="row" style="margin-bottom: 10px; font-size: 13px">
          <input v-model="keepGuestData" type="checkbox" />
          <span>保留本机现有的课表、作息和情侣配对关系</span>
        </label>
        <button class="btn block" :disabled="authBusy" @click="submitAuth">
          {{ authBusy ? '处理中…' : authSheet === 'login' ? '立即登录' : '完成注册' }}
        </button>
      </div>
    </div>

    <!-- 作息时间抽屉 -->
    <div v-if="periodsOpen" class="sheet-mask" @click.self="periodsOpen = false">
      <div class="sheet">
        <div class="row between"><h3 style="margin: 0">作息时间</h3><button class="btn ghost small" @click="resetPeriods">恢复南信大默认</button></div>
        <p class="muted">可按你所在学校的作息自由增删和修改。</p>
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
.auth-name { font-weight: 800; font-size: 16px; display: flex; align-items: center; gap: 6px; }
.badge-ok { font-size: 11px; color: #2b9b64; background: #e6f9f0; padding: 1px 7px; border-radius: 999px; font-weight: 600; }
.social-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.social-btn { border: 1.5px solid var(--line); border-radius: 14px; padding: 8px 10px; font-size: 13px; font-weight: 600; background: #fff; }
.social-btn.qq { color: #1677ff; background: #eef6ff; border-color: #cde3ff; }
.social-btn.wx { color: #07c160; background: #ecfaf2; border-color: #c8f0da; }

.anime-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.anime-item {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  border: 1.5px solid transparent; background: var(--bg); border-radius: 14px; padding: 7px 4px; font-size: 11px; color: var(--muted);
}
.anime-item.on { border-color: var(--c1); background: var(--soft); color: var(--c2); font-weight: 700; }

.avs { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; }
.av { border: 2px solid transparent; background: var(--bg); border-radius: 12px; font-size: 22px; padding: 4px 0; }
.av.on { border-color: var(--c1); background: var(--soft); }

.code { font-size: 22px; font-weight: 800; letter-spacing: 4px; color: var(--c2); background: var(--soft); padding: 4px 12px; border-radius: 12px; }
.sw { padding: 8px 0; border-bottom: 1px solid var(--line); }
.sw input[type='checkbox'] { width: 20px; height: 20px; accent-color: var(--c2); }
.prow { margin-bottom: 8px; gap: 6px; }
.prow .pidx { width: 52px; flex: none; white-space: nowrap; font-size: 13px; }
.prow .input { padding: 6px; }
.link-btn { background: none; border: none; color: var(--c2); font-size: 12px; padding: 4px 8px; text-decoration: underline; }
</style>
