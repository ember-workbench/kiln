import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import type { SafeString } from '@ember/template'
import { Input, ToggleGroup } from '@ember-joinery/ember'
import { LatticeGrid } from '@ember-lattice/ember'
import type { ContrastCheck } from '@kiln/stacks'

export interface Swatch {
  color: string
  label: string
  style: SafeString
}

export interface CheckRow extends ContrastCheck {
  ratioText: string
  sample: SafeString
}

const checkId = (check: CheckRow) => check.where
const sampleText = () => 'Aa'
const ratioOf = (check: CheckRow) => check.ratioText
const needsOf = (check: CheckRow) => `${check.needs}:1`
const resultOf = (check: CheckRow) => (check.pass ? '✓ Pass' : '✕ Fail')

/** The presets of the livery. */
export const PresetPicker: TOC<{
  Args: {
    presets: { name: string; dot: SafeString }[]
    preset: string
    onPick: (name: string) => void
  }
}> = <template>
  <section class='kiln-white-label-group' aria-labelledby='wl-h-preset'>
    <h2 id='wl-h-preset' class='kiln-white-label-eyebrow'>Start from</h2>
    <ToggleGroup
      @type='single'
      @value={{@preset}}
      @onValueChange={{@onPick}}
      aria-label='Start from'
      class='kiln-white-label-presets'
      as |g|
    >
      {{#each @presets as |preset|}}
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
</template>

/** The name and the logo of the team. */
export const NameAndLogo: TOC<{
  Args: {
    name: string
    mark: string
    logoSrc: string | null
    onName: (event: Event) => void
    onLogo: (event: Event) => Promise<void>
  }
}> = <template>
  <section class='kiln-white-label-fields' aria-labelledby='wl-h-name'>
    <h2 id='wl-h-name' class='kiln-sr-only'>Name and logo</h2>
    <div class='kiln-white-label-field'>
      <label for='wl-name'>Name</label>
      <Input
        id='wl-name'
        value={{@name}}
        maxlength='40'
        aria-describedby='wl-name-help'
        {{on 'input' @onName}}
      />
      <span id='wl-name-help' class='kiln-white-label-help'>Shows in the sidebar, the window title
        and the sign-in page.</span>
    </div>
    <div class='kiln-white-label-field'>
      <span class='kiln-white-label-label'>Logo</span>
      <div class='kiln-white-label-logo-row'>
        {{#if @logoSrc}}
          <img
            class='kiln-white-label-mark'
            alt=''
            src={{@logoSrc}}
            data-test-kiln-white-label-logo
          />
        {{else}}
          <span
            class='kiln-white-label-mark'
            aria-hidden='true'
            data-test-kiln-white-label-mark
          >{{@mark}}</span>
        {{/if}}
        {{! A label opens the file picker: Joinery FileDrop is a drop zone, and the board
                has a button. }}
        <label for='wl-logo' class='kiln-white-label-upload'>Upload an SVG or PNG</label>
        <input
          id='wl-logo'
          type='file'
          accept='.svg,.png,image/svg+xml,image/png'
          class='kiln-sr-only'
          {{on 'change' @onLogo}}
        />
      </div>
      <span class='kiln-white-label-help'>With no logo, the first letter of the name shows. The app
        removes scripts and outside links from an SVG.</span>
    </div>
  </section>
</template>

/** The accent: a swatch or a hex colour. */
export const AccentPicker: TOC<{
  Args: {
    swatches: Swatch[]
    accent: string
    text: string
    invalid: boolean
    help: string
    onPick: (color: string) => void
    onText: (event: Event) => void
  }
}> = <template>
  <section class='kiln-white-label-group' aria-labelledby='wl-h-accent'>
    <h2 id='wl-h-accent' class='kiln-white-label-h2'>Accent</h2>
    <div class='kiln-white-label-swatches'>
      <ToggleGroup
        @type='single'
        @value={{@accent}}
        @onValueChange={{@onPick}}
        aria-label='Accent'
        class='kiln-white-label-swatch-group'
        as |g|
      >
        {{#each @swatches as |swatch|}}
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
        value={{@text}}
        spellcheck='false'
        aria-invalid={{if @invalid 'true' 'false'}}
        aria-describedby='wl-accent-help'
        {{on 'input' @onText}}
      />
    </div>
    <span
      id='wl-accent-help'
      class='kiln-white-label-help'
      data-invalid={{@invalid}}
      data-test-kiln-white-label-accent-help
    >{{@help}}</span>
  </section>
</template>

/** The paper: the ground of the sidebar and the inspector. */
export const PaperPicker: TOC<{
  Args: { swatches: Swatch[]; paper: string; onPick: (color: string) => void }
}> = <template>
  <section class='kiln-white-label-group' aria-labelledby='wl-h-paper'>
    <h2 id='wl-h-paper' class='kiln-white-label-h2'>Paper
      <span class='kiln-white-label-aside'>· the ground of the sidebar and the inspector</span></h2>
    <ToggleGroup
      @type='single'
      @value={{@paper}}
      @onValueChange={{@onPick}}
      aria-label='Paper'
      class='kiln-white-label-swatch-group'
      as |g|
    >
      {{#each @swatches as |swatch|}}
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
</template>

/** The contrast checks of the livery (WCAG 2.2 AA). */
export const ContrastChecks: TOC<{
  Args: { checks: CheckRow[]; blocked: boolean; verdict: string }
}> = <template>
  <section class='kiln-white-label-group' aria-labelledby='wl-h-checks'>
    <h2 id='wl-h-checks' class='kiln-white-label-h2'>Contrast checks
      <span class='kiln-white-label-aside'>· WCAG 2.2 AA</span></h2>
    <div class='kiln-white-label-table'>
      <LatticeGrid
        @data={{@checks}}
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
          <:cell as |c|><span class='kiln-white-label-result' data-pass={{c.data.pass}}>{{resultOf
                c.data
              }}</span></:cell>
        </g.Column>
      </LatticeGrid>
    </div>
    <p
      role='status'
      class='kiln-white-label-verdict'
      data-pass={{if @blocked 'false' 'true'}}
      data-test-kiln-white-label-verdict
    >{{@verdict}}</p>
  </section>
</template>

export const LiveryConfig: TOC<{ Args: { config: string } }> = <template>
  <section class='kiln-white-label-group' aria-labelledby='wl-h-config'>
    <h2 id='wl-h-config' class='kiln-white-label-h2'>As config
      <span class='kiln-white-label-aside'>· proposed</span></h2>
    <pre class='kiln-white-label-config' data-test-kiln-white-label-config>{{@config}}</pre>
    <p class='kiln-white-label-note'>It is the same livery block that Skillsaw reads, so the plans
      and the review app of a team look the same. The app uses the livery of the team on the server
      first, then the livery in the repo, then the Kiln look. Skillsaw has no paper key yet.</p>
  </section>
</template>
