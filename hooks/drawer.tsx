// The settings drawer. What a press does is the caller's to say.

import type { Elements, RenderSurface } from 'claude-code'

import type { BandSettings, ItemId, Marks } from '../types'
import { SOUNDS } from './sound'
import type { Settings, Sound } from './sound'
import { EXTRAS, IDS, NAMES, RED, YELLOW } from './usage'

type Table = Pick<Elements[RenderSurface], 'Box' | 'Text' | 'Button'>

export type DrawerActions = {
  show: (key: keyof BandSettings['show']) => unknown
  mark: (id: ItemId, which: keyof Marks, direction: -1 | 1) => unknown
  toggleAll: () => unknown
  toggle: (sound: Sound) => unknown
  test: (sound: Sound) => unknown
  choose: (sound: Sound) => unknown
  resetSound: (sound: Sound) => unknown
  volume: (step: number) => unknown
  resetAll: () => unknown
}

export function drawDrawer(
  { Box, Text, Button }: Table,
  usage: BandSettings,
  sound: Settings,
  actions: DrawerActions,
) {
  const word = (isOn: boolean) => (isOn ? 'On' : 'Off')

  const flag = (key: keyof BandSettings['show'], label: string) => (
    <Button
      key={`show-${key}`}
      label={`${usage.show[key] ? '☑' : '☐'} ${label}`}
      onPress={() => actions.show(key)}
    />
  )

  const stepper = (id: ItemId, which: keyof Marks) => (
    <Box flexDirection="row" gap={1} alignItems="center" paddingLeft={2}>
      <Box width={7}>
        <Text color={which === 'yellow' ? YELLOW : RED}>{which === 'yellow' ? 'Yellow' : 'Red'}</Text>
      </Box>
      <Button key={`${id}-${which}-down`} label="−" onPress={() => actions.mark(id, which, -1)} />
      <Box width={4}>
        <Text>{`${usage.marks[id][which]}%`}</Text>
      </Box>
      <Button key={`${id}-${which}-up`} label="+" onPress={() => actions.mark(id, which, 1)} />
    </Box>
  )

  // The gaps keep rows apart: a desktop button is taller than a row of text.
  return (
    <Box flexDirection="column" paddingX={1} gap={1}>
      <Text bold>Usage</Text>
      {IDS.map(id => (
        <Box flexDirection="column" gap={1}>
          <Box>{flag(id, NAMES[id])}</Box>
          {stepper(id, 'yellow')}
          {stepper(id, 'red')}
        </Box>
      ))}
      <Box flexDirection="column" gap={1}>
        <Text dimColor>Show</Text>
        <Box>{flag('rings', EXTRAS.rings)}</Box>
        <Box>{flag('timeLeft', EXTRAS.timeLeft)}</Box>
        <Box>{flag('resetDate', EXTRAS.resetDate)}</Box>
      </Box>

      <Box marginTop={1}>
        <Text bold>Notifications</Text>
      </Box>
      <Box>
        <Box width={12}>
          <Text>All sounds</Text>
        </Box>
        <Button key="toggle-all" label={word(sound.isOn)} onPress={actions.toggleAll} />
      </Box>
      {SOUNDS.map(name => (
        <Box flexDirection="column">
          <Box>
            <Box width={12}>
              <Text dimColor={!sound.isOn}>{name}</Text>
            </Box>
            <Button key={`toggle-${name}`} label={word(sound.sounds[name].isOn)} onPress={() => actions.toggle(name)} />
            <Text> </Text>
            <Button key={`test-${name}`} label="▶" onPress={() => actions.test(name)} />
            <Text> </Text>
            <Button key={`choose-${name}`} label="Choose…" onPress={() => actions.choose(name)} />
          </Box>
          {/* Its own line: a drawer is too narrow to hold it beside the rest. */}
          {sound.sounds[name].file !== undefined && (
            <Box gap={1} marginTop={1}>
              <Button key={`reset-${name}`} label="Reset" onPress={() => actions.resetSound(name)} />
              <Text dimColor wrap="truncate-middle">
                {sound.sounds[name].file?.split(/[\\/]/).pop()}
              </Text>
            </Box>
          )}
        </Box>
      ))}
      <Box>
        <Box width={12}>
          <Text>Volume</Text>
        </Box>
        <Button key="volume-down" label="−" onPress={() => actions.volume(-10)} />
        <Text> {sound.volume} </Text>
        <Button key="volume-up" label="+" onPress={() => actions.volume(10)} />
      </Box>

      <Box marginTop={1}>
        <Button key="reset-all" label="Reset all" onPress={actions.resetAll} />
      </Box>
    </Box>
  )
}
