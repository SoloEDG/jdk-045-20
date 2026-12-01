export type MaterialId = 'fern' | 'ginkgo' | 'lace' | 'glass' | 'sprig' | 'gauze'
export type PaperFormat = 'portrait' | 'landscape'

export interface PlacedObject {
  id: string
  material: MaterialId
  x: number
  y: number
  angle: number
  scale: number
  transmission: number
}

export interface Plate {
  format: PaperFormat
  objects: PlacedObject[]
}

export interface ExposureRecipe {
  plate: Plate
  seconds: number
  intensity: number
}

/** 修版记号：纸面毫米坐标下的过曝区（椭圆）与必须保住的邻近区（圆） */
export interface ExposureMark {
  id: string
  target: { x: number; y: number; rx: number; ry: number }
  protect: { x: number; y: number; r: number }
}

export type CardId = 'HOLD-46' | 'HOLD-58' | 'HOLD-72' | 'PRESS-46' | 'PRESS-64' | 'PRESS-86' | 'STRIP-64' | 'STRIP-28'

/** 一次摆放：遮光片、纸面毫米坐标、角度、按住秒数 */
export interface Placement {
  card: CardId
  x: number
  y: number
  angle: number
  seconds: number
}

/** 曝光排演：有序的摆放序列，由同一位姿的有限次按住组成 */
export interface ExposurePlan {
  placements: Placement[]
  /** 排演时的曝光设置（强度与时长成对调整过） */
  exposure: { seconds: number; intensity: number }
}

/** 补偿参数：把过曝区压到的印相值与邻近区允许的偏差 */
export interface CompensationSettings {
  aim: number
  tolerance: number
  /** 过曝区压完之后允许的残余波动（印相值） */
  uniformity: number
}

export interface ExposedSheet extends ExposureRecipe {
  dose: Float32Array
  width: number
  height: number
  /** 排演后实际执行的摆放；没有则为 null */
  plan: ExposurePlan | null
}

/** 收藏记录只存剂量图的快照，不存 Float32Array 原件 */
export type SavedSheet = Omit<ExposedSheet, 'dose'>

export interface PlacementReport {
  card: CardId
  seconds: number
  x: number
  y: number
  angle: number
  /** 这一步完成时目标区平均印相值 */
  target: number
  /** 这一步对邻近蓝度的最大偏离 */
  drift: number
  driftAt: { x: number; y: number } | null
}

/** 保存补偿纸样时留下的核对数字，收藏里与原作并排展示 */
export interface PrintVerification {
  settings: CompensationSettings
  exposure: { seconds: number; intensity: number }
  target: { before: number; after: number; min: number; max: number }
  protect: { before: number; after: number; loss: number; at: { x: number; y: number } | null }
  steps: PlacementReport[]
}

export interface PrintGroup {
  id: string
  role: 'original' | 'compensation'
}

export interface PrintRecord {
  id: string
  title: string
  date: string
  image: string
  recipe: ExposureRecipe
  sheet: SavedSheet | null
  plan: ExposurePlan | null
  mark: ExposureMark | null
  verification: PrintVerification | null
  group: PrintGroup | null
}
