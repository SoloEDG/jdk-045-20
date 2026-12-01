import type { ExposedSheet, ExposureMark } from '../../../shared/document'
import { paperSize, pixelsPerMillimeter } from '../../../shared/paper'
import { doseForPrint, printForDose } from '../../../shared/tone'
import { average } from '../../../shared/numbers'

export interface Sample {
  x: number
  y: number
  dose: number
  print: number
}

export interface Frame {
  sheet: ExposedSheet
  mark: ExposureMark
  pxmm: number
  mm: [number, number]
  target: Sample[]
  protect: Sample[]
  targetDose: number
  /** 目标区当前平均印相值 */
  targetPrint: number
  /** 压到 aim 所需的最小减光比例 */
  need: number
  protectDose: number
  /** 保护区最暗印相值（细纹本体）与最亮印相值（蓝底） */
  protectPrint: [number, number]
  /** 目标区与保护区之间隔了多少毫米空白 */
  gap: number
  blankDose: number
}

export function makeFrame(sheet: ExposedSheet, mark: ExposureMark, aim: number): Frame {
  const pxmm = pixelsPerMillimeter(sheet.plate.format)
  const target: Sample[] = []
  const protect: Sample[] = []
  let targetDose = Infinity
  let protectDose = Infinity
  let blank = 0
  let protectLow = Infinity
  let protectHigh = 0
  let gap = Infinity
  for (let y = 0; y < sheet.height; y += 2) {
    for (let x = 0; x < sheet.width; x += 2) {
      const mmx = x / pxmm
      const mmy = y / pxmm
      const dose = sheet.dose[y * sheet.width + x]
      const print = printForDose(dose)
      if (dose > blank) blank = dose
      if (((mmx - mark.target.x) / mark.target.rx) ** 2 + ((mmy - mark.target.y) / mark.target.ry) ** 2 <= 1) {
        target.push({ x: mmx, y: mmy, dose, print })
        if (dose < targetDose) targetDose = dose
      }
      if (Math.hypot(mmx - mark.protect.x, mmy - mark.protect.y) <= mark.protect.r) {
        protect.push({ x: mmx, y: mmy, dose, print })
        if (dose < protectDose) protectDose = dose
        protectLow = Math.min(protectLow, print)
        protectHigh = Math.max(protectHigh, print)
      }
    }
  }
  // 目标椭圆到保护圆的最短间距
  for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 24
    const px = mark.protect.x + Math.cos(angle) * mark.protect.r
    const py = mark.protect.y + Math.sin(angle) * mark.protect.r
    const scale = 1 / Math.max(1e-6, Math.hypot((px - mark.target.x) / mark.target.rx, (py - mark.target.y) / mark.target.ry))
    const ex = mark.target.x + (px - mark.target.x) * scale
    const ey = mark.target.y + (py - mark.target.y) * scale
    gap = Math.min(gap, Math.hypot(px - ex, py - ey))
  }
  const aimDose = doseForPrint(aim)
  const need = Number.isFinite(targetDose) && targetDose > aimDose ? 1 - aimDose / targetDose : 0
  const targetPrint = average(target.map(point => point.print))
  return {
    sheet, mark, pxmm, mm: [paperSize(sheet.plate.format).mm[0], paperSize(sheet.plate.format).mm[1]],
    target, protect,
    targetDose: Number.isFinite(targetDose) ? targetDose : 0,
    targetPrint,
    need,
    protectDose: Number.isFinite(protectDose) ? protectDose : 0,
    protectPrint: [Number.isFinite(protectLow) ? protectLow : 0, protectHigh],
    gap: Number.isFinite(gap) ? gap : 0,
    blankDose: blank,
  }
}

export function doseAt(dose: Float32Array, width: number, pxmm: number, point: { x: number; y: number }) {
  const px = Math.min(width - 1, Math.max(0, Math.round(point.x * pxmm)))
  const py = Math.max(0, Math.round(point.y * pxmm))
  return dose[py * width + px]
}

export function readTarget(sheet: ExposedSheet, f: Frame, dose: Float32Array) {
  if (!f.target.length) return { before: 0, after: 0, min: 0, max: 0 }
  let sum = 0
  let min = Infinity
  let max = 0
  for (const point of f.target) {
    const value = printForDose(doseAt(dose, sheet.width, f.pxmm, point))
    sum += value
    min = Math.min(min, value)
    max = Math.max(max, value)
  }
  return { before: average(f.target.map(point => point.print)), after: sum / f.target.length, min, max }
}

/** 邻近区取最大绝对偏差：细纹被压暗和蓝底被提亮都算偏离 */
export function readProtect(sheet: ExposedSheet, f: Frame, dose: Float32Array) {
  const before = average(f.protect.map(point => point.print))
  let loss = 0
  let after = before
  let at: { x: number; y: number } | null = null
  for (const point of f.protect) {
    const was = printForDose(point.dose)
    const now = printForDose(doseAt(dose, sheet.width, f.pxmm, point))
    const delta = Math.abs(now - was)
    if (delta > loss) { loss = delta; at = point; after = now }
  }
  return { before, after: loss > 0 ? after : before, loss, at }
}
