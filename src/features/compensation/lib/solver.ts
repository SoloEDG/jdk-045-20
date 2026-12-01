import type { CardId, ExposureMark, ExposedSheet, PlacementReport } from '../../../shared/document'
import { pixelsPerMillimeter } from '../../../shared/paper'
import { printForDose } from '../../../shared/tone'
import { average } from '../../../shared/numbers'
import { cardCoverage, cardFor, handHoldable, tremor } from '../model/cards'
import { makeFrame, readProtect, readTarget, type Frame } from './frame'
import type { CardOffer, CardRejection, Conflict, NearShot, Rehearsal, Shot, SolveResult } from './types'

/**
 * 曝光排演：为一次局部补偿找能用手拿住的遮光片。
 *
 * 对每张片的每个合法摆位检查四件事：
 * 1. 片身内部的平顶区完整罩住过曝椭圆（羽化边不许压进目标，否则修不平）；
 * 2. 片缘（含羽化）不压进邻近保护区，手抖留 0.8 mm；
 * 3. 每次按住落在手持稳定区间 [stableDwell, longestDwell]；
 *    需要更久时，同一位姿分有限次按住（抬起再按下）；
 * 4. 序列按顺序施加后，过曝区落到目标、邻近蓝度留在容差内。
 */
export function solve(sheet: ExposedSheet, mark: ExposureMark, settings: Rehearsal['settings'], enabled: CardId[]): SolveResult {
  const rejections: CardRejection = { hold: [], dwell: [], protect: [] }
  const f = makeFrame(sheet, mark, settings.aim)
  const ideal = idealReading(f, settings.aim)
  if (!f.target.length || f.need <= 0) {
    return { offers: [], plan: null, best: null, rehearsal: null, conflict: null, ideal, rejections }
  }

  const offers: CardOffer[] = []
  const near: NearShot[] = []
  for (const card of enabled) {
    if (!handHoldable(card)) continue
    const info = cardFor(card)
    const placements = enumerateCard(f, mark, card)
    let bestHold = 0
    for (const placement of placements) {
      near.push(placement)
      if (placement.hold > bestHold) bestHold = placement.hold
      if (placement.hold < 0.999) continue
      const taps = tapsFor(f, info)
      if (taps === null) {
        rejections.dwell.push({
          card, seconds: f.sheet.seconds * f.need, stable: info.stableDwell, longest: info.longestDwell,
          x: placement.x, y: placement.y, angle: placement.angle,
        })
        continue
      }
      const steps = repeat(placement, taps, f)
      const weight = 1 - Math.pow(1 - f.need, 1 / taps)
      const protect = driftAtWeight(f, placement, weight, taps)
      if (protect.loss > settings.tolerance) {
        rejections.protect.push({ card, x: placement.x, y: placement.y, angle: placement.angle, amount: protect.loss })
        continue
      }
      offers.push({
        ...placement, steps, taps,
        seconds: steps[0].seconds,
        drift: protect.loss,
        driftAt: protect.at,
      })
    }
    if (bestHold < 0.999) {
      rejections.hold.push({ card, hold: bestHold, x: mark.target.x, y: mark.target.y, angle: 0 })
    }
  }

  const chosen = choose(offers)
  const rehearsal = chosen ? rehearsePlan(sheet, mark, settings, chosen.steps) : null
  return {
    offers,
    plan: chosen ? { steps: chosen.steps } : null,
    best: chosen,
    rehearsal,
    conflict: chosen && rehearsal?.feasible ? null : conflictOf(f, mark, settings, near, rejections),
    ideal,
    rejections,
  }
}

/** 逐个施加并按步记录，供界面与收藏核对 */
export function rehearsePlan(sheet: ExposedSheet, mark: ExposureMark, settings: Rehearsal['settings'], steps: Shot[]) {
  const f = makeFrame(sheet, mark, settings.aim)
  const reports: PlacementReport[] = []
  let running = new Float32Array(sheet.dose)
  let elapsed = 0
  const total = Math.max(1e-6, sheet.seconds)
  for (const step of steps) {
    const seconds = Math.min(step.seconds, Math.max(0, total - elapsed))
    running = applyStep(running, sheet, f.pxmm, step, seconds / total)
    elapsed += seconds
    const target = readTarget(sheet, f, running)
    const protect = readProtect(sheet, f, running)
    reports.push({ card: step.card, seconds, x: step.x, y: step.y, angle: step.angle, target: target.after, drift: protect.loss, driftAt: protect.at })
  }
  const target = readTarget(sheet, f, running)
  const protect = readProtect(sheet, f, running)
  const feasible = target.after <= settings.aim + settings.tolerance
    && target.min >= settings.aim - settings.tolerance
    && target.max - target.min <= settings.uniformity
    && protect.loss <= settings.tolerance
  return { settings, steps, target, protect, feasible, reports }
}

export function simulate(sheet: ExposedSheet, steps: Shot[]) {
  const dose = new Float32Array(sheet.dose.length)
  dose.set(sheet.dose)
  const pxmm = pixelsPerMillimeter(sheet.plate.format)
  const total = Math.max(1e-6, sheet.seconds)
  let elapsed = 0
  for (const step of steps) {
    const seconds = Math.min(step.seconds, Math.max(0, total - elapsed))
    if (seconds <= 0) break
    applyStep(dose, sheet, pxmm, step, seconds / total)
    elapsed += seconds
  }
  return dose
}

function applyStep(dose: Float32Array, sheet: ExposedSheet, pxmm: number, step: Shot, weight: number) {
  const next = new Float32Array(dose.length)
  next.set(dose)
  blot(next, sheet.width, sheet.height, pxmm, step, weight)
  return next
}

/**
 * 一次摆放的等效曝光：片身整段减光，羽化边按毫米过渡。
 * 手抖按保守方向取（片身取最少遮挡），方案在抖动下不会漏出过曝。
 */
export function blot(dose: Float32Array, width: number, height: number, pxmm: number, step: Shot, weight: number) {
  const info = cardFor(step.card)
  const reach = Math.max(info.width, info.height) / 2 + info.feather + 2
  const lowX = Math.max(0, Math.floor((step.x - reach) * pxmm))
  const highX = Math.min(width, Math.ceil((step.x + reach) * pxmm))
  const lowY = Math.max(0, Math.floor((step.y - reach) * pxmm))
  const highY = Math.min(height, Math.ceil((step.y + reach) * pxmm))
  for (let y = lowY; y < highY; y++) {
    for (let x = lowX; x < highX; x++) {
      const block = cardCoverage(step.card, x / pxmm, y / pxmm, step).min
      if (block > 0) dose[y * width + x] *= 1 - weight * block
    }
  }
}

function repeat(placement: NearShot, taps: number, f: Frame): Shot[] {
  const weight = 1 - Math.pow(1 - f.need, 1 / taps)
  const seconds = Math.round(weight * f.sheet.seconds * 100) / 100
  return Array.from({ length: taps }, () => ({ card: placement.card, x: placement.x, y: placement.y, angle: placement.angle, seconds }))
}

/** 需要几次按住：每次 w = 1-(1-need)^(1/n) 必须落在稳定区间 */
function tapsFor(f: Frame, info: { stableDwell: number; longestDwell: number }): number | null {
  for (let taps = 1; taps <= 4; taps++) {
    const weight = 1 - Math.pow(1 - f.need, 1 / taps)
    const seconds = weight * f.sheet.seconds
    if (seconds >= info.stableDwell && seconds <= info.longestDwell) return taps
  }
  return null
}

function choose(offers: CardOffer[]) {
  if (!offers.length) return null
  return [...offers].sort((a, b) =>
    a.taps - b.taps
    || b.clearance - a.clearance
    || a.drift - b.drift)[0]
}

function idealReading(f: Frame, aim: number) {
  const values = f.target.map(point => Math.min(aim, point.print))
  return {
    target: { before: f.targetPrint, after: average(values), min: values.length ? Math.min(...values) : 0, max: values.length ? Math.max(...values) : 0 },
    protectLoss: 0,
  }
}

/** 片身内缩（羽化 + 手抖）后的半边长；过曝椭圆的投影必须装进去 */
function innerExtent(card: CardId) {
  const info = cardFor(card)
  const inset = info.feather + tremor
  if (info.kind === 'disc') {
    const radius = Math.max(0, info.width / 2 - inset)
    return { halfWidth: radius, halfHeight: radius }
  }
  return { halfWidth: Math.max(0, info.width / 2 - inset), halfHeight: Math.max(0, info.height / 2 - inset) }
}

function ellipseExtent(mark: ExposureMark, angle: number) {
  const rad = angle * Math.PI / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return {
    ex: Math.sqrt((mark.target.rx * cos) ** 2 + (mark.target.ry * sin) ** 2),
    ey: Math.sqrt((mark.target.rx * sin) ** 2 + (mark.target.ry * cos) ** 2),
  }
}

function localDelta(mark: ExposureMark, angle: number) {
  const rad = angle * Math.PI / 180
  const dx = mark.protect.x - mark.target.x
  const dy = mark.protect.y - mark.target.y
  return { x: dx * Math.cos(rad) + dy * Math.sin(rad), y: -dx * Math.sin(rad) + dy * Math.cos(rad) }
}

export function enumerateCard(f: Frame, mark: ExposureMark, card: CardId): NearShot[] {
  const info = cardFor(card)
  const inner = innerExtent(card)
  const angles = info.kind === 'disc' ? [0] : [-40, -30, -20, -10, 0, 10, 20, 30, 40]
  const shots: NearShot[] = []
  for (const angle of angles) {
    const cos = Math.cos(angle * Math.PI / 180)
    const sin = Math.sin(angle * Math.PI / 180)
    const local = localDelta(mark, angle)
    const extent = ellipseExtent(mark, angle)
    const roomX = inner.halfWidth - extent.ex
    const roomY = inner.halfHeight - extent.ey
    // 片心必须落在过曝中心附近 ±room 内，否则羽化边会压进目标
    if (roomX < 0 || roomY < 0) continue
    const spanX = Math.min(roomX, 9)
    const spanY = Math.min(roomY, 9)
    const biasX = spanX * Math.sign(-local.x) * 0.55
    const biasY = spanY * Math.sign(-local.y) * 0.55
    for (let ox = -spanX; ox <= spanX + 1e-9; ox += 1.5) {
      for (let oy = -spanY; oy <= spanY + 1e-9; oy += 1.5) {
        const x = mark.target.x + (ox + biasX) * cos - (oy + biasY) * sin
        const y = mark.target.y + (ox + biasX) * sin + (oy + biasY) * cos
        const hold = holdOf(f, card, { x, y, angle })
        if (hold < 0.999) continue
        const clearance = clearanceOf(mark, card, { x, y, angle })
        shots.push({ card, x, y, angle, seconds: 0, hold, clearance })
      }
    }
  }
  return shots
}

/** 片身边界到保护圆的最短有符号距离，毫米；负值表示片身压进保护区 */
export function clearanceOf(mark: ExposureMark, card: CardId, shot: { x: number; y: number; angle: number }) {
  let nearest = Infinity
  for (let i = 0; i < 48; i++) {
    const angle = (i / 48) * Math.PI * 2
    nearest = Math.min(nearest, signedOutside(card, shot, mark.protect.x + Math.cos(angle) * mark.protect.r, mark.protect.y + Math.sin(angle) * mark.protect.r))
  }
  return nearest
}

export function signedOutside(card: CardId, shot: { x: number; y: number; angle: number }, x: number, y: number) {
  const info = cardFor(card)
  const dx = x - shot.x
  const dy = y - shot.y
  const rad = shot.angle * Math.PI / 180
  const localX = dx * Math.cos(rad) + dy * Math.sin(rad)
  const localY = -dx * Math.sin(rad) + dy * Math.cos(rad)
  return info.kind === 'disc'
    ? Math.hypot(dx, dy) - info.width / 2
    : Math.max(Math.abs(localX) - info.width / 2, Math.abs(localY) - info.height / 2)
}

function holdOf(f: Frame, card: CardId, shot: { x: number; y: number; angle: number }) {
  let held = 0
  for (const point of f.target) if (cardCoverage(card, point.x, point.y, shot).min >= 0.9995) held++
  return held / Math.max(1, f.target.length)
}

/** 按 taps 次、每次权重 w 施加后，邻近区最坏偏离；与 simulate 同一套覆盖 */
export function driftAtWeight(f: Frame, shot: Pick<Shot, 'card' | 'x' | 'y' | 'angle'>, weight: number, taps: number) {
  let loss = 0
  let at: { x: number; y: number } | null = null
  for (const point of f.protect) {
    const cover = cardCoverage(shot.card, point.x, point.y, shot).min
    if (cover <= 0) continue
    const residual = Math.pow(1 - weight * cover, taps)
    const delta = Math.abs(point.print - printForDose(point.dose * residual))
    if (delta > loss) { loss = delta; at = point }
  }
  return { loss, at }
}

/**
 * 冲突：优先给「片身罩住过曝区、片缘却贴着细纹」的摆位；没有片罩得住时给覆盖缺口。
 */
export function conflictOf(f: Frame, mark: ExposureMark, settings: Rehearsal['settings'], near: NearShot[], rejections: CardRejection): Conflict | null {
  const covering = near.filter(shot => shot.hold >= 0.999)
  if (covering.length) {
    const ranked = covering
      .map(shot => ({ shot, drift: driftAtWeight(f, shot, f.need, 1) }))
      .sort((a, b) => b.shot.clearance - a.shot.clearance)
    const first = ranked.find(item => item.drift.loss > settings.tolerance) ?? ranked[0]
    return {
      card: first.shot.card, x: first.shot.x, y: first.shot.y, angle: first.shot.angle,
      target: settings.aim, at: first.drift.at ?? { x: mark.protect.x, y: mark.protect.y },
      loss: first.drift.loss,
      cause: first.drift.loss > settings.tolerance || first.shot.clearance < 0.4 ? 'protection' : 'correction',
      held: first.shot.hold, gap: f.gap, seconds: f.sheet.seconds * f.need, aim: settings.aim,
    }
  }
  const closest = near.length
    ? [...near].sort((a, b) => b.hold - a.hold)[0]
    : rejections.hold.length
      ? { ...rejections.hold.sort((a, b) => b.hold - a.hold)[0], seconds: 0, clearance: -mark.protect.r }
      : rejections.dwell.length ? { ...rejections.dwell[0], hold: 0, clearance: 0 } : null
  if (!closest) return null
  return {
    card: closest.card, x: closest.x, y: closest.y, angle: closest.angle,
    target: settings.aim, at: { x: mark.protect.x, y: mark.protect.y },
    loss: 0, cause: 'coverage', held: closest.hold, gap: f.gap,
    seconds: f.sheet.seconds * f.need, aim: settings.aim,
  }
}

export type { CardOffer, CardRejection, Conflict, NearShot, Rehearsal, Shot, SolveResult }
export { readTarget, readProtect, makeFrame, average, printForDose }
