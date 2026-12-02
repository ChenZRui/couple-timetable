<script setup lang="ts">
import { computed } from 'vue'
import AvatarBadge from '../components/AvatarBadge.vue'
import { cyclePinnedMilestone, milestones, mySettings, partnerSettings, partnerView, pinnedMilestone, state } from '../store'
import { useNow } from '../composables'
import {
  commonFree, courseTime, coursesOn, humanDuration, nowStatus, parseDate, weekOf, weekdayOf, WEEKDAY_NAMES,
} from '../lib/schedule'
import type { Course, NowStatus, ScheduleSettings } from '../lib/types'

const now = useNow()

const week = computed(() => weekOf(mySettings.value.termStart, now.value))
const weekday = computed(() => weekdayOf(now.value))

const datedMilestoneCount = computed(() => milestones.value.filter((m) => /^\d{4}-\d{2}-\d{2}$/.test(m.date)).length)

const milestoneDisplay = computed(() => {
  const m = pinnedMilestone.value
  if (!m) return null
  const today0 = new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate())
  const target0 = parseDate(m.date)
  const diff = Math.round((today0.getTime() - target0.getTime()) / 86400000)
  if (diff >= 0) {
    const label = m.id === 'together' ? '在一起的第' : `${m.title} 第`
    return { prefix: label, days: diff + 1, suffix: '天' }
  }
  return { prefix: `距离 ${m.title} 还有`, days: -diff, suffix: '天' }
})

interface Side {
  name: string
  avatar: string
  status: NowStatus
  list: { c: Course; time: string; state: 'past' | 'now' | 'future' }[]
  color: string
}

function side(name: string, avatar: string, courses: Course[], s: ScheduleSettings, color: string): Side {
  const n = now.value
  const w = weekOf(s.termStart, n)
  const list = coursesOn(courses, w, weekdayOf(n)).map((c) => {
    const t = courseTime(c, s.periods, n)
    const fmt = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    const st: 'past' | 'now' | 'future' = !t ? 'future' : n >= t.end ? 'past' : n >= t.start ? 'now' : 'future'
    return { c, time: t ? `${fmt(t.start)}-${fmt(t.end)}` : '', state: st }
  })
  return { name, avatar, status: nowStatus(courses, s, n), list, color }
}

const me = computed(() => side(state.me.nickname || '我', state.me.avatar || '🐰', state.myCourses, mySettings.value, 'var(--c1)'))
const ta = computed(() => {
  const p = partnerView.value
  if (!p) return null
  return side(p.profile.nickname || 'TA', p.profile.avatar || '🐻', p.courses, partnerSettings.value, 'var(--partner)')
})

function statusText(s: NowStatus): { big: string; small: string } {
  const n = now.value.getTime()
  switch (s.kind) {
    case 'in-class':
      return { big: `正在上《${s.course.name}》`, small: `${s.course.room || ''} · 还有 ${humanDuration(s.endsAt.getTime() - n)} 下课` }
    case 'between':
      return { big: '课间 / 空闲中', small: `${humanDuration(s.next.startsAt.getTime() - n)}后上《${s.next.course.name}》` }
    case 'done':
      return { big: '今天的课上完啦 🎉', small: '可以约会了～' }
    default:
      return { big: '今天没课', small: '自由的一天 ✨' }
  }
}

const free = computed(() => {
  if (!ta.value || !partnerView.value) return []
  const periods = mySettings.value.periods
  return commonFree(state.myCourses, partnerView.value.courses, week.value, weekday.value, periods.length)
    .map((b) => ({ ...b, label: `${periods[b.start - 1].start} - ${periods[b.end - 1].end}`, endAt: periods[b.end - 1].end }))
    .filter((b) => {
      const [h, m] = b.endAt.split(':').map(Number)
      return h * 60 + m > now.value.getHours() * 60 + now.value.getMinutes()
    })
})

const greeting = computed(() => {
  const h = now.value.getHours()
  return h < 6 ? '夜深啦' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好'
})
</script>

<template>
  <div class="page">
    <div class="hero">
      <div class="avatars">
        <AvatarBadge :value="me.avatar" fallback="🐰" :size="48" />
        <span class="heart">💗</span>
        <AvatarBadge :value="ta?.avatar" fallback="❔" :size="48" />
      </div>
      <div class="hero-text">
        <div class="hi">{{ greeting }}，{{ me.name }}</div>
        <div class="sub">
          {{ now.getMonth() + 1 }}月{{ now.getDate() }}日 {{ WEEKDAY_NAMES[weekday - 1] }}
          <template v-if="week >= 1"> · 第 {{ week }} 周</template>
          <template v-else> · 还没开学</template>
        </div>
        <div
          v-if="milestoneDisplay"
          class="days"
          :title="datedMilestoneCount > 1 ? '点击切换展示其他纪念日' : ''"
          @click="cyclePinnedMilestone"
        >
          {{ milestoneDisplay.prefix }} <b>{{ milestoneDisplay.days }}</b> {{ milestoneDisplay.suffix }}
          <span v-if="datedMilestoneCount > 1" style="opacity: 0.8; margin-left: 3px">↻</span>
        </div>
      </div>
    </div>

    <div v-if="state.error" class="banner">{{ state.error }}</div>
    <div v-if="!ta" class="banner">还没有绑定另一半，去「我的 → 情侣配对」生成配对码吧</div>

    <div class="status-grid">
      <div v-for="s in [me, ta].filter(Boolean) as Side[]" :key="s.name" class="card status" :style="{ '--accent': s.color }">
        <div class="who">
          <AvatarBadge :value="s.avatar" :size="20" />
          <span>{{ s.name }}</span>
        </div>
        <div class="big">{{ statusText(s.status).big }}</div>
        <div class="muted">{{ statusText(s.status).small }}</div>
      </div>
    </div>

    <div v-if="ta" class="card">
      <h3>💞 今天共同空闲</h3>
      <div v-if="!free.length" class="muted">今天剩下的时间没有共同空闲的节次了</div>
      <div class="chips">
        <span v-for="f in free" :key="f.start" class="chip on">第{{ f.start }}{{ f.end > f.start ? '-' + f.end : '' }}节 · {{ f.label }}</span>
      </div>
    </div>

    <div class="card">
      <h3>📖 今日课程</h3>
      <div class="cols">
        <div v-for="s in [me, ta].filter(Boolean) as Side[]" :key="s.name" class="col">
          <div class="col-title" :style="{ color: s.color }">{{ s.name }}</div>
          <div v-if="!s.list.length" class="muted">没课～</div>
          <div v-for="it in s.list" :key="it.c.id" class="item" :class="it.state" :style="{ borderColor: it.c.color }">
            <div class="name">{{ it.c.name }}</div>
            <div class="muted">{{ it.time }} · 第{{ it.c.start }}-{{ it.c.end }}节</div>
            <div class="muted">{{ it.c.room }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hero { display: flex; align-items: center; gap: 14px; padding: 16px; border-radius: 20px; color: #fff; background: linear-gradient(135deg, var(--c1), var(--c2)); margin-bottom: 14px; box-shadow: 0 8px 20px rgba(255, 95, 135, 0.25); }
.avatars { display: flex; align-items: center; }
.av { width: 46px; height: 46px; border-radius: 50%; background: rgba(255, 255, 255, 0.9); display: grid; place-items: center; font-size: 26px; }
.heart { margin: 0 -4px; z-index: 1; font-size: 18px; animation: beat 1.4s infinite; }
@keyframes beat { 0%, 100% { transform: scale(1); } 15% { transform: scale(1.25); } 30% { transform: scale(1); } }
.hi { font-size: 18px; font-weight: 700; }
.sub { font-size: 13px; opacity: 0.9; margin-top: 2px; }
.days { margin-top: 6px; font-size: 13px; background: rgba(255, 255, 255, 0.22); display: inline-block; padding: 2px 10px; border-radius: 10px; }
.status-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.status { border-top: 4px solid var(--accent); margin-bottom: 12px; }
.who { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
.big { font-weight: 700; font-size: 15px; margin-bottom: 4px; line-height: 1.35; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.col-title { font-weight: 700; font-size: 13px; margin-bottom: 6px; }
.item { border-left: 4px solid; background: var(--bg); border-radius: 8px; padding: 7px 9px; margin-bottom: 7px; }
.item .name { font-weight: 600; font-size: 14px; }
.item.past { opacity: 0.45; }
.item.now { background: var(--soft); box-shadow: 0 0 0 2px var(--c1) inset; }
</style>
