import { useEffect, useRef, useState } from 'react'
 import { Copy, Download, LibraryBig, Link2, Plus, Trash2 } from 'lucide-react'
import type { ExposurePlan, ExposureRecipe, PrintRecord } from '../../../shared/document'
import { paperSize } from '../../../shared/paper'
import { materialFor } from '../../materials'
import { cardFor } from '../../compensation'
import { ComparePrints } from './ComparePrints'

interface Props {
  prints: PrintRecord[]
  compared: PrintRecord[]
  ready: boolean
  locked: boolean
  error: string
  save: (title: string) => boolean
  remove: (id: string) => void
  compare: (id: string) => void
  restore: (recipe: ExposureRecipe, plan: ExposurePlan | null) => void
  link: (originalId: string, compensationId: string) => boolean
}

export function CollectionShelf({ prints, compared, ready, locked, error, save, remove, compare, restore, link }: Props) {
  const [pairPick, setPairPick] = useState<{ original: string; compensation: string }>({ original: '', compensation: '' })
  const [formNote, setFormNote] = useState('')
  const pending = useRef(false)

  const originals = prints.filter(print => !print.plan && print.group === null)
  const compensations = prints.filter(print => Boolean(print.plan) && print.group === null)
  const groups = [...new Set(prints.map(print => print.group?.id).filter(Boolean))] as string[]

  return <section className="collection" id="collection" aria-labelledby="collection-title">
    <div className="panel-heading">
      <span className="sequence">05</span><h2 id="collection-title">作品收藏</h2><LibraryBig size={17}/><span className="collection-count">{prints.length} 件</span>
      {ready && <form className="save-form" onSubmit={event => {
        event.preventDefault()
        const form = event.currentTarget
        if (save(String(new FormData(form).get('title') ?? ''))) {
          setFormNote(pending.current ? '补偿纸样已按同版参数与原作配组' : '已保存')
          form.reset()
        }
      }}>
        <input aria-label="作品名称" name="title" placeholder="作品名称" maxLength={36}/>
        <button type="submit" className="secondary"><Plus size={15}/>收藏纸样</button>
      </form>}
    </div>
    {error && <p role="alert">{error}</p>}
    {formNote && <p className="save-note">{formNote}</p>}
    {prints.length === 0 ? <p className="empty-shelf">尚无纸样</p> : <div className="print-grid">
      {prints.map(print => <article key={print.id} className={`print-card ${print.group ? 'grouped' : ''}`}>
        <button type="button" aria-label={`对比${print.title}`} aria-pressed={compared.some(item => item.id === print.id)} className="pick-print" onClick={() => compare(print.id)}>
          <img src={print.image} alt="" />
          <strong>{print.title}</strong>
          <span>{print.recipe.seconds} s · {Math.round(print.recipe.intensity * 100)}%</span>
          <span className="print-role">{print.group ? (print.group.role === 'original' ? '原作' : '补偿件') : print.plan ? '补偿件 · 未配组' : '原始纸样'}</span>
        </button>
        <div className="tool-actions">
          <button type="button" className="icon-button" aria-label={`复晒${print.title}`} title="用此版复晒" disabled={locked} onClick={() => restore(print.recipe, print.plan)}><Copy size={15}/></button>
          <a className="icon-button" aria-label={`下载${print.title}`} title="下载 PNG" href={print.image} download={`${print.title}.png`}><Download size={15}/></a>
          <button type="button" className="icon-button" aria-label={`移除${print.title}`} title="移除纸样" onClick={() => remove(print.id)}><Trash2 size={15}/></button>
        </div>
      </article>)}
    </div>}

    {prints.length > 0 && <div className="pairing" aria-label="原作与补偿件配对">
      <h3><Link2 size={14}/>原作与补偿纸样并排核对</h3>
      {groups.length === 0 ? <>
        <p className="muted">保存补偿纸样时会自动按同版曝光参数找原作配对；也可以在这里手动指定。</p>
        <div className="pair-controls">
          <label className="inline-setting">原作
            <select aria-label="选择原作" value={pairPick.original} onChange={event => setPairPick(current => ({ ...current, original: event.target.value }))}>
              <option value="">未选择</option>
              {originals.map(print => <option key={print.id} value={print.id}>{print.title}</option>)}
            </select>
          </label>
          <label className="inline-setting">补偿件
            <select aria-label="选择补偿件" value={pairPick.compensation} onChange={event => setPairPick(current => ({ ...current, compensation: event.target.value }))}>
              <option value="">未选择</option>
              {compensations.map(print => <option key={print.id} value={print.id}>{print.title}</option>)}
            </select>
          </label>
          <button type="button" className="secondary" disabled={!pairPick.original || !pairPick.compensation}
            onClick={() => { if (link(pairPick.original, pairPick.compensation)) setPairPick({ original: '', compensation: '' }) }}>
            配成一组
          </button>
        </div>
      </> : <p className="muted">已配对 {groups.length} 组，下面并排显示原作与补偿件的核对结果。</p>}
    </div>}

    <ComparePrints prints={compared}/>
    {groups.length > 0 && <GroupedComparisons prints={prints} groups={groups} compare={compare}/>}
  </section>
}

function GroupedComparisons({ prints, groups, compare }: { prints: PrintRecord[]; groups: string[]; compare: (id: string) => void }) {
  return <div className="grouped">
    {groups.map(groupId => {
      const members = prints.filter(print => print.group?.id === groupId)
      const original = members.find(member => member.group?.role === 'original')
      const compensation = members.find(member => member.group?.role === 'compensation')
      if (!original || !compensation) return null
      return <div key={groupId} className="pair-row" aria-label={`${original.title} 与 ${compensation.title} 并排核对`}>
        <figure>
          <img src={original.image} alt={`${original.title}原作`}/>
          <figcaption><strong>{original.title}</strong><span>原作 · {paperSize(original.recipe.plate.format).label} · {original.recipe.seconds} s · {Math.round(original.recipe.intensity * 100)}%</span></figcaption>
        </figure>
        <figure>
          <img src={compensation.image} alt={`${compensation.title}补偿件`}/>
          <figcaption><strong>{compensation.title}</strong><span>补偿件 · {paperSize(compensation.recipe.plate.format).label} · {compensation.verification ? `${compensation.verification.exposure.seconds} s · ${Math.round(compensation.verification.exposure.intensity * 100)}%` : `${compensation.recipe.seconds} s`}</span></figcaption>
        </figure>
        <div className="pair-check">
          <h4>这次补偿的核对值</h4>
          {compensation.verification ? <VerificationTable verification={compensation.verification}/> : <p className="muted">没有留下核对数字。</p>}
          <button type="button" className="secondary" onClick={() => { compare(original.id); compare(compensation.id) }}>并排放大</button>
        </div>
      </div>
    })}
  </div>
}

function VerificationTable({ verification }: { verification: NonNullable<PrintRecord['verification']> }) {
  const { target, protect, settings, steps } = verification
  const card = steps[0] ? cardFor(steps[0].card) : null
  return <dl className="verify-table">
    <div><dt>过曝值</dt><dd>{target.before.toFixed(1)} → <strong>{target.after.toFixed(1)}</strong><small>波动 {target.min.toFixed(1)}–{target.max.toFixed(1)}（容差 ±{settings.tolerance}）</small></dd></div>
    <div><dt>邻近蓝度</dt><dd>{protect.before.toFixed(1)} → <strong>{protect.after.toFixed(1)}</strong><small>偏差 {protect.loss.toFixed(2)}</small></dd></div>
    {card && <div><dt>遮光片</dt><dd>{card.name} {card.width}×{card.height} mm<small>羽化 {card.feather} mm · 最短稳定 {card.stableDwell} s</small></dd></div>}
    <div><dt>按住次数</dt><dd>{steps.length} 次<small>每次 {(steps[0]?.seconds ?? 0).toFixed(2)} s</small></dd></div>
  </dl>
}
