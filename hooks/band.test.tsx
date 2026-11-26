import { expect, mock, test } from 'claude-code/testing'

const BAND = {
  plugin: 'usage-band',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 20,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 19 },
    view: {},
  },
} as const

const BLUE = '#3b82f6'
const YELLOW = '#eab308'
const RED = '#ef4444'
const NOW = Date.parse('2026-11-26T09:45:00Z')

const walk = (node: any): any[] => [node, ...(node?.children ?? []).flatMap(walk)]

// [5-hour, weekly, context] and the color each should take.
for (const [percents, colors] of [
  [[59, 74, 39], [BLUE, BLUE, BLUE]],
  [[60, 75, 40], [YELLOW, YELLOW, YELLOW]],
  [[84, 89, 60], [YELLOW, YELLOW, YELLOW]],
  [[85, 90, 61], [RED, RED, RED]],
] as const) {
  test(`the band at ${percents.join('/')}%, on both surfaces`, async ($, on) => {
    mock.clock(on, { now: NOW })
    mock.store(on)
    on('session.measure', (_, e) => ({ changed: e.changed }))

    await $.session.measure({
      context: { window: 200000, percent: percents[2] },
      rateLimits: [
        { kind: 'five_hour', percentUsed: percents[0], resetsAt: '2026-11-26T12:00:00Z' },
        { kind: 'seven_day', percentUsed: percents[1], resetsAt: '2026-11-29T12:00:00Z' },
      ],
      changed: ['context', 'rateLimits'],
    })

    for (const surface of ['terminal', 'desktop'] as const) {
      const ui = await $.ui.mount({ ...BAND, surface })
      const [band] = await ui.findAll({ type: 'Box' })
      const nodes = walk(band)

      // At rest only the summary line shows; the bars wait for the pointer.
      const hidden = nodes.find(node => node?.props?.display === 'none')
      expect(hidden?.hover).toEqual({ display: 'flex' })

      // Where each bar turns yellow and red, in percent.
      const marks = [[60, 85], [75, 90], [40, 60]]

      if (surface === 'desktop') {
        const drawn = (await ui.findAll({ type: 'Svg' })).map(node => String(node.props.source))
        const bars = drawn.filter(source => source.includes('width="200"'))
        expect(drawn.length).toBe(6)
        bars.forEach((source, n) => {
          const [yellow, red] = marks[n]!
          expect(source).toContain(`<rect x="${yellow! * 2 - 1}" width="2" height="12" fill="${YELLOW}"/>`)
          expect(source).toContain(`<rect x="${red! * 2 - 1}" width="2" height="12" fill="${RED}"/>`)
          expect(source).toContain(`width="${percents[n]! * 2}" height="6" fill="${colors[n]}"`)
        })
      } else {
        const lines = (await ui.findAll({ type: 'Text', text: /^│$/ })).map(node => node.props.color)
        expect(lines).toEqual([YELLOW, RED, YELLOW, RED, YELLOW, RED])
      }

      // Cairo is UTC+2 in November.
      expect(await ui.find({ type: 'Text', text: /resets in 2h 15m · Thu, Nov 26, 2:00 PM/ })).toBeDefined()
      expect(await ui.find({ type: 'Text', text: /resets in 3d 2h · Sun, Nov 29/ })).toBeDefined()
      await ui.unmount()
    }
  })
}

test('the countdown moves with the minute beat', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on)
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: {
      startedAt: NOW,
      context: { window: 200000 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 10, resetsAt: '2026-11-26T12:00:00Z' }],
    },
  }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /in 2h 15m/ })).toBeDefined()

  await clock.advance(5 * 60_000)
  expect(await ui.find({ type: 'Text', text: /in 2h 10m/ })).toBeDefined()
  await ui.unmount()
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the gear changes thresholds and what shows, on ${surface}`, async ($, on) => {
    mock.clock(on, { now: NOW })
    mock.store(on)
    on('session.measure', (_, e) => ({ changed: e.changed }))
    await $.session.measure({
      context: { window: 200000, percent: 20 },
      rateLimits: [
        { kind: 'five_hour', percentUsed: 57, resetsAt: '2026-11-26T12:00:00Z' },
        { kind: 'seven_day', percentUsed: 10, resetsAt: '2026-11-29T12:00:00Z' },
      ],
      changed: ['context', 'rateLimits'],
    })

    const ui = await $.ui.mount({ ...BAND, surface })
    const color = async () => (await ui.find({ type: 'Text', text: /^57%$/ }))?.props.color
    expect(await color()).toBe(BLUE)
    expect(await ui.find({ key: 'defaults' })).toBeUndefined()

    await ui.press({ key: 'gear' })
    await ui.press({ key: 'fiveHour-yellow-down' })
    expect(await color()).toBe(YELLOW)

    // Red stops one step above yellow.
    for (let i = 0; i < 10; i += 1) await ui.press({ key: 'fiveHour-red-down' })
    expect(await ui.find({ type: 'Text', text: /^60%$/ })).toBeDefined()

    await ui.press({ key: 'show-week' })
    await ui.press({ key: 'show-timeLeft' })
    await ui.press({ key: 'done' })
    expect(await ui.find({ type: 'Text', text: /^Week$/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^resets Thu, Nov 26, 2:00 PM$/ })).toBeDefined()

    await ui.press({ key: 'gear' })
    await ui.press({ key: 'defaults' })
    expect(await color()).toBe(BLUE)
    expect(await ui.find({ type: 'Text', text: /^Week$/ })).toBeDefined()
    await ui.unmount()
  })
}
