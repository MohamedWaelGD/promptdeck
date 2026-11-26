export type Limit = { percent: number; resetsAt: string | null }

export type Figures = {
  fiveHour: Limit | null
  week: Limit | null
  context: number | null
}

export type ItemId = 'fiveHour' | 'week' | 'context'

export type Marks = { yellow: number; red: number }

// Saved in `$.store` under `settings`, so it holds across sessions.
export type BandSettings = {
  marks: Record<ItemId, Marks>
  show: Record<ItemId | 'rings' | 'timeLeft' | 'resetDate', boolean>
}

declare module 'claude-code' {
  interface PluginState {
    // `tick` is the time of the last minute beat, so the countdown redraws.
    'usage-band': { figures: Figures | null; tick: number; isOpen: boolean; saved: BandSettings | null }
  }
}
