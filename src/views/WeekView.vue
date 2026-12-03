<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CourseEditor from '../components/CourseEditor.vue'
import {
  deleteCourse, mySettings, partnerSettings, partnerView, recolorCourse, saveCourse,
  setMergedSideColor, setTimetableBg, setTimetableBgOpacity, state, timetableBg,
} from '../store'
import { averageRegionLuminance, compressTimetableBg, sampleImageLuminanceGrid } from '../lib/avatars'
import {
  COURSE_COLORS, TRANSPARENT_COURSE_COLOR, commonFree, coursesOn, dateOf, describeWeeks,
  isTransparentCourseColor, maxWeek, resolveAdaptiveTransparentStyle, resolveWeekBlockColor,
  weekOf, WEEKDAY_NAMES,
} from '../lib/schedule'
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
const bgLumGrid = ref<number[][] | null>(null)
const headerGirlSrc = './popup-header-girl.webp'

watch(
  timetableBg,
  async (val) => {
    if (!val) {
      bgLumGrid.value = null
      return
    }
    try {
      bgLumGrid.value = await sampleImageLuminanceGrid(val, 7, 12)
    } catch {
      bgLumGrid.value = null
    }
  },
  { immediate: true },
)

const bgLayerStyle = computed(() =>
  timetableBg.value
    ? { backgroundImage: `url(${timetableBg.value})`, opacity: String(bgOpacity.value) }
    : {},
)

const mergedMeBg = computed(() =>
  isTransparentCourseColor(state.prefs.mergedMeColor) ? '' : state.prefs.mergedMeColor || 'var(--c1)',
)
const mergedTaBg = computed(() =>
  isTransparentCourseColor(state.prefs.mergedTaColor) ? '' : state.prefs.mergedTaColor || 'var(--partner)',
)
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
  const colIdx = Math.max(0, days.value.indexOf(day))
  const add = (list: Course[], side: 'me' | 'ta') => {
    for (const c of coursesOn(list, week.value, day)) {
      const resolved = resolveWeekBlockColor({
        mode: mode.value,
        side,
        courseColor: c.color,
        mergedMeColor: state.prefs.mergedMeColor,
        mergedTaColor: state.prefs.mergedTaColor,
      })
      const basePos: Record<string, string> = {
        top: `${(c.start - 1) * ROW + 2}px`,
        height: `${(c.end - c.start + 1) * ROW - 4}px`,
        left: half && side === 'ta' ? '50%' : '2px',
        width: half ? 'calc(50% - 3px)' : 'calc(100% - 4px)',
      }
      if (isTransparentCourseColor(resolved)) {
        const lum = averageRegionLuminance(
          bgLumGrid.value,
          colIdx,
          days.value.length,
          c.start,
          c.end,
          periods.value.length,
        )
        Object.assign(
          basePos,
          resolveAdaptiveTransparentStyle({
            luminance: lum,
            bgOpacity: bgOpacity.value,
            hasBg: hasBg.value,
            side,
            merged: half,
          }),
        )
      } else {
        basePos.background = resolved
      }
      out.push({ c, side, style: basePos })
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
  const msg = isTransparentCourseColor(color) ? '已切换为透明自适应配色 ✨' : '已换色 🎨'
  await guard(() => recolorCourse(id, color, true), msg)
}

function updateMergedColor(side: 'me' | 'ta', color: string) {
  setMergedSideColor(side, color)
  if (!color) toast(`已恢复「${sideLabel(side)}」默认颜色`)
  else if (isTransparentCourseColor(color)) toast(`已将「${sideLabel(side)}」设为透明自适应配色 ✨`)
  else toast(`已更新「${sideLabel(side)}」的合并课表颜色 🎨`)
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
        <i :class="{ 'trans-i': isTransparentCourseColor(state.prefs.mergedMeColor) }" :style="mergedMeBg ? { background: mergedMeBg } : {}"></i>{{ state.me.nickname || '我' }}
      </button>
      <button type="button" class="legend-btn" @click="colorPickerSide = 'ta'">
        <i :class="{ 'trans-i': isTransparentCourseColor(state.prefs.mergedTaColor) }" :style="mergedTaBg ? { background: mergedTaBg } : {}"></i>{{ partnerView?.profile.nickname || 'TA' }}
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
        <!-- 仅在课表时间卡片上方区域从右往左填充 3/5 的暖光抱橘女孩头图 -->
        <img :src="headerGirlSrc" alt="" class="header-girl-art" aria-hidden="true" />

        <div class="detail-head">
          <div class="detail-owner">{{ detail.who }} 的课</div>
          <h2 class="detail-title">{{ detail.c.name }}</h2>
        </div>

        <div class="card detail-card">
          <div>🕐 {{ WEEKDAY_NAMES[detail.c.weekday - 1] }} 第 {{ detail.c.start }}-{{ detail.c.end }} 节（{{ detail.periods[detail.c.start - 1]?.start }} - {{ detail.periods[detail.c.end - 1]?.end }}）</div>
          <div style="margin-top: 7px">📍 {{ detail.c.room || '未填写教室' }}</div>
          <div style="margin-top: 7px">👩‍🏫 {{ detail.c.teacher || '未填写老师' }}</div>
          <div style="margin-top: 7px">🗓️ {{ describeWeeks(detail.c.weeks) }}</div>
        </div>

        <div v-if="mode === 'both'" class="card detail-card">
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
              type="button"
              class="cdot trans-cdot"
              :class="{ on: isTransparentCourseColor(activeMergedColor(detail.side)) }"
              title="透明（自适应背景深浅）"
              @click="updateMergedColor(detail.side, TRANSPARENT_COURSE_COLOR)"
            >透</button>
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
              :style="{ background: isTransparentCourseColor(activeMergedColor(detail.side)) ? '#ff8fab' : (activeMergedColor(detail.side) || (detail.side === 'me' ? '#ff7aa2' : '#6ec5ff')) }"
              title="自定义颜色"
            >
              <span>+</span>
              <input
                type="color"
                :value="isTransparentCourseColor(activeMergedColor(detail.side)) ? '#ff8fab' : (activeMergedColor(detail.side) || (detail.side === 'me' ? '#ff7aa2' : '#6ec5ff'))"
                style="opacity: 0; position: absolute; inset: 0; cursor: pointer"
                @change="updateMergedColor(detail.side, ($event.target as HTMLInputElement).value)"
              />
            </label>
          </div>
        </div>
        <div v-else-if="detail.side === 'me'" class="card detail-card">
          <div class="row between" style="margin-bottom: 8px; gap: 8px">
            <div class="muted">🎨 快捷换色（同名课同步）</div>
            <span v-if="isTransparentCourseColor(detail.c.color)" class="trans-badge">透明 · 自适应背景</span>
          </div>
          <div class="chips">
            <button
              type="button"
              class="cdot trans-cdot"
              :class="{ on: isTransparentCourseColor(detail.c.color) }"
              title="透明（自适应背景深浅）"
              @click="quickRecolor(TRANSPARENT_COURSE_COLOR)"
            >透</button>
            <button v-for="col in COURSE_COLORS" :key="col" class="cdot" :class="{ on: detail.c.color === col }" :style="{ background: col }" @click="quickRecolor(col)"></button>
            <label class="cdot custom-cdot" :style="{ background: isTransparentCourseColor(detail.c.color) ? '#ff8fab' : (detail.c.color || '#ff8fab') }" title="自定义颜色">
              <span>+</span>
              <input type="color" :value="isTransparentCourseColor(detail.c.color) ? '#ff8fab' : (detail.c.color || '#ff8fab')" style="opacity: 0; position: absolute; inset: 0; cursor: pointer" @change="quickRecolor(($event.target as HTMLInputElement).value)" />
            </label>
          </div>
        </div>

        <div class="row detail-actions">
          <button v-if="detail.side === 'me'" class="btn grow" @click="editFromDetail">✏️ 编辑课程</button>
          <button class="btn ghost glass-close grow" @click="detail = null">关闭</button>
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
              <div class="bg-preview-course">实色 · 高等数学</div>
              <div
                class="bg-preview-course"
                :style="resolveAdaptiveTransparentStyle({ luminance: bgLumGrid?.[5]?.[3] ?? 0.65, bgOpacity, hasBg: true })"
              >透明自适应 · 英语</div>
            </div>
          </div>
          <div v-else class="muted" style="text-align: center; padding: 14px 0">
            上传喜欢的照片做底图，搭配「透」色课块可根据背景明暗自动切换深浅文字 ✨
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
            <span class="muted">背景显示浓度</span>
            <b style="font-size: 13px; color: var(--c2)">{{ Math.round(bgOpacity * 100) }}%</b>
          </div>
          <input
            type="range"
            min="0.12"
            max="1"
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
              type="button"
              class="cdot trans-cdot"
              :class="{ on: isTransparentCourseColor(activeMergedColor(colorPickerSide)) }"
              title="透明（自适应背景深浅）"
              @click="updateMergedColor(colorPickerSide, TRANSPARENT_COURSE_COLOR)"
            >透</button>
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
              :style="{ background: isTransparentCourseColor(activeMergedColor(colorPickerSide)) ? '#ff8fab' : (activeMergedColor(colorPickerSide) || (detail?.side === 'me' ? '#ff7aa2' : '#6ec5ff')) }"
              title="自定义颜色"
            >
              <span>+</span>
              <input
                type="color"
                :value="isTransparentCourseColor(activeMergedColor(colorPickerSide)) ? '#ff8fab' : (activeMergedColor(colorPickerSide) || (colorPickerSide === 'me' ? '#ff7aa2' : '#6ec5ff'))"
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
.legend i.trans-i {
  background:
    linear-gradient(45deg, #d7cbc2 25%, transparent 25%),
    linear-gradient(-45deg, #d7cbc2 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #d7cbc2 75%),
    linear-gradient(-45deg, transparent 75%, #d7cbc2 75%),
    #fff;
  background-size: 6px 6px;
  background-position: 0 0, 0 3px, 3px -3px, -3px 0;
  border: 1px solid #8a756b;
}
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
.grid.has-bg .day.today { background-color: rgba(255, 255, 255, 0.1); }
.free-bg { position: absolute; left: 0; right: 0; z-index: 1; background: repeating-linear-gradient(45deg, var(--soft), var(--soft) 5px, transparent 5px, transparent 10px); border-left: 2px solid var(--c1); opacity: 0.88; }
.blk { position: absolute; z-index: 2; border-radius: 7px; padding: 3px 4px; color: #fff; overflow: hidden; font-size: 11px; line-height: 1.25; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.16); }
.bn { font-weight: 700; word-break: break-all; }
.br { opacity: 0.92; font-size: 10px; word-break: break-all; margin-top: 2px; }
.cdot { width: 26px; height: 26px; border-radius: 50%; border: 2.5px solid #fff; box-shadow: 0 0 0 1px var(--line); }
.cdot.on { box-shadow: 0 0 0 2px var(--text); transform: scale(1.1); }
.custom-cdot { position: relative; display: inline-grid; place-items: center; color: #fff; font-weight: 800; font-size: 14px; overflow: hidden; }
.trans-cdot {
  display: inline-grid;
  place-items: center;
  font-size: 11px;
  font-weight: 800;
  color: #4a352b;
  background:
    linear-gradient(45deg, #e5dad0 25%, transparent 25%),
    linear-gradient(-45deg, #e5dad0 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #e5dad0 75%),
    linear-gradient(-45deg, transparent 75%, #e5dad0 75%),
    #fffdf9;
  background-size: 8px 8px;
  background-position: 0 0, 0 4px, 4px -4px, -4px 0;
}

/* 顶部区域右往左 3/5 暖光抱橘图 + 透明磨砂玻璃面板主题弹窗 */
.detail-sheet {
  --c1: #f59b44;
  --c2: #e67824;
  --soft: rgba(255, 238, 214, 0.72);
  --line: rgba(242, 208, 170, 0.65);
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(240px 150px at 84% 6%, rgba(252, 198, 114, 0.55) 0%, transparent 72%),
    radial-gradient(220px 200px at 16% 62%, rgba(254, 214, 156, 0.42) 0%, transparent 75%),
    radial-gradient(220px 180px at 88% 84%, rgba(249, 188, 116, 0.36) 0%, transparent 75%),
    linear-gradient(165deg, rgba(255, 246, 230, 0.90) 0%, rgba(253, 234, 204, 0.86) 52%, rgba(255, 243, 224, 0.90) 100%);
  backdrop-filter: blur(18px) saturate(135%);
  -webkit-backdrop-filter: blur(18px) saturate(135%);
  border-top: 1px solid rgba(255, 255, 255, 0.75);
}
.header-girl-art {
  position: absolute;
  top: 0;
  right: 0;
  width: 62%;
  height: 132px;
  object-fit: cover;
  object-position: right top;
  border-top-right-radius: 20px;
  pointer-events: none;
  user-select: none;
  z-index: 0;
  -webkit-mask-image:
    linear-gradient(to left, #000 0%, #000 68%, rgba(0, 0, 0, 0.55) 85%, transparent 100%),
    linear-gradient(to bottom, #000 0%, #000 78%, rgba(0, 0, 0, 0.42) 91%, transparent 100%);
  -webkit-mask-composite: source-in;
  mask-image:
    linear-gradient(to left, #000 0%, #000 68%, rgba(0, 0, 0, 0.55) 85%, transparent 100%),
    linear-gradient(to bottom, #000 0%, #000 78%, rgba(0, 0, 0, 0.42) 91%, transparent 100%);
  mask-composite: intersect;
}
.detail-head {
  position: relative;
  z-index: 1;
  min-height: 108px;
  padding: 6px 52% 14px 4px;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.detail-owner {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.58);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.82);
  font-size: 12px;
  font-weight: 700;
  color: #9e561c;
}
.detail-title {
  margin: 8px 0 0;
  font-size: 22px;
  line-height: 1.28;
  color: #3d2516;
  word-break: break-word;
}
.detail-card {
  position: relative;
  z-index: 1;
  background: linear-gradient(135deg, rgba(255, 255, 255, 0.56) 0%, rgba(255, 250, 242, 0.38) 100%);
  backdrop-filter: blur(14px) saturate(145%);
  -webkit-backdrop-filter: blur(14px) saturate(145%);
  border: 1px solid rgba(255, 255, 255, 0.80);
  box-shadow:
    0 8px 22px rgba(176, 108, 38, 0.09),
    inset 0 1px 0 rgba(255, 255, 255, 0.88);
  color: #3b2416;
}
.detail-card .muted {
  color: #875b3b;
}
.glass-close {
  background: rgba(255, 255, 255, 0.52);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.8);
  color: #b45d22;
}
.detail-actions {
  position: relative;
  z-index: 1;
}
.trans-badge {
  font-size: 11px;
  font-weight: 700;
  color: #b45d28;
  background: #fff1e2;
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
}
.bg-preview-wrap {
  position: relative;
  height: 132px;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid var(--line);
  background: #fff;
}
.bg-preview-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.bg-preview-badge {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 10px;
  pointer-events: none;
}
.bg-preview-course {
  background: var(--c1);
  color: #fff;
  font-size: 11.5px;
  font-weight: 700;
  padding: 6px 10px;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
}
</style>
