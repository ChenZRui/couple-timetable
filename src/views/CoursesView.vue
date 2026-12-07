<script setup lang="ts">
import { computed, ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import CourseEditor from '../components/CourseEditor.vue'
import {
  appendMyCourses, deleteCourse, mySettings, recognizeTimetableImage,
  replaceMyCourses, saveCourse, state, updateProfile,
} from '../store'
import { describeWeeks, WEEKDAY_NAMES } from '../lib/schedule'
import {
  parseAdapterPayload, parseAnyPastedJson,
  type AdapterKind, type ExtendedImportMessage, type SchoolConfig,
} from '../lib/adapters'
import { ADAPTER_LABELS, getSelectedSchoolId, searchSchools, setSelectedSchoolId } from '../lib/schools'
import { importFromJwxt } from '../lib/importer'
import { compressTimetablePhoto, getCustomOcrKey, setCustomOcrKey, type CompressedOcrPhoto } from '../lib/ocr'
import { mergeCourses } from '../lib/nuist'
import type { Course, Period } from '../lib/types'
import { guard, toast } from '../ui'

const editing = ref<Course | null | 'new'>(null)
const preview = ref<{
  courses: Course[]
  periods: Period[] | null
  periodsSource?: string
  term?: string | null
  usePeriods: boolean
  mode?: 'replace' | 'append'
} | null>(null)
const previewEditingIdx = ref<number | null>(null)
const debug = ref<string>('')
const pasteOpen = ref(false)
const pasteText = ref('')
const busy = ref(false)
const isNative = Capacitor.isNativePlatform()

// 拍照 / 截图智能识课表
const ocrOpen = ref(false)
const ocrAppendToPreview = ref(false)
const ocrPhotos = ref<Array<CompressedOcrPhoto & { id: string; name: string }>>([])
const ocrHint = ref('')
const ocrAdvancedOpen = ref(false)
const ocrCustomKey = ref(getCustomOcrKey())
const ocrBusy = ref(false)
const ocrStepText = ref('')
const ocrFileInput = ref<HTMLInputElement | null>(null)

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

function openOcrSheet(appendToCurrentPreview = false) {
  ocrAppendToPreview.value = appendToCurrentPreview
  ocrPhotos.value = []
  ocrStepText.value = ''
  ocrOpen.value = true
}

function triggerOcrPick() {
  ocrFileInput.value?.click()
}

async function onOcrFilesPicked(ev: Event) {
  const input = ev.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  if (!files.length) return
  const remainSlots = Math.max(0, 3 - ocrPhotos.value.length)
  if (!remainSlots) {
    toast('单次最多同时识别 3 张截图')
    return
  }
  const picked = files.slice(0, remainSlots)
  if (files.length > remainSlots) {
    toast('已自动选取前 3 张图片')
  }
  try {
    for (const f of picked) {
      const compressed = await compressTimetablePhoto(f)
      ocrPhotos.value.push({
        ...compressed,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: f.name || '课表截图',
      })
    }
  } catch (e) {
    toast((e as Error).message || '读取图片失败', 3500)
  }
}

function removeOcrPhoto(idx: number) {
  ocrPhotos.value.splice(idx, 1)
}

async function runOcrImport() {
  if (!ocrPhotos.value.length) {
    triggerOcrPick()
    return
  }
  setCustomOcrKey(ocrCustomKey.value)
  ocrBusy.value = true
  try {
    const allCourses: Course[] = []
    let detectedPeriods: Period[] | null = null
    let detectedTerm: string | null = null
    const total = ocrPhotos.value.length

    for (let i = 0; i < total; i++) {
      ocrStepText.value = total > 1 ? `✨ AI 正在识别第 ${i + 1}/${total} 张课表…` : '✨ AI 正在识别课表（约 3~8 秒）…'
      const p = ocrPhotos.value[i]
      const res = await recognizeTimetableImage({
        base64: p.base64,
        mimeType: p.mimeType,
        hint: ocrHint.value.trim(),
        customApiKey: ocrCustomKey.value.trim(),
      })
      allCourses.push(...res.courses)
      if (!detectedPeriods && res.periods) detectedPeriods = res.periods
      if (!detectedTerm && res.term) detectedTerm = res.term
    }

    const merged = mergeCourses(allCourses)
    ocrOpen.value = false

    if (ocrAppendToPreview.value && preview.value) {
      preview.value = {
        ...preview.value,
        courses: mergeCourses([...preview.value.courses, ...merged]),
        periods: preview.value.periods ?? detectedPeriods,
        term: preview.value.term || detectedTerm,
      }
      toast(`已追加识别，当前共 ${preview.value.courses.length} 门课 ✨`)
    } else {
      preview.value = {
        courses: merged,
        periods: detectedPeriods,
        periodsSource: '截图中识别到的作息时间',
        term: detectedTerm,
        usePeriods: !!detectedPeriods,
        mode: 'replace',
      }
      toast(`识别成功，共提取 ${merged.length} 门课 🎉`)
    }
  } catch (e) {
    toast((e as Error).message || '识图失败，请重试', 4200)
  } finally {
    ocrBusy.value = false
    ocrStepText.value = ''
  }
}

function onPreviewCourseSave(updated: Course, syncSameName = false) {
  if (!preview.value || previewEditingIdx.value === null) return
  const oldName = preview.value.courses[previewEditingIdx.value]?.name
  preview.value.courses.splice(previewEditingIdx.value, 1, updated)
  if (syncSameName && oldName) {
    for (const c of preview.value.courses) {
      if (c.name === oldName || c.name === updated.name) c.color = updated.color
    }
  }
  previewEditingIdx.value = null
}

function onPreviewCourseRemove() {
  if (!preview.value || previewEditingIdx.value === null) return
  preview.value.courses.splice(previewEditingIdx.value, 1)
  previewEditingIdx.value = null
}

async function confirmImport() {
  if (!preview.value) return
  const p = preview.value
  const isAppend = p.mode === 'append'
  await guard(async () => {
    if (isAppend) await appendMyCourses(p.courses)
    else await replaceMyCourses(p.courses)
    if (p.usePeriods && p.periods) await updateProfile({ periods: p.periods })
  }, isAppend ? `已合并导入 ${p.courses.length} 门课 🎉` : `已导入 ${p.courses.length} 门课 🎉`)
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
      <button class="btn ocr-btn block" :disabled="busy || ocrBusy" @click="openOcrSheet(false)">
        <span class="ocr-btn-label">📸 拍照 / 截图智能导入</span>
        <span class="ocr-badge">全校通用 · 免配置</span>
      </button>
      <p class="muted" style="margin: 8px 2px 10px">
        支持教务网直连，或直接上传教务截图 / 微信小程序课表 / 纸质课表照片 AI 一键识别（账号密码不经过本 App）。
        <template v-if="selectedSchool.hint"><br />💡 {{ selectedSchool.name }}：{{ selectedSchool.hint }}</template>
        <template v-if="!isNative"><br /><b>当前是浏览器预览，教务网直连需在手机 App 内使用；「📸 拍照/截图导入」可直接体验。</b></template>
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

    <!-- 拍照 / 截图智能识课表抽屉 -->
    <div v-if="ocrOpen" class="sheet-mask" @click.self="!ocrBusy && (ocrOpen = false)">
      <div class="sheet">
        <div class="row between" style="margin-bottom: 8px">
          <h3 style="margin: 0">📸 {{ ocrAppendToPreview ? '补拍截图追加课程' : '拍照 / 截图智能识课表' }}</h3>
          <button class="btn ghost small" :disabled="ocrBusy" @click="ocrOpen = false">关闭</button>
        </div>
        <p class="muted" style="margin: 0 0 10px">
          上传教务网页截图、小程序课表或纸质课表照片（长课表可一次选 2~3 张分段截图自动合并）。识别后可逐门核对修改。
        </p>

        <input
          ref="ocrFileInput"
          type="file"
          accept="image/*"
          multiple
          style="display: none"
          @change="onOcrFilesPicked"
        />

        <div v-if="!ocrPhotos.length" class="ocr-drop" @click="triggerOcrPick">
          <div class="ocr-drop-icon">🖼️</div>
          <div class="ocr-drop-title">点击选择课表截图 / 拍照</div>
          <div class="muted" style="font-size: 12px">支持 JPG / PNG / WebP，最多可同时选 3 张</div>
        </div>

        <div v-else class="ocr-thumbs">
          <div v-for="(p, idx) in ocrPhotos" :key="p.id" class="ocr-thumb">
            <img :src="p.dataUrl" :alt="p.name" />
            <button
              v-if="!ocrBusy"
              type="button"
              class="ocr-thumb-del"
              title="移除此图"
              @click="removeOcrPhoto(idx)"
            >×</button>
          </div>
          <button
            v-if="ocrPhotos.length < 3 && !ocrBusy"
            type="button"
            class="ocr-thumb-add"
            @click="triggerOcrPick"
          >
            <span>＋</span>
            <small>继续加图</small>
          </button>
        </div>

        <div class="field" style="margin-top: 10px">
          <label>补充说明（选填，遇到特殊排版时很有用）</label>
          <input
            v-model="ocrHint"
            class="input"
            :disabled="ocrBusy"
            placeholder="例如：表头第一列是周日 / 一大节等于两小节"
          />
        </div>

        <div class="ocr-adv">
          <button type="button" class="ocr-adv-toggle" @click="ocrAdvancedOpen = !ocrAdvancedOpen">
            {{ ocrAdvancedOpen ? '▾ 收起高级设置' : '▸ 高级设置（已内置免费通道，默认无需填写）' }}
          </button>
          <div v-if="ocrAdvancedOpen" class="field" style="margin-top: 6px">
            <label>自定义 Gemini API Key（选填，留空即使用内置通道）</label>
            <input
              v-model="ocrCustomKey"
              type="password"
              class="input"
              :disabled="ocrBusy"
              placeholder="AIzaSy...（仅保存在本机）"
            />
          </div>
        </div>

        <div class="row" style="margin-top: 12px">
          <button class="btn ghost grow" :disabled="ocrBusy" @click="ocrOpen = false">取消</button>
          <button class="btn grow" :disabled="ocrBusy" @click="runOcrImport">
            {{ ocrBusy ? (ocrStepText || '✨ AI 识别中…') : (ocrPhotos.length ? `✨ 开始识别 (${ocrPhotos.length} 张)` : '📷 选择图片') }}
          </button>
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
        <div class="row between" style="margin-bottom: 6px; align-items: flex-start; gap: 8px">
          <div>
            <h3 style="margin: 0">识别到 {{ preview.courses.length }} 门课</h3>
            <div v-if="preview.term" class="muted" style="font-size: 12px; margin-top: 2px">{{ preview.term }}</div>
          </div>
          <button class="btn ghost small nowrap-btn" @click="openOcrSheet(true)">＋ 补拍追加</button>
        </div>
        <p class="muted" style="margin: 0 0 8px; font-size: 12px">
          💡 点击任意一门课可直接修改节次、教室或周数；点右侧 × 可剔除误识别项。
        </p>
        <div class="card" style="max-height: 42vh; overflow: auto; margin-bottom: 10px">
          <div
            v-for="(c, idx) in preview.courses"
            :key="c.id"
            class="course clickable"
            @click="previewEditingIdx = idx"
          >
            <span class="bar" :style="{ background: c.color }"></span>
            <div class="grow">
              <div class="name">{{ c.name }} <small class="muted">{{ c.teacher }}</small></div>
              <div class="muted">{{ WEEKDAY_NAMES[c.weekday - 1] }} 第{{ c.start }}-{{ c.end }}节 · {{ describeWeeks(c.weeks) }} · {{ c.room || '未填教室' }}</div>
            </div>
            <button class="btn danger small" @click.stop="preview.courses.splice(idx, 1)">×</button>
          </div>
        </div>
        <label v-if="preview.periods" class="row" style="margin-bottom: 8px; font-size: 13px">
          <input v-model="preview.usePeriods" type="checkbox" />
          <span>同时使用{{ preview.periodsSource || '教务作息' }}（{{ preview.periods.length }} 节，第 1 节 {{ preview.periods[0].start }}）</span>
        </label>
        <div v-if="state.myCourses.length" class="mode-switch">
          <button
            type="button"
            class="mode-pill"
            :class="{ on: (preview.mode || 'replace') === 'replace' }"
            @click="preview.mode = 'replace'"
          >覆盖现有课程</button>
          <button
            type="button"
            class="mode-pill"
            :class="{ on: preview.mode === 'append' }"
            @click="preview.mode = 'append'"
          >合并追加到现有课程</button>
        </div>
        <div class="row" style="margin-top: 10px">
          <button class="btn ghost grow" @click="preview = null">取消</button>
          <button class="btn grow" :disabled="!preview.courses.length" @click="confirmImport">
            确认{{ preview.mode === 'append' ? '合并' : '导入' }}（{{ preview.courses.length }} 门）
          </button>
        </div>
      </div>
    </div>

    <CourseEditor
      v-if="preview && previewEditingIdx !== null && preview.courses[previewEditingIdx]"
      :course="preview.courses[previewEditingIdx]"
      :period-count="preview.periods?.length || mySettings.periods.length"
      @save="onPreviewCourseSave"
      @remove="onPreviewCourseRemove"
      @close="previewEditingIdx = null"
    />
  </div>
</template>

<style scoped>
.course { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.course.clickable { cursor: pointer; }
.course:last-child { border-bottom: none; }
.bar { width: 5px; align-self: stretch; border-radius: 3px; }
.name { font-weight: 600; }
.ocr-btn {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  white-space: nowrap;
  background: linear-gradient(135deg, #fff4ea, #ffe8ee);
  color: #c84b6b;
  border: 1.5px solid #f7c5d2;
  box-shadow: 0 4px 12px rgba(235, 118, 148, 0.12);
}
.ocr-btn-label { white-space: nowrap; }
.ocr-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
  flex-shrink: 0;
  background: linear-gradient(135deg, var(--c1), var(--c2));
  color: #fff;
}
.nowrap-btn { white-space: nowrap; flex-shrink: 0; }
.ocr-drop {
  border: 2px dashed var(--line);
  border-radius: 16px;
  padding: 22px 14px;
  text-align: center;
  background: var(--soft);
  cursor: pointer;
}
.ocr-drop-icon { font-size: 28px; margin-bottom: 4px; }
.ocr-drop-title { font-weight: 700; color: var(--ink); margin-bottom: 4px; }
.ocr-thumbs { display: flex; gap: 10px; flex-wrap: wrap; margin: 4px 0; }
.ocr-thumb {
  position: relative;
  width: 86px;
  height: 110px;
  border-radius: 12px;
  overflow: hidden;
  border: 1.5px solid var(--line);
  background: #f9f3f5;
}
.ocr-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ocr-thumb-del {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: none;
  background: rgba(35, 22, 28, 0.72);
  color: #fff;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.ocr-thumb-add {
  width: 86px;
  height: 110px;
  border-radius: 12px;
  border: 1.5px dashed var(--line);
  background: var(--soft);
  color: var(--muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  cursor: pointer;
}
.ocr-thumb-add span { font-size: 22px; font-weight: 700; color: var(--c2); }
.ocr-adv { margin-top: 8px; }
.ocr-adv-toggle {
  background: none;
  border: none;
  padding: 2px 0;
  font-size: 12px;
  color: var(--muted);
  cursor: pointer;
}
.mode-switch {
  display: flex;
  gap: 8px;
  padding: 4px;
  background: var(--soft);
  border-radius: 12px;
}
.mode-pill {
  flex: 1;
  border: none;
  background: transparent;
  padding: 7px 10px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
}
.mode-pill.on {
  background: #fff;
  color: var(--c2);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.06);
}
.debug { background: #2b2228; color: #ffd9e4; font-size: 11px; padding: 10px; border-radius: 10px; overflow: auto; max-height: 220px; white-space: pre-wrap; word-break: break-all; }
.school-list { max-height: 42vh; overflow: auto; margin-top: 10px; }
.school-item { display: flex; align-items: center; gap: 8px; padding: 10px 8px; border-bottom: 1px solid var(--line); border-radius: 10px; }
.school-item.on { background: var(--soft); }
.check { color: var(--c2); font-weight: 800; font-size: 16px; }
.custom-box { margin-top: 12px; padding-top: 10px; border-top: 1px dashed var(--line); }
</style>
