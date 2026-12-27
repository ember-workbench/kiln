import { ComponentHarness, Harness, label, role, testId } from '@harnessed-ts/core'

/** The computed colours of the three panes (board Main), as `rgb()` texts. */
export interface PaneColors {
  sidebar: string
  main: string
  primary: string
}

/** The computed colours of the parts that take the livery (TP-6). An absent part reads as ''. */
export interface LiveryColors {
  /** The background of the mark in the head of the sidebar. */
  mark: string
  /** The background and the text of the current link of the sidebar nav. */
  navCurrent: string
  navCurrentText: string
  /** The text of the first count of the sidebar nav: a count is quiet, so it has no brand colour. */
  navCount: string
  /** The paper of the sidebar and its line at the end. */
  sidebar: string
  sidebarLine: string
  /** The background of the first primary button. */
  primary: string
  /** The text of the first link of the centre that is not a button. */
  link: string
  /** The background of the selected row of a list or a table. */
  selectedRow: string
}

/** Where a pane of the shell is, in CSS px. An absent pane reads as all zeros. */
export interface PaneBox {
  x: number
  y: number
  width: number
}

/** The boxes of the three panes of the shell (board Main). */
export interface PaneBoxes {
  sidebar: PaneBox
  main: PaneBox
  inspector: PaneBox
}

/** How the desktop window frame reads: where its controls are, and the drag region. */
/** The window splitter of a side bar (TP-13): its name and its values in CSS px. */
export interface BarSeparator {
  label: string
  value: number
  min: number
  max: number
}

/** The side bar of a separator. */
export type Bar = 'sidebar' | 'inspector'

const SEPARATOR_NAMES: Record<Bar, string> = {
  sidebar: 'Resize the sidebar',
  inspector: 'Resize the inspector',
}

export interface WindowFrame {
  /** `start` (macOS), `overlay` (Windows and Linux), or an empty text in the PWA. */
  controls: string
  /** True when the toolbar drags the window. */
  toolbarDrags: boolean
  /** True when the head of the sidebar drags the window. */
  headDrags: boolean
  /** The room at the start of the head of the sidebar, in CSS px. */
  headStart: number
}

/** The text with each run of white space as one space, for example "Review requests 2". */
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * The name of a nav link, with no count or meta: "Review requests" of "Review requests 2", and
 * "Operate" of "Operate 5 flags".
 */
const nameOf = (text: string) => flat(text).replace(/ \d[\d,]*( d| flags?)?$/, '')

/**
 * The shell of Kiln (board Main): the sidebar, the centre pane with its toolbar, and the
 * inspector. There is no top bar.
 */
@Harness({ host: testId('kiln-shell') })
export class ShellHarness extends ComponentHarness {
  /** The name of the brand in the head of the sidebar, for example "Kiln". */
  async brand(): Promise<string> {
    return (await this.elementBy(testId('kiln-brand')).text()).trim()
  }

  /**
   * True when the content is wider than the shell, so the page scrolls to the side. The
   * harnessed Query API has no read of the scroll width, so this reads the page: it works only
   * with an in-page driver.
   */
  async scrollsSideways(): Promise<boolean> {
    const shell = globalThis.document?.querySelector('[data-test-kiln-shell]')
    if (!shell) throw new Error('The page has no Kiln shell')
    return shell.scrollWidth > shell.clientWidth
  }

  /** The height of the centre in CSS px. This reads the page: in-page driver only. */
  async mainHeight(): Promise<number> {
    const main = globalThis.document?.querySelector<HTMLElement>('[data-test-kiln-main]')
    if (!main) throw new Error('The page has no centre')
    return main.offsetHeight
  }

  /** The links of the nav of Kiln in the sidebar, for example `['Stacks', 'Story stick']`. */
  async nav(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-nav-link')).texts()).map(flat)
  }

  /**
   * The link of the nav that marks the current page (`aria-current` `page`), or the page that
   * holds it (`true`, Stacks on a pull request), or an empty text.
   */
  async navCurrent(): Promise<string> {
    const current = await this.elementBy(testId('kiln-nav-link')).filter(async link =>
      ['page', 'true'].includes((await link.attribute('aria-current')) ?? ''),
    )
    return current.length === 1 ? nameOf(await current[0]!.text()) : ''
  }

  /** Opens a page with a link of the nav. */
  async openNav(name: string): Promise<void> {
    const links = await this.elementBy(testId('kiln-nav-link')).filter(
      async link => nameOf(await link.text()) === name,
    )
    if (links.length !== 1) throw new Error(`There are ${links.length} nav links "${name}"`)
    await links[0]!.click()
  }

  /** True when the page has a top bar (a `banner` landmark). The three panes have none. */
  async hasTopBar(): Promise<boolean> {
    return (await this.elementBy(role('banner')).count()) > 0
  }

  /** True when the page has a footer (a `contentinfo` landmark). The three panes have none. */
  async hasFooter(): Promise<boolean> {
    return (await this.elementBy(role('contentinfo')).count()) > 0
  }

  /** True when the sidebar shows. */
  async sidebarShown(): Promise<boolean> {
    const sidebar = this.elementBy(testId('kiln-sidebar'))
    return (await sidebar.count()) === 1 && (await sidebar.isVisible())
  }

  /** Hides the sidebar with the collapse button of its head. */
  async hideSidebar(): Promise<void> {
    await this.elementBy(role('button', { name: 'Hide the sidebar (⌘B)' })).click()
  }

  /** Shows the sidebar again with the button of the toolbar. */
  async showSidebar(): Promise<void> {
    await this.elementBy(role('button', { name: 'Show the sidebar (⌘B)' })).click()
  }

  /** The name of the button that opens the drawer on a phone (FR-24), or an empty text. */
  async menuLabel(): Promise<string> {
    const menu = this.elementBy(testId('kiln-menu'))
    return (await menu.count()) === 1 ? ((await menu.attribute('aria-label')) ?? '') : ''
  }

  /** True when the drawer is open, as its button says it (`aria-expanded`). */
  async menuOpen(): Promise<boolean> {
    return (await this.elementBy(testId('kiln-menu')).attribute('aria-expanded')) === 'true'
  }

  /** Opens the drawer of the sidebar with the button of the toolbar. */
  async openMenu(): Promise<void> {
    await this.elementBy(testId('kiln-menu')).click()
  }

  /** Closes the drawer with the button of its head. */
  async closeMenu(): Promise<void> {
    await this.elementBy(role('button', { name: 'Close the menu' })).click()
  }

  /** Presses Escape in the drawer. */
  async escapeMenu(): Promise<void> {
    await this.elementBy(testId('kiln-sidebar')).press('Escape')
  }

  /**
   * Presses the scrim: the part of the page beside the drawer. The harnessed Query API clicks the
   * middle of an element, so this sends the pointer events in the page: in-page driver only.
   */
  async pressScrim(): Promise<void> {
    const scrim = globalThis.document?.querySelector<HTMLElement>('.jn-sheet-overlay')
    if (!scrim) throw new Error('The page has no scrim')
    const at = { bubbles: true, cancelable: true, clientX: 385, clientY: 400, button: 0 }
    scrim.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerId: 1 }))
    scrim.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerId: 1 }))
    scrim.dispatchEvent(new MouseEvent('click', at))
    await new Promise(resolve => globalThis.requestAnimationFrame(() => resolve(undefined)))
  }

  /** True when the button of the drawer has the focus. In-page driver only. */
  async menuFocused(): Promise<boolean> {
    return globalThis.document?.activeElement?.matches('[data-test-kiln-menu]') ?? false
  }

  /**
   * The top of the first heading of the centre, in CSS px from the top of the shell: 844 or more
   * is under the first window of a phone. In-page driver only.
   */
  async headingTop(): Promise<number> {
    const shell = globalThis.document?.querySelector<HTMLElement>('[data-test-kiln-shell]')
    const heading = shell?.querySelector<HTMLElement>('[data-test-kiln-main] h1')
    if (!shell || !heading) throw new Error('The centre has no heading')
    const scale = shell.getBoundingClientRect().width / shell.offsetWidth || 1
    return Math.round(
      (heading.getBoundingClientRect().top - shell.getBoundingClientRect().top) / scale,
    )
  }

  /**
   * The buttons, tabs and fields of a part of the shell that are under `min` CSS px high or wide,
   * as "name (width x height)". A link in a line of text is not in the list. In-page driver only.
   */
  async smallControls(part: 'toolbar' | 'main' | 'sidebar', min = 44): Promise<string[]> {
    const root = globalThis.document?.querySelector(`[data-test-kiln-${part}]`)
    if (!root) throw new Error(`The page has no ${part}`)
    const query =
      'button, select, input:not([type="hidden"]), summary, [role="tab"], [role="radio"], [role="button"], a.jn-button, .kiln-nav-link, .kiln-side-stack, .kiln-side-pr'
    return [...root.querySelectorAll<HTMLElement>(query)]
      .filter(control => control.checkVisibility() && control.offsetHeight > 2)
      .filter(control => control.offsetHeight < min || control.offsetWidth < min)
      .map(control => {
        const name = control.getAttribute('aria-label') ?? flat(control.textContent ?? '')
        return `${name} (${control.offsetWidth}x${control.offsetHeight})`
      })
  }

  /** Presses a key chord in the centre pane, for example `ControlOrMeta+b`. */
  async press(chord: string): Promise<void> {
    await this.elementBy(testId('kiln-main')).press(chord)
  }

  /** The separator of a side bar (TP-13), or null when the bar has none. */
  async separator(bar: Bar): Promise<BarSeparator | null> {
    const separator = this.elementBy(role('separator', { name: SEPARATOR_NAMES[bar] }))
    if ((await separator.count()) === 0) return null
    const number = async (name: string) => Number(await separator.attribute(name))
    return {
      label: (await separator.attribute('aria-label')) ?? '',
      value: await number('aria-valuenow'),
      min: await number('aria-valuemin'),
      max: await number('aria-valuemax'),
    }
  }

  /** Presses a key on the separator of a side bar: an arrow, Home, End or Enter. */
  async pressSeparator(bar: Bar, key: string): Promise<void> {
    await this.elementBy(role('separator', { name: SEPARATOR_NAMES[bar] })).press(key)
  }

  /**
   * Drags the separator of a side bar by `dx` CSS px with a pointer, then lets go. The harnessed
   * Query API has no drag, so this sends the pointer events in the page: in-page driver only.
   * With `end` = `pointercancel`, the browser takes the pointer, for example for a gesture.
   */
  async dragSeparator(
    bar: Bar,
    dx: number,
    end: 'pointerup' | 'pointercancel' = 'pointerup',
  ): Promise<void> {
    const separator = globalThis.document?.querySelector<HTMLElement>(
      `[role="separator"][aria-label="${SEPARATOR_NAMES[bar]}"]`,
    )
    if (!separator) throw new Error(`The page has no separator of the ${bar}`)
    const box = separator.getBoundingClientRect()
    const scale = box.width / separator.offsetWidth || 1
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    const send = (type: string, at: number) =>
      separator.dispatchEvent(
        new PointerEvent(type, { bubbles: true, clientX: at, clientY: y, pointerId: 1, button: 0 }),
      )
    send('pointerdown', x)
    send('pointermove', x + (dx / 2) * scale)
    send('pointermove', x + dx * scale)
    send(end, x + dx * scale)
    await new Promise(resolve => globalThis.requestAnimationFrame(() => resolve(undefined)))
  }

  /** True while a pointer drags the separator of a side bar. */
  async resizing(bar: Bar): Promise<boolean> {
    const separator = this.elementBy(role('separator', { name: SEPARATOR_NAMES[bar] }))
    return (await separator.attribute('data-resizing')) === 'true'
  }

  /** Double clicks the separator of a side bar: its width of the start. In-page driver only. */
  async restoreSeparator(bar: Bar): Promise<void> {
    const separator = globalThis.document?.querySelector<HTMLElement>(
      `[role="separator"][aria-label="${SEPARATOR_NAMES[bar]}"]`,
    )
    if (!separator) throw new Error(`The page has no separator of the ${bar}`)
    separator.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
    await new Promise(resolve => globalThis.requestAnimationFrame(() => resolve(undefined)))
  }

  /** True when the inspector shows. */
  async inspectorShown(): Promise<boolean> {
    const inspector = this.elementBy(testId('kiln-inspector'))
    return (await inspector.count()) === 1 && (await inspector.isVisible())
  }

  /** The name of the inspector, for example "Inspector", or an empty text with no inspector. */
  async inspectorLabel(): Promise<string> {
    const inspector = this.elementBy(testId('kiln-inspector'))
    return (await inspector.count()) === 1 ? ((await inspector.attribute('aria-label')) ?? '') : ''
  }

  /** The `aria-pressed` of the inspector button of the toolbar, or null when it has none. */
  async inspectorPressed(): Promise<string | null> {
    const toggle = this.elementBy(testId('kiln-inspector-toggle'))
    return (await toggle.count()) === 1 ? toggle.attribute('aria-pressed') : null
  }

  /** Hides or shows the inspector with the button of the toolbar. */
  async toggleInspector(): Promise<void> {
    await this.elementBy(testId('kiln-inspector-toggle')).click()
  }

  /** The text of the toolbar of the centre pane, for example "Stacks". */
  async toolbar(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-toolbar')).text())
  }

  /**
   * Where the sidebar, the centre and the inspector are, in CSS px from the start of the shell.
   * The test page scales its container, so this reads the layout boxes of the page: in-page
   * driver only. An absent pane reads as all zeros.
   */
  async panes(): Promise<PaneBoxes> {
    const shell = globalThis.document?.querySelector<HTMLElement>('[data-test-kiln-shell]')
    if (!shell) throw new Error('The page has no Kiln shell')
    const box = (id: string): PaneBox => {
      const pane = shell.querySelector<HTMLElement>(`[data-test-${id}]`)
      if (!pane) return { x: 0, y: 0, width: 0 }
      const scale = shell.getBoundingClientRect().width / shell.offsetWidth || 1
      const at = pane.getBoundingClientRect()
      const start = shell.getBoundingClientRect()
      return {
        x: Math.round((at.left - start.left) / scale),
        y: Math.round((at.top - start.top) / scale),
        width: pane.offsetWidth,
      }
    }
    return {
      sidebar: box('kiln-sidebar'),
      main: box('kiln-main'),
      inspector: box('kiln-inspector'),
    }
  }

  /**
   * The colours of the sidebar, of the centre pane and of the first primary button (board
   * Main). The harnessed Query API has no read of a computed style, so this reads the page:
   * in-page driver only.
   */
  async colors(): Promise<PaneColors> {
    const shell = globalThis.document?.querySelector('[data-test-kiln-shell]')
    if (!shell) throw new Error('The page has no Kiln shell')
    const fill = (element: Element | null) =>
      element ? globalThis.getComputedStyle(element).backgroundColor : ''
    return {
      sidebar: fill(shell.querySelector('[data-test-kiln-sidebar]')),
      main: fill(shell.querySelector('[data-test-kiln-main]')),
      primary: fill(shell.querySelector('.jn-button-variant-default')),
    }
  }

  /**
   * The colours of the parts that take the livery: the brand colours of each screen (TP-6). The
   * harnessed Query API has no read of a computed style, so this reads the page: in-page driver
   * only.
   */
  async liveryColors(): Promise<LiveryColors> {
    const shell = globalThis.document?.querySelector('[data-test-kiln-shell]')
    if (!shell) throw new Error('The page has no Kiln shell')
    const read = (selector: string, property: string) => {
      const element = shell.querySelector(selector)
      return element ? globalThis.getComputedStyle(element).getPropertyValue(property) : ''
    }
    const current = '.kiln-nav-link[aria-current="page"]'
    return {
      mark: read('.kiln-mark', 'background-color'),
      navCurrent: read(current, 'background-color'),
      navCurrentText: read(current, 'color'),
      navCount: read('.kiln-nav-count', 'color'),
      sidebar: read('[data-test-kiln-sidebar]', 'background-color'),
      sidebarLine: read('[data-test-kiln-sidebar]', 'border-inline-end-color'),
      primary: read('.jn-button-variant-default', 'background-color'),
      link: read('[data-test-kiln-main] a:not(.jn-button)', 'color'),
      selectedRow: read(
        '.lt-list-item[aria-selected="true"], .lt-row:has([data-selected="true"])',
        'background-color',
      ),
    }
  }

  /**
   * The frame of the desktop window (NFR-1). The harnessed Query API has no read of a computed
   * style, so this reads the page: in-page driver only.
   */
  async windowFrame(): Promise<WindowFrame> {
    const shell = globalThis.document?.querySelector('[data-test-kiln-shell]')
    if (!shell) throw new Error('The page has no Kiln shell')
    const style = (selector: string) => {
      const element = shell.querySelector(selector)
      return element ? globalThis.getComputedStyle(element) : null
    }
    const drags = (selector: string) =>
      style(selector)?.getPropertyValue('-webkit-app-region') === 'drag'
    return {
      controls: shell.getAttribute('data-controls') ?? '',
      toolbarDrags: drags('[data-test-kiln-toolbar]'),
      headDrags: drags('.kiln-sidebar-head'),
      headStart: parseFloat(style('.kiln-sidebar-head')?.paddingInlineStart ?? '0'),
    }
  }

  /**
   * The text of each filled button of the shell that shows: a page has one main action. In-page
   * driver only.
   */
  async filledButtons(): Promise<string[]> {
    const found = globalThis.document?.querySelectorAll<HTMLElement>(
      '[data-test-kiln-shell] .jn-button-variant-default',
    )
    return [...(found ?? [])]
      .filter(button => button.checkVisibility())
      .map(button => flat(button.textContent ?? ''))
  }

  /** The title of the page. */
  async title(): Promise<string> {
    return (await this.elementBy(testId('kiln-title')).text()).trim()
  }

  /** The text of the search field of the sidebar, for example "Search ⌘K". */
  async searchLabel(): Promise<string> {
    return flat(await this.elementBy(testId('kiln-search')).text())
  }

  /** Opens the search of the sidebar. `SearchHarness` reads the dialog. */
  async openSearch(): Promise<void> {
    await this.elementBy(testId('kiln-search')).click()
  }
}

/** The search dialog of the sidebar: the pull requests and the plans of the list. */
@Harness({ host: testId('kiln-search-dialog') })
export class SearchHarness extends ComponentHarness {
  /** Types the words of the search. */
  async search(words: string): Promise<void> {
    await this.elementBy(label('Search')).fill(words)
  }

  /** Each result, for example "#144 Add the Playwright driver joegaudet/harnessed". */
  async results(): Promise<string[]> {
    return (await this.elementBy(testId('kiln-search-result')).texts()).map(text =>
      text.replace(/\s+/g, ' ').trim(),
    )
  }

  /** The text when no result matches, or an empty text. */
  async empty(): Promise<string> {
    const empty = this.elementBy(testId('kiln-search-empty'))
    return (await empty.count()) === 0 ? '' : flat(await empty.text())
  }

  /** Opens a result by its text. */
  async open(text: string): Promise<void> {
    const results = await this.elementBy(testId('kiln-search-result')).filter(async result =>
      (await result.text()).includes(text),
    )
    if (results.length !== 1) throw new Error(`There are ${results.length} results "${text}"`)
    await results[0]!.click()
  }
}
