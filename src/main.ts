import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { App as CapApp } from '@capacitor/app'
import App from './App.vue'
import TodayView from './views/TodayView.vue'
import WeekView from './views/WeekView.vue'
import CoursesView from './views/CoursesView.vue'
import MeView from './views/MeView.vue'
import { init, onDataChanged, partnerSettings, reload, state } from './store'
import { buildReminders, scheduleReminders } from './lib/notify'
import './style.css'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/today' },
    { path: '/today', component: TodayView },
    { path: '/week', component: WeekView },
    { path: '/courses', component: CoursesView },
    { path: '/me', component: MeView },
  ],
})

createApp(App).use(router).mount('#app')

let lastReminderKey = ''
function refreshReminders() {
  if (!state.partner) return
  const evs = buildReminders(state.partnerCourses, partnerSettings.value, state.partner.nickname || 'TA', state.prefs)
  const key = JSON.stringify(evs.map((e) => [e.id, +e.at]))
  if (key === lastReminderKey) return
  lastReminderKey = key
  scheduleReminders(evs).catch((e) => console.warn('提醒设置失败', e))
}

onDataChanged(refreshReminders)
init().then(refreshReminders)

CapApp.addListener('resume', () => {
  reload().catch(() => {})
  refreshReminders()
}).catch(() => {})
