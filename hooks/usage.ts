// What the usage figures say and how they are drawn. Nothing here touches the engine.

import type { SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Figures, Limit, Marks, BandSettings } from '../types'

const TIME_ZONE = 'Africa/Cairo'
export const BLUE = '#3b82f6'
export const YELLOW = '#eab308'
export const RED = '#ef4444'

export function toFigures(context: SessionContextUsage, rateLimits: readonly SessionRateLimit[]): Figures {
  const limit = (kind: string): Limit | null => {
    const found = rateLimits.find(one => one.kind === kind)

    return found ? { percent: found.percentUsed, resetsAt: found.resetsAt ?? null } : null
  }

  return {
    fiveHour: limit('five_hour'),
    week: limit('seven_day'),
    context: context.percent ?? null,
  }
}

export const STEP = 5
export const IDS = ['fiveHour', 'week', 'context'] as const
export const NAMES = { fiveHour: '5-hour', week: 'Weekly', context: 'Context' } as const
export const EXTRAS = { rings: 'Circles', timeLeft: 'Time left', resetDate: 'Reset date' } as const

export const USAGE_DEFAULTS: BandSettings = {
  // The percentages where each bar turns yellow and red: both the color and
  // the marker lines read these.
  marks: {
    fiveHour: { yellow: 60, red: 85 },
    week: { yellow: 75, red: 90 },
    context: { yellow: 40, red: 60 },
  },
  show: { fiveHour: true, week: true, context: true, rings: true, timeLeft: true, resetDate: true },
}

// What was saved, over the defaults, so a value an earlier version never wrote
// still has one.
export function settingsFrom(saved: unknown): BandSettings {
  const kept = (saved ?? {}) as Partial<BandSettings>

  return {
    marks: { ...USAGE_DEFAULTS.marks, ...kept.marks },
    show: { ...USAGE_DEFAULTS.show, ...kept.show },
  }
}

// One step of a threshold, keeping yellow below red and both within 0 to 100.
export function stepped(marks: Marks, which: keyof Marks, by: number): Marks {
  const low = which === 'yellow' ? STEP : marks.yellow + STEP
  const high = which === 'yellow' ? marks.red - STEP : 100

  return { ...marks, [which]: Math.max(low, Math.min(high, marks[which] + by)) }
}

export function colorAt(percent: number, marks: Marks): string {
  if (percent >= marks.red) return RED
  if (percent >= marks.yellow) return YELLOW

  return BLUE
}

// Context stays yellow at exactly its red mark and turns red above it.
export function contextColor(percent: number, marks: Marks): string {
  return percent === marks.red ? YELLOW : colorAt(percent, marks)
}

function timeLeft(ms: number): string {
  if (ms <= 0) return 'now'

  const minutes = Math.ceil(ms / 60_000)
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)

  if (days > 0) return `in ${days}d ${hours}h`
  if (hours > 0) return `in ${hours}h ${minutes % 60}m`

  return `in ${minutes}m`
}

export function resetText(resetsAt: string | null, now: number, show: BandSettings['show']): string {
  if (resetsAt === null || !(show.timeLeft || show.resetDate)) return ''

  const date = new Date(resetsAt)
  const when = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)

  const parts = [show.timeLeft ? timeLeft(date.getTime() - now) : '', show.resetDate ? when : '']

  return `resets ${parts.filter(Boolean).join(' · ')}`
}

export const figure = (percent: number | null) => (percent === null ? '—' : `${Math.round(percent)}%`)

// An outline ring whose arc covers the percentage, from twelve o'clock.
export function ring(percent: number | null, color: string | undefined): string {
  const around = 2 * Math.PI * 6
  const filled = (Math.max(0, Math.min(100, percent ?? 0)) / 100) * around
  const circle = '<circle cx="8" cy="8" r="6" fill="none" stroke-width="2.5"'
  const arc =
    filled === 0
      ? ''
      : `${circle} stroke="${color}" stroke-dasharray="${filled.toFixed(2)} ${around.toFixed(2)}" transform="rotate(-90 8 8)"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">${circle} stroke="#888888" stroke-opacity="0.4"/>${arc}</svg>`
}

const clamp = (percent: number | null) => Math.max(0, Math.min(100, percent ?? 0))

// A bar with a taller line where it turns yellow and where it turns red.
export function bar(percent: number | null, color: string | undefined, marks: Marks): string {
  const fill = percent === null ? '' : `<rect y="3" width="${clamp(percent) * 2}" height="6" fill="${color}"/>`
  const line = (at: number, paint: string) => `<rect x="${at * 2 - 1}" width="2" height="12" fill="${paint}"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="12" viewBox="0 0 200 12"><rect y="3" width="200" height="6" fill="#888888" fill-opacity="0.3"/>${fill}${line(marks.yellow, YELLOW)}${line(marks.red, RED)}</svg>`
}

// The same bar in characters, as runs of one color each.
export function cells(percent: number | null, color: string | undefined, marks: Marks, width: number) {
  const at = (p: number) => Math.min(width - 1, Math.round((p / 100) * width))
  const filled = Math.round((clamp(percent) / 100) * width)
  const runs: { text: string; color: string | undefined }[] = []

  for (let i = 0; i < width; i += 1) {
    const mark = i === at(marks.red) ? RED : i === at(marks.yellow) ? YELLOW : null
    const text = mark ? '│' : i < filled ? '█' : '░'
    const paint = mark ?? (i < filled ? color : 'inactive')
    const last = runs[runs.length - 1]

    // A marker stays its own run, apart from fill of the same color.
    if (!mark && last && last.color === paint && last.text.at(-1) !== '│') {
      last.text += text
    } else {
      runs.push({ text, color: paint })
    }
  }

  return runs
}

// The terminal draws no SVG: the nearest circle by quarters.
export function glyph(percent: number | null): string {
  const quarter = Math.round(Math.max(0, Math.min(100, percent ?? 0)) / 25)

  return ['○', '◔', '◑', '◕', '●'][quarter] ?? '○'
}
