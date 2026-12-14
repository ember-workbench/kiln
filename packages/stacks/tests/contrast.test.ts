import { describe, expect, it } from 'vitest'
import { contrastRatio, LIVERY_PRESETS, liveryChecks, oklabMix, parseHex } from '@kiln/stacks'

const ratios = (accent: string, paper: string) =>
  liveryChecks(accent, paper).map(check => check.ratio.toFixed(2))
const passes = (accent: string, paper: string) =>
  liveryChecks(accent, paper).map(check => check.pass)

describe('oklabMix: CSS color-mix(in oklab, …) as bytes', () => {
  it('gives the tints of the boards', () => {
    expect(oklabMix('#b45309', 72, '#000000')).toEqual([115, 50, 3])
    expect(oklabMix('#b45309', 13, '#ffffff')).toEqual([247, 233, 225])
    expect(oklabMix('#2f5bd3', 45, '#ffffff')).toEqual([157, 183, 240])
  })

  it('gives each colour at 100% and 0%', () => {
    expect(oklabMix('#0f766e', 100, '#ffffff')).toEqual([15, 118, 110])
    expect(oklabMix('#0f766e', 0, '#ffffff')).toEqual([255, 255, 255])
  })

  it('reads #rrggbb', () => {
    expect(parseHex('#2F5BD3')).toEqual([47, 91, 211])
  })
})

describe('contrastRatio: WCAG 2.2', () => {
  it('gives 21:1 for black on white and 1:1 for a colour on itself', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 5)
    expect(contrastRatio([47, 91, 211], [47, 91, 211])).toBe(1)
  })

  it('gives the same ratio in each order', () => {
    expect(contrastRatio([255, 255, 255], [180, 83, 9])).toBe(
      contrastRatio([180, 83, 9], [255, 255, 255]),
    )
  })
})

describe('liveryChecks: the 5 WCAG 2.2 AA checks of a livery (FR-8)', () => {
  it('names the 5 places, each needs 4.5:1', () => {
    expect(liveryChecks('#b45309', '#f5f4f1').map(c => [c.where, c.needs])).toEqual([
      ['Links, tabs and the focus ring on the page', 4.5],
      ['Text on an accent button', 4.5],
      ['The selected row in the sidebar', 4.5],
      ['Grey text on the paper', 4.5],
      ['A label on an In review bar', 4.5],
    ])
  })

  it('passes each preset, with the ratios of the board', () => {
    expect(ratios('#b45309', '#f5f4f1')).toEqual(['5.02', '5.02', '8.09', '6.36', '9.21'])
    expect(ratios('#2f5bd3', '#f2f4f8')).toEqual(['5.90', '5.90', '8.88', '6.35', '8.72'])
    expect(ratios('#0f766e', '#eff5f3')).toEqual(['5.47', '5.47', '8.47', '6.34', '8.89'])
    for (const preset of LIVERY_PRESETS)
      expect(passes(preset.accent, preset.paper)).toEqual([true, true, true, true, true])
  })

  it('fails Yellow: the accent on white, white on the accent and the selected row', () => {
    expect(ratios('#eab308', '#f5f4f1')).toEqual(['1.92', '1.92', '4.15', '6.36', '13.27'])
    expect(passes('#eab308', '#f5f4f1')).toEqual([false, false, false, true, true])
  })

  it('gives the colours of each sample', () => {
    const [, button, row] = liveryChecks('#2f5bd3', '#f2f4f8')
    expect(button).toMatchObject({ fg: [255, 255, 255], bg: [47, 91, 211] })
    expect(row).toMatchObject({ fg: [26, 56, 135], bg: [226, 234, 251] })
  })
})
