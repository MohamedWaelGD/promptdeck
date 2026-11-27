// The line above the prompt: usage figures, then the bell and the gear.

import type { Elements, RenderNode, RenderSurface } from 'claude-code'

import type { BandSettings, Figures, ItemId, Limit } from '../types'
import { NAMES, bar, cells, colorAt, contextColor, figure, glyph, resetText, ring } from './usage'

export type BandView = {
  usage: Figures | null
  settings: BandSettings
  now: number
  columns: number
  isSoundOn: boolean
  /** What other mods and the app drew here. */
  below: RenderNode
}

export type BandActions = {
  toggleSound: () => unknown
  toggleDrawer: () => unknown
}

function itemsFrom(usage: Figures, { marks, show }: BandSettings, now: number) {
  const limit = (id: ItemId, short: string, of: Limit | null) => ({
    id,
    label: NAMES[id],
    short,
    percent: of?.percent ?? null,
    marks: marks[id],
    color: of ? colorAt(of.percent, marks[id]) : undefined,
    note: of ? resetText(of.resetsAt, now, show) : 'no reading yet',
  })

  return [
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
}

export function drawBand(
  surface: RenderSurface,
  table: Elements[RenderSurface],
  view: BandView,
  actions: BandActions,
) {
  const { Box, Text, Button } = table
  const Svg = 'Svg' in table ? table.Svg : undefined
  const { show } = view.settings
  const items = view.usage === null ? [] : itemsFrom(view.usage, view.settings, view.now)
  // Label, percentage and reset text take about 70 cells beside the bar.
  const width = Math.max(20, Math.min(40, view.columns - 70))

  const circle = (item: (typeof items)[number]) => {
    if (surface === 'terminal' || Svg === undefined) {
      return <Text color={item.color}>{glyph(item.percent)}</Text>
    }

    const alt = `${item.label} ${figure(item.percent)}`

    return <Svg source={ring(item.percent, item.color)} alt={alt} width={14} height={14} />
  }

  const meter = (item: (typeof items)[number]) => {
    if (surface === 'terminal' || Svg === undefined) {
      return (
        <Box flexDirection="row">
          {cells(item.percent, item.color, item.marks, width).map(run => (
            <Text color={run.color}>{run.text}</Text>
          ))}
        </Box>
      )
    }

    const { yellow, red } = item.marks
    const alt = `${item.label} ${figure(item.percent)}, yellow at ${yellow}%, red at ${red}%`

    return <Svg source={bar(item.percent, item.color, item.marks)} alt={alt} width={200} height={12} />
  }

  // One line at rest; the pointer over it reveals the bars above, so the line
  // itself stays under the pointer as the band grows upward.
  return (
    // No width here: the app refuses one around what it drew itself.
    <Box flexDirection="column">
      {view.below}
      <Box key="usage" flexDirection="column" width="100%">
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
          <Box flexDirection="row" gap={1} alignItems="center">
            {/* An emoji, not an Svg: a Button can hold only text. */}
            <Button key="bell" label={view.isSoundOn ? '🔔' : '🔕'} onPress={actions.toggleSound} />
            <Button key="gear" label="⚙" onPress={actions.toggleDrawer} />
          </Box>
        </Box>
      </Box>
    </Box>
  )
}
