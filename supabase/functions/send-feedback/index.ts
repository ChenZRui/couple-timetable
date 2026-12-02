// Supabase Edge Function: send-feedback
// 自动将 App 内提交的用户反馈发送至 2675150339@qq.com
// 部署方式：Supabase 控制台 → Edge Functions → Deploy a new function (命名为 send-feedback)
// 环境变量配置（二选一）：
//   方式 A（推荐，直接用 QQ 邮箱官方免费 SMTP）：设置 Secret `QQ_SMTP_PASS` = 2675150339@qq.com 的 16 位 SMTP 授权码
//   方式 B（Resend API）：设置 Secret `RESEND_API_KEY` = re_xxxxxx

const TARGET_EMAIL = '2675150339@qq.com'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function toUtf8Base64(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

async function sendViaQqSmtp(smtpUser: string, smtpPass: string, to: string, subject: string, body: string) {
  const conn = await Deno.connectTls({ hostname: 'smtp.qq.com', port: 465 })
  const dec = new TextDecoder()
  const enc = new TextEncoder()
  let buf = ''

  async function readResp(): Promise<string> {
    while (true) {
      const lines = buf.split('\r\n')
      for (let i = 0; i < lines.length - 1; i++) {
        if (/^\d{3} /.test(lines[i])) {
          const code = lines[i].slice(0, 3)
          const full = lines.slice(0, i + 1).join('\n')
          buf = lines.slice(i + 1).join('\r\n')
          if (code.startsWith('4') || code.startsWith('5')) {
            throw new Error('SMTP error: ' + full)
          }
          return full
        }
      }
      const chunk = new Uint8Array(2048)
      const n = await conn.read(chunk)
      if (n === null) throw new Error('SMTP connection closed unexpectedly')
      buf += dec.decode(chunk.subarray(0, n))
    }
  }

  async function cmd(line: string): Promise<string> {
    await conn.write(enc.encode(line + '\r\n'))
    return await readResp()
  }

  try {
    await readResp()
    await cmd('EHLO coupletimetable.local')
    await cmd('AUTH LOGIN')
    await cmd(btoa(smtpUser))
    await cmd(btoa(smtpPass))
    await cmd(`MAIL FROM:<${smtpUser}>`)
    await cmd(`RCPT TO:<${to}>`)
    await cmd('DATA')

    const encodedSubject = `=?UTF-8?B?${toUtf8Base64(subject)}?=`
    const encodedBody = toUtf8Base64(body).replace(/.{1,76}/g, '$&\r\n').trim()
    const rawMail = [
      `From: "恋爱课表反馈" <${smtpUser}>`,
      `To: <${to}>`,
      `Subject: ${encodedSubject}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/plain; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      ``,
      encodedBody,
      `.`,
    ].join('\r\n')

    await cmd(rawMail)
    await conn.write(enc.encode('QUIT\r\n')).catch(() => {})
  } finally {
    try { conn.close() } catch { /* ignore */ }
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }
  try {
    const payload = await req.json()
    const subject = String(payload.subject || '【恋爱课表】用户问题反馈')
    const body = String(payload.body || payload.content || '')

    const qqPass = Deno.env.get('QQ_SMTP_PASS')
    if (qqPass) {
      const qqUser = Deno.env.get('QQ_SMTP_USER') || TARGET_EMAIL
      await sendViaQqSmtp(qqUser, qqPass, TARGET_EMAIL, subject, body)
      return new Response(JSON.stringify({ sent: true, channel: 'qq_smtp' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    const resendKey = Deno.env.get('RESEND_API_KEY')
    if (resendKey) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: '恋爱课表反馈 <onboarding@resend.dev>',
          to: [TARGET_EMAIL],
          subject,
          text: body,
        }),
      })
      if (!r.ok) throw new Error(await r.text())
      return new Response(JSON.stringify({ sent: true, channel: 'resend' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ sent: false, reason: 'no_mail_secret_configured' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(JSON.stringify({ sent: false, error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
