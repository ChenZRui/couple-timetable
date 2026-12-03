<script setup lang="ts">
import { computed, ref } from 'vue'
import CourseEditor from '../components/CourseEditor.vue'
import { deleteCourse, mySettings, partnerSettings, partnerView, recolorCourse, saveCourse, setMergedSideColor, state } from '../store'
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
      <button type="button" class="legend-btn" @click="colorPickerSide = 'me'">
        <i :style="{ background: mergedMeBg }"></i>{{ state.me.nickname || '我' }}
      </button>
      <button type="button" class="legend-btn" @click="colorPickerSide = 'ta'">
        <i :style="{ background: mergedTaBg }"></i>{{ partnerView?.profile.nickname || 'TA' }}
      </button>
      <span><i class="free"></i>共同空闲</span>
      <span class="legend-hint">点名字改色</span>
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
        <div v-if="mode === 'both'" class="card">
          <div class="row between" style="margin-bottom: 8px">
            <div class="muted">🎨 更改「{{ detail.who }}」在合并课表中的颜色</div>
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
.reset-link { border: none; background: transparent; color: var(--c2); font-size: 12px; font-weight: 600; padding: 0; }
.grid { background: var(--card); border-radius: 14px; overflow: hidden; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04); }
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
.day.today { background-color: color-mix(in srgb, var(--soft) 55%, transparent); }
.free-bg { position: absolute; left: 0; right: 0; background: repeating-linear-gradient(45deg, var(--soft), var(--soft) 5px, transparent 5px, transparent 10px); border-left: 2px solid var(--c1); opacity: 0.9; }
.blk { position: absolute; border-radius: 7px; padding: 3px 4px; color: #fff; overflow: hidden; font-size: 11px; line-height: 1.25; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12); }
.bn { font-weight: 700; word-break: break-all; }
.br { opacity: 0.92; font-size: 10px; word-break: break-all; margin-top: 2px; }
.cdot { width: 26px; height: 26px; border-radius: 50%; border: 2.5px solid #fff; box-shadow: 0 0 0 1px var(--line); }
.cdot.on { box-shadow: 0 0 0 2px var(--text); transform: scale(1.1); }
.custom-cdot { position: relative; display: inline-grid; place-items: center; color: #fff; font-weight: 800; font-size: 14px; overflow: hidden; }
</style>
