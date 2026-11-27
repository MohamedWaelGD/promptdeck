export type Limit = { percent: number; resetsAt: string | null }

export type Figures = {
  fiveHour: Limit | null
  week: Limit | null
  context: number | null
}

export type ItemId = 'fiveHour' | 'week' | 'context'

export type Marks = { yellow: number; red: number }

// Saved in `$.store` under `usage`, so it holds across sessions.
export type BandSettings = {
  marks: Record<ItemId, Marks>
  show: Record<ItemId | 'rings' | 'timeLeft' | 'resetDate', boolean>
}

declare module 'claude-code' {
  interface PluginState {
    promptdeck: {
      figures: Figures | null
      /** The time of the last minute beat, so the countdown redraws. */
      tick: number
      /** Counts saved changes, so the row and drawer redraw after one. */
      revision: number
    }
  }
}
