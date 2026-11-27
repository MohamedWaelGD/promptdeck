import { expect, test } from 'claude-code/testing'

import {
  fileFor,
  isAsking,
  readSettings,
  runCommand,
  soundForStop,
} from './sound'

const fresh = () => readSettings(undefined)

test('everything starts on at full volume with a Windows sound each', () => {
  const settings = fresh()
  expect(settings.isOn).toBe(true)
  expect(settings.volume).toBe(100)
  expect(fileFor(settings, 'done')).toBe('C:\\Windows\\Media\\tada.wav')
  expect(fileFor(settings, 'subagent')).toBe('C:\\Windows\\Media\\chimes.wav')
  expect(fileFor(settings, 'failed')).toBe(
    'C:\\Windows\\Media\\Windows Critical Stop.wav',
  )
  expect(fileFor(settings, 'input')).toBe(
    'C:\\Windows\\Media\\Windows Notify System Generic.wav',
  )
})

test('broken or partial stored settings are filled with defaults', () => {
  expect(readSettings('junk')).toEqual(fresh())
  const settings = readSettings({
    volume: 'loud',
    sounds: { done: { isOn: false } },
  })
  expect(settings.volume).toBe(100)
  expect(settings.sounds.done.isOn).toBe(false)
  expect(settings.sounds.input.isOn).toBe(true)
})

test('grill questions and closing questions read as asking', () => {
  expect(isAsking('❓ **Q1** - **Scope**: which?\n\n➡️ The small one.')).toBe(true)
  expect(isAsking('Here is the plan.\n\n**Do we agree?**')).toBe(true)
  expect(isAsking('هل نبدأ؟')).toBe(true)
  expect(isAsking('Done. Why? Because it was broken. Fixed now.')).toBe(false)
  expect(isAsking(undefined)).toBe(false)
})

test('done waits for subagents and workflows but not shells', () => {
  expect(soundForStop('All good.', [])).toBe('done')
  expect(soundForStop('All good.', undefined)).toBe('done')
  expect(soundForStop('All good.', [{ type: 'shell' }])).toBe('done')
  expect(soundForStop('All good.', [{ type: 'subagent' }])).toBe(undefined)
  expect(soundForStop('All good.', [{ type: 'workflow' }])).toBe(undefined)
  expect(soundForStop('All good.', [{ type: 'teammate' }])).toBe(undefined)
  expect(soundForStop('Shall I go on?', [{ type: 'subagent' }])).toBe('input')
})

test('switching one sound or everything', () => {
  expect(runCommand('off subagent', fresh()).settings?.sounds.subagent.isOn).toBe(false)
  expect(runCommand('off', fresh()).settings?.isOn).toBe(false)
  const off = runCommand('off', fresh()).settings!
  expect(runCommand('on', off).settings?.isOn).toBe(true)
  expect(runCommand('off banana', fresh()).settings).toBe(undefined)
  expect(runCommand('', fresh()).text).toMatch(/subagent/)
})

test('a path with spaces keeps them and loses its quotes', () => {
  const run = runCommand('set done "C:\\My Sounds\\yay.mp3"', fresh())
  expect(run.check).toBe('C:\\My Sounds\\yay.mp3')
  expect(run.settings?.sounds.done.file).toBe('C:\\My Sounds\\yay.mp3')
  expect(runCommand('set done C:\\a.txt', fresh()).settings).toBe(undefined)
  expect(runCommand('set done', fresh()).settings).toBe(undefined)
  const reset = runCommand('reset done', run.settings!)
  expect(reset.settings?.sounds.done.file).toBe(undefined)
})

test('volume takes whole numbers from 0 to 100 only', () => {
  expect(runCommand('volume 0', fresh()).settings?.volume).toBe(0)
  expect(runCommand('volume 55', fresh()).settings?.volume).toBe(55)
  for (const bad of ['abc', '-1', '101', '5.5', '']) {
    expect(runCommand(`volume ${bad}`, fresh()).settings).toBe(undefined)
  }
})

test('test names the sound to play', () => {
  expect(runCommand('test failed', fresh()).test).toBe('failed')
  expect(runCommand('test', fresh()).test).toBe(undefined)
})
