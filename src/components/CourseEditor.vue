<script setup lang="ts">
import { reactive, computed } from 'vue'
import type { Course } from '../lib/types'
import { COURSE_COLORS, WEEKDAY_NAMES, colorFor, uid } from '../lib/schedule'

const props = defineProps<{ course: Course | null; periodCount: number }>()
const emit = defineEmits<{ save: [Course]; remove: [string]; close: [] }>()

const isNew = !props.course
const f = reactive<Course>(
  props.course
    ? { ...props.course, weeks: [...props.course.weeks] }
    : { id: uid(), name: '', teacher: '', room: '', weekday: 1, start: 1, end: 2, weeks: Array.from({ length: 16 }, (_, i) => i + 1) },
)

const MAXW = 20
const weekList = Array.from({ length: MAXW }, (_, i) => i + 1)
const sections = computed(() => Array.from({ length: props.periodCount }, (_, i) => i + 1))

function toggle(w: number) {
  const i = f.weeks.indexOf(w)
  if (i >= 0) f.weeks.splice(i, 1)
  else f.weeks.push(w)
  f.weeks.sort((a, b) => a - b)
}
function quick(kind: 'all' | 'odd' | 'even' | 'none') {
  const base = Array.from({ length: 16 }, (_, i) => i + 1)
  f.weeks = kind === 'none' ? [] : base.filter((w) => kind === 'all' || (kind === 'odd' ? w % 2 : !(w % 2)))
}

const valid = computed(() => f.name.trim() && f.weeks.length && f.end >= f.start)
function save() {
  if (!valid.value) return
  emit('save', { ...f, name: f.name.trim(), color: f.color || colorFor(f.name) })
}
</script>

<template>
  <div class="sheet-mask" @click.self="emit('close')">
    <div class="sheet">
      <h3 style="margin: 0 0 12px">{{ isNew ? '添加课程' : '编辑课程' }}</h3>
      <div class="field"><label>课程名</label><input v-model="f.name" class="input" placeholder="如：高等数学" /></div>
      <div class="row">
        <div class="field grow"><label>教室</label><input v-model="f.room" class="input" placeholder="如：明德楼 A201" /></div>
        <div class="field grow"><label>老师</label><input v-model="f.teacher" class="input" /></div>
      </div>
      <div class="row">
        <div class="field grow">
          <label>星期</label>
          <select v-model.number="f.weekday" class="input">
            <option v-for="(n, i) in WEEKDAY_NAMES" :key="i" :value="i + 1">{{ n }}</option>
          </select>
        </div>
        <div class="field grow">
          <label>开始节</label>
          <select v-model.number="f.start" class="input"><option v-for="s in sections" :key="s" :value="s">{{ s }}</option></select>
        </div>
        <div class="field grow">
          <label>结束节</label>
          <select v-model.number="f.end" class="input"><option v-for="s in sections" :key="s" :value="s">{{ s }}</option></select>
        </div>
      </div>
      <div class="field">
        <label class="row between">
          <span>上课周（已选 {{ f.weeks.length }} 周）</span>
          <span class="row" style="gap: 4px">
            <button class="chip" @click="quick('all')">1-16</button>
            <button class="chip" @click="quick('odd')">单周</button>
            <button class="chip" @click="quick('even')">双周</button>
            <button class="chip" @click="quick('none')">清空</button>
          </span>
        </label>
        <div class="weeks">
          <button v-for="w in weekList" :key="w" class="chip" :class="{ on: f.weeks.includes(w) }" @click="toggle(w)">{{ w }}</button>
        </div>
      </div>
      <div class="field">
        <label>颜色</label>
        <div class="chips">
          <button v-for="c in COURSE_COLORS" :key="c" class="dot" :class="{ on: f.color === c }" :style="{ background: c }" @click="f.color = c"></button>
        </div>
      </div>
      <div class="row" style="margin-top: 8px">
        <button v-if="!isNew" class="btn danger" @click="emit('remove', f.id)">删除</button>
        <button class="btn ghost grow" @click="emit('close')">取消</button>
        <button class="btn grow" :disabled="!valid" @click="save">保存</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.weeks { display: grid; grid-template-columns: repeat(10, 1fr); gap: 5px; }
.weeks .chip { padding: 5px 0; text-align: center; }
.dot { width: 28px; height: 28px; border-radius: 50%; border: 3px solid #fff; box-shadow: 0 0 0 1px var(--line); }
.dot.on { box-shadow: 0 0 0 2px var(--text); }
</style>
