import type { ExposedSheet } from '../../../shared/document'
import { pixelsPerMillimeter } from '../../../shared/paper'
import { printForDose } from '../../../shared/tone'
import { cardFor } from '../model/cards'
import type { Shot } from './types'

export interface CanvasMarks {
  target: { x: number; y: number; rx: number; ry: number }
  protect: { x: number; y: number; r: number }
  conflict: { x: number; y: number } | null
  touched: { x: number; y: number } | null
}

/** 画排演纸样：dose 可以是底样，也可以是排演后的剂量 */
export function drawRehearsal(ctx: CanvasRenderingContext2D, sheet: ExposedSheet, dose: Float32Array, label: string, marks: CanvasMarks, steps: Shot[], showGrid: boolean) {
  const { width, height } = ctx.canvas
  const pxmm = pixelsPerMillimeter(sheet.plate.format)
  const image = ctx.createImageData(width, height)
  // 与冲洗后的纸色一致：纸白到深蓝，剂量越高越蓝
  const paper = [240, 236, 214]
  const blue = [8, 42, 87]
  for (let i = 0; i < dose.length; i++) {
    const depth = printForDose(dose[i]) / 200
    for (let channel = 0; channel < 3; channel++) {
      image.data[i * 4 + channel] = Math.round(paper[channel] + (blue[channel] - paper[channel]) * depth)
    }
    image.data[i * 4 + 3] = 255
  }
  ctx.putImageData(image, 0, 0)
  ctx.save()
  ctx.font = '600 12px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
  const labelWidth = ctx.measureText(label).width
  ctx.fillStyle = 'rgba(25, 45, 58, 0.8)'
  ctx.fillRect(0, height - 17, labelWidth + 12, 17)
  ctx.fillStyle = '#fbfaf5'
  ctx.fillText(label, 6, height - 5)
  ctx.restore()

  if (showGrid) {
    ctx.save()
    ctx.strokeStyle = 'rgba(155, 76, 49, 0.22)'
    ctx.fillStyle = 'rgba(155, 76, 49, 0.6)'
    ctx.font = '9px "IBM Plex Mono", ui-monospace, monospace'
    ctx.lineWidth = 1
    for (let mm = 0; mm <= width / pxmm; mm += 10) {
      ctx.beginPath(); ctx.moveTo(mm * pxmm, 0); ctx.lineTo(mm * pxmm, height); ctx.stroke()
      if (mm && mm % 20 === 0) ctx.fillText(String(mm), mm * pxmm + 2, 11)
    }
    for (let mm = 0; mm <= height / pxmm; mm += 10) {
      ctx.beginPath(); ctx.moveTo(0, mm * pxmm); ctx.lineTo(width, mm * pxmm); ctx.stroke()
      if (mm && mm % 20 === 0) ctx.fillText(String(mm), 2, mm * pxmm + 10)
    }
    ctx.restore()
  }

  ctx.save()
  ctx.strokeStyle = 'rgba(196, 58, 40, 0.95)'
  ctx.lineWidth = 1.6
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.ellipse(marks.target.x * pxmm, marks.target.y * pxmm, marks.target.rx * pxmm, marks.target.ry * pxmm, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = 'rgba(196, 58, 40, 0.95)'
  ctx.font = 'bold 11px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
  ctx.fillText('压住', (marks.target.x + marks.target.rx) * pxmm + 3, (marks.target.y - marks.target.ry) * pxmm + 9)
  ctx.restore()

  ctx.save()
  ctx.strokeStyle = 'rgba(13, 127, 134, 0.95)'
  ctx.lineWidth = 1.6
  ctx.setLineDash([2, 3])
  ctx.beginPath()
  ctx.arc(marks.protect.x * pxmm, marks.protect.y * pxmm, marks.protect.r * pxmm, 0, Math.PI * 2)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = 'rgba(13, 127, 134, 0.95)'
  ctx.font = 'bold 11px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
  ctx.fillText('护住', (marks.protect.x + marks.protect.r) * pxmm + 3, (marks.protect.y - marks.protect.r) * pxmm + 9)
  ctx.restore()

  steps.forEach((step, index) => {
    const info = cardFor(step.card)
    ctx.save()
    ctx.translate(step.x * pxmm, step.y * pxmm)
    ctx.rotate(step.angle * Math.PI / 180)
    ctx.strokeStyle = 'rgba(21, 56, 79, 0.95)'
    ctx.lineWidth = 1.4
    ctx.setLineDash([6, 4])
    if (info.kind === 'disc') {
      ctx.beginPath(); ctx.arc(0, 0, info.width / 2 * pxmm, 0, Math.PI * 2); ctx.stroke()
      ctx.setLineDash([])
      ctx.strokeStyle = 'rgba(21, 56, 79, 0.4)'
      ctx.beginPath(); ctx.arc(0, 0, Math.max(1, (info.width / 2 - info.feather) * pxmm), 0, Math.PI * 2); ctx.stroke()
    } else {
      ctx.strokeRect(-info.width / 2 * pxmm, -info.height / 2 * pxmm, info.width * pxmm, info.height * pxmm)
      ctx.setLineDash([])
      ctx.strokeStyle = 'rgba(21, 56, 79, 0.4)'
      ctx.strokeRect((-info.width / 2 + info.feather) * pxmm, (-info.height / 2 + info.feather) * pxmm, (info.width - info.feather * 2) * pxmm, (info.height - info.feather * 2) * pxmm)
    }
    ctx.restore()
    ctx.fillStyle = 'rgba(21, 56, 79, 0.9)'
    ctx.font = 'bold 11px system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'
    ctx.fillText(`${index + 1}`, (step.x + info.width / 2) * pxmm + 2, step.y * pxmm + 3)
  })

  if (marks.conflict) {
    ctx.save()
    ctx.strokeStyle = '#d79a1c'
    ctx.lineWidth = 2
    const x = marks.conflict.x * pxmm
    const y = marks.conflict.y * pxmm
    ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x - 11, y); ctx.lineTo(x + 11, y)
    ctx.moveTo(x, y - 11); ctx.lineTo(x, y + 11)
    ctx.stroke()
    ctx.restore()
  }

  if (marks.touched) {
    ctx.save()
    ctx.strokeStyle = 'rgba(215, 154, 28, 0.9)'
    ctx.beginPath(); ctx.arc(marks.touched.x * pxmm, marks.touched.y * pxmm, 4, 0, Math.PI * 2); ctx.stroke()
    ctx.restore()
  }
}
