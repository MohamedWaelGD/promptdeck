import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const FILES = {
  done: 'tada.wav',
  subagent: 'chimes.wav',
  failed: 'Windows Critical Stop.wav',
  input: 'Windows Notify System Generic.wav',
} as const

/** Stands for the engine, and records each sound played by its file name. */
function engine(on: On, { exitCode = 0, stored }: { exitCode?: number; stored?: unknown } = {}) {
  const played: string[] = []
  const saved: unknown[] = []
  mock.clock(on)
  on('store.get', () => ({ value: stored }))
  on('store.set', (_, e) => (saved.push(e), { value: undefined }))
  on('process.run', (_, e) => {
    played.push(String(e.init?.env?.DECK_FILE).split('\\').pop()!)
    const stderr = exitCode === 0 ? '' : 'cannot open the file'
    return {
      value: { exitCode, stdout: '', stderr, isStdoutTruncated: false, isStderrTruncated: false },
    }
  })
  on('classic.Stop', () => ({}))
  on('classic.PermissionRequest', () => ({}))
  on('agent.report', (_, e) => ({ text: e.text }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', () => ({ result: {} }))

  return { played, saved }
}

const stop = ($: Engine, message: string, tasks: string[] = []) =>
  $.classic.Stop({
    stop_hook_active: false,
    last_assistant_message: message,
    background_tasks: tasks.map(type => ({ id: type, type, status: 'running', description: '' })),
  })

const report = ($: Engine, status: 'completed' | 'failed' | 'stopped') =>
  $.agent.report({
    agentId: 'a1',
    subagentType: 'Explore',
    provider: { plugin: 'engine', tier: 'core' },
    status,
    text: '',
  })

test('done plays once nothing is left running', async ($, on) => {
  const { played } = engine(on)
  await stop($, 'Waiting on the agent.', ['subagent'])
  expect(played).toEqual([])
  await stop($, 'All finished.')
  expect(played).toEqual([FILES.done])
})

test('a grill round plays input instead of done', async ($, on) => {
  const { played } = engine(on)
  await stop($, '❓ **Q1** - which one?\n\n➡️ The first.')
  expect(played).toEqual([FILES.input])
})

test('a subagent report plays by how it ended', async ($, on) => {
  const { played } = engine(on)
  await report($, 'completed')
  await report($, 'failed')
  await report($, 'stopped')
  expect(played).toEqual([FILES.subagent, FILES.failed])
})

test('a main turn that errors or is refused plays failed', async ($, on) => {
  const { played } = engine(on)
  const turn = { answer: '', durationMs: 1, turnId: 't', isAborted: false }
  await $.turn.complete({ ...turn, reason: 'error' })
  await $.turn.complete({ ...turn, reason: 'refusal', refusal: { category: null, explanation: null } })
  await $.turn.complete({ ...turn, reason: 'answer' })
  await $.turn.complete({ ...turn, reason: 'aborted', isAborted: true })
  await $.turn.complete({ ...turn, reason: 'error', agentId: 'a1' })
  expect(played).toEqual([FILES.failed, FILES.failed])
})

test('a permission prompt plays input', async ($, on) => {
  const { played } = engine(on)
  await $.classic.PermissionRequest({ tool_name: 'Bash', tool_input: {} })
  expect(played).toEqual([FILES.input])
})

test('a question box and its permission event play one sound', async ($, on) => {
  const { played } = engine(on)
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] })
  await $.classic.PermissionRequest({ tool_name: 'AskUserQuestion', tool_input: {} })
  expect(played).toEqual([FILES.input])
})

test('plan approval plays input', async ($, on) => {
  const { played } = engine(on)
  await $.tool.call({ tool: 'ExitPlanMode' })
  expect(played).toEqual([FILES.input])
})

test('switched off sounds stay silent', async ($, on) => {
  const { played } = engine(on, { stored: { sounds: { done: { isOn: false } } } })
  await stop($, 'All finished.')
  await report($, 'completed')
  expect(played).toEqual([FILES.subagent])
})

test('/deck saves a switch', async ($, on) => {
  const { saved } = engine(on)
  const ran = await $.command.run(command('off done'))
  expect(ran.text).toMatch(/done/)
  expect(saved.length).toBe(1)
})

test('/deck set refuses a file that is not there', async ($, on) => {
  const { saved } = engine(on)
  on('fs.exists', () => ({ value: false }))
  const ran = await $.command.run(command('set done C:\\nope.wav'))
  expect(ran.text).toMatch(/No file/)
  expect(saved.length).toBe(0)
})

test('a sound that cannot play does not break the turn, and test says why', async ($, on) => {
  engine(on, { exitCode: 1 })
  await stop($, 'All finished.')
  const ran = await $.command.run(command('test done'))
  expect(ran.text).toMatch(/cannot open the file/)
})

test('/deck is registered at session start', async ($, on) => {
  const names: string[] = []
  on('command.register', (_, e) => (names.push(e.name), { value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 200000 }, rateLimits: [] } }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(names).toEqual(['deck'])
})

const command = (args: string) => ({
  command: 'deck',
  args,
  origin: { kind: 'composer' } as const,
  presentation: { isFullscreen: false, columns: 80 },
})
