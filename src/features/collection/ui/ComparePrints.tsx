import type { PrintRecord } from '../../../shared/document'
import { paperSize } from '../../../shared/paper'

export function ComparePrints({ prints }: { prints: PrintRecord[] }) {
  if (!prints.length) return null
  return <div className="comparison" aria-label="纸样对比">
    {prints.map(print => <figure key={print.id}>
      <img src={print.image} alt={`${print.title}蓝晒成品`}/>
      <figcaption>
        <strong>{print.title}</strong>
        <span>{paperSize(print.recipe.plate.format).label} · {print.recipe.seconds} s · {Math.round(print.recipe.intensity * 100)}%</span>
        {print.verification && <span>过曝 {print.verification.target.before.toFixed(1)} → {print.verification.target.after.toFixed(1)} · 邻近偏差 {print.verification.protect.loss.toFixed(2)}</span>}
      </figcaption>
    </figure>)}
  </div>
}
