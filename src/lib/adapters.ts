/**
 * 多高校教务系统适配器（金智 EMAP / 新版正方 / 强智 / 通用网页表格）
 *
 * 每个适配器提供：
 * 1. buildInjectScript(school): 生成注入到 WebView 的纯 ES2017 脚本
 * 2. parsePayload(msg): 将 WebView 回传的数据统一解析为 Course[] 和可选 Period[]
 */
import type { Course, Period } from './types'
import { colorFor, parseWeeksBits, parseWeeksText, uid } from './schedule'
import { mergeCourses, parseEmapPeriods, parseEmapRows, parseTimePlaceText, type ImportMessage } from './nuist'

export type AdapterKind = 'emap' | 'zf' | 'qz' | 'generic'

export interface SchoolConfig {
  id: string
  name: string
  shortName?: string
  province?: string
  adapter: AdapterKind
  url: string
  /** 可选：限制抓取时检查的域名关键字（留空则不限制，适合自定义网址） */
  host?: string
  /** 可选：该校默认作息表 */
  periods?: Period[]
  /** 可选：云端下发的自定义注入脚本（优先级高于内置适配器） */
  customScript?: string
  /** 提示文案，例如是否需要校园网 */
  hint?: string
}

export interface AdapterResult {
  courses: Course[]
  periods: Period[] | null
  term?: string | null
}

/** 公共 WebView 壳：toast + postMessage + 悬浮导入按钮 */
function wrapWebViewScript(runnerBody: string): string {
  return String.raw`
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
      d.style.cssText = 'position:fixed;left:50%;top:20px;transform:translateX(-50%);z-index:2147483647;background:rgba(255,95,135,.95);color:#fff;padding:10px 16px;border-radius:20px;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,.2);max-width:85vw;text-align:center';
      document.body.appendChild(d);
    }
    d.textContent = msg;
  }
  ${runnerBody}
  window.__ctImport = function () {
    run().catch(function (e) { send({ type: 'error', message: String(e) }); });
  };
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
}

function buildEmapScript(host?: string): string {
  const hostGuard = host
    ? `if (location.host.indexOf(${JSON.stringify(host)}) === -1) {
      send({ type: 'error', adapter: 'emap', message: '当前不在教务系统页面（' + location.host + '），请先完成登录，进入教务系统首页后再点导入。' });
      return;
    }`
    : ''
  return wrapWebViewScript(`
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
    ${hostGuard}
    toast('正在读取金智 EMAP 课表…');
    var log = [];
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

    var periods = null;
    try {
      var parts = (term || '').split('-');
      var jc = await req('/jwapp/sys/wdkb/modules/jshkcb/cxjcs.do', parts.length === 3 ? { XN: parts[0] + '-' + parts[1], XQ: parts[2] } : {});
      periods = rowsOf(jc);
    } catch (e) { log.push('cxjcs ' + e); }

    if (found) {
      toast('读取成功，共 ' + found.length + ' 条');
      send({ type: 'result', adapter: 'emap', term: term, rows: found, periods: periods, log: log });
    } else {
      toast('没读到课表，请查看调试信息');
      send({ type: 'error', adapter: 'emap', message: '未能从金智 EMAP 接口读到课表数据', log: log, page: (document.body.innerText || '').slice(0, 2000) });
    }
  }`)
}

function buildZfScript(): string {
  return wrapWebViewScript(String.raw`
  async function postForm(url, body) {
    var r = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: new URLSearchParams(body || {}).toString()
    });
    var t = await r.text();
    try { return JSON.parse(t); } catch (e) { return { __raw: t.slice(0, 1500), __status: r.status }; }
  }
  function getPrefix() {
    var m = location.pathname.match(/^(\/[^/]+)\//);
    return m ? m[1] : '/jwglxt';
  }
  function guessTerm() {
    var xnmEl = document.querySelector('#xnm, select[name="xnm"]');
    var xqmEl = document.querySelector('#xqm, select[name="xqm"]');
    if (xnmEl && xqmEl && xnmEl.value && xqmEl.value) {
      return { xnm: xnmEl.value, xqm: xqmEl.value };
    }
    var now = new Date();
    var y = now.getFullYear();
    var mo = now.getMonth() + 1;
    if (mo >= 8) return { xnm: String(y), xqm: '3' };
    if (mo === 1) return { xnm: String(y - 1), xqm: '3' };
    return { xnm: String(y - 1), xqm: '12' };
  }
  async function run() {
    toast('正在读取正方教务课表…');
    var prefix = getPrefix();
    var log = [{ prefix: prefix, url: location.href }];
    var t = guessTerm();
    var terms = [t];
    if (t.xqm === '3') terms.push({ xnm: t.xnm, xqm: '12' });
    else terms.push({ xnm: t.xnm, xqm: '3' });

    var endpoints = [
      prefix + '/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N2151',
      prefix + '/kbcx/xskbcx_cxXsKb.html?gnmkdm=N2151',
      '/jwglxt/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N2151',
      '/jwglxt/kbcx/xskbcx_cxXsKb.html?gnmkdm=N2151'
    ];
    var found = null;
    var usedTerm = '';
    for (var ti = 0; ti < terms.length && !found; ti++) {
      for (var ei = 0; ei < endpoints.length && !found; ei++) {
        try {
          var j = await postForm(endpoints[ei], terms[ti]);
          var list = j && (j.kbList || j.sjkList);
          log.push({ url: endpoints[ei], term: terms[ti], count: Array.isArray(list) ? list.length : null });
          if (Array.isArray(list) && list.length) {
            found = list;
            usedTerm = terms[ti].xnm + '-' + (terms[ti].xqm === '3' ? '1' : terms[ti].xqm === '12' ? '2' : terms[ti].xqm);
          }
        } catch (e) { log.push(endpoints[ei] + ' ' + e); }
      }
    }
    if (found) {
      toast('读取成功，共 ' + found.length + ' 条');
      send({ type: 'result', adapter: 'zf', term: usedTerm, rows: found, log: log });
    } else {
      toast('没读到正方课表，请先进入“个人课表”页再试');
      send({ type: 'error', adapter: 'zf', message: '未能从正方教务接口读到课表，请先在网页中打开“个人课表查询”页面后再点导入。', log: log, page: (document.body.innerText || '').slice(0, 2000) });
    }
  }`)
}

function buildQzScript(): string {
  return wrapWebViewScript(String.raw`
  function parseTableFromDoc(doc) {
    var table = doc.querySelector('#kbtable, table#timetable, table.kbtable');
    if (!table) return [];
    var out = [];
    var trs = table.querySelectorAll('tr');
    var rowIndex = 0;
    for (var r = 0; r < trs.length; r++) {
      var tds = trs[r].querySelectorAll('td');
      if (tds.length < 5) continue;
      rowIndex++;
      var th = trs[r].querySelector('th');
      var headerText = th ? th.innerText.trim() : '';
      var secMatch = headerText.match(/(\d+)\s*[-~～]\s*(\d+)/);
      var singleMatch = !secMatch && headerText.match(/(\d+)/);
      var startSec = secMatch ? parseInt(secMatch[1], 10) : singleMatch ? parseInt(singleMatch[1], 10) : (rowIndex - 1) * 2 + 1;
      var endSec = secMatch ? parseInt(secMatch[2], 10) : singleMatch ? parseInt(singleMatch[1], 10) : startSec + 1;
      for (var c = 0; c < tds.length && c < 7; c++) {
        var box = tds[c].querySelector('.kbcontent') || tds[c];
        var html = (box.innerHTML || '').trim();
        var text = (box.innerText || '').trim();
        if (!text || text === '\u00a0' || text.length < 2) continue;
        var parts = html.split(/-{4,}/);
        for (var p = 0; p < parts.length; p++) {
          var tmp = document.createElement('div');
          tmp.innerHTML = parts[p].replace(/<br\s*\/?>/gi, '\n');
          var lines = tmp.innerText.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
          if (!lines.length) continue;
          var teacherEl = tmp.querySelector('font[title*="老师"], font[title*="教师"]');
          var weekEl = tmp.querySelector('font[title*="周次"], font[title*="节次"]');
          var roomEl = tmp.querySelector('font[title*="教室"], font[title*="地点"]');
          out.push({
            name: lines[0],
            teacher: teacherEl ? teacherEl.innerText.trim() : '',
            weeksText: weekEl ? weekEl.innerText.trim() : lines.join(' '),
            room: roomEl ? roomEl.innerText.trim() : '',
            weekday: c + 1,
            start: startSec,
            end: endSec,
            rawLines: lines
          });
        }
      }
    }
    return out;
  }
  async function run() {
    toast('正在读取强智教务课表…');
    var log = [{ url: location.href }];
    var rows = parseTableFromDoc(document);
    if (!rows.length) {
      var paths = ['/jsxsd/xskb/xskb_list.do', '/xskb/xskb_list.do'];
      for (var i = 0; i < paths.length; i++) {
        try {
          var r = await fetch(paths[i], { credentials: 'include' });
          var html = await r.text();
          var doc = new DOMParser().parseFromString(html, 'text/html');
          rows = parseTableFromDoc(doc);
          log.push({ path: paths[i], count: rows.length });
          if (rows.length) break;
        } catch (e) { log.push(paths[i] + ' ' + e); }
      }
    }
    if (rows.length) {
      toast('读取成功，共 ' + rows.length + ' 条');
      send({ type: 'result', adapter: 'qz', rows: rows, log: log });
    } else {
      toast('没读到课表，请先打开“学期理论课表”页面再点导入');
      send({ type: 'error', adapter: 'qz', message: '未在当前页面找到强智课表表格，请先在网页里点进“学期理论课表”再点导入。', log: log, page: (document.body.innerText || '').slice(0, 2000) });
    }
  }`)
}

function buildGenericScript(): string {
  return wrapWebViewScript(String.raw`
  function scanTable(doc) {
    var tables = doc.querySelectorAll('table');
    var best = [];
    for (var t = 0; t < tables.length; t++) {
      var text = tables[t].innerText || '';
      if (text.indexOf('周一') === -1 && text.indexOf('星期一') === -1) continue;
      var trs = tables[t].querySelectorAll('tr');
      var rows = [];
      var rowIdx = 0;
      for (var r = 0; r < trs.length; r++) {
        var cells = trs[r].querySelectorAll('td,th');
        if (cells.length < 6) continue;
        var first = (cells[0].innerText || '').trim();
        if (/星期一|周一/.test(first) || /星期一|周一/.test((cells[1] && cells[1].innerText) || '')) continue;
        rowIdx++;
        var secM = first.match(/(\d+)\s*[-~～]\s*(\d+)/);
        var singleM = !secM && first.match(/(\d+)/);
        var start = secM ? parseInt(secM[1], 10) : singleM ? parseInt(singleM[1], 10) : rowIdx;
        var end = secM ? parseInt(secM[2], 10) : start;
        for (var c = 1; c < cells.length && c <= 7; c++) {
          var txt = (cells[c].innerText || '').trim();
          if (!txt || txt.length < 2) continue;
          var lines = txt.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
          if (!lines.length) continue;
          rows.push({
            name: lines[0],
            rawLines: lines,
            weekday: c,
            start: start,
            end: end
          });
        }
      }
      if (rows.length > best.length) best = rows;
    }
    return best;
  }
  async function run() {
    toast('正在自动识别当前页课表…');
    var rows = scanTable(document);
    if (!rows.length) {
      var frames = document.querySelectorAll('iframe');
      for (var i = 0; i < frames.length; i++) {
        try {
          if (frames[i].contentDocument) {
            rows = scanTable(frames[i].contentDocument);
            if (rows.length) break;
          }
        } catch (e) {}
      }
    }
    if (rows.length) {
      toast('识别到 ' + rows.length + ' 条课表格子');
      send({ type: 'result', adapter: 'generic', rows: rows });
    } else {
      toast('未识别到表格，建议截图后用 AI 识图导入');
      send({ type: 'error', adapter: 'generic', message: '未能自动识别当前页课表，请先进入课表表格页面再试，或者直接截图使用“AI 截图导入”。', page: (document.body.innerText || '').slice(0, 2000) });
    }
  }`)
}

export function buildInjectScript(school: SchoolConfig): string {
  if (school.customScript?.trim()) return school.customScript
  switch (school.adapter) {
    case 'emap':
      return buildEmapScript(school.host)
    case 'zf':
      return buildZfScript()
    case 'qz':
      return buildQzScript()
    default:
      return buildGenericScript()
  }
}

type Row = Record<string, unknown>

function str(r: Row, ...keys: string[]): string {
  for (const k of keys) {
    const v = r[k]
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

function parseSectionRange(text: string): [number, number] | null {
  const m = text.match(/(\d+)(?:\s*[-~～,，]\s*(\d+))?/)
  if (!m) return null
  const a = Number(m[1])
  const b = m[2] ? Number(m[2]) : a
  if (!Number.isFinite(a) || a < 1) return null
  return a <= b ? [a, b] : [b, a]
}

/** 解析新版正方 kbList */
export function parseZfRows(rows: Row[]): Course[] {
  const list: Course[] = []
  for (const r of rows) {
    const name = str(r, 'kcmc', 'KCMC', 'name')
    if (!name) continue
    const teacher = str(r, 'xm', 'XM', 'teacher')
    const room = str(r, 'cdmc', 'CDMC', 'xqmc', 'room')
    const weekday = parseInt(str(r, 'xqj', 'XQJ', 'weekday'), 10)
    const jcText = str(r, 'jcs', 'jc', 'JCS')
    const range = parseSectionRange(jcText)
    const weeksText = str(r, 'zcd', 'ZCD', 'qsjsz')
    let weeks = parseWeeksText(weeksText)
    if (!weeks.length) weeks = Array.from({ length: 16 }, (_, i) => i + 1)
    if (!weekday || weekday < 1 || weekday > 7 || !range) continue
    list.push({
      id: uid(),
      name,
      teacher,
      room,
      weekday,
      start: range[0],
      end: range[1],
      weeks,
      color: colorFor(name),
    })
  }
  return mergeCourses(list)
}

/** 解析强智 / 通用表格抓取行 */
export function parseQzOrGenericRows(rows: Row[]): Course[] {
  const list: Course[] = []
  for (const r of rows) {
    const name = str(r, 'name', 'kcmc')
    if (!name) continue
    const weekday = Number(r.weekday) || 0
    if (weekday < 1 || weekday > 7) continue
    const rawLines = Array.isArray(r.rawLines) ? r.rawLines.map(String) : []
    const fullText = [str(r, 'weeksText'), ...rawLines].join(' ')

    // 优先从文字里提取节次如 [01-02节] 或 (1-2节)
    let start = Number(r.start) || 1
    let end = Number(r.end) || start
    const secInText = fullText.match(/[[(（第]?\s*(\d{1,2})\s*[-~～]\s*(\d{1,2})\s*节/)
    if (secInText) {
      start = Number(secInText[1])
      end = Number(secInText[2])
    }
    if (end < start) [start, end] = [end, start]

    // 提取周次
    let weeks = parseWeeksText(str(r, 'weeksText'))
    if (!weeks.length) {
      const weekLine = rawLines.find((l) => /周/.test(l))
      if (weekLine) weeks = parseWeeksText(weekLine)
    }
    if (!weeks.length) {
      // 兜底：匹配 "(1-16)"
      const m = fullText.match(/(\d+-\d+(?:,\d+-\d+)*)\(?[单双]?\)?/)
      if (m) weeks = parseWeeksText(m[0])
    }
    if (!weeks.length) weeks = Array.from({ length: 16 }, (_, i) => i + 1)

    let teacher = str(r, 'teacher')
    let room = str(r, 'room')
    if (!room && rawLines.length >= 2) {
      const roomCand = rawLines.slice(1).find((l) => !/周/.test(l) && l !== teacher && /[楼室馆区A-Za-z0-9]/.test(l))
      if (roomCand) room = roomCand
    }
    if (!teacher && rawLines.length >= 2) {
      const teacherCand = rawLines.slice(1).find((l) => !/周/.test(l) && l !== room && l.length <= 12)
      if (teacherCand) teacher = teacherCand
    }

    // 也支持时间地点文本兜底
    if (rawLines.some((l) => /星期[一二三四五六日天]/.test(l))) {
      const tp = parseTimePlaceText(fullText)
      if (tp.length) {
        for (const s of tp) {
          list.push({
            id: uid(),
            name,
            teacher,
            room: s.room || room,
            weekday: s.weekday,
            start: s.start,
            end: s.end,
            weeks: s.weeks.length ? s.weeks : weeks,
            color: colorFor(name),
          })
        }
        continue
      }
    }

    list.push({ id: uid(), name, teacher, room, weekday, start, end, weeks, color: colorFor(name) })
  }
  return mergeCourses(list)
}

export interface ExtendedImportMessage extends ImportMessage {
  adapter?: AdapterKind
}

/** 统一解析任意适配器回传的数据 */
export function parseAdapterPayload(msg: ExtendedImportMessage, fallbackAdapter: AdapterKind = 'emap'): AdapterResult {
  const rows = msg.rows ?? []
  const adapter = msg.adapter ?? fallbackAdapter
  let courses: Course[] = []
  if (adapter === 'emap') {
    courses = parseEmapRows(rows)
  } else if (adapter === 'zf') {
    courses = parseZfRows(rows)
  } else {
    courses = parseQzOrGenericRows(rows)
  }
  // 跨适配器容错：如果指定适配器解析为 0，自动尝试其他解析器
  if (!courses.length && rows.length) {
    courses = parseEmapRows(rows)
    if (!courses.length) courses = parseZfRows(rows)
    if (!courses.length) courses = parseQzOrGenericRows(rows)
  }
  const periods = parseEmapPeriods(msg.periods)
  return { courses, periods, term: msg.term }
}

/** 从任意 JSON 粘贴内容中自动识别课表（支持 EMAP / 正方 / 本 App 导出） */
export function parseAnyPastedJson(raw: string): AdapterResult {
  const j = JSON.parse(raw)
  if (Array.isArray(j?.courses)) {
    const courses: Course[] = j.courses.map((c: Partial<Course>) => ({
      id: uid(),
      name: String(c.name || '未命名课程'),
      teacher: String(c.teacher || ''),
      room: String(c.room || ''),
      weekday: Number(c.weekday) || 1,
      start: Number(c.start) || 1,
      end: Number(c.end) || Number(c.start) || 1,
      weeks: Array.isArray(c.weeks) && c.weeks.length ? c.weeks.map(Number) : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
      color: c.color || colorFor(String(c.name || '')),
    }))
    return { courses, periods: Array.isArray(j.periods) ? j.periods : null }
  }
  if (Array.isArray(j?.kbList)) {
    return { courses: parseZfRows(j.kbList), periods: null }
  }
  let rows: Row[] | null = null
  if (Array.isArray(j)) rows = j
  else if (Array.isArray(j?.rows)) rows = j.rows
  else if (j?.datas) {
    const found = Object.values(j.datas as Record<string, { rows?: Row[] }>).find((v) => Array.isArray(v?.rows))
    if (found?.rows) rows = found.rows
  }
  if (!rows) throw new Error('没有找到可识别的课表数据')
  const res = parseAdapterPayload({ type: 'result', rows }, 'emap')
  if (!res.courses.length) throw new Error('数据中没有解析出有效课程')
  return res
}

// 导出以方便单测和复用
export { parseWeeksBits }
