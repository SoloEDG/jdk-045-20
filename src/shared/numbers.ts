export function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

export function round(value: number, factor = 10) {
  return Math.round(value * factor) / factor
}
