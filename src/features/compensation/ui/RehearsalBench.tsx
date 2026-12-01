import { useEffect, useMemo, useRef, useState } from 'react'
import { Hand } from 'lucide-react'
import type { CardId, CompensationSettings, ExposedSheet, ExposureMark, PrintVerification } from '../../../shared/document'
import { clamp } from '../../../shared/paper'
import { paperSize } from '../../../shared/paper'
import { cards, cardFor, defaultMark, suggestedAim } from '../model/cards'
import { solve, rehearsePlan, simulate, type CardOffer, type Conflict, type Rehearsal } from '../lib/solver'
import { brightestPoint, protectRange } from '../lib/readings'
import { drawRehearsal } from '../lib/preview'

const defaultSettings: CompensationSettings = { aim: 143, tolerance: 1.2, uniformity: 3 }

export interface RehearsalApi {
  mark: ExposureMark
  settings: CompensationSettings
  enabled: CardId[]
  offers: CardOffer[]
  applied: CardOffer | null
  rehearsal: Rehearsal | null
  conflict: Conflict | null
  ideal: ReturnType<typeof solve>['ideal']
  /** 排演后的剂量图，用于“补偿后”预览 */
  compensated: Float32Array | null
  best: CardOffer | null
  setMark: (mark: ExposureMark) => void
  setSettings: (patch: Partial<CompensationSettings>) => void
  toggle: (card: CardId) => void
  choose: (offer: CardOffer) => void
  reset: () => void
  verification: PrintVerification | null
}

export function useRehearsal(sheet: ExposedSheet | null, initial: ExposureMark = { id: 'mark-leak', ...defaultMark }): RehearsalApi {
  const [mark, setMark] = useState<ExposureMark>(initial)
  const [settings, setSettings] = useState<CompensationSettings>(defaultSettings)
  /** 目标值只在换纸时按读数重置；之后由用户圈定，曝光变化不把它带走 */
  const seeded = useRef(false)
  const [enabled, setEnabled] = useState<CardId[]>(() => cards.filter(card => Math.max(card.width, card.height) <= 80).map(card => card.id))
  const [picked, setPicked] = useState<CardOffer | null>(null)
  /** 拖动中的记号只更新画面；停手 90 ms 后才重算候选 */
  const [settledMark, setSettledMark] = useState<ExposureMark>(initial)
  useEffect(() => {
    const handle = window.setTimeout(() => setSettledMark(mark), 90)
    return () => window.clearTimeout(handle)
  }, [mark])
  useEffect(() => setPicked(null), [settledMark, settings, enabled, sheet])

  useEffect(() => {
    if (!sheet) { seeded.current = false; return }
    if (seeded.current) return
    seeded.current = true
    const bright = brightestPoint(sheet, initial.target)
    setSettings(current => ({ ...current, aim: suggestedAim(bright.print) }))
  }, [sheet, initial.protect])

  const result = useMemo(() => sheet ? solve(sheet, settledMark, settings, enabled) : null, [sheet, settledMark, settings, enabled])
  const applied = picked ?? result?.best ?? null

  const rehearsal = useMemo(() => {
    if (!sheet || !applied) return null
    return rehearsePlan(sheet, settledMark, settings, applied.steps)
  }, [sheet, settledMark, settings, applied])
  const compensated = useMemo(() => (sheet && applied) ? simulate(sheet, applied.steps) : null, [sheet, applied])

  const conflict = !rehearsal?.feasible ? (result?.conflict ?? null) : null

  const verification = useMemo<PrintVerification | null>(() => {
    if (!sheet || !rehearsal) return null
    return {
      settings,
      exposure: { seconds: sheet.seconds, intensity: sheet.intensity },
      target: rehearsal.target,
      protect: rehearsal.protect,
      steps: rehearsal.reports,
    }
  }, [rehearsal, settings, sheet])

  return {
    mark, settings, enabled, offers: result?.offers ?? [], best: result?.best ?? null, applied, rehearsal, conflict, compensated,
    ideal: result?.ideal ?? { target: { before: 0, after: 0, min: 0, max: 0 }, protectLoss: 0 },
    setMark: next => setMark(next),
    setSettings: patch => setSettings(current => ({ ...current, ...patch })),
    toggle: card => setEnabled(current => current.includes(card) ? current.filter(item => item !== card) : [...current, card]),
    choose: offer => setPicked(offer),
    reset: () => setPicked(null),
    verification,
  }
}

interface Props {
  api: RehearsalApi
  sheet: ExposedSheet | null
  paperLabel: string
  locked: boolean
  /** 把当前排演排进这次曝光 */
  commit: () => boolean
  note: string
}

export function RehearsalBench({ api, sheet, paperLabel, locked, commit, note }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ kind: 'protect' } | { kind: 'target'; startX: number; startY: number; origin: ExposureMark['target'] } | null>(null)
  const [showGrid, setShowGrid] = useState(true)
  const [view, setView] = useState<'before' | 'after'>('after')
  const mark = api.mark
  const size = sheet ? paperSize(sheet.plate.format) : null

  useEffect(() => {
    if (!sheet || !canvas.current) return
    const after = view === 'after' && api.compensated
    drawRehearsal(
      canvas.current.getContext('2d')!,
      sheet,
      after ? api.compensated! : sheet.dose,
      after ? '补偿后 · 排演复算' : '补偿前 · 原始曝光',
      { target: mark.target, protect: mark.protect, conflict: api.conflict?.at ?? null, touched: api.rehearsal?.protect.at ?? null },
      after ? (api.applied?.steps ?? []) : [],
      showGrid,
    )
  }, [sheet, mark, api.applied, api.rehearsal, api.conflict, api.compensated, showGrid, view])

  if (!sheet || !size) {
    return <section className="rehearsal-bench" aria-labelledby="rehearsal-title">
      <BenchTitle label="待曝光" />
      <p className="empty-shelf">先按「开启曝光」完成一次照射，排演才有可复算的纸样。</p>
    </section>
  }

  const bright = brightestPoint(sheet, mark.target)
  const range = protectRange(sheet, mark.protect)
  const cardOptions = cards.filter(card => Math.max(card.width, card.height) <= 80)

  function toMillimeters(event: React.PointerEvent<HTMLCanvasElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: (event.clientX - bounds.left) / bounds.width * size!.mm[0],
      y: (event.clientY - bounds.top) / bounds.height * size!.mm[1],
    }
  }

  return <section className="rehearsal-bench" aria-labelledby="rehearsal-title">
    <BenchTitle label={paperLabel} />
    <div className="bench-body">
      <div className="bench-figure">
        <div className="rehearsal-stage" data-wide={size.width > size.height ? 'true' : 'false'}>
          <canvas
            ref={canvas} width={sheet.width} height={sheet.height} className="rehearsal-canvas"
            aria-label="排演纸样：红圈为压住的过曝区，青圈为不能偏离的邻近蓝度，蓝框是遮光片与羽化边"
            onPointerDown={event => {
              if (locked) return
              const p = toMillimeters(event)
              if (Math.hypot(p.x - mark.protect.x, p.y - mark.protect.y) <= mark.protect.r + 3) {
                drag.current = { kind: 'protect' }
                event.currentTarget.setPointerCapture(event.pointerId)
              } else if (((p.x - mark.target.x) / mark.target.rx) ** 2 + ((p.y - mark.target.y) / mark.target.ry) ** 2 <= 1) {
                drag.current = { kind: 'target', startX: p.x, startY: p.y, origin: { ...mark.target } }
                event.currentTarget.setPointerCapture(event.pointerId)
              }
            }}
            onPointerMove={event => {
              const state = drag.current
              if (!state || locked) return
              const p = toMillimeters(event)
              if (state.kind === 'protect') api.setMark({ ...mark, protect: { ...mark.protect, x: clamp(p.x, 0, size.mm[0]), y: clamp(p.y, 0, size.mm[1]) } })
              else api.setMark({ ...mark, target: { ...state.origin, x: clamp(state.origin.x + p.x - state.startX, 0, size.mm[0]), y: clamp(state.origin.y + p.y - state.startY, 0, size.mm[1]) } })
            }}
            onLostPointerCapture={() => { drag.current = null }}
          />
        </div>
        <div className="figure-tools">
          <div className="view-tabs" aria-label="排演视图">
            <button type="button" aria-pressed={view === 'before'} onClick={() => setView('before')}>补偿前</button>
            <button type="button" aria-pressed={view === 'after'} disabled={!api.compensated} onClick={() => setView('after')}>补偿后</button>
          </div>
          <button type="button" className="text-button" aria-pressed={showGrid} onClick={() => setShowGrid(value => !value)}>{showGrid ? '隐藏' : '显示'}毫米格</button>
        </div>
        <p className="figure-hint">拖青色圈挪邻近保护区，拖红色圈挪过曝区；大小用滑杆。蓝框是遮光片与羽化边。</p>
      </div>

      <fieldset className="bench-controls" disabled={locked}>
        <div className="tone-readouts">
          <button type="button" className="reading" title="把目标设为过曝区最亮的值" onClick={() => api.setSettings({ aim: Math.round(bright.print * 10) / 10 })}>
            <span>压住的过曝值</span><output>{bright.print.toFixed(1)}</output><small>点按圈为目标</small>
          </button>
          <div className="reading static">
            <span>不能偏离的邻近蓝度</span><output>{range.low.toFixed(1)}–{range.high.toFixed(1)}</output><small>细纹漏光 {Math.round(range.illuminated * 100)}% · 叶肉遮光 {Math.round(range.shielded * 100)}%</small>
          </div>
        </div>

        <label className="range-row">
          <span>目标印相值</span><output>{api.settings.aim.toFixed(1)}</output>
          <input type="range" aria-label="目标印相值" min={Math.max(0, Math.round(bright.print * 0.25))} max={Math.round(bright.print)} step={0.5}
            value={api.settings.aim} onChange={event => api.setSettings({ aim: Number(event.target.value) })} />
        </label>
        <label className="range-row">
          <span>邻近允许偏差</span><output>±{api.settings.tolerance.toFixed(1)}</output>
          <input type="range" aria-label="邻近允许偏差" min={0} max={6} step={0.2}
            value={api.settings.tolerance} onChange={event => api.setSettings({ tolerance: Number(event.target.value) })} />
        </label>
        <label className="range-row">
          <span>压完均匀度</span><output>≤ {api.settings.uniformity.toFixed(1)}</output>
          <input type="range" aria-label="压完均匀度" min={0.2} max={12} step={0.2}
            value={api.settings.uniformity} onChange={event => api.setSettings({ uniformity: Number(event.target.value) })} />
        </label>

        <div className="mark-sizes">
          <label className="inline-setting">过曝区半径
            <span className="pair-inputs">
              <input type="range" aria-label="过曝区横向半径" min={4} max={45} step={1} value={mark.target.rx}
                onChange={event => api.setMark({ ...mark, target: { ...mark.target, rx: Number(event.target.value) } })} />
              <input type="range" aria-label="过曝区纵向半径" min={4} max={45} step={1} value={mark.target.ry}
                onChange={event => api.setMark({ ...mark, target: { ...mark.target, ry: Number(event.target.value) } })} />
            </span>
          </label>
          <label className="inline-setting">邻区半径
            <input type="range" aria-label="邻近保护区半径" min={3} max={40} step={1} value={mark.protect.r}
              onChange={event => api.setMark({ ...mark, protect: { ...mark.protect, r: Number(event.target.value) } })} />
          </label>
        </div>

        <div className="card-toggles" aria-label="候选遮光片">
          {cardOptions.map(card => <label key={card.id} className="card-toggle">
            <input type="checkbox" checked={api.enabled.includes(card.id)} onChange={() => api.toggle(card.id)} />
            <span>{card.name} {card.width}×{card.height}</span>
            <small>羽化 {card.feather} mm · 停 {card.stableDwell}–{card.longestDwell} s</small>
          </label>)}
        </div>
      </fieldset>
    </div>

    <PlanSummary api={api} commit={commit} note={note} />
  </section>
}

function BenchTitle({ label }: { label: string }) {
  return <header className="bench-title">
    <span className="sequence">03b</span>
    <h2 id="rehearsal-title">局部补偿排演</h2>
    <span className="bench-tag">{label}</span>
  </header>
}

function PlanSummary({ api, commit, note }: { api: RehearsalApi; commit: () => boolean; note: string }) {
  const offer = api.applied
  const rehearsal = api.rehearsal
  if (!offer || !rehearsal) {
    return <div className="plan-summary">
      <div className="summary-block warn">
        <h3>没有可执行的排演</h3>
        {api.conflict ? <ConflictNote conflict={api.conflict} /> : <p>当前的圈定还没有形成可复算的目标区。</p>}
      </div>
      <IdealNote ideal={api.ideal} />
    </div>
  }
  const info = cardFor(offer.card)
  return <div className="plan-summary">
    <div className={`summary-block ${rehearsal.feasible ? 'ok' : 'warn'}`}>
      <h3>{rehearsal.feasible ? '可执行的排演' : '排演未通过'}</h3>
      <div className="plan-steps">
        {[{ ...offer.steps[0], count: offer.steps.length }].map((step, index) => <div key={index} className="plan-step">
          <span className="step-no">{index + 1}</span>
          <div>
            <strong>{info.name} {info.width} × {info.height} mm</strong>
            <span>羽化 {info.feather} mm · 贴面 ≤ {info.lift} mm · 按住 {step.seconds.toFixed(2)} s{step.count > 1 ? ` × ${step.count} 次` : ''}</span>
            <span>片心 ({step.x.toFixed(1)}, {step.y.toFixed(1)}) mm · 转角 {step.angle}°{step.count > 1 ? ' · 每次抬起再按下' : ''}</span>
          </div>
        </div>)}
      </div>
      <p className="plan-sequence">照射顺序：开灯 → 以这一姿态按住 {offer.steps[0].seconds.toFixed(2)} s{offer.steps.length > 1 ? `，抬起再按下，共 ${offer.steps.length} 次` : ''} → 取走 → 曝光走完 → 冲洗。</p>
      <dl className="plan-figures">
        <div><dt>过曝区</dt><dd>{rehearsal.target.before.toFixed(1)} → <strong>{rehearsal.target.after.toFixed(1)}</strong><small>波动 {rehearsal.target.min.toFixed(1)}–{rehearsal.target.max.toFixed(1)}</small></dd></div>
        <div><dt>邻近蓝度</dt><dd>{rehearsal.protect.before.toFixed(1)} → <strong>{rehearsal.protect.after.toFixed(1)}</strong><small>偏差 {rehearsal.protect.loss.toFixed(2)}</small></dd></div>
        <div><dt>最短稳定停留</dt><dd>{info.stableDwell.toFixed(1)} s</dd></div>
        <div><dt>必需按住</dt><dd>{offer.steps[0].seconds.toFixed(1)} s × {offer.taps}</dd></div>
      </dl>
      <p className="plan-note">{info.grip}。{info.note}</p>
      {!rehearsal.feasible && api.conflict && <ConflictNote conflict={api.conflict} />}
      {rehearsal.feasible && <div className="commit-row">
        <button type="button" className="primary" onClick={() => commit()}><Hand size={15}/>排进这次曝光</button>
        <span className="inline-note">{note || '排进后按顺序执行每一次按住，再冲洗核对。'}</span>
      </div>}
    </div>
    <div className="summary-block compare">
      <h3>逐格减光只作对照</h3>
      <p>逐格填值能把过曝区修成 {api.ideal.target.after.toFixed(1)}（波动 {api.ideal.target.min.toFixed(1)}–{api.ideal.target.max.toFixed(1)}），邻近区不动；但遮光片的片缘跨过细纹时，细纹和旁边一样被减光，做不到这种逐格精度。</p>
    </div>
  </div>
}

function ConflictNote({ conflict }: { conflict: Conflict }) {
  const info = cardFor(conflict.card)
  const reason = conflict.cause === 'coverage'
    ? '没有一张手持遮光片能把过曝区整个吞进片身，又不碰邻近细纹'
    : conflict.cause === 'protection'
      ? '片身盖住了过曝区，片缘的羽化边却已经压在邻近细纹上'
      : '遮光片能盖住，也没有擦到邻近区，但反应时间够不到所需的停留'
  return <div className="conflict-note">
    <p>最先让不开的位置：<strong>({conflict.at.x.toFixed(1)}, {conflict.at.y.toFixed(1)}) mm</strong></p>
    <p>{reason}。以 {info.name} {info.width}×{info.height} mm 为例，片身覆盖过曝区 {Math.round(conflict.held * 100)}%，过曝区与邻区只隔 {conflict.gap.toFixed(1)} mm，而羽化边要 {info.feather} mm。</p>
    <p className="muted">这里的过曝区还停留在 {conflict.target.toFixed(1)}；邻近蓝度会被擦掉 {conflict.loss.toFixed(2)}。把邻区收小或把过曝区圈小，才能让两边都成立。</p>
  </div>
}

function IdealNote({ ideal }: { ideal: RehearsalApi['ideal'] }) {
  return <div className="summary-block compare">
    <h3>逐格减光只作对照</h3>
    <p>逐格填值能把过曝区修到 {ideal.target.after.toFixed(1)}，邻近区一点不动。实际用手持遮光片做不到这种逐格精度：片缘跨过细纹时，细纹会被一并擦掉。</p>
  </div>
}
