<script setup lang="ts">
import { computed, ref } from 'vue'
import CourseEditor from '../components/CourseEditor.vue'
import {
  deleteCourse, mySettings, partnerSettings, partnerView, recolorCourse, saveCourse,
  setMergedSideColor, setTimetableBg, setTimetableBgOpacity, state, timetableBg,
} from '../store'
import { compressTimetableBg } from '../lib/avatars'
import { COURSE_COLORS, commonFree, coursesOn, dateOf, describeWeeks, maxWeek, resolveWeekBlockColor, weekOf, WEEKDAY_NAMES } from '../lib/schedule'
import type { Course, Period } from '../lib/types'
import { guard, toast } from '../ui'

const ROW = 58
const settings = mySettings
const current = computed(() => weekOf(settings.value.termStart, new Date()))
const week = ref(Math.max(1, current.value))
const mode = ref<'me' | 'ta' | 'both'>(partnerView.value ? 'both' : 'me')
const detail = ref<{ c: Course; side: 'me' | 'ta'; who: string; periods: Period[] } | null>(null)
const editingCourse = ref<Course | null>(null)
const colorPickerSide = ref<'me' | 'ta' | null>(null)
const bgSheetOpen = ref(false)
const bgFileInput = ref<HTMLInputElement | null>(null)

const hasBg = computed(() => !!timetableBg.value)
const bgOpacity = computed(() => state.prefs.timetableBgOpacity ?? 0.34)
const bgLayerStyle = computed(() =>
  timetableBg.value
    ? { backgroundImage: `url(${timetableBg.value})`, opacity: String(bgOpacity.value) }
    : {},
)

const mergedMeBg = computed(() => state.prefs.mergedMeColor || 'var(--c1)')
const mergedTaBg = computed(() => state.prefs.mergedTaColor || 'var(--partner)')
const activeMergedColor = computed(() => (side: 'me' | 'ta') =>
  side === 'me' ? state.prefs.mergedMeColor : state.prefs.mergedTaColor,
)
const sideLabel = (side: 'me' | 'ta') =>
  side === 'me' ? state.me.nickname || '我' : partnerView.value?.profile.nickname || 'TA'

const periods = computed(() => settings.value.periods)
const total = computed(() => Math.max(maxWeek(state.myCourses), maxWeek(partnerView.value?.courses ?? [])))
const taCourses = computed(() => partnerView.value?.courses ?? [])

const showWeekend = computed(() => {
  const all = [...state.myCourses, ...(mode.value !== 'me' ? taCourses.value : [])]
  return all.some((c) => c.weekday >= 6 && c.weeks.includes(week.value))
})
const days = computed(() => (showWeekend.value ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5]))

function dateLabel(d: number) {
  const dt = dateOf(settings.value.termStart, week.value, d)
  return `${dt.getMonth() + 1}/${dt.getDate()}`
}
const todayWd = computed(() => (week.value === current.value ? ((new Date().getDay() + 6) % 7) + 1 : 0))

interface Block { c: Course; side: 'me' | 'ta'; style: Record<string, string> }

function blocks(day: number): Block[] {
  const out: Block[] = []
  const half = mode.value === 'both'
  const add = (list: Course[], side: 'me' | 'ta') => {
    for (const c of coursesOn(list, week.value, day)) {
      out.push({
        c, side,
        style: {
          top: `${(c.start - 1) * ROW + 2}px`,
          height: `${(c.end - c.start + 1) * ROW - 4}px`,
          left: half && side === 'ta' ? '50%' : '2px',
          width: half ? 'calc(50% - 3px)' : 'calc(100% - 4px)',
          background: resolveWeekBlockColor({
            mode: mode.value,
            side,
            courseColor: c.color,
            mergedMeColor: state.prefs.mergedMeColor,
            mergedTaColor: state.prefs.mergedTaColor,
          }),
        },
      })
    }
  }
  if (mode.value !== 'ta') add(state.myCourses, 'me')
  if (mode.value !== 'me') add(taCourses.value, 'ta')
  return out
}

function freeBlocks(day: number) {
  if (mode.value !== 'both' || !partnerView.value) return []
  return commonFree(state.myCourses, taCourses.value, week.value, day, periods.value.length).map((b) => ({
    top: `${(b.start - 1) * ROW}px`,
    height: `${(b.end - b.start + 1) * ROW}px`,
  }))
}

function open(b: Block) {
  detail.value = {
    c: b.c,
    side: b.side,
    who: b.side === 'me' ? state.me.nickname || '我' : partnerView.value?.profile.nickname || 'TA',
    periods: b.side === 'me' ? mySettings.value.periods : partnerSettings.value.periods,
  }
}

async function quickRecolor(color: string) {
  if (!detail.value || detail.value.side !== 'me') return
  const id = detail.value.c.id
  detail.value.c.color = color
  await guard(() => recolorCourse(id, color, true), '已换色 🎨')
}

function updateMergedColor(side: 'me' | 'ta', color: string) {
  setMergedSideColor(side, color)
  toast(color ? `已更新「${sideLabel(side)}」的合并课表颜色 🎨` : `已恢复「${sideLabel(side)}」默认颜色`)
}

async function onBgFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const dataUrl = await compressTimetableBg(file)
    setTimetableBg(dataUrl)
    toast('课表背景已更换 🖼️')
  } catch (err) {
    toast('背景设置失败：' + ((err as Error).message || err), 3500)
  }
}

function clearTimetableBg() {
  setTimetableBg('')
  toast('已恢复默认纯色背景')
}

function editFromDetail() {
  if (!detail.value || detail.value.side !== 'me') return
  editingCourse.value = detail.value.c
  detail.value = null
}

async function onEditSave(c: Course, syncSameName: boolean) {
  editingCourse.value = null
  await guard(() => saveCourse(c, syncSameName), '已保存 ✨')
}

async function onEditRemove(id: string) {
  editingCourse.value = null
  await guard(() => deleteCourse(id), '已删除')
}
</script>

<template>
  <div class="page wk">
    <div class="top row between">
      <div class="row">
        <button class="btn ghost small" :disabled="week <= 1" @click="week--">‹</button>
        <div class="wk-title" @click="week = Math.max(1, current)">
          第 {{ week }} 周
          <small v-if="week !== current" class="muted">（点回本周）</small>
          <small v-else class="muted">本周</small>
        </div>
        <button class="btn ghost small" :disabled="week >= total" @click="week++">›</button>
      </div>
      <div class="row" style="gap: 6px">
        <div class="seg">
          <button :class="{ on: mode === 'me' }" @click="mode = 'me'">我</button>
          <button :class="{ on: mode === 'ta' }" :disabled="!partnerView" @click="mode = 'ta'">TA</button>
          <button :class="{ on: mode === 'both' }" :disabled="!partnerView" @click="mode = 'both'">合并</button>
        </div>
        <button
          type="button"
          class="bg-trigger"
          :class="{ active: hasBg }"
          title="自定义课表背景"
          @click="bgSheetOpen = true"
        >🖼️</button>
      </div>
    </div>
    <div v-if="mode === 'both'" class="legend muted">
      <button type="button" class="legend-btn" @click="colorPickerSide = 'me'">
        <i :style="{ background: mergedMeBg }"></i>{{ state.me.nickname || '我' }}
      </button>
      <button type="button" class="legend-btn" @click="colorPickerSide = 'ta'">
        <i :style="{ background: mergedTaBg }"></i>{{ partnerView?.profile.nickname || 'TA' }}
      </button>
      <span><i class="free"></i>共同空闲</span>
      <span class="legend-hint">点名字改色</span>
    </div>

    <div class="grid" :class="{ 'has-bg': hasBg }">
      <div v-if="hasBg" class="grid-bg" :style="bgLayerStyle" aria-hidden="true"></div>
      <div class="head">
        <div class="tcol"></div>
        <div v-for="d in days" :key="d" class="dh" :class="{ today: d === todayWd }">
          <div>{{ WEEKDAY_NAMES[d - 1] }}</div>
          <small>{{ dateLabel(d) }}</small>
        </div>
      </div>
      <div class="body">
        <div class="tcol">
          <div v-for="(p, i) in periods" :key="i" class="tc" :style="{ height: ROW + 'px' }">
            <b>{{ i + 1 }}</b>
            <small>{{ p.start }}</small>
            <small class="pe">{{ p.end }}</small>
          </div>
        </div>
        <div v-for="d in days" :key="d" class="day" :class="{ today: d === todayWd }" :style="{ height: periods.length * ROW + 'px' }">
          <div v-for="(f, i) in freeBlocks(d)" :key="'f' + i" class="free-bg" :style="f"></div>
          <div v-for="b in blocks(d)" :key="b.side + b.c.id" class="blk" :style="b.style" @click="open(b)">
            <div class="bn">{{ b.c.name }}</div>
            <div class="br">{{ b.c.room }}</div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="detail" class="sheet-mask" @click.self="detail = null">
      <div class="sheet detail-sheet">
        <div class="fox-banner">
          <div class="fox-banner-text">
            <span class="fox-owner-pill">🦊 {{ detail.who }} 的课</span>
            <h2 class="fox-course-title">{{ detail.c.name }}</h2>
          </div>
          <!-- 枫叶 × 赤狐原创矢量插画 -->
          <svg class="fox-art" viewBox="0 0 116 86" fill="none" aria-hidden="true">
            <!-- 飘落枫叶（远景） -->
            <path d="M18 16l2.5 5 5.2-.8-3.6 3.8 1.5 5-4.8-2.2-4.4 2.7 1.1-5.1-3.9-3.5 5.2.4L18 16z" fill="#e86a33" opacity="0.28" />
            <path d="M98 10l2 4.2 4.4-.7-3 3.2 1.2 4.2-4-1.8-3.7 2.2.9-4.3-3.2-2.9 4.4.3L98 10z" fill="#d94e2a" opacity="0.34" />
            <path d="M102 58l1.8 3.6 3.8-.5-2.6 2.8 1 3.6-3.4-1.6-3.2 1.9.8-3.7-2.8-2.5 3.8.2L102 58z" fill="#f09a3e" opacity="0.45" />
            <!-- 蓬松赤狐尾巴 -->
            <path d="M36 74c-11-2-17-12-13-22 3-8 12-11 19-7 5 3 8 10 9 18-5 7-9 12-15 11z" fill="#e86a33" />
            <path d="M24 55c-2-5 1-10 6-11 3 4 4 9 1 13-3 1-5 0-7-2z" fill="#fff6ec" />
            <!-- 赤狐身体 -->
            <path d="M44 76c0-14 8-24 20-24s20 10 20 24H44z" fill="#ef7a3c" />
            <path d="M55 76c0-9 4-15 9-15s9 6 9 15H55z" fill="#fff7ee" />
            <!-- 赤狐尖耳 -->
            <path d="M46 39L41 18l16 11-11 10z" fill="#e86a33" />
            <path d="M46.5 34L44 22.5l9.5 6.8-7 4.7z" fill="#ffd9c4" />
            <path d="M82 39l5-21-16 11 11 10z" fill="#e86a33" />
            <path d="M81.5 34l2.5-11.5-9.5 6.8 7 4.7z" fill="#ffd9c4" />
            <!-- 赤狐脑袋 -->
            <path d="M41 44c0-11 10-19 23-19s23 8 23 19c0 10-9 17-23 17S41 54 41 44z" fill="#ef7a3c" />
            <!-- 奶油色脸颊 -->
            <path d="M42 48c4-5 11-5 15 0 2 3 4 9 7 13-11 0-19-5-22-13z" fill="#fff7ee" />
            <path d="M86 48c-4-5-11-5-15 0-2 3-4 9-7 13 11 0 19-5 22-13z" fill="#fff7ee" />
            <!-- 眉眼与鼻尖 -->
            <circle cx="54" cy="43" r="2.6" fill="#3a231c" />
            <circle cx="53.2" cy="42.1" r="0.9" fill="#fff" />
            <circle cx="74" cy="43" r="2.6" fill="#3a231c" />
            <circle cx="73.2" cy="42.1" r="0.9" fill="#fff" />
            <ellipse cx="49" cy="48.5" rx="3.2" ry="1.8" fill="#ff9e85" opacity="0.55" />
            <ellipse cx="79" cy="48.5" rx="3.2" ry="1.8" fill="#ff9e85" opacity="0.55" />
            <path d="M61 49.5c0-1.4 1.3-2.2 3-2.2s3 .8 3 2.2c0 1.4-1.5 2.7-3 2.7s-3-1.3-3-2.7z" fill="#3a231c" />
            <path d="M60.5 54c1.3 1.5 2.4 1.8 3.5.7 1.1 1.1 2.2.8 3.5-.7" stroke="#5b3529" stroke-width="1.4" stroke-linecap="round" />
            <!-- 狐狸头顶小枫叶 -->
            <path d="M77 25c3-4 7-5 10-2-1 3-3 6-7 6 1 2 0 4-2 5-1-2-2-4-1-6-2 0-4-1-5-3 2-1 4-1 5 0z" fill="#d94e2a" />
          </svg>
        </div>

        <div class="card detail-info-card">
          <div class="detail-row">
            <span class="detail-ico">🕐</span>
            <span>{{ WEEKDAY_NAMES[detail.c.weekday - 1] }} 第 {{ detail.c.start }}-{{ detail.c.end }} 节（{{ detail.periods[detail.c.start - 1]?.start }} - {{ detail.periods[detail.c.end - 1]?.end }}）</span>
          </div>
          <div class="detail-row">
            <span class="detail-ico">📍</span>
            <span>{{ detail.c.room || '未填写教室' }}</span>
          </div>
          <div class="detail-row">
            <span class="detail-ico">👩‍🏫</span>
            <span>{{ detail.c.teacher || '未填写老师' }}</span>
          </div>
          <div class="detail-row">
            <span class="detail-ico">🗓️</span>
            <span>{{ describeWeeks(detail.c.weeks) }}</span>
          </div>
          <!-- 卡片右下角淡雅枫叶水印 -->
          <svg class="maple-wm" viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <path d="M24 5l4 10 10-3-6 9 6 7-11-2-2 10h-2l-2-10-11 2 6-7-6-9 10 3 4-10z" fill="#d9532f" />
            <path d="M24 34v9" stroke="#d9532f" stroke-width="2.2" stroke-linecap="round" />
          </svg>
        </div>

        <div v-if="mode === 'both'" class="card">
          <div class="row between" style="margin-bottom: 8px; gap: 8px">
            <div class="muted">🎨 改「{{ detail.who }}」合并课表颜色</div>
            <button
              v-if="activeMergedColor(detail.side)"
              type="button"
              class="reset-link"
              @click="updateMergedColor(detail.side, '')"
            >恢复默认</button>
          </div>
          <div class="chips">
            <button
              v-for="col in COURSE_COLORS"
              :key="col"
              class="cdot"
              :class="{ on: activeMergedColor(detail.side) === col }"
              :style="{ background: col }"
              @click="updateMergedColor(detail.side, col)"
            ></button>
            <label
              class="cdot custom-cdot"
              :style="{ background: activeMergedColor(detail.side) || (detail.side === 'me' ? '#ff7aa2' : '#6ec5ff') }"
              title="自定义颜色"
            >
              <span>+</span>
              <input
                type="color"
                :value="activeMergedColor(detail.side) || (detail.side === 'me' ? '#ff7aa2' : '#6ec5ff')"
                style="opacity: 0; position: absolute; inset: 0; cursor: pointer"
                @change="updateMergedColor(detail.side, ($event.target as HTMLInputElement).value)"
              />
            </label>
          </div>
        </div>
        <div v-else-if="detail.side === 'me'" class="card">
          <div class="muted" style="margin-bottom: 8px">🎨 快捷换颜色（同名课程同步更新）</div>
          <div class="chips">
            <button v-for="col in COURSE_COLORS" :key="col" class="cdot" :class="{ on: detail.c.color === col }" :style="{ background: col }" @click="quickRecolor(col)"></button>
            <label class="cdot custom-cdot" :style="{ background: detail.c.color || '#ff8fab' }" title="自定义颜色">
              <span>+</span>
              <input type="color" :value="detail.c.color || '#ff8fab'" style="opacity: 0; position: absolute; inset: 0; cursor: pointer" @change="quickRecolor(($event.target as HTMLInputElement).value)" />
            </label>
          </div>
        </div>
        <div class="row">
          <button v-if="detail.side === 'me'" class="btn grow" @click="editFromDetail">✏️ 编辑课程</button>
          <button class="btn ghost grow" @click="detail = null">关闭</button>
        </div>
      </div>
    </div>

    <!-- 自定义课表背景弹窗 -->
    <div v-if="bgSheetOpen" class="sheet-mask" @click.self="bgSheetOpen = false">
      <div class="sheet">
        <div class="muted">个性化课表</div>
        <h3 style="margin: 4px 0 12px">🖼️ 自定义课表背景</h3>
        <div class="card">
          <div v-if="hasBg" class="bg-preview-wrap">
            <img :src="timetableBg" alt="课表背景预览" class="bg-preview-img" :style="{ opacity: bgOpacity }" />
            <div class="bg-preview-badge">
              <div class="bg-preview-course">示例课程 · 高等数学</div>
            </div>
          </div>
          <div v-else class="muted" style="text-align: center; padding: 14px 0">
            上传一张喜欢的照片作为课表底图，课程卡片会自动保持清晰不遮挡 ✨
          </div>
          <input
            ref="bgFileInput"
            type="file"
            accept="image/*"
            style="display: none"
            @change="onBgFileChange"
          />
          <button class="btn block" style="margin-top: 10px" @click="bgFileInput?.click()">
            {{ hasBg ? '📷 更换背景图片' : '📷 从相册选择图片' }}
          </button>
        </div>
        <div v-if="hasBg" class="card">
          <div class="row between" style="margin-bottom: 8px">
            <span class="muted">背景显示浓度（避免遮挡课程）</span>
            <b style="font-size: 13px; color: var(--c2)">{{ Math.round(bgOpacity * 100) }}%</b>
          </div>
          <input
            type="range"
            min="0.12"
            max="0.72"
            step="0.02"
            :value="bgOpacity"
            style="width: 100%; accent-color: var(--c1)"
            @input="setTimetableBgOpacity(Number(($event.target as HTMLInputElement).value))"
          />
        </div>
        <div class="row">
          <button v-if="hasBg" class="btn danger grow" @click="clearTimetableBg">清除背景</button>
          <button class="btn ghost grow" @click="bgSheetOpen = false">完成</button>
        </div>
      </div>
    </div>

    <div v-if="colorPickerSide" class="sheet-mask" @click.self="colorPickerSide = null">
      <div class="sheet">
        <div class="muted">合并课表专属配色</div>
        <h3 style="margin: 4px 0 12px">🎨 选择「{{ sideLabel(colorPickerSide) }}」的颜色</h3>
        <div class="card">
          <div class="chips">
            <button
              v-for="col in COURSE_COLORS"
              :key="col"
              class="cdot"
              :class="{ on: activeMergedColor(colorPickerSide) === col }"
              :style="{ background: col }"
              @click="updateMergedColor(colorPickerSide, col)"
            ></button>
            <label
              class="cdot custom-cdot"
              :style="{ background: activeMergedColor(colorPickerSide) || (colorPickerSide === 'me' ? '#ff7aa2' : '#6ec5ff') }"
              title="自定义颜色"
            >
              <span>+</span>
              <input
                type="color"
                :value="activeMergedColor(colorPickerSide) || (colorPickerSide === 'me' ? '#ff7aa2' : '#6ec5ff')"
                style="opacity: 0; position: absolute; inset: 0; cursor: pointer"
                @change="updateMergedColor(colorPickerSide, ($event.target as HTMLInputElement).value)"
              />
            </label>
          </div>
        </div>
        <div class="row">
          <button
            v-if="activeMergedColor(colorPickerSide)"
            class="btn ghost grow"
            @click="updateMergedColor(colorPickerSide, '')"
          >恢复默认</button>
          <button class="btn grow" @click="colorPickerSide = null">完成</button>
        </div>
      </div>
    </div>

    <CourseEditor
      v-if="editingCourse"
      :course="editingCourse"
      :period-count="mySettings.periods.length"
      @save="onEditSave"
      @remove="onEditRemove"
      @close="editingCourse = null"
    />
  </div>
</template>

<style scoped>
.wk { padding-left: 6px; padding-right: 6px; }
.top { padding: 0 6px 8px; flex-wrap: wrap; gap: 8px; }
.wk-title { font-weight: 700; font-size: 17px; min-width: 70px; text-align: center; }
.wk-title small { display: block; font-size: 11px; font-weight: 400; }
.legend { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 0 8px 8px; }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
.legend i.free { background: repeating-linear-gradient(45deg, var(--soft), var(--soft) 3px, #fff 3px, #fff 6px); border: 1px solid var(--c1); }
.legend-btn { display: inline-flex; align-items: center; border: 1px solid var(--line); background: var(--card); color: var(--text); border-radius: 999px; padding: 3px 9px; font-size: 12px; font-weight: 600; }
.legend-btn i { margin-right: 5px; }
.legend-hint { font-size: 11px; margin-left: auto; opacity: 0.78; }
.reset-link { border: none; background: transparent; color: var(--c2); font-size: 12px; font-weight: 600; padding: 0; white-space: nowrap; flex-shrink: 0; }
.bg-trigger { width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--line); background: var(--card); display: inline-flex; align-items: center; justify-content: center; font-size: 15px; flex-shrink: 0; }
.bg-trigger.active { border-color: var(--c1); background: var(--soft); }
.grid { position: relative; background: var(--card); border-radius: 14px; overflow: hidden; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04); }
.grid-bg { position: absolute; inset: 0; z-index: 0; background-size: cover; background-position: center; pointer-events: none; }
.head, .body { display: flex; position: relative; z-index: 1; }
.head { border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--card); z-index: 3; }
.grid.has-bg .head { background: rgba(255, 255, 255, 0.86); backdrop-filter: blur(6px); }
.grid.has-bg .body .tcol { background: rgba(255, 255, 255, 0.72); }
.tcol { width: 38px; flex: none; }
.dh { flex: 1; text-align: center; padding: 6px 0; font-size: 12px; }
.dh small { color: var(--muted); font-size: 10px; }
.dh.today { color: var(--c2); font-weight: 700; }
.tc { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; border-bottom: 1px dashed var(--line); font-size: 11px; line-height: 1.15; }
.tc small { font-size: 9px; color: var(--muted); }
.tc small.pe { opacity: 0.72; }
.day { flex: 1; position: relative; border-left: 1px solid var(--line); min-width: 0;
  background-image: repeating-linear-gradient(to bottom, transparent 0, transparent 57px, var(--line) 57px, var(--line) 58px); }
.day.today { background-color: color-mix(in srgb, var(--soft) 55%, transparent); }
.free-bg { position: absolute; left: 0; right: 0; z-index: 1; background: repeating-linear-gradient(45deg, var(--soft), var(--soft) 5px, transparent 5px, transparent 10px); border-left: 2px solid var(--c1); opacity: 0.88; }
.blk { position: absolute; z-index: 2; border-radius: 7px; padding: 3px 4px; color: #fff; overflow: hidden; font-size: 11px; line-height: 1.25; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.16); }
.bn { font-weight: 700; word-break: break-all; }
.br { opacity: 0.92; font-size: 10px; word-break: break-all; margin-top: 2px; }
.cdot { width: 26px; height: 26px; border-radius: 50%; border: 2.5px solid #fff; box-shadow: 0 0 0 1px var(--line); }
.cdot.on { box-shadow: 0 0 0 2px var(--text); transform: scale(1.1); }
.custom-cdot { position: relative; display: inline-grid; place-items: center; color: #fff; font-weight: 800; font-size: 14px; overflow: hidden; }
.detail-sheet { background: linear-gradient(180deg, #fffaf6 0%, var(--bg) 42%); }
.fox-banner {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 14px;
  margin-bottom: 12px;
  border-radius: 16px;
  background: linear-gradient(135deg, #fff4ea 0%, #ffe6d6 55%, #fff0e3 100%);
  border: 1px solid #f6d4be;
  overflow: hidden;
}
.fox-banner-text { min-width: 0; flex: 1; }
.fox-owner-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid #f4ccb4;
  color: #b54924;
  font-size: 12px;
  font-weight: 700;
}
.fox-course-title {
  margin: 8px 0 0;
  font-size: 20px;
  line-height: 1.28;
  color: #3a231c;
  word-break: break-word;
}
.fox-art { width: 96px; height: 72px; flex-shrink: 0; margin: -4px -4px -10px 0; }
.detail-info-card { position: relative; overflow: hidden; border: 1px solid #f5e2d8; }
.detail-row { display: flex; align-items: center; gap: 8px; font-size: 14px; line-height: 1.45; }
.detail-row + .detail-row { margin-top: 8px; }
.detail-ico {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  background: #fff3ea;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  flex-shrink: 0;
}
.maple-wm { position: absolute; right: 8px; bottom: 4px; width: 46px; height: 46px; opacity: 0.14; pointer-events: none; }
.bg-preview-wrap {
  position: relative;
  height: 128px;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid var(--line);
  background: #fff;
}
.bg-preview-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.bg-preview-badge { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; }
.bg-preview-course {
  background: var(--c1);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  padding: 6px 12px;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
}
</style>
