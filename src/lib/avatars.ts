/**
 * 二次元男女人物头像（离线 SVG 矢量插画）+ 萌宠表情 + 本地照片裁剪上传
 */

export interface AnimeAvatar {
  id: string
  name: string
  gender: 'girl' | 'boy'
  svg: string
}

function chibiSvg(opts: {
  bg: string
  hair: string
  hairShade: string
  skin?: string
  eye: string
  outfit: string
  style: 'bow' | 'cat' | 'twintail' | 'bob' | 'beret' | 'long' | 'scarf' | 'hoodie' | 'glasses' | 'headphone' | 'bear' | 'silver'
}): string {
  const skin = opts.skin || '#FFE8DC'
  const { bg, hair, hairShade, eye, outfit, style } = opts

  let backHair = ''
  let frontHair = ''
  let extra = ''

  if (style === 'bow' || style === 'long') {
    backHair = `<ellipse cx="60" cy="70" rx="37" ry="40" fill="${hairShade}"/><rect x="25" y="64" width="70" height="44" rx="20" fill="${hairShade}"/>`
    frontHair = `<path d="M26 56 Q34 20 60 20 Q86 20 94 56 Q80 42 68 48 Q60 36 52 48 Q40 42 26 56 Z" fill="${hair}"/>`
    if (style === 'bow') {
      extra = `<g transform="translate(80,26) rotate(18)"><ellipse cx="-8" cy="0" rx="10" ry="6" fill="#FF6B9D"/><ellipse cx="8" cy="0" rx="10" ry="6" fill="#FF6B9D"/><circle cx="0" cy="0" r="4" fill="#FFD1E1"/></g>`
    } else {
      extra = `<circle cx="30" cy="40" r="5" fill="#FFF" opacity="0.85"/><circle cx="90" cy="36" r="4" fill="#FFE082"/>`
    }
  } else if (style === 'cat') {
    backHair = `<ellipse cx="60" cy="68" rx="35" ry="36" fill="${hairShade}"/>`
    frontHair = `<path d="M27 56 Q34 22 60 22 Q86 22 93 56 Q78 44 60 44 Q42 44 27 56 Z" fill="${hair}"/>`
    extra = `<polygon points="30,38 24,14 46,28" fill="${hair}"/><polygon points="31,34 28,20 42,29" fill="#FFB3C6"/><polygon points="90,38 96,14 74,28" fill="${hair}"/><polygon points="89,34 92,20 78,29" fill="#FFB3C6"/>`
  } else if (style === 'twintail') {
    backHair = `<ellipse cx="22" cy="74" rx="14" ry="26" fill="${hairShade}"/><ellipse cx="98" cy="74" rx="14" ry="26" fill="${hairShade}"/><circle cx="26" cy="50" r="6" fill="#FF7AA2"/><circle cx="94" cy="50" r="6" fill="#FF7AA2"/>`
    frontHair = `<path d="M27 56 Q34 20 60 20 Q86 20 93 56 Q80 42 65 47 Q60 35 55 47 Q40 42 27 56 Z" fill="${hair}"/>`
  } else if (style === 'bob') {
    backHair = `<path d="M24 62 Q24 22 60 22 Q96 22 96 62 Q96 88 84 92 L36 92 Q24 88 24 62 Z" fill="${hairShade}"/>`
    frontHair = `<path d="M26 55 Q36 22 60 22 Q84 22 94 55 Q78 44 60 45 Q42 44 26 55 Z" fill="${hair}"/>`
    extra = `<rect x="74" y="42" width="12" height="4" rx="2" fill="#FFD166" transform="rotate(-12 80 44)"/>`
  } else if (style === 'beret') {
    backHair = `<ellipse cx="60" cy="70" rx="36" ry="38" fill="${hairShade}"/>`
    frontHair = `<path d="M26 56 Q34 24 60 24 Q86 24 94 56 Q76 44 60 46 Q44 44 26 56 Z" fill="${hair}"/>`
    extra = `<ellipse cx="56" cy="24" rx="34" ry="13" fill="#FF7A9E" transform="rotate(-8 56 24)"/><circle cx="52" cy="11" r="4" fill="#FF5C8A"/>`
  } else if (style === 'scarf' || style === 'hoodie' || style === 'glasses' || style === 'headphone' || style === 'bear' || style === 'silver') {
    backHair = `<ellipse cx="60" cy="58" rx="34" ry="34" fill="${hairShade}"/>`
    frontHair = `<path d="M26 58 Q28 20 60 20 Q92 20 94 58 Q86 44 76 50 Q70 36 60 48 Q50 36 44 50 Q34 44 26 58 Z" fill="${hair}"/>`
    if (style === 'scarf') {
      extra = `<rect x="34" y="88" width="52" height="15" rx="7" fill="#6EC5FF"/><rect x="44" y="88" width="8" height="15" fill="#B6E2FF"/><rect x="66" y="88" width="8" height="15" fill="#B6E2FF"/>`
    } else if (style === 'glasses') {
      extra = `<circle cx="46" cy="64" r="9" fill="none" stroke="#5A4A52" stroke-width="2.4"/><circle cx="74" cy="64" r="9" fill="none" stroke="#5A4A52" stroke-width="2.4"/><line x1="55" y1="64" x2="65" y2="64" stroke="#5A4A52" stroke-width="2.4"/>`
    } else if (style === 'headphone') {
      extra = `<path d="M24 60 A36 36 0 0 1 96 60" fill="none" stroke="#4F5D75" stroke-width="5"/><rect x="17" y="54" width="11" height="20" rx="5" fill="#6EC5FF"/><rect x="92" y="54" width="11" height="20" rx="5" fill="#6EC5FF"/>`
    } else if (style === 'bear') {
      extra = `<circle cx="34" cy="24" r="10" fill="#B07D62"/><circle cx="34" cy="24" r="5" fill="#E6B89C"/><circle cx="86" cy="24" r="10" fill="#B07D62"/><circle cx="86" cy="24" r="5" fill="#E6B89C"/>`
    } else if (style === 'silver') {
      extra = `<path d="M90 22 L92 28 L98 30 L92 32 L90 38 L88 32 L82 30 L88 28 Z" fill="#FFF"/>`
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <rect width="120" height="120" rx="60" fill="${bg}"/>
    <circle cx="22" cy="24" r="4" fill="#FFF" opacity="0.5"/>
    <circle cx="98" cy="90" r="3" fill="#FFF" opacity="0.5"/>
    ${backHair}
    <path d="M24 120 Q28 92 60 92 Q92 92 96 120 Z" fill="${outfit}"/>
    <rect x="52" y="84" width="16" height="14" rx="7" fill="${skin}"/>
    <ellipse cx="60" cy="64" rx="28" ry="27" fill="${skin}"/>
    <ellipse cx="39" cy="72" rx="6" ry="3.5" fill="#FF9EB5" opacity="0.55"/>
    <ellipse cx="81" cy="72" rx="6" ry="3.5" fill="#FF9EB5" opacity="0.55"/>
    <ellipse cx="46" cy="64" rx="4.5" ry="5.5" fill="${eye}"/>
    <ellipse cx="74" cy="64" rx="4.5" ry="5.5" fill="${eye}"/>
    <circle cx="44.5" cy="62" r="1.8" fill="#FFF"/>
    <circle cx="72.5" cy="62" r="1.8" fill="#FFF"/>
    <path d="M55 76 Q60 80 65 76" fill="none" stroke="#C96B7C" stroke-width="2.2" stroke-linecap="round"/>
    ${frontHair}
    ${extra}
  </svg>`
}

export const ANIME_AVATARS: AnimeAvatar[] = [
  { id: 'anime:g1', name: '樱花甜妹', gender: 'girl', svg: chibiSvg({ bg: '#FFE6F0', hair: '#FF9EBB', hairShade: '#F07FA2', eye: '#5C3A47', outfit: '#FF7AA2', style: 'bow' }) },
  { id: 'anime:g2', name: '猫耳元气', gender: 'girl', svg: chibiSvg({ bg: '#FFF0E6', hair: '#6B4E4E', hairShade: '#523939', eye: '#7C4D3A', outfit: '#FF9F68', style: 'cat' }) },
  { id: 'anime:g3', name: '双马尾酱', gender: 'girl', svg: chibiSvg({ bg: '#F1EAFF', hair: '#A58BFF', hairShade: '#8467E8', eye: '#4F3D7A', outfit: '#B39CFF', style: 'twintail' }) },
  { id: 'anime:g4', name: '温柔短发', gender: 'girl', svg: chibiSvg({ bg: '#E8F7FF', hair: '#4A4E69', hairShade: '#36394F', eye: '#3B425E', outfit: '#6EC5FF', style: 'bob' }) },
  { id: 'anime:g5', name: '画手贝雷', gender: 'girl', svg: chibiSvg({ bg: '#FFF5E1', hair: '#C68B59', hairShade: '#A26B3E', eye: '#6B4423', outfit: '#F4A261', style: 'beret' }) },
  { id: 'anime:g6', name: '星光少女', gender: 'girl', svg: chibiSvg({ bg: '#E9FAF2', hair: '#2D3A4B', hairShade: '#1D2733', eye: '#2C5E50', outfit: '#6FD3A8', style: 'long' }) },
  { id: 'anime:b1', name: '围巾学长', gender: 'boy', svg: chibiSvg({ bg: '#E6F4FF', hair: '#3B4252', hairShade: '#2A303D', eye: '#2E3440', outfit: '#4A6FA5', style: 'scarf' }) },
  { id: 'anime:b2', name: '阳光卫衣', gender: 'boy', svg: chibiSvg({ bg: '#FFF1E6', hair: '#8C5A3C', hairShade: '#6E442C', eye: '#5E3A24', outfit: '#FF8A5B', style: 'hoodie' }) },
  { id: 'anime:b3', name: '眼镜学霸', gender: 'boy', svg: chibiSvg({ bg: '#EFEAFF', hair: '#433E56', hairShade: '#2F2B3D', eye: '#3F3A52', outfit: '#8E7DBE', style: 'glasses' }) },
  { id: 'anime:b4', name: '耳机酷哥', gender: 'boy', svg: chibiSvg({ bg: '#E6F9F5', hair: '#2B2D42', hairShade: '#1E2030', eye: '#2B2D42', outfit: '#4EA8DE', style: 'headphone' }) },
  { id: 'anime:b5', name: '奶狗小熊', gender: 'boy', svg: chibiSvg({ bg: '#FFF6E8', hair: '#A47148', hairShade: '#855836', eye: '#5E3C23', outfit: '#DDB892', style: 'bear' }) },
  { id: 'anime:b6', name: '白发少年', gender: 'boy', svg: chibiSvg({ bg: '#EDE7FF', hair: '#D9E2EC', hairShade: '#BCCCDC', eye: '#5C6BC0', outfit: '#7986CB', style: 'silver' }) },
]

export const EMOJI_AVATARS = ['🐰', '🐻', '🐱', '🐶', '🦊', '🐼', '🐨', '🐹', '🐧', '🦄', '🐥', '🐸', '🍓', '🌸', '⭐', '🍑']

const ANIME_MAP = new Map(ANIME_AVATARS.map((a) => [a.id, a]))

export function getAnimeAvatarDataUrl(id: string): string | null {
  const found = ANIME_MAP.get(id)
  if (!found) return null
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(found.svg)
}

export function isImageAvatar(val: string | null | undefined): boolean {
  if (!val) return false
  return val.startsWith('data:image/') || val.startsWith('http://') || val.startsWith('https://') || val.startsWith('anime:')
}

/** 将用户选择的本地图片居中裁剪为 160x160 圆形友好 JPEG DataURL（约 8KB，可直接云端同步） */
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
