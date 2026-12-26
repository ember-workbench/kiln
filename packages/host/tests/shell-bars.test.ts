// The side bars of the three panes (TP-13, owner decision 19): the sidebar of 314 px and the
// inspector, each one shown, resized or stowed, in one statechart with a region for each bar.
import { describe, expect, it } from 'vitest'
import { BarState, INSPECTOR, SIDEBAR, ShellBars, STEP } from '@kiln/host'

describe('ShellBars: the side bars of the three panes (TP-13)', () => {
  it('starts with each bar shown: the sidebar at 314 px, the inspector at the width of its page', () => {
    const bars = new ShellBars()
    expect(bars.state).toEqual({ sidebar: BarState.Shown, inspector: BarState.Shown })
    expect(SIDEBAR).toEqual({ min: 240, start: 314, max: 480 })
    expect(bars.sidebarWidth).toBe(314)
    expect(bars.inspectorWidth).toBe(null)
  })

  it('stows and shows each bar on its own, and keeps its width', () => {
    const bars = new ShellBars()
    bars.stepSidebar(STEP)
    bars.toggleSidebar()
    expect(bars.state).toEqual({ sidebar: BarState.Stowed, inspector: BarState.Shown })
    bars.toggleInspector()
    expect(bars.state).toEqual({ sidebar: BarState.Stowed, inspector: BarState.Stowed })
    bars.toggleSidebar()
    expect(bars.state).toEqual({ sidebar: BarState.Shown, inspector: BarState.Stowed })
    expect(bars.sidebarWidth).toBe(314 + STEP)
  })

  it('resizes the sidebar with a drag, in its limits', () => {
    const bars = new ShellBars()
    bars.grabSidebar()
    expect(bars.state.sidebar).toBe(BarState.Resizing)
    bars.dragSidebar(400)
    expect(bars.sidebarWidth).toBe(400)
    bars.dragSidebar(900)
    expect(bars.sidebarWidth).toBe(SIDEBAR.max)
    bars.dropSidebar()
    expect(bars.state.sidebar).toBe(BarState.Shown)
    expect(bars.sidebarWidth).toBe(480)
  })

  it('stows the sidebar when the drag ends far under its minimum, and shows it at the width before', () => {
    const bars = new ShellBars()
    bars.grabSidebar()
    bars.dragSidebar(260)
    bars.dragSidebar(120)
    expect(bars.sidebarWidth).toBe(SIDEBAR.min)
    bars.dropSidebar()
    expect(bars.state.sidebar).toBe(BarState.Stowed)
    bars.toggleSidebar()
    expect(bars.state.sidebar).toBe(BarState.Shown)
    expect(bars.sidebarWidth).toBe(314)
  })

  it('moves the sidebar with the keys of a window splitter: the arrows, Home, End and Enter', () => {
    const bars = new ShellBars()
    bars.stepSidebar(-STEP)
    expect(bars.sidebarWidth).toBe(314 - STEP)
    bars.stepSidebar(-1000)
    expect(bars.sidebarWidth).toBe(SIDEBAR.min)
    bars.stepSidebar(1000)
    expect(bars.sidebarWidth).toBe(SIDEBAR.max)
    bars.restoreSidebar()
    expect(bars.sidebarWidth).toBe(314)
    bars.toggleSidebar()
    expect(bars.state.sidebar).toBe(BarState.Stowed)
  })

  it('resizes the inspector from the width of its page, and the drag goes the other way', () => {
    const bars = new ShellBars()
    bars.grabInspector(340)
    bars.dragInspector(420)
    bars.dropInspector()
    expect(bars.inspectorWidth).toBe(420)
    bars.stepInspector(1000)
    expect(bars.inspectorWidth).toBe(INSPECTOR.max)
    bars.restoreInspector()
    expect(bars.inspectorWidth).toBe(null)
  })

  it('stows the inspector when the drag ends far under its minimum', () => {
    const bars = new ShellBars()
    bars.grabInspector(320)
    bars.dragInspector(100)
    bars.dropInspector()
    expect(bars.state.inspector).toBe(BarState.Stowed)
    expect(bars.inspectorWidth).toBe(null)
  })

  it('keeps an inspector that the page cannot stow: the drag stops at its minimum', () => {
    const bars = new ShellBars()
    bars.grabInspector(320, false)
    bars.dragInspector(100)
    bars.dropInspector()
    expect(bars.state.inspector).toBe(BarState.Shown)
    expect(bars.inspectorWidth).toBe(INSPECTOR.min)
  })

  it('takes no drag of a stowed bar', () => {
    const bars = new ShellBars()
    bars.toggleSidebar()
    expect(bars.can.grabSidebar).toBe(false)
    expect(bars.can.stepSidebar).toBe(false)
  })
})
