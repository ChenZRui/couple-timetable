<script setup lang="ts">
import { computed, ref } from 'vue'
import CourseEditor from '../components/CourseEditor.vue'
import { deleteCourse, mySettings, partnerSettings, partnerView, recolorCourse, saveCourse, state } from '../store'
import {
  COURSE_COLORS, commonFree, commonFreeIntervals, courseMinutes, coursesOn, dateOf, describeWeeks,
  formatMinutes, maxWeek, periodsEqual, timelineBounds, weekOf, WEEKDAY_NAMES,
} from '../lib/schedule'
import type { Course, Period } from '../lib/types'
import { guard } from '../ui'

const ROW = 58
const PX_PER_MIN = 0.85
const current = computed(() => weekOf(mySettings.value.termStart, new Date()))
const week = ref(Math.max(1, current.value))
const mode = ref<'me' | 'ta' | 'both'>(partnerView.value ? 'both' : 'me')
const detail = ref<{ c: Course; side: 'me' | 'ta'; who: string; periods: Period[] } | null>(null)
const editingCourse = ref<Course | null>(null)

const taCourses = computed(() => partnerView.value?.courses ?? [])
const total = computed(() => Math.max(maxWeek(state.myCourses), maxWeek(taCourses.value)))

/** 合并模式下，若两人作息时间表不同，自动切换为真实时间轴对齐（跨校/异地恋模式） */
const useTimeline = computed(
  () => mode.value === 'both' && !!partnerView.value && !periodsEqual(mySettings.value.periods, partnerSettings.value.periods),
)

/** 当前节次模式下展示的作息表（看 TA 时用 TA 的作息表） */
const activePeriods = computed(() => (mode.value === 'ta' && partnerView.value ? partnerSettings.value.periods : mySettings.value.periods))

/** 时间轴起止分钟与整点刻度 */
const bounds = computed(() => timelineBounds(mySettings.value.periods, partnerSettings.value.periods))
const hourTicks = computed(() => {
  const out: number[] = []
  for (let m = bounds.value.startMin; m < bounds.value.endMin; m += 60) out.push(m)
  return out
})
const timelineHeight = computed(() => Math.round((bounds.value.endMin - bounds.value.startMin) * PX_PER_MIN))

/** 某一天对应的日历日期（以“我”的周次为准） */
function calendarDate(d: number): Date {
  return dateOf(mySettings.value.termStart, week.value, d)
}

function taWeekFor(d: number): number {
  return weekOf(partnerSettings.value.termStart, calendarDate(d))
}

const showWeekend = computed(() => {
  for (const d of [6, 7]) {
    if (mode.value !== 'ta' && coursesOn(state.myCourses, week.value, d).length) return true
    if (mode.value !== 'me' && coursesOn(taCourses.value, taWeekFor(d), d).length) return true
  }
  return false
})
const days = computed(() => (showWeekend.value ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5]))

function dateLabel(d: number) {
  const dt = calendarDate(d)
  return `${dt.getMonth() + 1}/${dt.getDate()}`
}
const todayWd = computed(() => (week.value === current.value ? ((new Date().getDay() + 6) % 7) + 1 : 0))

interface Block { c: Course; side: 'me' | 'ta'; style: Record<string, string> }

function blocks(day: number): Block[] {
  const out: Block[] = []
  const half = mode.value === 'both'
  const addSection = (list: Course[], w: number, side: 'me' | 'ta') => {
    for (const c of coursesOn(list, w, day)) {
      out.push({
        c,
        side,
        style: {
          top: `${(c.start - 1) * ROW + 2}px`,
          height: `${(c.end - c.start + 1) * ROW - 4}px`,
          left: half && side === 'ta' ? '50%' : '2px',
          width: half ? 'calc(50% - 3px)' : 'calc(100% - 4px)',
          background: half ? (side === 'me' ? 'var(--c1)' : 'var(--partner)') : c.color || 'var(--c1)',
        },
      })
    }
  }
  const addTimeline = (list: Course[], w: number, ps: Period[], side: 'me' | 'ta') => {
    for (const c of coursesOn(list, w, day)) {
      const m = courseMinutes(c, ps)
      if (!m) continue
      const top = Math.round((m.startMin - bounds.value.startMin) * PX_PER_MIN) + 1
      const height = Math.max(22, Math.round((m.endMin - m.startMin) * PX_PER_MIN) - 2)
      out.push({
        c,
        side,
        style: {
          top: `${top}px`,
          height: `${height}px`,
          left: side === 'ta' ? '50%' : '2px',
          width: 'calc(50% - 3px)',
          background: side === 'me' ? 'var(--c1)' : 'var(--partner)',
        },
      })
    }
  }

  if (useTimeline.value) {
    addTimeline(state.myCourses, week.value, mySettings.value.periods, 'me')
    addTimeline(taCourses.value, taWeekFor(day), partnerSettings.value.periods, 'ta')
  } else {
    if (mode.value !== 'ta') addSection(state.myCourses, week.value, 'me')
    if (mode.value !== 'me') addSection(taCourses.value, taWeekFor(day), 'ta')
  }
  return out
}

function freeBlocks(day: number) {
  if (mode.value !== 'both' || !partnerView.value) return []
  if (useTimeline.value) {
    return commonFreeIntervals(
      state.myCourses,
      mySettings.value,
      taCourses.value,
      partnerSettings.value,
      calendarDate(day),
      20,
    ).map((b) => ({
      top: `${Math.round((b.startMin - bounds.value.startMin) * PX_PER_MIN)}px`,
      height: `${Math.round((b.endMin - b.startMin) * PX_PER_MIN)}px`,
    }))
  }
  const taW = taWeekFor(day)
  // 若开学周不同但作息相同，用各自周次计算忙碌节次
  if (taW !== week.value) {
    const busy = new Set<number>()
    for (const c of coursesOn(state.myCourses, week.value, day)) for (let i = c.start; i <= c.end; i++) busy.add(i)
    for (const c of coursesOn(taCourses.value, taW, day)) for (let i = c.start; i <= c.end; i++) busy.add(i)
    const out: { top: string; height: string }[] = []
    let s = 0
    const len = activePeriods.value.length
    for (let i = 1; i <= len + 1; i++) {
      const f = i <= len && !busy.has(i)
      if (f && !s) s = i
      if (!f && s) {
        out.push({ top: `${(s - 1) * ROW}px`, height: `${(i - s) * ROW}px` })
        s = 0
      }
    }
    return out
  }
  return commonFree(state.myCourses, taCourses.value, week.value, day, activePeriods.value.length).map((b) => ({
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
      <div class="seg">
        <button :class="{ on: mode === 'me' }" @click="mode = 'me'">我</button>
        <button :class="{ on: mode === 'ta' }" :disabled="!partnerView" @click="mode = 'ta'">TA</button>
        <button :class="{ on: mode === 'both' }" :disabled="!partnerView" @click="mode = 'both'">合并</button>
      </div>
    </div>
    <div v-if="mode === 'both'" class="legend muted">
      <span><i style="background: var(--c1)"></i>{{ state.me.nickname || '我' }}</span>
      <span><i style="background: var(--partner)"></i>{{ partnerView?.profile.nickname || 'TA' }}</span>
      <span><i class="free"></i>共同空闲</span>
      <span v-if="useTimeline" class="tl-badge">跨校时间轴</span>
    </div>

    <div class="grid">
      <div class="head">
        <div class="tcol"></div>
        <div v-for="d in days" :key="d" class="dh" :class="{ today: d === todayWd }">
          <div>{{ WEEKDAY_NAMES[d - 1] }}</div>
          <small>{{ dateLabel(d) }}</small>
        </div>
      </div>
      <div class="body">
        <div class="tcol">
          <template v-if="useTimeline">
            <div v-for="m in hourTicks" :key="m" class="tc tl-tc" :style="{ height: Math.round(60 * PX_PER_MIN) + 'px' }">
              <small>{{ formatMinutes(m) }}</small>
            </div>
          </template>
          <template v-else>
            <div v-for="(p, i) in activePeriods" :key="i" class="tc" :style="{ height: ROW + 'px' }">
              <b>{{ i + 1 }}</b>
              <small>{{ p.start }}</small>
              <small class="pe">{{ p.end }}</small>
            </div>
          </template>
        </div>
        <div
          v-for="d in days"
          :key="d"
          class="day"
          :class="{ today: d === todayWd, timeline: useTimeline }"
          :style="{ height: (useTimeline ? timelineHeight : activePeriods.length * ROW) + 'px' }"
        >
          <div v-for="(f, i) in freeBlocks(d)" :key="'f' + i" class="free-bg" :style="f"></div>
          <div v-for="b in blocks(d)" :key="b.side + b.c.id" class="blk" :style="b.style" @click="open(b)">
            <div class="bn">{{ b.c.name }}</div>
            <div class="br">{{ b.c.room }}</div>
          </div>
        </div>
      </div>
    </div>

    <div v-if="detail" class="sheet-mask" @click.self="detail = null">
      <div class="sheet">
        <div class="muted">{{ detail.who }} 的课</div>
        <h2 style="margin: 4px 0 12px">{{ detail.c.name }}</h2>
        <div class="card">
          <div>🕐 {{ WEEKDAY_NAMES[detail.c.weekday - 1] }} 第 {{ detail.c.start }}-{{ detail.c.end }} 节
            （{{ detail.periods[detail.c.start - 1]?.start }} - {{ detail.periods[detail.c.end - 1]?.end }}）</div>
          <div style="margin-top: 6px">📍 {{ detail.c.room || '未填写教室' }}</div>
          <div style="margin-top: 6px">👩‍🏫 {{ detail.c.teacher || '未填写老师' }}</div>
          <div style="margin-top: 6px">🗓️ {{ describeWeeks(detail.c.weeks) }}</div>
        </div>
        <div v-if="detail.side === 'me'" class="card">
          <div class="muted" style="margin-bottom: 8px">🎨 快捷换颜色（同名课程同步更新）</div>
          <div class="chips">
            <button
              v-for="col in COURSE_COLORS"
              :key="col"
              class="cdot"
              :class="{ on: detail.c.color === col }"
              :style="{ background: col }"
              @click="quickRecolor(col)"
            ></button>
          </div>
        </div>
        <div class="row">
          <button v-if="detail.side === 'me'" class="btn grow" @click="editFromDetail">✏️ 编辑课程</button>
          <button class="btn ghost grow" @click="detail = null">关闭</button>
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
.legend { display: flex; gap: 12px; padding: 0 8px 8px; }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
.legend i.free { background: repeating-linear-gradient(45deg, var(--soft), var(--soft) 3px, transparent 3px, transparent 6px); border: 1px solid var(--c1); }
.grid { background: var(--card); border-radius: 16px; overflow: hidden; border: 1px solid var(--line); box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25); }
.head, .body { display: flex; }
.head { border-bottom: 1px solid var(--line); position: sticky; top: 0; background: var(--card); z-index: 2; }
.tcol { width: 38px; flex: none; }
.dh { flex: 1; text-align: center; padding: 6px 0; font-size: 12px; }
.dh small { color: var(--muted); font-size: 10px; }
.dh.today { color: var(--c2); font-weight: 700; }
.tc { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; border-bottom: 1px dashed var(--line); font-size: 11px; line-height: 1.15; }
.tc small { font-size: 9px; color: var(--muted); }
.tc small.pe { opacity: 0.72; }
.day { flex: 1; position: relative; border-left: 1px solid var(--line); min-width: 0;
  background-image: repeating-linear-gradient(to bottom, transparent 0, transparent 57px, var(--line) 57px, var(--line) 58px); }
.day.timeline { background-image: repeating-linear-gradient(to bottom, transparent 0, transparent 50px, var(--line) 50px, var(--line) 51px); }
.day.today { background-color: color-mix(in srgb, var(--soft) 55%, transparent); }
.tl-badge { margin-left: auto; font-size: 11px; color: var(--c2); background: var(--soft); padding: 1px 7px; border-radius: 999px; font-weight: 600; }
.tl-tc { justify-content: flex-start; padding-top: 2px; }
.free-bg { position: absolute; left: 0; right: 0; background: repeating-linear-gradient(45deg, var(--soft), var(--soft) 5px, transparent 5px, transparent 10px); border-left: 2px solid var(--c1); opacity: 0.9; }
.blk { position: absolute; border-radius: 9px; padding: 3px 4px; color: #fff; overflow: hidden; font-size: 11px; line-height: 1.25; box-shadow: 0 2px 5px rgba(0, 0, 0, 0.12); border: 1px solid rgba(255, 255, 255, 0.35); }
.bn { font-weight: 700; word-break: break-all; }
.br { opacity: 0.92; font-size: 10px; word-break: break-all; margin-top: 2px; }
.cdot { width: 26px; height: 26px; border-radius: 50%; border: 2.5px solid #fff; box-shadow: 0 0 0 1px var(--line); }
.cdot.on { box-shadow: 0 0 0 2px var(--text); transform: scale(1.1); }
</style>
