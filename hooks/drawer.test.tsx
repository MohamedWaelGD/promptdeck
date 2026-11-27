import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

type Surface = 'terminal' | 'desktop'

const BLUE = '#3b82f6'
const YELLOW = '#eab308'
const NOW = Date.parse('2026-11-26T09:45:00Z')

/** Stands for the engine: a store that keeps values, and panes that open. */
function engine(on: On, { exitCode = 0, picked = '' } = {}) {
  const kept: Record<string, any> = {}
  const played: string[] = []
  const toasts: string[] = []
  const open = new Set<string>()
  mock.clock(on, { now: NOW })
  on('ui.open', (_, e) => (open.add(e.id), { value: { isPlaced: true } }))
  on('ui.close', (_, e) => (open.delete(e.id), { value: undefined }))
  on('ui.panes', () => ({ value: [...open].map(id => ({ id, title: id, isPlaced: true })) }) as any)
  on('store.get', (_, e) => ({ value: kept[e.key] }))
  on('store.set', (_, e) => ((kept[e.key] = e.value), { value: undefined }))
  on('ui.toast', (_, e) => (toasts.push(e.text), { value: undefined }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('process.run', (_, e) => {
    // The file window is the call that names a sound to choose for.
    const isPicker = e.init?.env?.DECK_SOUND !== undefined
    if (!isPicker) played.push(String(e.init?.env?.DECK_FILE).split('\\').pop()!)
    const code = isPicker ? 0 : exitCode
    const stderr = code === 0 ? '' : 'cannot open the file'
    return {
      value: {
        exitCode: code,
        stdout: isPicker ? picked : '',
        stderr,
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    }
  })
  // What the engine draws where the mod passes.
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: 'engine' })
  })

  return { kept, played, toasts, open }
}

const above = ($: Engine, surface: Surface = 'desktop', hasSurvey = false) =>
  $.ui.mount({
    plugin: 'promptdeck',
    surface,
    component: 'AbovePrompt',
    props: {
      hasSurvey,
      isCollapsed: false,
      isWorking: false,
      maxRows: 20,
      bodyColumns: 100,
      scroll: { offset: 0, bodyRows: 19 },
      view: {},
    },
  })

const drawer = ($: Engine, surface: Surface = 'desktop') =>
  $.ui.mount({
    plugin: 'promptdeck',
    surface,
    component: 'Pane',
    requestId: 'promptdeck',
    props: {
      title: 'Promptdeck',
      isFocused: false,
      bodyColumns: 40,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 20 },
      view: {},
    },
  })

const measure = ($: Engine) =>
  $.session.measure({
    context: { window: 200000, percent: 20 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 57, resetsAt: '2026-11-26T12:00:00Z' },
      { kind: 'seven_day', percentUsed: 10, resetsAt: '2026-11-29T12:00:00Z' },
    ],
    changed: ['context', 'rateLimits'],
  })

test('the bell and gear show before any usage reading, over what was there', async ($, on) => {
  engine(on)
  for (const surface of ['desktop', 'terminal'] as const) {
    const row = await above($, surface)
    expect((await row.find({ key: 'bell' }))?.text).toBe('🔔')
    expect(await row.find({ key: 'gear' })).toBeDefined()
    expect(await row.find({ type: 'Text', text: /engine/ })).toBeDefined()
    expect(await row.find({ type: 'Text', text: /^5h$/ })).toBeUndefined()
    await row.unmount()
  }
})

test('the row stays out of the way of a survey', async ($, on) => {
  engine(on)
  const row = await above($, 'desktop', true)
  expect(await row.find({ key: 'bell' })).toBeUndefined()
})

test('the bell mutes and unmutes, keeping each sound switch', async ($, on) => {
  const { kept, open } = engine(on)
  const row = await above($)
  const side = await drawer($)
  await side.press({ key: 'toggle-failed' })

  await row.press({ key: 'bell' })
  expect(kept.sound.isOn).toBe(false)
  expect(kept.sound.sounds.failed.isOn).toBe(false)
  expect((await row.find({ key: 'bell' }))?.text).toBe('🔕')
  expect((await side.find({ key: 'toggle-all' }))?.text).toBe('Off')

  await row.press({ key: 'bell' })
  expect(kept.sound.isOn).toBe(true)
  expect(kept.sound.sounds.done.isOn).toBe(true)
  expect(kept.sound.sounds.failed.isOn).toBe(false)
  expect(open.size).toBe(0)
})

test('the gear opens the drawer and closes it again', async ($, on) => {
  const { open } = engine(on)
  const row = await above($)
  await row.press({ key: 'gear' })
  expect([...open]).toEqual(['promptdeck'])
  await row.press({ key: 'gear' })
  expect(open.size).toBe(0)
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the drawer titles both sections and has no save or close, on ${surface}`, async ($, on) => {
    engine(on)
    const side = await drawer($, surface)
    expect(await side.find({ type: 'Text', text: /^Usage$/ })).toBeDefined()
    expect(await side.find({ type: 'Text', text: /^Notifications$/ })).toBeDefined()
    for (const key of ['save', 'done', 'close']) {
      expect(await side.find({ key })).toBeUndefined()
    }
  })

  test(`usage changes apply as they are pressed, on ${surface}`, async ($, on) => {
    const { kept } = engine(on)
    await measure($)
    const row = await above($, surface)
    const side = await drawer($, surface)
    const color = async () => (await row.find({ type: 'Text', text: /^57%$/ }))?.props.color
    expect(await color()).toBe(BLUE)

    await side.press({ key: 'fiveHour-yellow-down' })
    expect(await color()).toBe(YELLOW)
    expect(kept.usage.marks.fiveHour.yellow).toBe(55)

    // Red stops one step above yellow.
    for (let i = 0; i < 10; i += 1) await side.press({ key: 'fiveHour-red-down' })
    expect(kept.usage.marks.fiveHour.red).toBe(60)

    await side.press({ key: 'show-week' })
    await side.press({ key: 'show-timeLeft' })
    expect(await row.find({ type: 'Text', text: /^Week$/ })).toBeUndefined()
    expect(await row.find({ type: 'Text', text: /^resets Thu, Nov 26, 2:00 PM$/ })).toBeDefined()
  })
}

test('Reset all restores both sections, custom files too', async ($, on) => {
  const { kept } = engine(on, { picked: 'C:\\My Sounds\\yay.mp3' })
  await measure($)
  const row = await above($)
  const side = await drawer($)
  await side.press({ key: 'show-week' })
  await side.press({ key: 'fiveHour-yellow-down' })
  await side.press({ key: 'choose-done' })
  await side.press({ key: 'volume-down' })
  await row.press({ key: 'bell' })

  await side.press({ key: 'reset-all' })

  expect(kept.usage.show.week).toBe(true)
  expect(kept.usage.marks.fiveHour.yellow).toBe(60)
  expect(kept.sound.isOn).toBe(true)
  expect(kept.sound.volume).toBe(100)
  expect(kept.sound.sounds.done.file).toBeUndefined()
  expect((await row.find({ key: 'bell' }))?.text).toBe('🔔')
  expect(await row.find({ type: 'Text', text: /^Week$/ })).toBeDefined()
})

test('one sound is switched and tested on its own', async ($, on) => {
  const { kept, played } = engine(on)
  const side = await drawer($)
  await side.press({ key: 'toggle-failed' })
  await side.press({ key: 'test-failed' })

  expect(kept.sound.sounds.failed.isOn).toBe(false)
  expect(kept.sound.sounds.done.isOn).toBe(true)
  expect(played).toEqual(['Windows Critical Stop.wav'])
})

test('volume moves by 10 and stops at the ends', async ($, on) => {
  const { kept } = engine(on)
  const side = await drawer($)
  await side.press({ key: 'volume-up' })
  expect(kept.sound.volume).toBe(100)
  await side.press({ key: 'volume-down' })
  expect(kept.sound.volume).toBe(90)
  expect(await side.find({ type: 'Text', text: /90/ })).toBeDefined()
})

test('a failed test sound says why', async ($, on) => {
  const { toasts } = engine(on, { exitCode: 1 })
  const side = await drawer($)
  await side.press({ key: 'test-done' })
  expect(toasts.join()).toMatch(/cannot open the file/)
})

test('Choose keeps the picked file and its Reset forgets it', async ($, on) => {
  const { kept } = engine(on, { picked: 'C:\\My Sounds\\yay.mp3' })
  const side = await drawer($)
  expect(await side.find({ key: 'reset-done' })).toBeUndefined()

  await side.press({ key: 'choose-done' })
  expect(kept.sound.sounds.done.file).toBe('C:\\My Sounds\\yay.mp3')
  expect(await side.find({ type: 'Text', text: /yay\.mp3/ })).toBeDefined()

  await side.press({ key: 'reset-done' })
  expect(kept.sound.sounds.done.file).toBeUndefined()
})

test('closing the file window changes nothing', async ($, on) => {
  const { kept, toasts } = engine(on, { picked: '' })
  const side = await drawer($)
  await side.press({ key: 'choose-done' })
  expect(kept.sound).toBeUndefined()
  expect(toasts).toEqual([])
})

test('a file that is not audio is refused', async ($, on) => {
  const { kept, toasts } = engine(on, { picked: 'C:\\notes.txt' })
  const side = await drawer($)
  await side.press({ key: 'choose-done' })
  expect(kept.sound).toBeUndefined()
  expect(toasts.join()).toMatch(/wav or .mp3/)
})

test('/deck off shows on the bell', async ($, on) => {
  engine(on)
  const row = await above($)
  await $.command.run({
    command: 'deck',
    args: 'off',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  expect((await row.find({ key: 'bell' }))?.text).toBe('🔕')
})
