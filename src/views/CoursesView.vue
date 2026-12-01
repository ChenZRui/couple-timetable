<script setup lang="ts">
import { computed, ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import CourseEditor from '../components/CourseEditor.vue'
import { deleteCourse, mySettings, replaceMyCourses, saveCourse, state, updateProfile } from '../store'
import { describeWeeks, WEEKDAY_NAMES } from '../lib/schedule'
import { parseEmapPeriods, parseEmapRows, type ImportMessage } from '../lib/nuist'
import { importFromJwxt } from '../lib/importer'
import type { Course, Period } from '../lib/types'
import { guard, toast } from '../ui'

const editing = ref<Course | null | 'new'>(null)
const preview = ref<{ courses: Course[]; periods: Period[] | null; term?: string | null; usePeriods: boolean } | null>(null)
const debug = ref<string>('')
const pasteOpen = ref(false)
const pasteText = ref('')
const busy = ref(false)
const isNative = Capacitor.isNativePlatform()

const grouped = computed(() =>
  WEEKDAY_NAMES.map((n, i) => ({
    name: n,
    list: state.myCourses.filter((c) => c.weekday === i + 1).sort((a, b) => a.start - b.start),
  })).filter((g) => g.list.length),
)

function handleMessage(msg: ImportMessage | null) {
  if (!msg) return
  if (msg.type === 'error' || !msg.rows) {
    debug.value = JSON.stringify(msg, null, 2)
    toast(msg.message || '导入失败', 3500)
    return
  }
  const courses = parseEmapRows(msg.rows)
  if (!courses.length) {
    debug.value = JSON.stringify({ note: '接口有数据但解析为 0 门课', sample: msg.rows.slice(0, 3), log: msg.log }, null, 2)
    toast('读到了数据但没解析出课程，请把调试信息发给开发者', 3500)
    return
  }
  const periods = parseEmapPeriods(msg.periods)
  preview.value = { courses, periods, term: msg.term, usePeriods: !!periods }
}

async function fromJwxt() {
  busy.value = true
  try {
    handleMessage(await importFromJwxt())
  } catch (e) {
    toast((e as Error).message, 4000)
  } finally {
    busy.value = false
  }
}

function fromPaste() {
  try {
    const j = JSON.parse(pasteText.value)
    let rows: unknown = null
    if (Array.isArray(j)) rows = j
    else if (Array.isArray(j.rows)) rows = j.rows
    else if (j.datas) rows = Object.values(j.datas as Record<string, { rows?: unknown[] }>).find((v) => Array.isArray(v?.rows))?.rows
    else if (Array.isArray(j.courses)) {
      preview.value = { courses: j.courses, periods: j.periods ?? null, usePeriods: !!j.periods }
      pasteOpen.value = false
      return
    }
    if (!Array.isArray(rows)) throw new Error('没有找到课表数据')
    pasteOpen.value = false
    handleMessage({ type: 'result', rows: rows as Record<string, unknown>[] })
  } catch (e) {
    toast('无法识别：' + (e as Error).message, 3500)
  }
}

async function confirmImport() {
  if (!preview.value) return
  const p = preview.value
  await guard(async () => {
    await replaceMyCourses(p.courses)
    if (p.usePeriods && p.periods) await updateProfile({ periods: p.periods })
  }, `已导入 ${p.courses.length} 门课 🎉`)
  preview.value = null
}

async function onSave(c: Course) {
  editing.value = null
  await guard(() => saveCourse(c), '已保存')
}
async function onRemove(id: string) {
  editing.value = null
  await guard(() => deleteCourse(id), '已删除')
}

function exportJson() {
  const data = JSON.stringify({ courses: state.myCourses, periods: mySettings.value.periods })
  navigator.clipboard?.writeText(data).then(() => toast('已复制到剪贴板'), () => toast('复制失败'))
}
function copyDebug() {
  navigator.clipboard?.writeText(debug.value).then(() => toast('调试信息已复制，发给开发者吧'), () => toast('复制失败'))
}
</script>

<template>
  <div class="page">
    <div class="page-title">我的课程 <small>{{ state.myCourses.length }} 门</small></div>

    <div class="card import">
      <h3>📥 导入课表</h3>
      <button class="btn block" :disabled="busy" @click="fromJwxt">从南信大教务系统导入</button>
      <p class="muted" style="margin: 8px 2px 10px">
        会打开学校教务网，你自己登录（验证码/短信/扫码都可以），进入教务系统首页后点右下角「💗 导入课表」。账号密码不经过本 App。
        <template v-if="!isNative"><br /><b>当前是浏览器预览，教务导入仅在安卓 App 中可用。</b></template>
      </p>
      <div class="row">
        <button class="btn ghost grow small" @click="editing = 'new'">✍️ 手动添加</button>
        <button class="btn ghost grow small" @click="pasteOpen = true">📋 粘贴数据</button>
        <button class="btn ghost grow small" @click="exportJson">📤 导出</button>
      </div>
    </div>

    <div v-if="debug" class="card">
      <div class="row between"><h3 style="margin: 0">🛠️ 导入调试信息</h3><button class="btn small ghost" @click="debug = ''">关闭</button></div>
      <p class="muted">导入没成功。把下面的信息复制发给开发者，就能针对南信大修好解析。</p>
      <pre class="debug">{{ debug.slice(0, 1500) }}</pre>
      <button class="btn block" @click="copyDebug">复制调试信息</button>
    </div>

    <div v-if="!grouped.length" class="card empty">还没有课程，先导入或手动添加吧～</div>
    <div v-for="g in grouped" :key="g.name" class="card">
      <h3>{{ g.name }}</h3>
      <div v-for="c in g.list" :key="c.id" class="course" @click="editing = c">
        <span class="bar" :style="{ background: c.color }"></span>
        <div class="grow">
          <div class="name">{{ c.name }}</div>
          <div class="muted">第{{ c.start }}-{{ c.end }}节 · {{ describeWeeks(c.weeks) }} · {{ c.room }}</div>
        </div>
        <span class="muted">›</span>
      </div>
    </div>

    <CourseEditor
      v-if="editing"
      :course="editing === 'new' ? null : editing"
      :period-count="mySettings.periods.length"
      @save="onSave"
      @remove="onRemove"
      @close="editing = null"
    />

    <div v-if="pasteOpen" class="sheet-mask" @click.self="pasteOpen = false">
      <div class="sheet">
        <h3 style="margin-top: 0">粘贴课表数据</h3>
        <p class="muted">支持：教务接口返回的 JSON、本 App「导出」的数据（可用来把课表发给另一半备份）。</p>
        <textarea v-model="pasteText" class="input" rows="8" placeholder="在这里粘贴 JSON"></textarea>
        <div class="row" style="margin-top: 10px">
          <button class="btn ghost grow" @click="pasteOpen = false">取消</button>
          <button class="btn grow" @click="fromPaste">识别</button>
        </div>
      </div>
    </div>

    <div v-if="preview" class="sheet-mask">
      <div class="sheet">
        <h3 style="margin-top: 0">识别到 {{ preview.courses.length }} 门课 <small v-if="preview.term" class="muted">{{ preview.term }}</small></h3>
        <div class="card" style="max-height: 45vh; overflow: auto">
          <div v-for="c in preview.courses" :key="c.id" class="course">
            <span class="bar" :style="{ background: c.color }"></span>
            <div class="grow">
              <div class="name">{{ c.name }} <small class="muted">{{ c.teacher }}</small></div>
              <div class="muted">{{ WEEKDAY_NAMES[c.weekday - 1] }} 第{{ c.start }}-{{ c.end }}节 · {{ describeWeeks(c.weeks) }} · {{ c.room }}</div>
            </div>
          </div>
        </div>
        <label v-if="preview.periods" class="row" style="margin-bottom: 10px">
          <input v-model="preview.usePeriods" type="checkbox" />
          <span>同时使用教务系统里的作息时间（{{ preview.periods.length }} 节，第 1 节 {{ preview.periods[0].start }}）</span>
        </label>
        <p class="muted">确认后会<b>替换</b>你现有的全部课程。</p>
        <div class="row">
          <button class="btn ghost grow" @click="preview = null">取消</button>
          <button class="btn grow" @click="confirmImport">确认导入</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.course { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.course:last-child { border-bottom: none; }
.bar { width: 5px; align-self: stretch; border-radius: 3px; }
.name { font-weight: 600; }
.debug { background: #2b2228; color: #ffd9e4; font-size: 11px; padding: 10px; border-radius: 10px; overflow: auto; max-height: 220px; white-space: pre-wrap; word-break: break-all; }
</style>
