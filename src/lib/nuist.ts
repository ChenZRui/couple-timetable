/**
 * 南京信息工程大学 —— 金智教育 (Wisedu) EMAP 教务系统课表导入
 *
 * 流程：在内置浏览器中由用户自行登录 jwxt.nuist.edu.cn，
 * 然后注入 INJECT_SCRIPT，在教务系统同源环境下调用课表 JSON 接口，
 * 把原始响应通过 postMessage 传回 App，再由 parseEmapResponse 解析。
 */
import type { Course, Period } from './types'
import { colorFor, parseWeeksBits, parseWeeksText, uid } from './schedule'

export const NUIST_JWXT_URL = 'https://jwxt.nuist.edu.cn/jwapp/sys/emaphome/portal/index.do'
export const NUIST_JWXT_HOST = 'jwxt.nuist.edu.cn'

/**
 * 注入到教务系统页面中执行的脚本（纯 ES2017，无依赖）。
 * 通过 window.mobileApp.postMessage 回传结果（@capgo/inappbrowser 提供）。
 */
export const INJECT_SCRIPT = String.raw`
(function () {
  function send(payload) {
    try {
      if (window.mobileApp && window.mobileApp.postMessage) {
        window.mobileApp.postMessage({ detail: payload });
      } else {
        alert('无法回传数据：' + JSON.stringify(payload).slice(0, 200));
      }
    } catch (e) { alert('回传失败 ' + e); }
  }
  function toast(msg) {
    var d = document.getElementById('__ct_toast');
    if (!d) {
      d = document.createElement('div');
      d.id = '__ct_toast';
      d.style.cssText = 'position:fixed;left:50%;top:20px;transform:translateX(-50%);z-index:2147483647;background:rgba(255,95,135,.95);color:#fff;padding:10px 16px;border-radius:20px;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,.2)';
      document.body.appendChild(d);
    }
    d.textContent = msg;
  }
  async function req(url, body) {
    var r = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        'Accept': 'application/json, text/javascript, */*; q=0.01'
      },
      body: new URLSearchParams(body || {}).toString()
    });
    var t = await r.text();
    try { return JSON.parse(t); } catch (e) { return { __raw: t.slice(0, 2000), __status: r.status, __url: r.url }; }
  }
  function rowsOf(j) {
    if (!j || !j.datas) return null;
    for (var k in j.datas) {
      var v = j.datas[k];
      if (v && Array.isArray(v.rows)) return v.rows;
    }
    return null;
  }
  async function run() {
    if (location.host !== '${NUIST_JWXT_HOST}') {
      send({ type: 'error', message: '当前不在教务系统页面（' + location.host + '），请先完成登录，进入教务系统首页后再点导入。' });
      return;
    }
    toast('正在读取课表…');
    var log = [];
    // 进入"我的课表"应用，让 EMAP 建立该应用会话
    try { await fetch('/jwapp/sys/wdkb/*default/index.do', { credentials: 'include' }); } catch (e) { log.push('index ' + e); }

    var term = null;
    try {
      var t = await req('/jwapp/sys/wdkb/modules/jshkcb/dqxnxq.do', {});
      var tr = rowsOf(t);
      if (tr && tr[0]) term = tr[0].DM || tr[0].XNXQDM || null;
      log.push({ dqxnxq: tr ? tr.slice(0, 2) : t });
    } catch (e) { log.push('dqxnxq ' + e); }

    var endpoints = [
      ['/jwapp/sys/wdkb/modules/xskcb/xskcb.do', { XNXQDM: term || '' }],
      ['/jwapp/sys/wdkb/modules/xskcb/cxxszhxqkb.do', { XNXQDM: term || '' }],
      ['/jwapp/sys/wdkb/modules/xskcb/xspkjgcx.do', { XNXQDM: term || '' }]
    ];
    var found = null;
    for (var i = 0; i < endpoints.length; i++) {
      try {
        var j = await req(endpoints[i][0], endpoints[i][1]);
        var rows = rowsOf(j);
        log.push({ url: endpoints[i][0], count: rows ? rows.length : null, sample: rows ? rows.slice(0, 1) : j });
        if (rows && rows.length) { found = rows; break; }
      } catch (e) { log.push(endpoints[i][0] + ' ' + e); }
    }

    // 节次时间（可选）
    var periods = null;
    try {
      var parts = (term || '').split('-');
      var jc = await req('/jwapp/sys/wdkb/modules/jshkcb/cxjcs.do', parts.length === 3 ? { XN: parts[0] + '-' + parts[1], XQ: parts[2] } : {});
      periods = rowsOf(jc);
    } catch (e) { log.push('cxjcs ' + e); }

    if (found) {
      toast('读取成功，共 ' + found.length + ' 条');
      send({ type: 'result', term: term, rows: found, periods: periods, log: log });
    } else {
      toast('没读到课表，请查看 App 中的调试信息');
      send({ type: 'error', message: '未能从接口读到课表数据', log: log, page: (document.body.innerText || '').slice(0, 3000) });
    }
  }
  window.__ctImport = function () {
    run().catch(function (e) { send({ type: 'error', message: String(e) }); });
  };
  // 悬浮"导入课表"按钮（每次页面加载后注入，幂等）
  function addButton() {
    if (!document.body || document.getElementById('__ct_btn')) return;
    var b = document.createElement('button');
    b.id = '__ct_btn';
    b.textContent = '💗 导入课表';
    b.style.cssText = 'position:fixed;right:16px;bottom:24px;z-index:2147483647;border:none;border-radius:24px;padding:12px 18px;font-size:15px;font-weight:600;color:#fff;background:linear-gradient(135deg,#ff7aa2,#ff5f87);box-shadow:0 6px 16px rgba(255,95,135,.45)';
    b.onclick = function () { window.__ctImport(); };
    document.body.appendChild(b);
  }
  addButton();
  if (!window.__ctObs) window.__ctObs = setInterval(addButton, 1500);
})();
`

type Row = Record<string, unknown>

function str(r: Row, ...keys: string[]): string {
  for (const k of keys) {
    const v = r[k]
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

function num(r: Row, ...keys: string[]): number {
  const s = str(r, ...keys)
  const n = parseInt(s, 10)
  return Number.isFinite(n) ? n : 0
}

/**
 * 从 "1-16周 星期一 第1-2节 明德楼101" 这类文字中提取多段排课
 */
export function parseTimePlaceText(text: string): { weeks: number[]; weekday: number; start: number; end: number; room: string }[] {
  const out: { weeks: number[]; weekday: number; start: number; end: number; room: string }[] = []
  const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 }
  for (const seg of text.split(/[;；]/)) {
    const m = seg.match(/(.*?周[^\s]*)\s*(?:星期|周)([一二三四五六日天])\s*(?:第)?(\d+)(?:-(\d+))?节\s*(.*)/)
    if (!m) continue
    out.push({
      weeks: parseWeeksText(m[1]),
      weekday: map[m[2]],
      start: Number(m[3]),
      end: Number(m[4] || m[3]),
      room: m[5].trim(),
    })
  }
  return out
}

/** EMAP 课表行 → Course[]（合并重复的同一时段课程） */
export function parseEmapRows(rows: Row[]): Course[] {
  const list: Course[] = []
  for (const r of rows) {
    const name = str(r, 'KCM', 'KCMC', 'KCH_DISPLAY')
    if (!name) continue
    const teacher = str(r, 'SKJS', 'JSXM', 'RKJS', 'JSMC')
    let room = str(r, 'JASMC', 'JASDM_DISPLAY', 'JXDD', 'SKDD')
    let weekday = num(r, 'SKXQ', 'XQJ', 'XINGQI')
    let start = num(r, 'KSJC', 'KSJCDM')
    let end = num(r, 'JSJC', 'JSJCDM') || start
    const bits = str(r, 'SKZC')
    let weeks: number[] = /^[01]+$/.test(bits) ? parseWeeksBits(bits) : []
    if (!weeks.length) weeks = parseWeeksText(str(r, 'ZCMC', 'SKZCMC', 'ZC'))

    if (!weekday || !start || !weeks.length) {
      const tp = str(r, 'YPSJDD', 'PKSJDD', 'SJDD')
      const segs = tp ? parseTimePlaceText(tp) : []
      for (const s of segs) {
        list.push({ id: uid(), name, teacher, room: s.room || room, weekday: s.weekday, start: s.start, end: s.end, weeks: s.weeks, color: colorFor(name) })
      }
      continue
    }
    if (end < start) [start, end] = [end, start]
    if (weekday < 1 || weekday > 7) continue
    room = room.replace(/\s+/g, ' ')
    list.push({ id: uid(), name, teacher, room, weekday, start, end, weeks, color: colorFor(name) })
  }
  return mergeCourses(list)
}

export function mergeCourses(list: Course[]): Course[] {
  const map = new Map<string, Course>()
  for (const c of list) {
    const key = [c.name, c.teacher, c.room, c.weekday, c.start, c.end].join('|')
    const ex = map.get(key)
    if (ex) ex.weeks = [...new Set([...ex.weeks, ...c.weeks])].sort((a, b) => a - b)
    else map.set(key, { ...c, weeks: [...c.weeks] })
  }
  // 合并同一课程连续节次（如 1-2 节 和 3-4 节分成两行的情况不合并，保持原样）
  return [...map.values()].sort((a, b) => a.weekday - b.weekday || a.start - b.start)
}

/** 解析节次时间表（cxjcs.do），失败返回 null */
export function parseEmapPeriods(rows: Row[] | null | undefined): Period[] | null {
  if (!rows || !rows.length) return null
  const norm = (s: string) => {
    const m = s.match(/(\d{1,2}):?(\d{2})/)
    return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''
  }
  const items = rows
    .map((r) => ({ jc: num(r, 'JC', 'DM', 'JCDM'), start: norm(str(r, 'KSSJ', 'KSSJ_DISPLAY')), end: norm(str(r, 'JSSJ', 'JSSJ_DISPLAY')) }))
    .filter((x) => x.jc && x.start && x.end)
    .sort((a, b) => a.jc - b.jc)
  if (items.length < 4) return null
  return items.map(({ start, end }) => ({ start, end }))
}

export interface ImportMessage {
  type: 'result' | 'error'
  term?: string | null
  rows?: Row[]
  periods?: Row[] | null
  message?: string
  log?: unknown
  page?: string
}
