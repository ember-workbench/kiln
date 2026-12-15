// The scale of the story stick page (board Stick): the axis ends at a full step, and the chart
// fills the width of its frame. A narrow frame keeps the least scale, and the track scrolls.

interface Bar {
  end: number
  range?: { from: number; to: number } | null
}

interface Band {
  to: number
  marks?: ReadonlyArray<{ at: number }>
}

/** The last value of the axis: the next step at or over each end, range end, band end and mark. */
export function axisEndOf(bars: ReadonlyArray<Bar>, band: Band | null, step: number): number {
  const ends = [
    ...bars.flatMap(bar => [bar.end, bar.range?.to ?? 0]),
    band?.to ?? 0,
    ...(band?.marks ?? []).map(mark => mark.at),
  ]
  return Math.max(step, Math.ceil(Math.max(...ends) / step) * step)
}

/** The px of one point: the track (the frame less the column of titles) over the axis. */
export function fitScale({
  frame,
  header,
  axisEnd,
  least,
}: {
  frame: number
  header: number
  axisEnd: number
  least: number
}): number {
  if (frame <= 0 || axisEnd <= 0) return least
  return Math.max(least, Math.floor(((frame - header) / axisEnd) * 100) / 100)
}
