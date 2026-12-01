import type { ExposedSheet, ExposureRecipe } from '../../../shared/document'
import { paperSize } from '../../../shared/paper'
import { materialFor, materialMask } from '../../materials'
import { objectToPaper } from '../../layout'
import { blot } from '../../compensation/lib/solver'

/**
 * 曝光：按板材与时长强度得出剂量图。
 * 若带了排演方案，就在同一张剂量图上按顺序执行遮光片的每一次按住 ——
 * 曝光、遮光、冲洗用的是同一份剂量，收藏里并排核对时才对得上。
 */
export function illuminate(recipe: ExposureRecipe & { plan?: ExposedSheet['plan'] }): ExposedSheet {
  const { width, height } = paperSize(recipe.plate.format)
  const dose = new Float32Array(width * height).fill(recipe.seconds * recipe.intensity)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  for (const item of recipe.plate.objects) {
    const [w, h] = materialFor(item.material).size
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    objectToPaper(ctx, item, width, height)
    ctx.drawImage(materialMask(item.material), -w / 2, -h / 2, w, h)
    ctx.restore()
    const mask = ctx.getImageData(0, 0, width, height).data
    for (let pixel = 0; pixel < dose.length; pixel++) {
      dose[pixel] *= 1 - (1 - item.transmission) * mask[pixel * 4 + 3] / 255
    }
  }
  const pxmm = width / paperSize(recipe.plate.format).mm[0]
  if (recipe.plan?.placements.length) {
    let elapsed = 0
    for (const placement of recipe.plan.placements) {
      const seconds = Math.min(placement.seconds, Math.max(0, recipe.seconds - elapsed))
      if (seconds <= 0) break
      blot(dose, width, height, pxmm, placement, seconds / Math.max(1e-6, recipe.seconds))
      elapsed += seconds
    }
  }
  return { ...recipe, width, height, dose, plan: recipe.plan ?? null }
}
