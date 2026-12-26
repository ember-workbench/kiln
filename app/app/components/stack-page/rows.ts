// The rows and the tiles of the stack page (board Main), as its cards take them.
import type { htmlSafe } from '@ember/template'

/** How far the pull request of a work item is: the colour of its chips. */
export type Progress = 'ready' | 'review' | 'draft' | 'none'

export interface Tile {
  name: string
  value: string
  /** The small words after the value, for example "most likely 1.5". */
  accent: string
  /** The colour of the accent: ok (green) for the mean health, as on board Main. */
  tone?: 'ok'
  note: string
  /** The words of the link to the Plan page, or an empty text. */
  link: string
  alert: boolean
}

export interface ItemRow {
  id: string
  title: string
  pr: string
  state: Progress
  word: string
}

export interface ReqChip {
  id: string
  state: Progress
  note: string
}

export interface DecisionRow {
  id: string
  text: string
  prs: string
}

/** The parts of the progress bar of the PRD card, with the words for a screen reader. */
export interface PlanProgress {
  parts: { state: string; count: number; legend: string; style: ReturnType<typeof htmlSafe> }[]
  label: string
}
