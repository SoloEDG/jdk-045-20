import type { CardId, ExposureMark, PlacementReport } from '../../../shared/document'

export interface RehearsalSettings {
  aim: number
  tolerance: number
  uniformity: number
}

export interface Shot {
  card: CardId
  x: number
  y: number
  angle: number
  /** 这一步按住遮光片的时长，秒 */
  seconds: number
}

/** 排演检查过的一次摆位：片身覆盖与片缘留白 */
export interface NearShot extends Shot {
  hold: number
  clearance: number
}

export interface CardOffer extends NearShot {
  /** 同一位姿按住的次数（每次都在手持稳定区间） */
  taps: number
  /** 完整序列：同一位姿的有限次按住 */
  steps: Shot[]
  /** 邻近蓝度最坏偏离 */
  drift: number
  driftAt: { x: number; y: number } | null
}

export interface CardRejection {
  hold: { card: CardId; hold: number; x: number; y: number; angle: number }[]
  dwell: { card: CardId; seconds: number; stable: number; longest: number; x: number; y: number; angle: number }[]
  protect: { card: CardId; x: number; y: number; angle: number; amount: number }[]
}

export interface Rehearsal {
  settings: RehearsalSettings
  steps: Shot[]
  target: { before: number; after: number; min: number; max: number }
  protect: { before: number; after: number; loss: number; at: { x: number; y: number } | null }
  reports: PlacementReport[]
  feasible: boolean
}

export interface Conflict {
  card: CardId
  x: number
  y: number
  angle: number
  /** 冲突落点处过曝区修到的印相值 */
  target: number
  /** 保护区最先偏离的位置 */
  at: { x: number; y: number }
  loss: number
  /** protection = 细纹先被擦掉；coverage = 没有片罩得住；correction = 时长/强度够不到 */
  cause: 'protection' | 'coverage' | 'correction'
  held: number
  /** 过曝区与邻近区的间距，毫米 */
  gap: number
  seconds: number
  aim: number
}

export interface SolveResult {
  offers: CardOffer[]
  plan: { steps: Shot[] } | null
  /** 当前选中方案时优先展示的那一条（默认最优） */
  best: CardOffer | null
  rehearsal: Rehearsal | null
  conflict: Conflict | null
  /** 逐格填减光的理论对照：能修平，但不可能用遮光片做到 */
  ideal: { target: { before: number; after: number; min: number; max: number }; protectLoss: number }
  rejections: CardRejection
}
