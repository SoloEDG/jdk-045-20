import type { ExposedSheet } from '../../../shared/document'
import { pixelsPerMillimeter } from '../../../shared/paper'
import { densityForDose } from '../../../shared/tone'

export interface Heaviest {
  x: number
  y: number
  print: number
}

/** 过曝区里最亮的点（印相值最大处），相当于曝光表读到的最高值 */
export function brightestPoint(sheet: ExposedSheet, target: { x: number; y: number; rx: number; ry: number }): Heaviest {
  const pxmm = pixelsPerMillimeter(sheet.plate.format)
  let best: Heaviest = { x: target.x, y: target.y, print: 0 }
  for (let y = 0; y < sheet.height; y += 2) {
    for (let x = 0; x < sheet.width; x += 2) {
      const mmx = x / pxmm
      const mmy = y / pxmm
      if (((mmx - target.x) / target.rx) ** 2 + ((mmy - target.y) / target.ry) ** 2 > 1) continue
      const value = 200 * densityForDose(sheet.dose[y * sheet.width + x])
      if (value > best.print) best = { x: mmx, y: mmy, print: value }
    }
  }
  return best
}

/** 邻近区里蓝度最高的一点：细纹是漏光的细线，正是要保住的蓝 */
export function darkestPoint(sheet: ExposedSheet, protect: { x: number; y: number; r: number }): Heaviest {
  const pxmm = pixelsPerMillimeter(sheet.plate.format)
  let best: Heaviest = { x: protect.x, y: protect.y, print: 0 }
  for (let y = 0; y < sheet.height; y += 2) {
    for (let x = 0; x < sheet.width; x += 2) {
      const mmx = x / pxmm
      const mmy = y / pxmm
      if (Math.hypot(mmx - protect.x, mmy - protect.y) > protect.r) continue
      const value = 200 * densityForDose(sheet.dose[y * sheet.width + x])
      if (value > best.print) best = { x: mmx, y: mmy, print: value }
    }
  }
  return best
}

/** 邻近区的蓝度范围：最浅（叶肉挡光处）到最深（细纹漏光处），见光与遮光都算 */
export function protectRange(sheet: ExposedSheet, protect: { x: number; y: number; r: number }) {
  const pxmm = pixelsPerMillimeter(sheet.plate.format)
  let low = Infinity
  let high = 0
  for (let y = 0; y < sheet.height; y += 2) {
    for (let x = 0; x < sheet.width; x += 2) {
      const mmx = x / pxmm
      const mmy = y / pxmm
      if (Math.hypot(mmx - protect.x, mmy - protect.y) > protect.r) continue
      const value = densityForDose(sheet.dose[y * sheet.width + x])
      low = Math.min(low, value)
      high = Math.max(high, value)
    }
  }
  return {
    low: Number.isFinite(low) ? low * 200 : 0,
    high: high * 200,
    /** 见光与遮光的占比：0 = 全黑，1 = 全透 */
    illuminated: Math.min(1, high),
    shielded: Math.min(1, 1 - low),
  }
}
