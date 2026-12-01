import type { ExposureRecipe, ExposurePlan, ExposureMark, PrintRecord, PrintVerification } from '../../../shared/document'

const key = 'cyanotype-atelier-prints'
export const printLimit = 12

function validObject(item: unknown) {
  const object = item as Record<string, unknown> | null
  if (!object) return false
  return typeof object.id === 'string' && typeof object.material === 'string' &&
    [object.x, object.y, object.angle, object.scale, object.transmission].every(value => Number.isFinite(value)) &&
    Number(object.scale) > 0 && Number(object.transmission) >= 0 && Number(object.transmission) <= 1
}

function validRecord(record: PrintRecord) {
  const plate = record?.recipe?.plate
  return typeof record?.id === 'string' && typeof record.title === 'string' &&
    typeof record.date === 'string' && typeof record.image === 'string' && record.image.startsWith('data:image/png;base64,') &&
    Number.isFinite(record.recipe?.seconds) && Number.isFinite(record.recipe?.intensity) &&
    (plate?.format === 'portrait' || plate?.format === 'landscape') &&
    Array.isArray(plate.objects) && plate.objects.every(validObject)
}

export function loadPrints(): PrintRecord[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter(validRecord).map(normalize).slice(0, printLimit)
  } catch {
    return []
  }
}

function normalize(record: PrintRecord): PrintRecord {
  return {
    ...record,
    sheet: record.sheet ?? null,
    plan: record.plan ?? null,
    mark: record.mark ?? null,
    verification: record.verification ?? null,
    group: record.group ?? null,
  }
}

export function writePrints(records: PrintRecord[]) {
  localStorage.setItem(key, JSON.stringify(records))
}
