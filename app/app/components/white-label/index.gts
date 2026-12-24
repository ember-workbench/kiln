import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { isDestroying } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { htmlSafe } from '@ember/template'
import { Breadcrumb, Button, Checkbox, Input, toast, ToggleGroup } from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import {
  KILN_LIVERY,
  LIVERY_PRESETS,
  liveryChecks,
  logoSrc,
  readLivery,
  type ContrastCheck,
  type Livery,
  type Rgb,
} from '@kiln/stacks'
import ShellInspector from 'kiln/components/shell/inspector'
import ShellToolbar from 'kiln/components/shell/toolbar'
import WhiteLabelPreview from 'kiln/components/white-label/preview'
import type LiveryService from 'kiln/services/livery'

/** The accent swatches of board Branding: the colour and its name. */
const ACCENTS = [
  ['#b45309', 'Amber'],
  ['#2f5bd3', 'Blue'],
  ['#0f766e', 'Teal'],
  ['#7c3aed', 'Violet'],
  ['#be123c', 'Rose'],
  ['#eab308', 'Yellow'],
] as const

/** The paper swatches of board Branding. */
const PAPERS = [
  ['#f5f4f1', 'Warm stone'],
  ['#f2f4f8', 'Cool grey'],
  ['#eff5f3', 'Mint'],
  ['#ffffff', 'White'],
] as const

const HEX = /^#[0-9a-f]{6}$/i
const rgb = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`

interface Swatch {
  color: string
  label: string
  style: ReturnType<typeof htmlSafe>
}

const swatches = (list: readonly (readonly [string, string])[]): Swatch[] =>
  list.map(([color, name]) => ({
    color,
    label: `${name} ${color}`,
    style: htmlSafe(`background: ${color}`),
  }))

interface CheckRow extends ContrastCheck {
  ratioText: string
  sample: ReturnType<typeof htmlSafe>
}

const checkId = (check: CheckRow) => check.where
const sampleText = () => 'Aa'
const ratioOf = (check: CheckRow) => check.ratioText
const needsOf = (check: CheckRow) => `${check.needs}:1`
const resultOf = (check: CheckRow) => (check.pass ? '✓ Pass' : '✕ Fail')

/**
 * The White label settings (TP-8 of the three-pane plan, FR-8, board Branding). Each change shows
 * on the whole app at once, through the livery service. Save waits until each of the 5 contrast
 * checks passes. When the person leaves with no save, the app shows the saved livery again.
 */
export default class WhiteLabel extends Component {
  @service declare livery: LiveryService

  @tracked name: string
  @tracked accent: string
  /** The text of the hex field: it can be a value that is not a colour yet. */
  @tracked accentText: string
  @tracked paper: string
  @tracked logo: string | null
  @tracked builtOnKiln: boolean

  accents = swatches(ACCENTS)
  papers = swatches(PAPERS)
  presets = LIVERY_PRESETS.map(preset => ({
    ...preset,
    dot: htmlSafe(`background: ${preset.accent}`),
  }))

  constructor(owner: Owner, args: object) {
    super(owner, args)
    const { name, accent, paper, logo } = this.livery.livery
    this.name = name
    this.accent = accent
    this.accentText = accent
    this.paper = paper
    this.logo = logo
    this.builtOnKiln = this.livery.builtOnKiln
  }

  override willDestroy(): void {
    super.willDestroy()
    this.livery.preview(null)
  }

  /** The livery of the screen now. The Kiln accent keeps its dark amber. */
  get current(): Livery {
    return {
      name: this.name.trim() || KILN_LIVERY.name,
      accent: this.accent,
      accentDark: this.accent === KILN_LIVERY.accent ? KILN_LIVERY.accentDark : null,
      paper: this.paper,
      logo: this.logo,
    }
  }

  #show(): void {
    this.livery.preview({ livery: this.current, builtOnKiln: this.builtOnKiln })
  }

  get mark(): string {
    return (this.name.trim().charAt(0) || 'K').toUpperCase()
  }

  get logoSrc(): string | null {
    return this.logo === null ? null : logoSrc(this.logo)
  }

  /** The preset of the name, the accent and the paper now, or an empty text. */
  get preset(): string {
    return (
      LIVERY_PRESETS.find(
        p => p.name === this.name && p.accent === this.accent && p.paper === this.paper,
      )?.name ?? ''
    )
  }

  /** The form shows the Kiln look now, so "Use the Kiln look" has nothing to do. */
  get isKiln(): boolean {
    return this.preset === KILN_LIVERY.name && this.logo === null
  }

  get checks(): CheckRow[] {
    return liveryChecks(this.accent, this.paper).map(check => ({
      ...check,
      ratioText: `${check.ratio.toFixed(2)}:1`,
      sample: htmlSafe(`color: ${rgb(check.fg)}; background: ${rgb(check.bg)}`),
    }))
  }

  get fails(): number {
    return this.checks.filter(check => !check.pass).length
  }

  get blocked(): boolean {
    return this.fails > 0
  }

  get verdict(): string {
    if (!this.blocked) return 'Each check passes. You can save this livery.'
    const fails = this.fails === 1 ? '1 check fails' : `${this.fails} checks fail`
    return `${fails}. Pick a darker accent or another paper. You cannot save until each check passes.`
  }

  get accentInvalid(): boolean {
    return !HEX.test(this.accentText.trim())
  }

  get accentHelp(): string {
    return this.accentInvalid
      ? 'Write the accent as # and six hex digits, for example #2f5bd3.'
      : 'Pick a colour, or write its hex value.'
  }

  /** The livery block of `.skillsaw/config.json`, as Skillsaw reads it. */
  get config(): string {
    const lines = [
      `    "name": ${JSON.stringify(this.current.name)},`,
      `    "accent": "${this.accent}",`,
      `    "paper": "${this.paper}",`,
      // The path of the logo file in the repo, as Skillsaw reads it (board Branding).
      '    "logo": "assets/logo.svg"',
    ]
    return ['// .skillsaw/config.json', '{', '  "livery": {', ...lines, '  }', '}'].join('\n')
  }

  pickPreset = (name: string): void => {
    const preset = LIVERY_PRESETS.find(p => p.name === name)
    if (!preset) return
    this.name = preset.name
    this.accent = this.accentText = preset.accent
    this.paper = preset.paper
    this.#show()
  }

  pickAccent = (color: string): void => {
    if (!color) return
    this.accent = this.accentText = color
    this.#show()
  }

  pickPaper = (color: string): void => {
    if (!color) return
    this.paper = color
    this.#show()
  }

  setName = (event: Event): void => {
    this.name = (event.target as HTMLInputElement).value.slice(0, 40)
    this.#show()
  }

  setAccent = (event: Event): void => {
    this.accentText = (event.target as HTMLInputElement).value
    const value = this.accentText.trim()
    if (!HEX.test(value)) return
    this.accent = value.toLowerCase()
    this.#show()
  }

  setBuiltOnKiln = (checked: boolean | 'indeterminate'): void => {
    this.builtOnKiln = checked === true
    this.#show()
  }

  /** Reads an SVG or a PNG. The livery value cleans the SVG and refuses each other file. */
  uploadLogo = async (event: Event): Promise<void> => {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    const content =
      file.type === 'image/png'
        ? await new Promise<string>(resolve => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result))
            reader.onerror = () => resolve('')
            reader.readAsDataURL(file)
          })
        : await file.text()
    // The person left while Kiln read the file: the app has its own livery again.
    if (isDestroying(this)) return
    const logo = readLivery({ logo: content }).logo
    if (logo === undefined) {
      toast.error('Kiln cannot use this file. Upload an SVG, or a PNG of 100 KB or less.')
      return
    }
    this.logo = logo
    this.#show()
  }

  useKiln = (): void => {
    this.pickPreset(KILN_LIVERY.name)
    this.logo = null
    this.#show()
  }

  save = (): Promise<void> =>
    this.livery.save({ livery: this.current, builtOnKiln: this.builtOnKiln })

  <template>
    <div class='kiln-page kiln-white-label-page' data-test-kiln-white-label>
      <ShellToolbar>
        <:default><Breadcrumb class='kiln-crumbs' as |b|>
            <b.List>
              <b.Item>Settings</b.Item>
              <b.Separator>/</b.Separator>
              <b.Item><b.Page data-test-kiln-title>White label</b.Page></b.Item>
            </b.List>
          </Breadcrumb></:default>
        <:actions>
          <Button @variant='outline' disabled={{this.isKiln}} {{on 'click' this.useKiln}}>Use the
            Kiln look</Button>
          <Button disabled={{this.blocked}} {{on 'click' this.save}}>Save for the team</Button>
        </:actions>
      </ShellToolbar>

      <div class='kiln-white-label-frame'>
        <section class='kiln-white-label'>
          <div class='kiln-white-label-head'>
            <h1>White label</h1>
            <p>Give the app your team's name, logo and colours. Each tint, line and highlight comes
              from the accent and the paper, so three values change the whole app for each person on
              the team.</p>
          </div>

          <section class='kiln-white-label-group' aria-labelledby='wl-h-preset'>
            <h2 id='wl-h-preset' class='kiln-white-label-eyebrow'>Start from</h2>
            <ToggleGroup
              @type='single'
              @value={{this.preset}}
              @onValueChange={{this.pickPreset}}
              aria-label='Start from'
              class='kiln-white-label-presets'
              as |g|
            >
              {{#each this.presets as |preset|}}
                <g.Item
                  @value={{preset.name}}
                  class='kiln-white-label-preset'
                  data-test-kiln-white-label-preset
                ><span
                    class='kiln-white-label-dot'
                    aria-hidden='true'
                    style={{preset.dot}}
                  ></span>{{preset.name}}</g.Item>
              {{/each}}
            </ToggleGroup>
          </section>

          <section class='kiln-white-label-fields' aria-labelledby='wl-h-name'>
            <h2 id='wl-h-name' class='kiln-sr-only'>Name and logo</h2>
            <div class='kiln-white-label-field'>
              <label for='wl-name'>Name</label>
              <Input
                id='wl-name'
                value={{this.name}}
                maxlength='40'
                aria-describedby='wl-name-help'
                {{on 'input' this.setName}}
              />
              <span id='wl-name-help' class='kiln-white-label-help'>Shows in the sidebar, the window
                title and the sign-in page.</span>
            </div>
            <div class='kiln-white-label-field'>
              <span class='kiln-white-label-label'>Logo</span>
              <div class='kiln-white-label-logo-row'>
                {{#if this.logoSrc}}
                  <img
                    class='kiln-white-label-mark'
                    alt=''
                    src={{this.logoSrc}}
                    data-test-kiln-white-label-logo
                  />
                {{else}}
                  <span
                    class='kiln-white-label-mark'
                    aria-hidden='true'
                    data-test-kiln-white-label-mark
                  >{{this.mark}}</span>
                {{/if}}
                {{! A label opens the file picker: Joinery FileDrop is a drop zone, and the board
                has a button. }}
                <label for='wl-logo' class='kiln-white-label-upload'>Upload an SVG or PNG</label>
                <input
                  id='wl-logo'
                  type='file'
                  accept='.svg,.png,image/svg+xml,image/png'
                  class='kiln-sr-only'
                  {{on 'change' this.uploadLogo}}
                />
              </div>
              <span class='kiln-white-label-help'>With no logo, the first letter of the name shows.
                The app removes scripts and outside links from an SVG.</span>
            </div>
          </section>

          <section class='kiln-white-label-group' aria-labelledby='wl-h-accent'>
            <h2 id='wl-h-accent' class='kiln-white-label-h2'>Accent</h2>
            <div class='kiln-white-label-swatches'>
              <ToggleGroup
                @type='single'
                @value={{this.accent}}
                @onValueChange={{this.pickAccent}}
                aria-label='Accent'
                class='kiln-white-label-swatch-group'
                as |g|
              >
                {{#each this.accents as |swatch|}}
                  <g.Item
                    @value={{swatch.color}}
                    class='kiln-white-label-swatch'
                    aria-label={{swatch.label}}
                    style={{swatch.style}}
                    data-test-kiln-white-label-swatch
                  />
                {{/each}}
              </ToggleGroup>
              <label for='wl-accent' class='kiln-sr-only'>Accent as a hex colour</label>
              <Input
                id='wl-accent'
                class='kiln-white-label-hex'
                value={{this.accentText}}
                spellcheck='false'
                aria-invalid={{if this.accentInvalid 'true' 'false'}}
                aria-describedby='wl-accent-help'
                {{on 'input' this.setAccent}}
              />
            </div>
            <span
              id='wl-accent-help'
              class='kiln-white-label-help'
              data-invalid={{this.accentInvalid}}
              data-test-kiln-white-label-accent-help
            >{{this.accentHelp}}</span>
          </section>

          <section class='kiln-white-label-group' aria-labelledby='wl-h-paper'>
            <h2 id='wl-h-paper' class='kiln-white-label-h2'>Paper
              <span class='kiln-white-label-aside'>· the ground of the sidebar and the inspector</span></h2>
            <ToggleGroup
              @type='single'
              @value={{this.paper}}
              @onValueChange={{this.pickPaper}}
              aria-label='Paper'
              class='kiln-white-label-swatch-group'
              as |g|
            >
              {{#each this.papers as |swatch|}}
                <g.Item
                  @value={{swatch.color}}
                  class='kiln-white-label-swatch'
                  aria-label={{swatch.label}}
                  style={{swatch.style}}
                  data-test-kiln-white-label-swatch
                />
              {{/each}}
            </ToggleGroup>
          </section>

          <section class='kiln-white-label-group' aria-labelledby='wl-h-checks'>
            <h2 id='wl-h-checks' class='kiln-white-label-h2'>Contrast checks
              <span class='kiln-white-label-aside'>· WCAG 2.2 AA</span></h2>
            <div class='kiln-white-label-table'>
              <LatticeGrid
                @data={{this.checks}}
                @getRowId={{checkId}}
                @label='Contrast checks'
                @rowHeight='auto'
                as |g|
              >
                <g.Column @id='where' @label='Where' @size={{240}} @flex={{1}} />
                <g.Column @id='sample' @label='Sample' @size={{90}} @value={{sampleText}}>
                  <:cell as |c|><span
                      class='kiln-white-label-sample'
                      style={{c.data.sample}}
                    >Aa</span></:cell>
                </g.Column>
                <g.Column @id='ratio' @label='Ratio' @size={{90}} @value={{ratioOf}}>
                  <:cell as |c|><span class='kiln-num'>{{c.data.ratioText}}</span></:cell>
                </g.Column>
                <g.Column @id='needs' @label='Needs' @size={{80}} @value={{needsOf}}>
                  <:cell as |c|><span
                      class='kiln-num kiln-white-label-needs'
                    >{{c.data.needs}}:1</span></:cell>
                </g.Column>
                <g.Column @id='result' @label='Result' @size={{100}} @value={{resultOf}}>
                  <:cell as |c|><span
                      class='kiln-white-label-result'
                      data-pass={{c.data.pass}}
                    >{{resultOf c.data}}</span></:cell>
                </g.Column>
              </LatticeGrid>
            </div>
            <p
              role='status'
              class='kiln-white-label-verdict'
              data-pass={{if this.blocked 'false' 'true'}}
              data-test-kiln-white-label-verdict
            >{{this.verdict}}</p>
          </section>

          <section class='kiln-white-label-group' aria-labelledby='wl-h-config'>
            <h2 id='wl-h-config' class='kiln-white-label-h2'>As config
              <span class='kiln-white-label-aside'>· proposed</span></h2>
            <pre
              class='kiln-white-label-config'
              data-test-kiln-white-label-config
            >{{this.config}}</pre>
            <p class='kiln-white-label-note'>It is the same livery block that Skillsaw reads, so the
              plans and the review app of a team look the same. The app uses the livery of the team
              on the server first, then the livery in the repo, then the Kiln look. Skillsaw has no
              paper key yet.</p>
          </section>
        </section>
      </div>
    </div>

    <ShellInspector @label='Preview' @width={{340}} data-test-kiln-white-label-preview>
      <div class='kiln-inspector-head'><h2>Preview</h2></div>
      <div class='kiln-white-label-inspector-body'>
        <WhiteLabelPreview @name={{this.current.name}} @mark={{this.mark}} />
        <label for='wl-built-on' class='kiln-white-label-check'>
          <Checkbox
            id='wl-built-on'
            @checked={{this.builtOnKiln}}
            @onCheckedChange={{this.setBuiltOnKiln}}
          />
          <span>Show “Built on Kiln” at the bottom of the sidebar</span>
        </label>
        <p class='kiln-white-label-note'>The state colours stay the same in each livery: green for
          pass, red for fail, amber for waiting. Only the brand colours change.</p>
      </div>
    </ShellInspector>
  </template>
}
