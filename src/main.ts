import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { App as CapApp } from '@capacitor/app'
import App from './App.vue'
import TodayView from './views/TodayView.vue'
import WeekView from './views/WeekView.vue'
import CoursesView from './views/CoursesView.vue'
import MeView from './views/MeView.vue'
import { checkLatestRelease, init, mySettings, onDataChanged, partnerSettings, partnerView, pinnedMilestone, reload, state } from './store'
import { buildReminders, scheduleReminders } from './lib/notify'
import { buildWidgetSnapshot, renderAvatarPngBase64, syncHomeWidget } from './lib/widget'
import { isImageAvatar } from './lib/avatars'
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

export function refreshWidget() {
  const pv = partnerView.value
  const safeEmoji = (av: string | null | undefined, fb: string) => (!av || isImageAvatar(av) ? fb : av)
  const meRaw = state.me.avatar || '🐰'
  const taRaw = pv?.profile.avatar || '🐻'

  Promise.all([
    renderAvatarPngBase64(meRaw, '🐰'),
    pv ? renderAvatarPngBase64(taRaw, '🐻') : Promise.resolve(undefined),
  ]).then(([mePng, taPng]) => {
    const snap = buildWidgetSnapshot({
      meName: state.me.nickname || '我',
      meAvatar: safeEmoji(state.me.avatar, '🐰'),
      meAvatarPng: mePng,
      meSettings: mySettings.value,
      meCourses: state.myCourses,
      partner: pv
        ? {
            name: pv.profile.nickname || 'TA',
            avatar: safeEmoji(pv.profile.avatar, '🐻'),
            avatarPng: taPng,
            settings: partnerSettings.value,
            courses: pv.courses,
          }
        : null,
      milestone: pinnedMilestone.value,
    })
    return syncHomeWidget(snap)
  }).catch(() => {})
}

function refreshAll() {
  refreshReminders()
  refreshWidget()
}

onDataChanged(refreshAll)
init().then(refreshAll)

CapApp.addListener('resume', () => {
  reload().catch(() => {})
  checkLatestRelease(false).catch(() => {})
  refreshAll()
}).catch(() => {})

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      checkLatestRelease(false).catch(() => {})
    }
  })
}
