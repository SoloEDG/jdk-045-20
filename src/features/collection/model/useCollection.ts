import { useState } from 'react'
import type { ExposureMark, ExposurePlan, ExposureRecipe, PrintGroup, PrintRecord, PrintVerification } from '../../../shared/document'
import { loadPrints, printLimit, writePrints } from './storage'

export interface SaveInput {
  recipe: ExposureRecipe
  image: string
  title: string
  sheet: PrintRecord['sheet']
  plan: ExposurePlan | null
  mark: ExposureMark | null
  verification: PrintVerification | null
  group: PrintGroup | null
}

export function useCollection() {
  const [prints, setPrints] = useState(loadPrints)
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [error, setError] = useState('')
  function commit(next: PrintRecord[]) {
    try {
      writePrints(next)
      setPrints(next)
      setError('')
      return true
    } catch {
      setError('浏览器空间不足，请先移除一张纸样。')
      return false
    }
  }
  return {
    prints, error,
    compared: compareIds.flatMap(id => prints.filter(print => print.id === id)),
    /** 保存一张；若指定原作，则同一批提交里把两者配成一组 */
    save: (input: SaveInput, originalId?: string): string | null => {
      if (prints.length >= printLimit) {
        setError(`作品册已满（${printLimit} 件），请先移除一张。`)
        return null
      }
      const groupId = originalId ? crypto.randomUUID() : null
      const record: PrintRecord = {
        id: crypto.randomUUID(),
        title: input.title.trim() || '未命名纸样',
        date: new Date().toISOString(),
        recipe: input.recipe,
        image: input.image,
        sheet: input.sheet ?? null,
        plan: input.plan,
        mark: input.mark,
        verification: input.verification,
        group: groupId
          ? { id: groupId, role: 'compensation' }
          : input.group,
      }
      const next = groupId
        ? prints.map(print => print.id === originalId ? { ...print, group: { id: groupId, role: 'original' as const } } : print)
        : prints
      return commit([record, ...next]) ? record.id : null
    },
    remove: (id: string) => {
      if (commit(prints.filter(print => print.id !== id))) setCompareIds(ids => ids.filter(item => item !== id))
    },
    compare: (id: string) => setCompareIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids.slice(-1), id]),
    /** 把原作与补偿纸样配成一组，收藏里并排核对 */
    link: (originalId: string, compensationId: string) => {
      const groupId = crypto.randomUUID()
      return commit(prints.map(print =>
        print.id === originalId || print.id === compensationId
          ? { ...print, group: { id: groupId, role: (print.id === originalId ? 'original' : 'compensation') as PrintGroup['role'] } }
          : print))
    },
    /** 查找同一板材、同一曝光参数的原作（未补偿过的） */
    findOriginal: (recipe: ExposureRecipe) => prints.find(print =>
      !print.plan && print.recipe.seconds === recipe.seconds
      && Math.abs(print.recipe.intensity - recipe.intensity) < 0.001
      && print.recipe.plate.format === recipe.plate.format
      && print.recipe.plate.objects.length === recipe.plate.objects.length) ?? null,
  }
}
