// What to play and what /deck does. Nothing here touches the engine.

export const SOUNDS = ['done', 'subagent', 'failed', 'input'] as const

export type Sound = (typeof SOUNDS)[number]

export type Settings = {
  isOn: boolean
  volume: number
  sounds: Record<Sound, { isOn: boolean; file?: string }>
}

const DEFAULTS: Record<Sound, string> = {
  done: 'C:\\Windows\\Media\\tada.wav',
  subagent: 'C:\\Windows\\Media\\chimes.wav',
  failed: 'C:\\Windows\\Media\\Windows Critical Stop.wav',
  input: 'C:\\Windows\\Media\\Windows Notify System Generic.wav',
}

const HELP = [
  '/deck on|off [sound]',
  '/deck set <sound> <path to .wav or .mp3>',
  '/deck reset <sound>',
  '/deck volume <0-100>',
  '/deck test <sound>',
  `Sounds: ${SOUNDS.join(', ')}`,
].join('\n')

const isSound = (word: string): word is Sound =>
  (SOUNDS as readonly string[]).includes(word)

const isVolume = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {}

/** The stored value, whatever its shape, with every gap filled. */
export function readSettings(stored: unknown): Settings {
  const saved = record(stored)
  const one = (sound: Sound) => {
    const { isOn, file } = record(record(saved.sounds)[sound])

    return {
      isOn: isOn !== false,
      ...(typeof file === 'string' ? { file } : {}),
    }
  }

  return {
    isOn: saved.isOn !== false,
    volume: isVolume(saved.volume) ? saved.volume : 100,
    sounds: {
      done: one('done'),
      subagent: one('subagent'),
      failed: one('failed'),
      input: one('input'),
    },
  }
}

export const fileFor = (settings: Settings, sound: Sound): string =>
  settings.sounds[sound].file ?? DEFAULTS[sound]

export const isAudio = (file: string): boolean => /\.(wav|mp3)$/i.test(file)

/** The settings with one sound's own file set, or dropped for the default. */
export function withFile(
  settings: Settings,
  sound: Sound,
  file: string | undefined,
): Settings {
  const { isOn } = settings.sounds[sound]

  return {
    ...settings,
    sounds: {
      ...settings.sounds,
      [sound]: file === undefined ? { isOn } : { isOn, file },
    },
  }
}

/** A grill round marks its questions with ❓; otherwise a closing question. */
export function isAsking(message: string | undefined): boolean {
  const text = (message ?? '').trim()
  if (/^\s*❓/m.test(text)) return true
  const last = text.split('\n').pop() ?? ''

  return /[?؟]$/.test(last.replace(/[\s*_)"'`]+$/, ''))
}

const BLOCKING = ['subagent', 'workflow', 'teammate']

export function soundForStop(
  message: string | undefined,
  tasks: readonly { type: string }[] | undefined,
): Sound | undefined {
  if (isAsking(message)) return 'input'

  return tasks?.some(task => BLOCKING.includes(task.type)) ? undefined : 'done'
}

function show(settings: Settings): string {
  const word = (isOn: boolean) => (isOn ? 'on ' : 'off')

  return [
    `sounds are ${settings.isOn ? 'on' : 'off'}, volume ${settings.volume}`,
    ...SOUNDS.map(
      sound =>
        `  ${word(settings.sounds[sound].isOn)} ${sound.padEnd(8)} ${fileFor(settings, sound)}`,
    ),
    '',
    HELP,
  ].join('\n')
}

export type CommandOutcome = {
  text: string
  settings?: Settings
  test?: Sound
  /** A file to confirm exists before `settings` is saved. */
  check?: string
}

export function runCommand(args: string, settings: Settings): CommandOutcome {
  const [verb = '', word = '', ...others] = args.trim().split(/\s+/)
  const refused = { text: HELP }
  const withSound = (sound: Sound, change: Settings['sounds'][Sound]) => ({
    ...settings,
    sounds: { ...settings.sounds, [sound]: change },
  })

  if (verb === '') return { text: show(settings) }

  if (verb === 'on' || verb === 'off') {
    const isOn = verb === 'on'
    if (word === '') {
      return { text: `Sounds are ${verb}.`, settings: { ...settings, isOn } }
    }
    if (!isSound(word)) return refused

    return {
      text: `${word} is ${verb}.`,
      settings: withSound(word, { ...settings.sounds[word], isOn }),
    }
  }

  if (verb === 'volume') {
    const volume = /^\d+$/.test(word) ? Number(word) : undefined
    if (!isVolume(volume) || others.length > 0) return refused

    return { text: `Volume is ${volume}.`, settings: { ...settings, volume } }
  }

  if (!isSound(word)) return refused

  if (verb === 'test') return { text: `Played ${word}.`, test: word }

  if (verb === 'reset') {
    return {
      text: `${word} uses its default sound.`,
      settings: withSound(word, { isOn: settings.sounds[word].isOn }),
    }
  }

  if (verb === 'set') {
    // Everything after the sound's name, so spaces inside the path survive.
    const file = args
      .trim()
      .replace(/^\S+\s+\S+\s*/, '')
      .replace(/^["']|["']$/g, '')
    if (!isAudio(file)) return refused

    return {
      text: `${word} now plays ${file}`,
      settings: withSound(word, { ...settings.sounds[word], file }),
      check: file,
    }
  }

  return refused
}
