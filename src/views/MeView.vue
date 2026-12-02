<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  anniversary, bindEmailAccount, checkLatestRelease, createCouple, deleteMyAccount, getCloudConfig,
  joinCouple, leaveCouple, mySettings, partnerView, savePrefs, setAnniversary, setCloudConfig,
  signInWithEmail, signOutAccount, state, updateProfile,
} from '../store'
import { NUIST_DEFAULT_PERIODS, termStartFromCurrentWeek, weekOf } from '../lib/schedule'
import { AI_PRESETS, getAiConfig, setAiConfig, type AiConfig } from '../lib/aiImport'
import { APP_VERSION, APP_VERSION_CODE } from '../lib/version'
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

const nickname = ref(state.me.nickname)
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
const authSheet = ref<null | 'bind' | 'login'>(null)
const authEmail = ref('')
const authPass = ref('')
const authBusy = ref(false)
const annivInput = ref(anniversary.value ?? '')

const paired = computed(() => !!state.couple)

function saveName() {
  if (nickname.value !== state.me.nickname) guard(() => updateProfile({ nickname: nickname.value.trim() }), '已保存')
}
function setAvatar(a: string) { guard(() => updateProfile({ avatar: a })) }
function setTheme(t: string) { guard(() => updateProfile({ theme: t })) }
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
function saveAnniv() { guard(() => setAnniversary(annivInput.value || null), '已保存') }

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

async function submitAuth() {
  const email = authEmail.value.trim()
  const pass = authPass.value
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('请输入正确的邮箱地址')
  if (pass.length < 6) return toast('密码至少 6 位')
  authBusy.value = true
  try {
    if (authSheet.value === 'bind') {
      const { needConfirm } = await bindEmailAccount(email, pass)
      authSheet.value = null
      authPass.value = ''
      toast(needConfirm ? '确认邮件已发送，请点击邮箱链接完成绑定 📬' : '账号绑定成功，以后换机不丢数据 🎉', 4500)
    } else {
      await signInWithEmail(email, pass)
      authSheet.value = null
      authPass.value = ''
      toast('登录成功，课表已同步 🎉')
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
    <div class="page-title">我的</div>

    <div class="card">
      <div class="row">
        <span class="big-av">{{ state.me.avatar }}</span>
        <div class="field grow" style="margin: 0">
          <label>昵称</label>
          <input v-model="nickname" class="input" placeholder="给自己起个名字" @blur="saveName" />
        </div>
      </div>
      <div class="avs">
        <button v-for="a in AVATARS" :key="a" class="av" :class="{ on: state.me.avatar === a }" @click="setAvatar(a)">{{ a }}</button>
      </div>
      <div class="field" style="margin-top: 10px">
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
          <span class="big-av">{{ state.partner.avatar || '🐻' }}</span>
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
      <div class="field" style="margin-top: 12px">
        <label>纪念日（在一起的日子）</label>
        <div class="row">
          <input v-model="annivInput" type="date" class="input grow" />
          <button class="btn small" @click="saveAnniv">保存</button>
        </div>
      </div>
    </div>

    <div class="card">
      <h3>🔐 账号与数据防丢</h3>
      <template v-if="state.mode !== 'cloud'">
        <p class="muted">当前为本地模式，配置云同步后可绑定邮箱账号，换手机不丢课表与配对。</p>
      </template>
      <template v-else-if="!state.auth.isAnonymous && state.auth.email">
        <div class="row between" style="margin-bottom: 10px">
          <div>
            <b>{{ state.auth.email }}</b>
            <div class="muted">已绑定正式账号，课表与配对云端漫游</div>
          </div>
        </div>
        <div class="row">
          <button class="btn ghost small grow" @click="doSignOut">退出登录</button>
          <button class="btn danger small" @click="doDeleteAccount">注销账号</button>
        </div>
      </template>
      <template v-else>
        <p class="muted" style="margin-top: 0">当前是游客身份，卸载或换手机会丢失课表。绑定邮箱可原地保留全部数据。</p>
        <div class="row">
          <button class="btn small grow" @click="authSheet = 'bind'">绑定邮箱账号</button>
          <button class="btn ghost small grow" @click="authSheet = 'login'">登录已有账号</button>
        </div>
      </template>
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
      <p class="muted">提醒在本机预约，TA 改了课表后需要你打开一次 App 才会更新。</p>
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

    <div class="card">
      <h3>🤖 AI 截图识图配置</h3>
      <div class="row between">
        <span>{{ aiConfigured ? `已配置（${aiModel}）` : '未配置（可在导入课表时使用）' }}</span>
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

    <p class="muted" style="text-align: center">
      恋爱课表 v{{ APP_VERSION }} · 给 {{ state.me.nickname || '你' }} 和 {{ partnerView?.profile.nickname || 'TA' }} 💗
      <br />
      <button class="link-btn" @click="checkUpdate">检查更新</button>
    </p>

    <div v-if="authSheet" class="sheet-mask" @click.self="authSheet = null">
      <div class="sheet">
        <h3 style="margin-top: 0">{{ authSheet === 'bind' ? '🔗 绑定邮箱账号' : '🔑 登录已有账号' }}</h3>
        <p class="muted">
          {{ authSheet === 'bind' ? '绑定后会保留你当前的全部课表、作息和情侣配对，以后换机直接登录即可找回。' : '输入之前绑定过的邮箱和密码，将同步该账号的云端课表。' }}
        </p>
        <div class="field"><label>邮箱</label><input v-model="authEmail" type="email" class="input" placeholder="name@example.com" /></div>
        <div class="field"><label>密码（至少 6 位）</label><input v-model="authPass" type="password" class="input" placeholder="输入密码" /></div>
        <div class="row" style="margin-top: 12px">
          <button class="btn ghost grow" @click="authSheet = null">取消</button>
          <button class="btn grow" :disabled="authBusy" @click="submitAuth">{{ authBusy ? '处理中…' : '确认' }}</button>
        </div>
      </div>
    </div>

    <div v-if="periodsOpen" class="sheet-mask" @click.self="periodsOpen = false">
      <div class="sheet">
        <div class="row between"><h3 style="margin: 0">作息时间</h3><button class="btn ghost small" @click="resetPeriods">恢复南信大默认</button></div>
        <p class="muted">默认值来自网络资料，可能和实际不一样，请对照学校作息表修改。</p>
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
.big-av { width: 52px; height: 52px; border-radius: 50%; background: var(--soft); display: grid; place-items: center; font-size: 30px; flex: none; }
.avs { display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; margin-top: 12px; }
.av { border: 2px solid transparent; background: var(--bg); border-radius: 12px; font-size: 22px; padding: 4px 0; }
.av.on { border-color: var(--c1); background: var(--soft); }
.code { font-size: 22px; font-weight: 800; letter-spacing: 4px; color: var(--c2); background: var(--soft); padding: 4px 12px; border-radius: 10px; }
.sw { padding: 8px 0; border-bottom: 1px solid var(--line); }
.sw input[type='checkbox'] { width: 20px; height: 20px; accent-color: var(--c2); }
.prow { margin-bottom: 8px; gap: 6px; }
.prow .pidx { width: 52px; flex: none; white-space: nowrap; font-size: 13px; }
.prow .input { padding: 6px; }
.link-btn { background: none; border: none; color: var(--c2); font-size: 12px; padding: 4px 8px; text-decoration: underline; }
</style>
