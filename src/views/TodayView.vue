<script setup lang="ts">
import { computed } from 'vue'
import AvatarBadge from '../components/AvatarBadge.vue'
import { anniversary, mySettings, partnerSettings, partnerView, state } from '../store'
import { useNow } from '../composables'
import {
  commonFree, commonFreeIntervals, courseTime, coursesOn, humanDuration, nowStatus, parseDate, sameSchedule, weekOf, weekdayOf, WEEKDAY_NAMES,
} from '../lib/schedule'
import type { Course, NowStatus, ScheduleSettings } from '../lib/types'

const now = useNow()

const week = computed(() => weekOf(mySettings.value.termStart, now.value))
const weekday = computed(() => weekdayOf(now.value))

const together = computed(() => {
  if (!anniversary.value) return null
  const d = Math.floor((now.value.getTime() - parseDate(anniversary.value).getTime()) / 86400000) + 1
  return d > 0 ? d : null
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

const isCrossSchool = computed(() => !!ta.value && !sameSchedule(mySettings.value, partnerSettings.value))

const free = computed(() => {
  if (!ta.value || !partnerView.value) return []
  const nowMin = now.value.getHours() * 60 + now.value.getMinutes()
  if (isCrossSchool.value) {
    return commonFreeIntervals(
      state.myCourses,
      mySettings.value,
      partnerView.value.courses,
      partnerSettings.value,
      now.value,
      20,
    )
      .filter((b) => b.endMin > nowMin)
      .map((b) => ({
        key: `${b.startMin}-${b.endMin}`,
        text: `${b.label}（${humanDuration((b.endMin - b.startMin) * 60000)}）`,
      }))
  }
  const periods = mySettings.value.periods
  return commonFree(state.myCourses, partnerView.value.courses, week.value, weekday.value, periods.length)
    .map((b) => ({ ...b, label: `${periods[b.start - 1].start} - ${periods[b.end - 1].end}`, endAt: periods[b.end - 1].end }))
    .filter((b) => {
      const [h, m] = b.endAt.split(':').map(Number)
      return h * 60 + m > nowMin
    })
    .map((b) => ({
      key: `${b.start}-${b.end}`,
      text: `第${b.start}${b.end > b.start ? '-' + b.end : ''}节 · ${b.label}`,
    }))
})

const greeting = computed(() => {
  const h = now.value.getHours()
  return h < 6 ? '夜深啦' : h < 11 ? '早上好' : h < 14 ? '中午好' : h < 18 ? '下午好' : '晚上好'
})
</script>

<template>
  <div class="page">
    <div class="hero">
      <div class="hero-deco">✨ 🌸 🎀</div>
      <div class="avatars">
        <AvatarBadge :value="me.avatar" fallback="🐰" :size="50" />
        <span class="heart">💗</span>
        <AvatarBadge :value="ta?.avatar" fallback="❔" :size="50" />
      </div>
      <div class="hero-text">
        <div class="hi">{{ greeting }}，{{ me.name }} ✨</div>
        <div class="sub">
          {{ now.getMonth() + 1 }}月{{ now.getDate() }}日 {{ WEEKDAY_NAMES[weekday - 1] }}
          <template v-if="week >= 1"> · 第 {{ week }} 周</template>
          <template v-else> · 还没开学</template>
        </div>
        <div v-if="together" class="days">🎀 在一起的第 <b>{{ together }}</b> 天</div>
      </div>
    </div>

    <div v-if="state.error" class="banner">{{ state.error }}</div>
    <div v-if="!ta" class="banner">还没有绑定另一半，去「我的 → 情侣配对」生成配对码吧</div>

    <div class="status-grid">
      <div v-for="s in [me, ta].filter(Boolean) as Side[]" :key="s.name" class="card status" :style="{ '--accent': s.color }">
        <div class="who">
          <AvatarBadge :value="s.avatar" :size="22" />
          <span>{{ s.name }}</span>
        </div>
        <div class="big">{{ statusText(s.status).big }}</div>
        <div class="muted">{{ statusText(s.status).small }}</div>
      </div>
    </div>

    <div v-if="ta" class="card tape">
      <div class="row between" style="margin-bottom: 8px">
        <h3 style="margin: 0">💞 今天共同空闲</h3>
        <span v-if="isCrossSchool" class="cross-tag">跨校时间轴</span>
      </div>
      <div v-if="!free.length" class="muted">今天剩下的时间没有共同空闲时段了</div>
      <div class="chips">
        <span v-for="f in free" :key="f.key" class="chip on">{{ f.text }}</span>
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
.hero { position: relative; overflow: hidden; display: flex; align-items: center; gap: 14px; padding: 18px 16px; border-radius: 22px; color: #fff; background: linear-gradient(135deg, #24191c 0%, #7c1c25 56%, #c8323a 100%); border: 1px solid rgba(217, 178, 130, 0.35); margin-bottom: 14px; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.38); }
.hero-deco { position: absolute; right: 12px; top: 8px; font-size: 13px; opacity: 0.72; letter-spacing: 3px; pointer-events: none; color: var(--gold); }
.avatars { display: flex; align-items: center; }
.heart { margin: 0 -6px; z-index: 2; font-size: 19px; animation: beat 1.4s infinite; filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.12)); }
@keyframes beat { 0%, 100% { transform: scale(1); } 15% { transform: scale(1.25); } 30% { transform: scale(1); } }
.hi { font-size: 18px; font-weight: 800; }
.sub { font-size: 13px; opacity: 0.92; margin-top: 2px; }
.days { margin-top: 6px; font-size: 12px; background: rgba(255, 255, 255, 0.24); display: inline-block; padding: 3px 10px; border-radius: 12px; backdrop-filter: blur(4px); }
.status-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.status { border-top: 4px solid var(--accent); margin-bottom: 12px; }
.who { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); margin-bottom: 6px; font-weight: 600; }
.big { font-weight: 700; font-size: 15px; margin-bottom: 4px; line-height: 1.35; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.col-title { font-weight: 700; font-size: 13px; margin-bottom: 6px; }
.item { border-left: 4px solid; background: var(--bg); border-radius: 8px; padding: 7px 9px; margin-bottom: 7px; }
.item .name { font-weight: 600; font-size: 14px; }
.item.past { opacity: 0.45; }
.item.now { background: var(--soft); box-shadow: 0 0 0 2px var(--c1) inset; }
.cross-tag { font-size: 11px; color: var(--c2); background: var(--soft); padding: 2px 8px; border-radius: 999px; font-weight: 600; }
</style>
