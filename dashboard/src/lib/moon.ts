const DAY = 86_400_000
const LUNATION = 29.530588853
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14)

/** How far through its cycle the moon is at noon UTC on a day: 0 is new, 0.5 is full. */
// ponytail: average cycle length, so up to about 14 hours off the true moon. Fine for an 18px drawing.
export function moonPhase(year: number, month: number, day: number) {
  const cycles = (Date.UTC(year, month - 1, day, 12) - NEW_MOON) / DAY / LUNATION
  return cycles - Math.floor(cycles)
}

/** The lit part of an 18px moon as an SVG path, or null when it is too thin to see. */
export function litPath(phase: number) {
  const cos = Math.cos(2 * Math.PI * phase)
  if (cos > 0.98) return null
  const waxing = phase < 0.5
  const rx = Math.abs(8 * cos).toFixed(2)
  // Down the lit edge of the disc, then back up the line between light and dark.
  return `M9 1A8 8 0 0 ${waxing ? 1 : 0} 9 17A${rx} 8 0 0 ${waxing === cos < 0 ? 1 : 0} 9 1Z`
}

export type PhaseName = 'none' | 'some' | 'half' | 'most' | 'all'

/** Which moon stands for "count of total properties". Half covers 45% to 55%. */
export function accessPhase(count: number, total: number): PhaseName {
  if (count <= 0 || total <= 0) return 'none'
  if (count >= total) return 'all'
  const share = count / total
  return share < 0.45 ? 'some' : share > 0.55 ? 'most' : 'half'
}
