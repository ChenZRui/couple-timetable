/**
 * 自定义本地头像上传与居中裁剪（不依赖第三方图床，压缩后直接随 profile 云端同步）
 */

export const EMOJI_AVATAR_MAP: Record<string, string> = {
  '🐰': './avatars/1f430.svg',
  '🐻': './avatars/1f43b.svg',
  '🐱': './avatars/1f431.svg',
  '🐶': './avatars/1f436.svg',
  '🦊': './avatars/1f98a.svg',
  '🐼': './avatars/1f43c.svg',
  '🐨': './avatars/1f428.svg',
  '🐹': './avatars/1f439.svg',
  '🐧': './avatars/1f427.svg',
  '🦄': './avatars/1f984.svg',
  '🐥': './avatars/1f425.svg',
  '🐸': './avatars/1f438.svg',
  '🍓': './avatars/1f353.svg',
  '🌸': './avatars/1f338.svg',
  '⭐': './avatars/2b50.svg',
  '🍑': './avatars/1f351.svg',
}

export function isImageAvatar(val: string | null | undefined): boolean {
  if (!val) return false
  return val.startsWith('data:image/') || val.startsWith('http://') || val.startsWith('https://')
}

export function resolveAvatarSrc(val: string | null | undefined): string | null {
  const v = (val || '').trim()
  if (!v) return null
  if (EMOJI_AVATAR_MAP[v]) return EMOJI_AVATAR_MAP[v]
  if (isImageAvatar(v)) return v
  return null
}

/** 将用户选择的本地图片居中裁剪为 160x160 正方形 JPEG DataURL（约 8KB） */
export async function cropAvatarFile(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('读取图片失败'))
    r.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('图片格式不支持'))
    el.src = rawUrl
  })
  const size = 160
  const side = Math.min(img.width, img.height)
  const sx = Math.floor((img.width - side) / 2)
  const sy = Math.floor((img.height - side) / 2)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持裁剪')
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size)
  return canvas.toDataURL('image/jpeg', 0.82)
}

/** 将用户选择的课表背景图按比例压缩至最长边 1080px 的 JPEG DataURL */
export async function compressTimetableBg(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('读取图片失败'))
    r.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('图片格式不支持'))
    el.src = rawUrl
  })
  const maxEdge = 1080
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * scale))
  const h = Math.max(1, Math.round(img.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持图片处理')
  ctx.drawImage(img, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', 0.78)
}

/** 采样课表背景图在各网格区域的相对亮度（0..1），用于透明课块文字深浅自适应 */
export async function sampleImageLuminanceGrid(dataUrl: string, cols = 7, rows = 12): Promise<number[][]> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('图片加载失败'))
    el.src = dataUrl
  })
  const canvas = document.createElement('canvas')
  canvas.width = cols
  canvas.height = rows
  const ctx = canvas.getContext('2d')
  if (!ctx) return Array.from({ length: rows }, () => Array(cols).fill(0.75))

  // 模拟 background-size: cover 居中裁剪
  const targetRatio = cols / rows
  const imgRatio = img.width / Math.max(1, img.height)
  let sx = 0
  let sy = 0
  let sw = img.width
  let sh = img.height
  if (imgRatio > targetRatio) {
    sw = img.height * targetRatio
    sx = (img.width - sw) / 2
  } else {
    sh = img.width / targetRatio
    sy = (img.height - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows)
  const data = ctx.getImageData(0, 0, cols, rows).data
  const out: number[][] = []
  for (let r = 0; r < rows; r++) {
    const row: number[] = []
    for (let c = 0; c < cols; c++) {
      const idx = (r * cols + c) * 4
      const lum = (0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2]) / 255
      row.push(Number(lum.toFixed(3)))
    }
    out.push(row)
  }
  return out
}

export function averageRegionLuminance(
  grid: number[][] | null,
  colIndex: number,
  totalCols: number,
  startPeriod: number,
  endPeriod: number,
  totalPeriods: number,
): number {
  if (!grid?.length || !grid[0]?.length) return 0.75
  const rows = grid.length
  const cols = grid[0].length
  const cIdx = Math.min(cols - 1, Math.max(0, Math.floor((colIndex / Math.max(1, totalCols)) * cols)))
  const rStart = Math.min(rows - 1, Math.max(0, Math.floor(((startPeriod - 1) / Math.max(1, totalPeriods)) * rows)))
  const rEnd = Math.min(rows - 1, Math.max(rStart, Math.floor(((endPeriod - 1) / Math.max(1, totalPeriods)) * rows)))
  let sum = 0
  let cnt = 0
  for (let r = rStart; r <= rEnd; r++) {
    sum += grid[r][cIdx] ?? 0.75
    cnt++
  }
  return cnt ? sum / cnt : 0.75
}
