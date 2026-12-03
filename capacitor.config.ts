import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.lovedaily.timetable',
  appName: '恋爱课表',
  webDir: 'dist',
  android: { allowMixedContent: true },
  ios: {
    contentInset: 'never',
    allowsLinkPreview: false,
    scrollEnabled: true,
  },
  plugins: {
    LocalNotifications: { iconColor: '#FF7AA2' },
  },
}

export default config
