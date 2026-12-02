<script setup lang="ts">
import { computed, ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import CourseEditor from '../components/CourseEditor.vue'
import { deleteCourse, mySettings, replaceMyCourses, saveCourse, state, updateProfile } from '../store'
import { describeWeeks, WEEKDAY_NAMES } from '../lib/schedule'
import {
  parseAdapterPayload, parseAnyPastedJson,
  type AdapterKind, type ExtendedImportMessage, type SchoolConfig,
} from '../lib/adapters'
import { ADAPTER_LABELS, getSelectedSchoolId, searchSchools, setSelectedSchoolId } from '../lib/schools'
import { importFromJwxt } from '../lib/importer'
import type { Course, Period } from '../lib/types'
import { guard, toast } from '../ui'

const editing = ref<Course | null | 'new'>(null)
const preview = ref<{
  courses: Course[]
  periods: Period[] | null
  periodsSource?: string
  term?: string | null
  usePeriods: boolean
} | null>(null)
const debug = ref<string>('')
const pasteOpen = ref(false)
const pasteText = ref('')
const busy = ref(false)
const isNative = Capacitor.isNativePlatform()

// 学校选择
const selectedSchoolId = ref(getSelectedSchoolId())
const schoolPickerOpen = ref(false)
const schoolQuery = ref('')
const customOpen = ref(false)
const customUrl = ref('')
const customAdapter = ref<AdapterKind>('generic')

const selectedSchool = computed<SchoolConfig>(
  () => state.schools.find((s) => s.id === selectedSchoolId.value) ?? state.schools[0],
)
const filteredSchools = computed(() => searchSchools(state.schools, schoolQuery.value))

function pickSchool(s: SchoolConfig) {
  selectedSchoolId.value = s.id
  setSelectedSchoolId(s.id)
  schoolPickerOpen.value = false
  toast(`已切换到 ${s.name}`)
}

const grouped = computed(() =>
  WEEKDAY_NAMES.map((n, i) => ({
    name: n,
    list: state.myCourses.filter((c) => c.weekday === i + 1).sort((a, b) => a.start - b.start),
  })).filter((g) => g.list.length),
)

function handleMessage(msg: ExtendedImportMessage | null, school: SchoolConfig) {
  if (!msg) return
  if (msg.type === 'error' || !msg.rows) {
    debug.value = JSON.stringify({ school: school.name, adapter: school.adapter, ...msg }, null, 2)
    toast(msg.message || '导入失败', 3500)
    return
  }
  const res = parseAdapterPayload(msg, school.adapter)
  if (!res.courses.length) {
    debug.value = JSON.stringify(
      { school: school.name, note: '接口有数据但解析为 0 门课', sample: msg.rows.slice(0, 3), log: msg.log },
      null,
      2,
    )
    toast('读到了数据但没解析出课程，请把调试信息发给开发者', 3500)
    return
  }
  const fallbackPeriods = !res.periods && school.periods ? school.periods : null
  preview.value = {
    courses: res.courses,
    periods: res.periods ?? fallbackPeriods,
    periodsSource: res.periods ? '教务系统里的作息' : `${school.shortName || school.name}默认作息`,
    term: res.term,
    usePeriods: !!res.periods,
  }
}

async function fromJwxt(school: SchoolConfig = selectedSchool.value) {
  busy.value = true
  try {
    handleMessage(await importFromJwxt(school), school)
  } catch (e) {
    toast((e as Error).message, 4000)
  } finally {
    busy.value = false
  }
}

async function fromCustomUrl() {
  const url = customUrl.value.trim()
  if (!/^https?:\/\//i.test(url)) return toast('请输入以 http:// 或 https:// 开头的教务网址')
  const customSchool: SchoolConfig = {
    id: 'custom',
    name: '自定义教务网',
    adapter: customAdapter.value,
    url,
  }
  schoolPickerOpen.value = false
  await fromJwxt(customSchool)
}

function fromPaste() {
  try {
    const res = parseAnyPastedJson(pasteText.value)
    pasteOpen.value = false
    preview.value = {
      courses: res.courses,
      periods: res.periods,
      periodsSource: '粘贴数据里的作息',
      usePeriods: !!res.periods,
    }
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

async function onSave(c: Course, syncSameName = false) {
  editing.value = null
  await guard(() => saveCourse(c, syncSameName), '已保存 ✨')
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
      <div class="row between" style="margin-bottom: 10px">
        <h3 style="margin: 0">📥 导入课表</h3>
        <button class="btn ghost small" @click="schoolPickerOpen = true">🏫 {{ selectedSchool.shortName || selectedSchool.name }} ▾</button>
      </div>
      <button class="btn block" :disabled="busy" @click="fromJwxt()">
        从{{ selectedSchool.shortName || selectedSchool.name }}教务系统导入
      </button>
      <p class="muted" style="margin: 8px 2px 10px">
        支持金智 EMAP / 正方 / 强智及自定义教务网登录导入，进入教务页后点右下角「💗 导入课表」。账号密码不经过本 App。
        <template v-if="selectedSchool.hint"><br />💡 {{ selectedSchool.name }}：{{ selectedSchool.hint }}</template>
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
      <p class="muted">导入没成功。把下面的信息复制发给开发者，就能针对该校修好解析。</p>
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

    <!-- 学校选择抽屉 -->
    <div v-if="schoolPickerOpen" class="sheet-mask" @click.self="schoolPickerOpen = false">
      <div class="sheet">
        <div class="row between" style="margin-bottom: 10px">
          <h3 style="margin: 0">🏫 选择学校</h3>
          <button class="btn ghost small" @click="schoolPickerOpen = false">关闭</button>
        </div>
        <input v-model="schoolQuery" class="input" placeholder="搜索学校名称、简称或省份（如 南信大 / 江苏）" />
        <div class="school-list">
          <div
            v-for="s in filteredSchools"
            :key="s.id"
            class="school-item"
            :class="{ on: s.id === selectedSchool.id }"
            @click="pickSchool(s)"
          >
            <div class="grow">
              <div class="name">{{ s.name }}</div>
              <div class="muted">{{ s.province || '全国' }} · {{ ADAPTER_LABELS[s.adapter] }}</div>
            </div>
            <span v-if="s.id === selectedSchool.id" class="check">✓</span>
          </div>
          <div v-if="!filteredSchools.length" class="muted" style="text-align: center; padding: 14px">
            没找到对应学校？可在下方输入自定义教务网址直接导入。
          </div>
        </div>

        <div class="custom-box">
          <button class="btn ghost small block" @click="customOpen = !customOpen">
            {{ customOpen ? '收起自定义教务网' : '🌐 没找到我的学校？输入自定义教务网址' }}
          </button>
          <template v-if="customOpen">
            <div class="field" style="margin-top: 8px">
              <label>教务系统网址</label>
              <input v-model="customUrl" class="input" placeholder="https://jwxt.xxx.edu.cn/..." />
            </div>
            <div class="field">
              <label>教务系统类型</label>
              <select v-model="customAdapter" class="input">
                <option value="zf">正方教务（最常见）</option>
                <option value="qz">强智教务</option>
                <option value="emap">金智 EMAP</option>
                <option value="generic">不确定 / 通用表格自动识别</option>
              </select>
            </div>
            <button class="btn block small" @click="fromCustomUrl">打开并导入</button>
          </template>
        </div>
      </div>
    </div>

    <div v-if="pasteOpen" class="sheet-mask" @click.self="pasteOpen = false">
      <div class="sheet">
        <h3 style="margin-top: 0">粘贴课表数据</h3>
        <p class="muted">支持：金智/正方教务接口返回的 JSON、本 App「导出」的数据。</p>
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
          <div v-for="(c, idx) in preview.courses" :key="c.id" class="course">
            <span class="bar" :style="{ background: c.color }"></span>
            <div class="grow">
              <div class="name">{{ c.name }} <small class="muted">{{ c.teacher }}</small></div>
              <div class="muted">{{ WEEKDAY_NAMES[c.weekday - 1] }} 第{{ c.start }}-{{ c.end }}节 · {{ describeWeeks(c.weeks) }} · {{ c.room }}</div>
            </div>
            <button class="btn danger small" @click="preview.courses.splice(idx, 1)">×</button>
          </div>
        </div>
        <label v-if="preview.periods" class="row" style="margin-bottom: 10px">
          <input v-model="preview.usePeriods" type="checkbox" />
          <span>同时使用{{ preview.periodsSource || '教务作息' }}（{{ preview.periods.length }} 节，第 1 节 {{ preview.periods[0].start }}）</span>
        </label>
        <p class="muted">确认后会<b>替换</b>你现有的全部课程。</p>
        <div class="row">
          <button class="btn ghost grow" @click="preview = null">取消</button>
          <button class="btn grow" :disabled="!preview.courses.length" @click="confirmImport">确认导入</button>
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
.school-list { max-height: 42vh; overflow: auto; margin-top: 10px; }
.school-item { display: flex; align-items: center; gap: 8px; padding: 10px 8px; border-bottom: 1px solid var(--line); border-radius: 10px; }
.school-item.on { background: var(--soft); }
.check { color: var(--c2); font-weight: 800; font-size: 16px; }
.custom-box { margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--line); }
</style>
