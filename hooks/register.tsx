import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BandSettings } from '../types'
import { drawBand } from './band'
import { drawDrawer } from './drawer'
import { fileFor, isAudio, readSettings, runCommand, soundForStop, withFile } from './sound'
import type { Settings, Sound } from './sound'
import { STEP, USAGE_DEFAULTS, settingsFrom, stepped, toFigures } from './usage'

const PANE = 'promptdeck'
const figures = atom({ plugin: 'promptdeck', key: 'figures' } as const, null)
const tick = atom({ plugin: 'promptdeck', key: 'tick' } as const, 0)
const revision = atom({ plugin: 'promptdeck', key: 'revision' } as const, 0)

// The file and volume arrive in the environment, so a path is never read as
// script. Single quotes only: nothing for the command line to re-quote.
const PLAYER = [
  'Add-Type -AssemblyName PresentationCore',
  '$p = New-Object System.Windows.Media.MediaPlayer',
  '$p.Open([uri]$env:DECK_FILE)',
  '$n = 0',
  'while (-not $p.NaturalDuration.HasTimeSpan -and $n -lt 100) { Start-Sleep -Milliseconds 20; $n++ }',
  `if (-not $p.NaturalDuration.HasTimeSpan) { [Console]::Error.WriteLine('cannot open ' + $env:DECK_FILE); exit 1 }`,
  '$p.Volume = [double]$env:DECK_VOLUME / 100',
  '$p.Play()',
  '$ms = $p.NaturalDuration.TimeSpan.TotalMilliseconds + 200',
  'Start-Sleep -Milliseconds ([int][Math]::Min($ms, 10000))',
  '$p.Close()',
].join('; ')

// The Windows file window. Writes the chosen path, or nothing when closed.
const PICKER = [
  'Add-Type -AssemblyName System.Windows.Forms',
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  '$d = New-Object System.Windows.Forms.OpenFileDialog',
  `$d.Title = 'Choose the sound for ' + $env:DECK_SOUND`,
  `$d.Filter = 'Audio (*.wav;*.mp3)|*.wav;*.mp3'`,
  '$o = New-Object System.Windows.Forms.Form',
  '$o.TopMost = $true',
  'if ($d.ShowDialog($o) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Write($d.FileName) }',
  '$o.Dispose()',
].join('; ')

const QUIET_MS = 2000

/** Resolves to why the sound could not play, or undefined when it did. */
async function playFile(
  $: EngineInterface,
  settings: Settings,
  sound: Sound,
): Promise<string | undefined> {
  try {
    const ran = await $.process.run(
      ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', PLAYER],
      {
        env: {
          DECK_FILE: fileFor(settings, sound),
          DECK_VOLUME: String(settings.volume),
        },
        timeoutMs: 20_000,
      },
    )

    return ran.exitCode === 0 ? undefined : ran.stderr.trim() || 'it failed'
  } catch (error) {
    return String(error)
  }
}

const loadSound = async ($: EngineInterface) => readSettings(await $.store.get('sound'))
const loadUsage = async ($: EngineInterface) => settingsFrom(await $.store.get('usage'))

async function save($: EngineInterface, key: 'sound' | 'usage', value: Settings | BandSettings): Promise<void> {
  await $.store.set(key, value)
  await update($, revision, count => count + 1)
}

/** Applies a press to what is stored now, not to what was drawn. */
async function changeSound($: EngineInterface, edit: (settings: Settings) => Settings): Promise<void> {
  await save($, 'sound', edit(await loadSound($)))
}

async function changeUsage($: EngineInterface, edit: (settings: BandSettings) => BandSettings): Promise<void> {
  await save($, 'usage', edit(await loadUsage($)))
}

async function testSound($: EngineInterface, sound: Sound): Promise<void> {
  const why = await playFile($, await loadSound($), sound)
  if (why !== undefined) $.ui.toast(`Could not play: ${why}`)
}

async function toggleDrawer($: EngineInterface): Promise<void> {
  const isUp = (await $.ui.panes()).some(pane => pane.id === PANE)
  if (isUp) await $.ui.close({ id: PANE })
  else await $.ui.open({ id: PANE, title: 'Promptdeck', focus: true })
}

/** Opens the file window and keeps what was picked for `sound`. */
async function chooseFile($: EngineInterface, sound: Sound): Promise<void> {
  try {
    const ran = await $.process.run(
      ['powershell.exe', '-NoProfile', '-STA', '-Command', PICKER],
      { env: { DECK_SOUND: sound }, timeoutMs: 600_000 },
    )
    if (ran.exitCode !== 0) {
      $.ui.toast(`Could not open the file window: ${ran.stderr.trim()}`)

      return
    }
    const file = ran.stdout.trim()
    if (file === '') return
    if (!isAudio(file)) {
      $.ui.toast('Choose a .wav or .mp3 file.')

      return
    }
    await changeSound($, settings => withFile(settings, sound, file))
  } catch (error) {
    $.ui.toast(`Could not choose a file: ${String(error)}`)
  }
}

let lastInputAt: number | undefined

// Never rejects, and no hook waits for the sound itself to end.
async function chime($: EngineInterface, sound: Sound): Promise<void> {
  try {
    const settings = await loadSound($)
    if (!settings.isOn || !settings.sounds[sound].isOn) return

    if (sound === 'input') {
      // A question box raises its tool call and a permission request.
      const now = await $.clock.now()
      if (lastInputAt !== undefined && now - lastInputAt < QUIET_MS) return
      lastInputAt = now
    }

    void playFile($, settings, sound)
  } catch (error) {
    $.ui.log(`could not play ${sound}: ${String(error)}`)
  }
}

export const register: Register = on => {
  lastInputAt = undefined

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({
      name: 'deck',
      description: 'Sound notifications: switch, change or test them',
      argumentHint: '[on|off|set|reset|volume|test]',
      immediate: true,
    })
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

  on('command.run', { command: 'deck' }, async ($, e) => {
    const settings = await loadSound($)
    const outcome = runCommand(e.args, settings)

    if (outcome.test !== undefined) {
      const why = await playFile($, settings, outcome.test)

      return { text: why === undefined ? outcome.text : `Could not play: ${why}` }
    }
    if (outcome.check !== undefined && !(await $.fs.exists(outcome.check))) {
      return { text: `No file at ${outcome.check}` }
    }
    if (outcome.settings !== undefined) await save($, 'sound', outcome.settings)

    return { text: outcome.text }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    await read($, revision)
    // Read so that each minute beat redraws the countdown.
    await read($, tick)

    return drawBand(
      e.surface,
      $.ui.resolve(e),
      {
        usage: await read($, figures),
        settings: await loadUsage($),
        now: await $.clock.now(),
        columns: e.props.bodyColumns,
        isSoundOn: (await loadSound($)).isOn,
        below: await next(e),
      },
      {
        toggleSound: () => changeSound($, s => ({ ...s, isOn: !s.isOn })),
        toggleDrawer: () => toggleDrawer($),
      },
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    await read($, revision)

    return drawDrawer($.ui.resolve(e), await loadUsage($), await loadSound($), {
      show: key => changeUsage($, s => ({ ...s, show: { ...s.show, [key]: !s.show[key] } })),
      mark: (id, which, direction) =>
        changeUsage($, s => ({
          ...s,
          marks: { ...s.marks, [id]: stepped(s.marks[id], which, direction * STEP) },
        })),
      toggleAll: () => changeSound($, s => ({ ...s, isOn: !s.isOn })),
      toggle: sound =>
        changeSound($, s => ({
          ...s,
          sounds: { ...s.sounds, [sound]: { ...s.sounds[sound], isOn: !s.sounds[sound].isOn } },
        })),
      test: sound => testSound($, sound),
      choose: sound => chooseFile($, sound),
      resetSound: sound => changeSound($, s => withFile(s, sound, undefined)),
      volume: step => changeSound($, s => ({ ...s, volume: Math.min(100, Math.max(0, s.volume + step)) })),
      resetAll: async () => {
        await save($, 'usage', USAGE_DEFAULTS)
        await save($, 'sound', readSettings(undefined))
      },
    })
  })

  on('classic.Stop', async ($, e, next) => {
    const sound = soundForStop(e.last_assistant_message, e.background_tasks)
    if (sound !== undefined) await chime($, sound)

    return next(e)
  })

  on('agent.report', async ($, e, next) => {
    if (e.status !== 'stopped') {
      await chime($, e.status === 'failed' ? 'failed' : 'subagent')
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const isFailure = e.reason === 'error' || e.reason === 'refusal'
    if (e.agentId === undefined && isFailure) await chime($, 'failed')

    return next(e)
  })

  on('classic.PermissionRequest', async ($, e, next) => {
    await chime($, 'input')

    return next(e)
  })

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    await chime($, 'input')

    return next(e)
  })

  on('tool.call', { tool: 'ExitPlanMode' }, async ($, e, next) => {
    await chime($, 'input')

    return next(e)
  })
}
