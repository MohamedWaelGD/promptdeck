import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Figures, ItemId, Limit, Marks, BandSettings } from '../types'

const TIME_ZONE = 'Africa/Cairo'
const BLUE = '#3b82f6'
const YELLOW = '#eab308'
const RED = '#ef4444'

const figures = atom({ plugin: 'usage-band', key: 'figures' } as const, null)
const tick = atom({ plugin: 'usage-band', key: 'tick' } as const, 0)
const isOpen = atom({ plugin: 'usage-band', key: 'isOpen' } as const, false)
// The settings as last saved here, so a save redraws the band; null until one.
const edited = atom({ plugin: 'usage-band', key: 'saved' } as const, null)

function toFigures(context: SessionContextUsage, rateLimits: readonly SessionRateLimit[]): Figures {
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

const STEP = 5
const IDS = ['fiveHour', 'week', 'context'] as const
const NAMES = { fiveHour: '5-hour', week: 'Weekly', context: 'Context' } as const
const EXTRAS = { rings: 'Circles', timeLeft: 'Time left', resetDate: 'Reset date' } as const

const DEFAULTS: BandSettings = {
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
function settingsFrom(saved: unknown): BandSettings {
  const kept = (saved ?? {}) as Partial<BandSettings>

  return {
    marks: { ...DEFAULTS.marks, ...kept.marks },
    show: { ...DEFAULTS.show, ...kept.show },
  }
}

// One step of a threshold, keeping yellow below red and both within 0 to 100.
function stepped(marks: Marks, which: keyof Marks, by: number): Marks {
  const low = which === 'yellow' ? STEP : marks.yellow + STEP
  const high = which === 'yellow' ? marks.red - STEP : 100

  return { ...marks, [which]: Math.max(low, Math.min(high, marks[which] + by)) }
}

function colorAt(percent: number, marks: Marks): string {
  if (percent >= marks.red) return RED
  if (percent >= marks.yellow) return YELLOW

  return BLUE
}

// Context stays yellow at exactly its red mark and turns red above it.
function contextColor(percent: number, marks: Marks): string {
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

function resetText(resetsAt: string | null, now: number, show: BandSettings['show']): string {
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

const figure = (percent: number | null) => (percent === null ? '—' : `${Math.round(percent)}%`)

// An outline ring whose arc covers the percentage, from twelve o'clock.
function ring(percent: number | null, color: string | undefined): string {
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
function bar(percent: number | null, color: string | undefined, marks: Marks): string {
  const fill = percent === null ? '' : `<rect y="3" width="${clamp(percent) * 2}" height="6" fill="${color}"/>`
  const line = (at: number, paint: string) => `<rect x="${at * 2 - 1}" width="2" height="12" fill="${paint}"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="12" viewBox="0 0 200 12"><rect y="3" width="200" height="6" fill="#888888" fill-opacity="0.3"/>${fill}${line(marks.yellow, YELLOW)}${line(marks.red, RED)}</svg>`
}

// The same bar in characters, as runs of one color each.
function cells(percent: number | null, color: string | undefined, marks: Marks, width: number) {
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
function glyph(percent: number | null): string {
  const quarter = Math.round(Math.max(0, Math.min(100, percent ?? 0)) / 25)

  return ['○', '◔', '◑', '◕', '●'][quarter] ?? '○'
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const usage = await $.session.usage()
    await update($, figures, () => toFigures(usage.context, usage.rateLimits))
    $.clock.every(60_000, async () => {
      const now = await $.clock.now()
      await update($, tick, () => now)
    })

    return result
  })

  on('session.measure', async ($, e, next) => {
    await update($, figures, () => toFigures(e.context, e.rateLimits))

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const usage = await read($, figures)

    if (e.props.hasSurvey || usage === null) {
      return next(e)
    }

    // Read so that each minute beat redraws the countdown.
    await read($, tick)
    const now = await $.clock.now()
    const { Box, Text, Button } = $.ui.resolve(e)
    // This session's last save, else what an earlier session stored.
    const settings = (await read($, edited)) ?? settingsFrom(await $.store.get('settings'))
    const open = await read($, isOpen)
    const { marks, show } = settings

    const save = async (change: (old: BandSettings) => BandSettings) => {
      const saved = change(settingsFrom(await $.store.get('settings')))
      await $.store.set('settings', saved)
      await update($, edited, () => saved)
    }

    // Label, percentage and reset text take about 70 cells beside the bar.
    const width = Math.max(20, Math.min(40, e.props.bodyColumns - 70))

    const limit = (id: ItemId, short: string, of: Limit | null) => ({
      id,
      label: NAMES[id],
      short,
      percent: of?.percent ?? null,
      marks: marks[id],
      color: of ? colorAt(of.percent, marks[id]) : undefined,
      note: of ? resetText(of.resetsAt, now, show) : 'no reading yet',
    })

    const items = [
      limit('fiveHour', '5h', usage.fiveHour),
      limit('week', 'Week', usage.week),
      {
        id: 'context' as const,
        label: NAMES.context,
        short: 'Context',
        percent: usage.context,
        marks: marks.context,
        color: usage.context === null ? undefined : contextColor(usage.context, marks.context),
        note: usage.context === null ? 'no reading yet' : '',
      },
    ].filter(item => show[item.id])

    const circle = (item: (typeof items)[number]) => {
      if (e.surface === 'terminal') {
        return <Text color={item.color}>{glyph(item.percent)}</Text>
      }

      const { Svg } = $.ui.resolve(e)
      const alt = `${item.label} ${figure(item.percent)}`

      return <Svg source={ring(item.percent, item.color)} alt={alt} width={14} height={14} />
    }

    const meter = (item: (typeof items)[number]) => {
      if (e.surface === 'terminal') {
        return (
          <Box flexDirection="row">
            {cells(item.percent, item.color, item.marks, width).map(run => (
              <Text color={run.color}>{run.text}</Text>
            ))}
          </Box>
        )
      }

      const { Svg } = $.ui.resolve(e)
      const { yellow, red } = item.marks
      const alt = `${item.label} ${figure(item.percent)}, yellow at ${yellow}%, red at ${red}%`

      return <Svg source={bar(item.percent, item.color, item.marks)} alt={alt} width={200} height={12} />
    }

    const flag = (key: keyof BandSettings['show'], label: string) => (
      <Button
        key={`show-${key}`}
        label={`${show[key] ? '☑' : '☐'} ${label}`}
        onPress={() => save(old => ({ ...old, show: { ...old.show, [key]: !old.show[key] } }))}
      />
    )

    const stepper = (id: ItemId, which: keyof Marks) => {
      const move = (by: number) =>
        save(old => ({ ...old, marks: { ...old.marks, [id]: stepped(old.marks[id], which, by) } }))

      return (
        <Box flexDirection="row" gap={1} alignItems="center">
          <Text color={which === 'yellow' ? YELLOW : RED}>{which === 'yellow' ? 'Yellow' : 'Red'}</Text>
          <Button key={`${id}-${which}-down`} label="−" onPress={() => move(-STEP)} />
          <Box width={4}>
            <Text>{`${marks[id][which]}%`}</Text>
          </Box>
          <Button key={`${id}-${which}-up`} label="+" onPress={() => move(STEP)} />
        </Box>
      )
    }

    // Buttons stand taller than a line of text off the terminal, so the settings
    // rows there need a blank row between them or they overlap.
    const spacing = e.surface === 'terminal' ? 0 : 1
    const panel = (
      <Box flexDirection="column" gap={spacing} marginBottom={spacing}>
        {IDS.map(id => (
          <Box flexDirection="row" gap={3} alignItems="center">
            <Box width={12}>{flag(id, NAMES[id])}</Box>
            {stepper(id, 'yellow')}
            {stepper(id, 'red')}
          </Box>
        ))}
        <Box flexDirection="row" gap={2}>
          <Text dimColor>Show</Text>
          {flag('rings', EXTRAS.rings)}
          {flag('timeLeft', EXTRAS.timeLeft)}
          {flag('resetDate', EXTRAS.resetDate)}
        </Box>
        <Box flexDirection="row" gap={2}>
          <Button key="defaults" label="Reset to defaults" onPress={() => save(() => DEFAULTS)} />
          <Button key="done" label="Done" onPress={() => update($, isOpen, () => false)} />
        </Box>
      </Box>
    )

    const bars = (
      <Box display="none" hover={{ display: 'flex' }} flexDirection="column">
        {items.map(item => (
          <Box flexDirection="row" gap={2} alignItems="center">
            <Box width={8}>
              <Text>{item.label}</Text>
            </Box>
            {meter(item)}
            <Box width={4}>
              <Text color={item.color}>{figure(item.percent)}</Text>
            </Box>
            <Text dimColor wrap="truncate-end">
              {item.note}
            </Text>
          </Box>
        ))}
      </Box>
    )

    // One line at rest; the pointer over it reveals the bars above, so the
    // line itself stays under the pointer as the band grows upward. The
    // settings take the bars' place while they are open.
    return (
      <Box key="usage" flexDirection="column" width="100%">
        {open ? panel : bars}
        <Box flexDirection="row" alignItems="center" width="100%">
          <Box flexDirection="row" gap={3} flexGrow={1} alignItems="center">
            {items.map(item => (
              <Box flexDirection="row" gap={1} alignItems="center">
                {show.rings ? circle(item) : null}
                <Text dimColor>{item.short}</Text>
                <Text color={item.color}>{figure(item.percent)}</Text>
              </Box>
            ))}
          </Box>
          <Button key="gear" label="⚙" onPress={() => update($, isOpen, was => !was)} />
        </Box>
      </Box>
    )
  })
}
