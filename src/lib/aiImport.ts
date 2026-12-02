/**
 * AI 截图识别课表（兜底任意未适配学校 / 校园网受限场景）
 *
 * 支持：
 * - OpenAI 兼容视觉接口（通义千问 Qwen-VL / 硅基流动 / OpenAI / 自建代理）
 * - Google Gemini Vision REST 接口
 */
import type { Course, Period } from './types'
import { colorFor, parseWeeksText, uid } from './schedule'
import { mergeCourses } from './nuist'

const AI_CONFIG_KEY = 'ct.ai.v1'

export interface AiConfig {
  provider: 'openai' | 'gemini'
  baseUrl: string
  apiKey: string
  model: string
}

export const AI_PRESETS: { label: string; tip: string; config: Omit<AiConfig, 'apiKey'> }[] = [
  {
    label: '豆包视觉 (火山方舟)',
    tip: '填火山方舟 API Key；模型名可用默认或你的推理接入点 ep-xxxx',
    config: {
      provider: 'openai',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      model: 'doubao-1-5-vision-pro-32k-250115',
    },
  },
  {
    label: 'DeepSeek-VL2 (硅基流动)',
    tip: 'DeepSeek 视觉版（硅基流动免费额度充足，注册即可拿 Key）',
    config: {
      provider: 'openai',
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'deepseek-ai/deepseek-vl2',
    },
  },
  {
    label: '智谱 GLM-4V (免费)',
    tip: '智谱开放平台免费视觉模型，支持中文课表截图',
    config: {
      provider: 'openai',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      model: 'glm-4v-flash',
    },
  },
  {
    label: '通义千问 Qwen-VL',
    tip: '阿里云百炼 DashScope 视觉模型',
    config: {
      provider: 'openai',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-vl-plus',
    },
  },
  {
    label: 'Google Gemini',
    tip: 'Google AI Studio API Key',
    config: {
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-2.5-flash',
    },
  },
  {
    label: '自定义兼容接口',
    tip: '支持任意 OpenAI 兼容视觉代理',
    config: {
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    },
  },
]

export function getAiConfig(): AiConfig | null {
  try {
    const saved = JSON.parse(localStorage.getItem(AI_CONFIG_KEY) || 'null') as Partial<AiConfig> | null
    if (saved?.baseUrl && saved?.apiKey && saved?.model) {
      return {
        provider: saved.provider === 'gemini' || saved.baseUrl.includes('generativelanguage.googleapis.com') ? 'gemini' : 'openai',
        baseUrl: saved.baseUrl.trim().replace(/\/+$/, ''),
        apiKey: saved.apiKey.trim(),
        model: saved.model.trim(),
      }
    }
  } catch {
    /* ignore */
  }
  const url = import.meta.env.VITE_AI_API_URL as string | undefined
  const key = import.meta.env.VITE_AI_API_KEY as string | undefined
  const model = import.meta.env.VITE_AI_MODEL as string | undefined
  if (url && key && model) {
    return {
      provider: url.includes('generativelanguage.googleapis.com') ? 'gemini' : 'openai',
      baseUrl: url.trim().replace(/\/+$/, ''),
      apiKey: key.trim(),
      model: model.trim(),
    }
  }
  return null
}

export function setAiConfig(cfg: AiConfig | null) {
  if (cfg) localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(cfg))
  else localStorage.removeItem(AI_CONFIG_KEY)
}

const PROMPT = `你是一个中国高校课表识别助手。请从用户上传的课表截图中提取所有课程和（如果图中清晰可见的）每节课作息时间。
严格只输出一个 JSON 对象，不要有任何多余解释或 markdown 标记，格式如下：
{
  "courses": [
    {
      "name": "高等数学",
      "teacher": "张三",
      "room": "明德楼101",
      "weekday": 1,
      "start": 1,
      "end": 2,
      "weeks": "1-16周"
    }
  ],
  "periods": [
    { "start": "08:00", "end": "08:45" }
  ]
}
规则：
1. weekday 为 1-7 的整数（1=周一 ... 7=周日）。
2. start 和 end 为起始和结束小节号（整数，如第1-2节填 1 和 2）。
3. weeks 可填周次字符串（如 "1-16周"、"1-15周(单)"、"1-8,10-16周"）或数字数组；若图中未标明周次则填 "1-16周"。
4. teacher 或 room 看不清时填 ""。
5. 如果图中没有显示每节课具体上下课时间，periods 省略或填 []。`

/** 把图片压缩为最大边 1600px 的 JPEG base64（不含 data: 前缀） */
export async function compressImageToBase64(file: File): Promise<{ base64: string; mime: string }> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.readAsDataURL(file)
  })
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = reject
      i.src = dataUrl
    })
    const maxSide = 1600
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1))
    const w = Math.max(1, Math.round(img.width * scale))
    const h = Math.max(1, Math.round(img.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.drawImage(img, 0, 0, w, h)
    const out = canvas.toDataURL('image/jpeg', 0.85)
    return { base64: out.split(',')[1], mime: 'image/jpeg' }
  } catch {
    const comma = dataUrl.indexOf(',')
    const mimeMatch = dataUrl.match(/^data:([^;]+);/)
    return { base64: comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl, mime: mimeMatch?.[1] || file.type || 'image/jpeg' }
  }
}

const WEEKDAY_MAP: Record<string, number> = {
  '1': 1, 一: 1, 周一: 1, 星期一: 1,
  '2': 2, 二: 2, 周二: 2, 星期二: 2,
  '3': 3, 三: 3, 周三: 3, 星期三: 3,
  '4': 4, 四: 4, 周四: 4, 星期四: 4,
  '5': 5, 五: 5, 周五: 5, 星期五: 5,
  '6': 6, 六: 6, 周六: 6, 星期六: 6,
  '7': 7, 日: 7, 天: 7, 周日: 7, 周天: 7, 星期日: 7, 星期天: 7,
}

function normTime(s: unknown): string {
  const m = String(s || '').match(/(\d{1,2}):(\d{2})/)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''
}

/** 解析 AI 返回的文本（容忍 markdown 代码块和轻微格式偏差） */
export function parseAiScheduleJson(rawText: string): { courses: Course[]; periods: Period[] | null } {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim()
  const startIdx = cleaned.indexOf('{')
  const endIdx = cleaned.lastIndexOf('}')
  const jsonStr = startIdx >= 0 && endIdx > startIdx ? cleaned.slice(startIdx, endIdx + 1) : cleaned
  const parsed = JSON.parse(jsonStr) as { courses?: Record<string, unknown>[]; periods?: Record<string, unknown>[] }

  const list: Course[] = []
  for (const item of Array.isArray(parsed.courses) ? parsed.courses : []) {
    const name = String(item.name || '').trim()
    if (!name) continue
    const wdRaw = String(item.weekday ?? '').trim()
    const weekday = WEEKDAY_MAP[wdRaw] || parseInt(wdRaw, 10)
    if (!weekday || weekday < 1 || weekday > 7) continue
    let start = parseInt(String(item.start ?? ''), 10)
    let end = parseInt(String(item.end ?? start), 10)
    if (!Number.isFinite(start) || start < 1) continue
    if (!Number.isFinite(end) || end < start) end = start

    let weeks: number[] = []
    if (Array.isArray(item.weeks)) {
      weeks = item.weeks.map(Number).filter((w) => Number.isFinite(w) && w >= 1 && w <= 30)
    } else if (typeof item.weeks === 'string') {
      weeks = parseWeeksText(item.weeks)
    }
    if (!weeks.length) weeks = Array.from({ length: 16 }, (_, i) => i + 1)

    list.push({
      id: uid(),
      name,
      teacher: String(item.teacher || '').trim(),
      room: String(item.room || '').trim(),
      weekday,
      start,
      end,
      weeks: [...new Set(weeks)].sort((a, b) => a - b),
      color: colorFor(name),
    })
  }

  let periods: Period[] | null = null
  if (Array.isArray(parsed.periods) && parsed.periods.length >= 4) {
    const ps = parsed.periods
      .map((p) => ({ start: normTime(p.start), end: normTime(p.end) }))
      .filter((p) => p.start && p.end)
    if (ps.length >= 4) periods = ps
  }

  return { courses: mergeCourses(list), periods }
}

/** 调用配置的视觉模型识别课表截图 */
export async function recognizeTimetableImage(file: File, cfg: AiConfig): Promise<{ courses: Course[]; periods: Period[] | null }> {
  const { base64, mime } = await compressImageToBase64(file)
  let text = ''

  if (cfg.provider === 'gemini') {
    const url = `${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: PROMPT },
              { inline_data: { mime_type: mime, data: base64 } },
            ],
          },
        ],
        generationConfig: { temperature: 0.1 },
      }),
    })
    const j = await resp.json()
    if (!resp.ok) throw new Error(j?.error?.message || `AI 接口报错 (${resp.status})`)
    text = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || '').join('') || ''
  } else {
    const url = cfg.baseUrl.endsWith('/chat/completions') ? cfg.baseUrl : `${cfg.baseUrl}/chat/completions`
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.1,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: PROMPT },
              { type: 'image_url', image_url: { url: `data:${mime};base64,${base64}` } },
            ],
          },
        ],
      }),
    })
    const j = await resp.json()
    if (!resp.ok) throw new Error(j?.error?.message || `AI 接口报错 (${resp.status})`)
    text = j?.choices?.[0]?.message?.content || ''
  }

  if (!text.trim()) throw new Error('AI 未返回识别内容')
  const res = parseAiScheduleJson(text)
  if (!res.courses.length) throw new Error('未能从截图中识别到有效课程，请尝试更清晰的整周课表截图')
  return res
}
