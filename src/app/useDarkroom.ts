import { useEffect, useState } from 'react'
import type { ExposedSheet, ExposurePlan, ExposureRecipe, MaterialId, PaperFormat, PlacedObject } from '../shared/document'
import { placeObject, startingPlate } from '../features/layout'
import { illuminate, useExposure } from '../features/exposure'
import { printImage, useRinse } from '../features/rinse'
import { useCollection } from '../features/collection'
import { useRehearsal } from '../features/compensation'
import type { SaveInput } from '../features/collection/model/useCollection'

export function useDarkroom() {
  const [plate, setPlate] = useState(startingPlate)
  const [selected, select] = useState<string | null>(null)
  const [seconds, setSeconds] = useState(12)
  const [intensity, setIntensity] = useState(0.8)
  /** base：未补偿的曝光结果；sheet：实际要冲洗的纸样（可能已排入遮光片） */
  const [base, setBase] = useState<ExposedSheet | null>(null)
  const [sheet, setSheet] = useState<ExposedSheet | null>(null)
  const [showPrint, setShowPrint] = useState(false)
  const [note, setNote] = useState('')
  const exposure = useExposure()
  const rinse = useRinse()
  const collection = useCollection()
  const rehearsal = useRehearsal(base)
  const locked = exposure.timer.phase === 'running' || rinse.running
  const active = locked || exposure.timer.phase === 'paused'

  useEffect(() => {
    if (exposure.timer.phase !== 'complete') return
    const fresh = illuminate({ plate, seconds: exposure.timer.target, intensity, plan: null })
    setBase(fresh)
    setSheet(fresh)
    setShowPrint(true)
  }, [exposure.timer.phase, exposure.timer.target])

  function add(material: MaterialId) {
    const offset = (plate.objects.length % 5) * 0.055
    const item = placeObject(material, 0.46 + offset, 0.45 + offset)
    setPlate(current => ({ ...current, objects: [...current.objects, item] }))
    select(item.id)
    setShowPrint(false)
  }

  function edit(id: string, patch: Partial<PlacedObject>) {
    setPlate(current => ({ ...current, objects: current.objects.map(item => item.id === id ? { ...item, ...patch } : item) }))
  }

  function reorder(id: string, front: boolean) {
    setPlate(current => {
      const item = current.objects.find(object => object.id === id)
      if (!item) return current
      const rest = current.objects.filter(object => object.id !== id)
      return { ...current, objects: front ? [...rest, item] : [item, ...rest] }
    })
  }

  function restore(recipe: ExposureRecipe, plan: ExposurePlan | null = null) {
    exposure.reset()
    rinse.reset()
    setPlate(recipe.plate)
    setSeconds(recipe.seconds)
    setIntensity(recipe.intensity)
    select(null)
    setShowPrint(Boolean(plan))
    rehearsal.reset()
    // 复原时始终重建未补偿的底样，排演台据此重新复算
    const fresh = illuminate({ plate: recipe.plate, seconds: recipe.seconds, intensity: recipe.intensity, plan: null })
    setBase(fresh)
    setSheet(plan ? illuminate({ plate: recipe.plate, seconds: recipe.seconds, intensity: recipe.intensity, plan }) : fresh)
  }

  /** 把排演方案真正排进这次曝光：按顺序执行每一次按住，重算剂量 */
  function commitRehearsal() {
    if (!base || !rehearsal.applied || !rehearsal.rehearsal?.feasible) return false
    const placements = rehearsal.applied.steps.map(step => ({ card: step.card, x: step.x, y: step.y, angle: step.angle, seconds: step.seconds }))
    const plan = { placements, exposure: { seconds: base.seconds, intensity: base.intensity } }
    setSheet(illuminate({ plate: base.plate, seconds: base.seconds, intensity: base.intensity, plan }))
    rinse.reset()
    setShowPrint(false)
    setNote(`排演已排入 ${placements.length} 次按住，按「开始冲洗」出样`)
    return true
  }

  function save(title: string) {
    if (!sheet || rinse.progress < 1) return false
    const role = sheet.plan ? 'compensation' : 'original'
    const verify = sheet.plan ? rehearsal.verification : null
    const entry: Omit<SaveInput, 'group' | 'mark'> = {
      recipe: { plate: sheet.plate, seconds: sheet.seconds, intensity: sheet.intensity },
      image: printImage(sheet),
      title: title.trim() || (role === 'compensation' ? '补偿纸样' : '原始纸样'),
      sheet: { plate: sheet.plate, seconds: sheet.seconds, intensity: sheet.intensity, width: sheet.width, height: sheet.height, plan: sheet.plan },
      plan: sheet.plan,
      verification: verify,
    }
    if (role === 'compensation') {
      const original = collection.findOriginal(entry.recipe)
      const savedId = collection.save({ ...entry, mark: rehearsal.mark, group: null }, original?.id)
      if (!savedId) return false
      if (original) {
        setNote(`补偿纸样已与原作《${original.title}》并排归组`)
      } else {
        setNote('补偿纸样已保存；先按原样收藏一张同版纸样，再点选可并排核对')
      }
      return true
    }
    if (!collection.save({ ...entry, mark: null, group: null })) return false
    setNote('原始纸样已入册')
    return true
  }

  return {
    plate, selected, select, add, edit, reorder,
    remove: (id: string) => {
      setPlate(current => ({ ...current, objects: current.objects.filter(item => item.id !== id) }))
      select(null)
    },
    format: (format: PaperFormat) => setPlate(current => ({ ...current, format })),
    restore, sheet, base, showPrint, setShowPrint, seconds, setSeconds, intensity, setIntensity, locked, active,
    exposure, rinse, collection, rehearsal, note,
    commitRehearsal,
    expose: () => {
      setBase(null)
      setSheet(null)
      setShowPrint(false)
      rinse.reset()
      rehearsal.reset()
      exposure.start(seconds)
    },
    save,
  }
}
