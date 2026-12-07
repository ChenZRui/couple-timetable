// Supabase Edge Function: ocr-timetable
// 使用服务端配置的 GEMINI_API_KEY 识别高校课表截图/照片，返回标准化课程与作息 JSON
// 部署方式：Supabase 控制台 → Edge Functions → Deploy a new function (命名为 ocr-timetable)
// 环境变量：Supabase Edge Functions → Secrets → GEMINI_API_KEY

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const DAILY_LIMIT_PER_CALLER = 15
const MAX_BASE64_CHARS = 3_800_000 // ~2.8 MB
// 按 Free Tier 实测可用模型池排序（排除 Free Tier 0 配额模型，减少无效往返）
const MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite',
  'gemma-4-26b-a4b-it',
  'gemma-4-31b-it',
] as const

const dailyQuota = new Map<string, number>()

function getCallerKey(req: Request): string {
  const auth = req.headers.get('authorization') || ''
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim()
    const parts = token.split('.')
    if (parts.length === 3) {
      try {
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
        const json = JSON.parse(atob(b64))
        if (json?.sub && json?.role === 'authenticated') {
          return `uid:${json.sub}`
        }
      } catch {
        // ignore JWT decode error
      }
    }
  }
  const forwarded = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'anon'
  const ip = forwarded.split(',')[0].trim() || 'anon'
  return `ip:${ip}`
}

function checkQuota(caller: string, consume: boolean): { allowed: boolean; remaining: number } {
  const day = new Date().toISOString().slice(0, 10)
  if (dailyQuota.size > 500) {
    for (const k of dailyQuota.keys()) {
      if (!k.startsWith(day + '|')) dailyQuota.delete(k)
    }
  }
  const bucket = `${day}|${caller}`
  const used = dailyQuota.get(bucket) || 0
  if (used >= DAILY_LIMIT_PER_CALLER) {
    return { allowed: false, remaining: 0 }
  }
  if (consume) {
    dailyQuota.set(bucket, used + 1)
    return { allowed: true, remaining: DAILY_LIMIT_PER_CALLER - used - 1 }
  }
  return { allowed: true, remaining: DAILY_LIMIT_PER_CALLER - used }
}

const TIMETABLE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    term: {
      type: 'string',
      description: '图中显示的学年学期名称（如 2026-2027学年第一学期），未显示则填 ""',
    },
    courses: {
      type: 'array',
      description: '识别出的全部课程安排列表；若同一格内有单双周或不同周段的多门课，拆分为多条记录',
      items: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: '纯课程名称（去除节次、周数、教室、老师、必修/选修等附加字样）',
          },
          teacher: {
            type: 'string',
            description: '授课教师姓名，未知或未显示则填 ""',
          },
          room: {
            type: 'string',
            description: '上课教室或场馆名称（如 明德楼A201），未知则填 ""',
          },
          weekday: {
            type: 'integer',
            description: '星期几：1=周一, 2=周二, 3=周三, 4=周四, 5=周五, 6=周六, 7=周日',
          },
          start: {
            type: 'integer',
            description: '起始小节（从 1 开始的正整数，例如第 1-2 节填 1，第 3-4 节填 3）',
          },
          end: {
            type: 'integer',
            description: '结束小节（从 1 开始的正整数且 >= start，例如第 1-2 节填 2，第 3-4 节填 4）',
          },
          weeksText: {
            type: 'string',
            description: '周次原始文本，如 "1-16周"、"1-15单周"、"2-16双周"、"1-8,10-16周"；若图中未标注周次填 "1-16周"',
          },
          weeks: {
            type: 'array',
            items: { type: 'integer' },
            description: '展开后的上课周次整数数组（如 [1,2,...,16]；单周仅奇数，双周仅偶数；未标注默认 1..16）',
          },
        },
        required: ['name', 'teacher', 'room', 'weekday', 'start', 'end', 'weeksText', 'weeks'],
      },
    },
    periods: {
      type: 'array',
      description: '若图中明确标出了各小节的起止时间（如第1节 08:00-08:45），按小节顺序列出；未标出具体时间点则返回空数组 []',
      items: {
        type: 'object',
        properties: {
          section: { type: 'integer', description: '第几小节（从 1 开始）' },
          start: { type: 'string', description: '开始时间 HH:mm，如 08:00' },
          end: { type: 'string', description: '结束时间 HH:mm，如 08:45' },
        },
        required: ['section', 'start', 'end'],
      },
    },
  },
  required: ['term', 'courses', 'periods'],
}

function buildPrompt(hint: string): string {
  const base = [
    '你是一个精准的中国高校课程表 OCR 与结构化提取助手。请仔细阅读这张课程表截图或照片，提取出所有课程安排。',
    '提取规则：',
    '1. 【表头星期对齐】：务必先看清顶部表头顺序！有的课表第一列是“周一”，有的第一列是“周日”，必须严格按列头对应为 1=周一, 2=周二, 3=周三, 4=周四, 5=周五, 6=周六, 7=周日。',
    '2. 【节次统一按小节（1~12节）编号】：',
    '   - 若左侧行头直接标有 1, 2, 3...12 小节，按课块跨越的起止小节填写 start 和 end（如跨 1、2 两格则 start=1, end=2；跨 9、10、11 三格则 start=9, end=11）。',
    '   - 若左侧行头按“第一大节/第二大节/第三大节/第四大节/第五大节”展示且整表只有 5~6 行大节，请换算为标准小节：第一大节→1-2，第二大节→3-4，第三大节→5-6，第四大节→7-8，第五大节→9-10，第六大节→11-12。',
    '   - 若是选课结果列表图（非网格），直接读取文字中的星期与节次（如“周三第3-4节{1-16周}”→ weekday=3, start=3, end=4）。',
    '3. 【同格多课拆分】：如果同一个格子里上下排列或用分隔符列出了多门课（常见于单双周轮换，或前8周/后8周分段课），必须拆成多条独立的课程记录！',
    '4. 【周次解析】：看清“单周/双周/(单)/(双)/1-8,10-16周”等标记，同时填入 weeksText 与展开后的 weeks 整数数组；若整张图完全未写周次，默认按 1-16 周处理。',
    '5. 【字段干净】：name 只保留课程名本身，不要把“@明德楼A201”、“(1-16周)”或教师名混进 name；教室填入 room，教师填入 teacher（没有就填 ""）。',
  ]
  if (hint) {
    base.push(`6. 【用户补充说明（高优先级）】：${hint}`)
  }
  base.push(
    '7. 【输出 JSON 结构】：严格输出 JSON 对象 {"term": "...", "courses": [{"name": "...", "teacher": "...", "room": "...", "weekday": 1, "start": 1, "end": 2, "weeksText": "1-16周", "weeks": [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16]}], "periods": []}。',
  )
  return base.join('\n')
}

function extractOutputText(respJson: Record<string, unknown>): string {
  if (typeof respJson.output_text === 'string' && respJson.output_text.trim()) {
    return respJson.output_text.trim()
  }
  const steps = Array.isArray(respJson.steps) ? respJson.steps : []
  const chunks: string[] = []
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as { type?: string; content?: Array<{ type?: string; text?: string }> }
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const part of step.content) {
        if (part?.type === 'text' && typeof part.text === 'string') {
          chunks.push(part.text)
        }
      }
      if (chunks.length) break
    }
  }
  return chunks.join('').trim()
}

const MINIMAL_THINKING_MODELS = new Set([
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
])

async function callGeminiInteractions(params: {
  apiKey: string
  model: string
  prompt: string
  base64: string
  mimeType: string
}) {
  const isGemma = params.model.startsWith('gemma-')
  const reqBody: Record<string, unknown> = {
    model: params.model,
    store: false,
    input: [
      {
        type: 'user_input',
        content: [
          { type: 'text', text: params.prompt },
          { type: 'image', data: params.base64, mime_type: params.mimeType },
        ],
      },
    ],
  }
  if (!isGemma) {
    reqBody.generation_config = {
      thinking_level: MINIMAL_THINKING_MODELS.has(params.model) ? 'minimal' : 'low',
    }
    reqBody.response_format = {
      type: 'text',
      mime_type: 'application/json',
      schema: TIMETABLE_JSON_SCHEMA,
    }
  }
  const res = await fetch('https://generativelanguage.googleapis.com/v1/interactions', {
    method: 'POST',
    signal: AbortSignal.timeout(22_000),
    headers: {
      'x-goog-api-key': params.apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(reqBody),
  })
  const rawText = await res.text()
  let json: Record<string, unknown> = {}
  try {
    json = JSON.parse(rawText)
  } catch {
    throw new Error(`Gemini 响应非 JSON (HTTP ${res.status}): ${rawText.slice(0, 240)}`)
  }
  if (!res.ok) {
    const errObj = (json.error as { message?: string; status?: string }) || {}
    const msg = errObj.message || rawText.slice(0, 240)
    const err = new Error(`HTTP ${res.status}: ${msg}`)
    ;(err as Error & { status?: number }).status = res.status
    throw err
  }
  let text = extractOutputText(json)
  if (!text) {
    throw new Error('模型未返回有效文本内容')
  }
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) text = fence[1].trim()
  return { parsed: JSON.parse(text), usage: json.usage ?? null }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const payload = await req.json()
    let rawImage = String(payload?.image || '').trim()
    let mimeType = String(payload?.mimeType || 'image/jpeg').trim()
    const hint = String(payload?.hint || '').trim().slice(0, 200)
    const customApiKey = String(payload?.customApiKey || '').trim()

    if (!rawImage) {
      return new Response(JSON.stringify({ ok: false, error: '未收到课表图片数据' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const dataUrlMatch = rawImage.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
    if (dataUrlMatch) {
      mimeType = dataUrlMatch[1]
      rawImage = dataUrlMatch[2]
    }
    rawImage = rawImage.replace(/\s+/g, '')

    if (rawImage.length > MAX_BASE64_CHARS) {
      return new Response(JSON.stringify({ ok: false, error: '图片体积过大，请换一张清晰截图重试' }), {
        status: 413,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const apiKey = customApiKey || (Deno.env.get('GEMINI_API_KEY') || '').trim()
    if (!apiKey) {
      return new Response(
        JSON.stringify({ ok: false, error: '云端尚未配置 GEMINI_API_KEY，请在 Supabase Edge Functions Secrets 中添加' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      )
    }

    const caller = customApiKey ? '' : getCallerKey(req)
    if (!customApiKey) {
      const q = checkQuota(caller, false)
      if (!q.allowed) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: `今日免费识图次数已用完（每日限 ${DAILY_LIMIT_PER_CALLER} 次），可明天再试或在高级设置中填入自己的 Key`,
          }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        )
      }
    }

    const prompt = buildPrompt(hint)
    let lastErr: unknown = null
    const attemptsLog: string[] = []
    const startedAt = Date.now()

    // 两轮尝试：第一轮遍历全部可用模型池，若遇高峰期 503 拥堵则间隔退避重试轻量池
    const candidates = [
      ...MODELS,
      'gemini-3.5-flash-lite',
      'gemma-4-26b-a4b-it',
      'gemini-3.1-flash-lite',
      'gemini-4-hydrogen',
    ]
    for (let idx = 0; idx < candidates.length; idx++) {
      if (Date.now() - startedAt > 46_000) break
      const model = candidates[idx]
      if (idx >= MODELS.length) {
        await new Promise((r) => setTimeout(r, 2200))
      }
      try {
        const { parsed, usage } = await callGeminiInteractions({
          apiKey,
          model,
          prompt,
          base64: rawImage,
          mimeType,
        })
        const remainingQuota = customApiKey ? null : checkQuota(caller, true).remaining
        return new Response(
          JSON.stringify({
            ok: true,
            model,
            remainingQuota,
            usage,
            data: parsed,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        )
      } catch (err) {
        lastErr = err
        const status = (err as { status?: number })?.status || 0
        const msg = (err as Error)?.message || String(err)
        attemptsLog.push(`${model}: ${msg}`)
        // 仅当 API Key 本身无效时提前终止；某单个模型无权限/不存在/高峰拥堵均继续切换备用模型
        if (status === 401 || /api[_ ]?key[_ ]?(not[_ ]?valid|invalid)/i.test(msg)) {
          break
        }
      }
    }

    const errMsg = (lastErr as Error)?.message || String(lastErr)
    const isBusy = /high demand|503|overloaded/i.test(errMsg)
    const friendly = isBusy
      ? 'Google 免费算力池当前正处高峰拥堵（503），请隔几秒再点一次「开始识别」即可'
      : `AI 识图请求失败：${errMsg}`
    return new Response(
      JSON.stringify({ ok: false, error: friendly, attempts: attemptsLog }),
      { status: isBusy ? 503 : 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: '识图服务异常：' + ((err as Error)?.message || String(err)) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    )
  }
})
