import type { PaperFormat } from './document'

const sizes = {
  portrait: { width: 360, height: 480, label: '竖幅', millimeters: '150 × 200 mm', mm: [150, 200] as const },
  landscape: { width: 480, height: 360, label: '横幅', millimeters: '200 × 150 mm', mm: [200, 150] as const },
}

export function paperSize(format: PaperFormat) {
  return sizes[format]
}

/** 像素到纸面毫米的换算比例 */
export function pixelsPerMillimeter(format: PaperFormat) {
  return sizes[format].width / sizes[format].mm[0]
}

export function clamp(value: number, low = 0, high = 1) {
  return Math.min(high, Math.max(low, value))
}
