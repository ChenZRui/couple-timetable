export const FEEDBACK_EMAIL = '2675150339@qq.com'

export type FeedbackCategory = 'bug' | 'school' | 'widget' | 'feature'

export const FEEDBACK_CATEGORIES: { id: FeedbackCategory; label: string }[] = [
  { id: 'bug', label: '🐛 问题报错' },
  { id: 'school', label: '🏫 学校教务适配' },
  { id: 'widget', label: '📌 桌面组件/界面' },
  { id: 'feature', label: '💡 功能建议' },
]

export interface FeedbackInput {
  category: FeedbackCategory
  content: string
  contact?: string
  nickname?: string
  account?: string
  appVersion: string
  platform: string
}

export function categoryLabel(cat: FeedbackCategory): string {
  return FEEDBACK_CATEGORIES.find((c) => c.id === cat)?.label.replace(/^[^\s]+\s*/, '') || '问题反馈'
}

export function formatFeedbackMail(input: FeedbackInput): { to: string; subject: string; body: string } {
  const catName = categoryLabel(input.category)
  const who = (input.nickname || '').trim() || '匿名同学'
  const subject = `【恋爱课表反馈·${catName}】来自 ${who} (v${input.appVersion})`
  const lines = [
    `反馈类型：${catName}`,
    `反馈内容：`,
    input.content.trim(),
    ``,
    `--- 附加信息 ---`,
    `用户昵称：${who}`,
    `登录账号：${input.account || '游客'}`,
    `联系方式：${(input.contact || '').trim() || '未填写'}`,
    `应用版本：v${input.appVersion} (${input.platform})`,
    `提交时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`,
  ]
  return {
    to: FEEDBACK_EMAIL,
    subject,
    body: lines.join('\n'),
  }
}
