import type { CardId } from '../../../shared/document'

export interface LightingCard {
  id: CardId
  name: string
  kind: 'rect' | 'disc'
  /** 片身尺寸，毫米：矩形为宽高，圆形取宽度作直径 */
  width: number
  height: number
  /** 边缘羽化带宽，毫米 */
  feather: number
  /** 手持最短稳定停留，秒 */
  stableDwell: number
  /** 同一姿态最多能稳住多久，秒 */
  longestDwell: number
  /** 贴在纸面上的抬升高度，毫米 */
  lift: number
  grip: string
  note: string
}

export const cards: LightingCard[] = [
  {
    id: 'HOLD-46', name: '夹片', kind: 'rect', width: 46, height: 52, feather: 6,
    stableDwell: 1.1, longestDwell: 3.3, lift: 1,
    grip: '拇指与食指捏住上缘，腕部靠台面',
    note: '小面积补光；6 mm 羽化边，能贴着叶尖细纹停下。',
  },
  {
    id: 'HOLD-58', name: '夹片', kind: 'rect', width: 58, height: 64, feather: 6,
    stableDwell: 1.6, longestDwell: 4.2, lift: 1,
    grip: '单手虎口夹持，前臂有支撑',
    note: '中号补光片，跨过疏散的羽叶空隙还行，跨过密纹会擦叶。',
  },
  {
    id: 'HOLD-72', name: '夹片', kind: 'rect', width: 72, height: 72, feather: 8,
    stableDwell: 2.4, longestDwell: 5.0, lift: 2,
    grip: '双手拇指压住两角，肘部承重',
    note: '大面积补光；8 mm 羽化边在密纹上几乎必然擦到叶片。',
  },
  {
    id: 'PRESS-46', name: '压片', kind: 'disc', width: 46, height: 46, feather: 5,
    stableDwell: 1.0, longestDwell: 3.0, lift: 0,
    grip: '指腹轻压圆心，以纸面为支点',
    note: '圆形软边，可整片压住画幅角部。',
  },
  {
    id: 'PRESS-64', name: '压片', kind: 'disc', width: 64, height: 64, feather: 8,
    stableDwell: 2.0, longestDwell: 4.0, lift: 0,
    grip: '掌心覆压，另一手扶住纸边',
    note: '中号圆形软边，直径 64 mm 仍在单手范围。',
  },
  {
    id: 'PRESS-86', name: '压片', kind: 'disc', width: 86, height: 86, feather: 8,
    stableDwell: 3.0, longestDwell: 4.0, lift: 0,
    grip: '需双手合压，单手无法稳定',
    note: '直径 86 mm 超出单手稳定范围，只作对照，不进入可执行方案。',
  },
  {
    id: 'STRIP-64', name: '长条', kind: 'rect', width: 64, height: 28, feather: 4,
    stableDwell: 1.2, longestDwell: 3.0, lift: 0,
    grip: '食指与中指夹住一端，沿纸面横推',
    note: '横向长条，贴住底边或上缘的漏光带。',
  },
  {
    id: 'STRIP-28', name: '长条', kind: 'rect', width: 28, height: 64, feather: 4,
    stableDwell: 1.2, longestDwell: 3.0, lift: 0,
    grip: '拇指与中指夹住上端，沿纸边竖推',
    note: '纵向长条，沿左侧纸边压光。',
  },
]

/** 单手可稳定夹持的最大边长，毫米 */
export const handSpan = 80
/** 手抖容差，毫米；方案要在这个偏移范围内都成立 */
export const tremor = 0.8

export function cardFor(id: CardId) {
  return cards.find(card => card.id === id)!
}

export function handHoldable(id: CardId) {
  const card = cardFor(id)
  return Math.max(card.width, card.height) <= handSpan
}

/**
 * 遮光片在一点的透视区间。
 * min：手抖把片身抖开时，这里至少还遮住多少（保守值）；
 * max：手抖把片身压过来时，这里最多遮住多少。
 * 排演一律取 min，保证方案不会因抖动漏光。
 */
export function cardCoverage(id: CardId, x: number, y: number, placement: { x: number; y: number; angle: number }) {
  const card = cardFor(id)
  const dx = x - placement.x
  const dy = y - placement.y
  const angle = placement.angle * Math.PI / 180
  const localX = dx * Math.cos(angle) + dy * Math.sin(angle)
  const localY = -dx * Math.sin(angle) + dy * Math.cos(angle)
  const outward = card.kind === 'disc'
    ? Math.hypot(dx, dy) - card.width / 2
    : Math.max(Math.abs(localX) - card.width / 2, Math.abs(localY) - card.height / 2)
  const blocked = (edge: number) => {
    if (edge <= 0) return 1
    if (edge >= card.feather) return 0
    return 1 - edge / card.feather
  }
  return { min: blocked(outward + tremor), max: blocked(outward - tremor) }
}

/** 默认记号：起步纸样左下角的漏光区，紧挨着蕨叶细纹 */
export const defaultMark = {
  target: { x: 17, y: 175, rx: 13, ry: 17 },
  protect: { x: 40, y: 146, r: 10 },
}

/** 按纸与曝光剂量估一个建议目标：压在漏光之上、又比细纹浅一档 */
/** 建议目标：从漏光最高值往下让出 20 的可见一档 */
export function suggestedAim(brightPrint: number) {
  return Math.max(0, Math.round((brightPrint - 20) * 2) / 2)
}

