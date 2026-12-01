/** 蓝晒密度与累积剂量之间的换算，显影与排演共用。 */
export const densityScale = 5.7
export const displayScale = 200

export function densityForDose(dose: number) {
  return 1 - Math.exp(-dose / densityScale)
}

export function printForDose(dose: number) {
  return displayScale * densityForDose(dose)
}

export function doseForPrint(value: number) {
  return -densityScale * Math.log(1 - Math.min(0.999, Math.max(0, value / displayScale)))
}
