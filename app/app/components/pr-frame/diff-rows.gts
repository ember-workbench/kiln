import type { TOC } from '@ember/component/template-only'
import { Badge } from '@ember-joinery/ember'
import { marksText, type Annotation, type DiffLine, type DiffRow, type SplitSide } from '@kiln/pr'

const SIGNS = { add: '+', del: '-', context: '', hunk: '', note: '' } as const
const signOf = (side: DiffLine | SplitSide) => SIGNS[side.kind]
const STATUS_WORDS: Record<string, string> = {
  added: 'Added',
  removed: 'Removed',
  renamed: 'Renamed',
  copied: 'Copied',
}
const statusWord = (status: string) => STATUS_WORDS[status] ?? null
const levelWord = (annotation: Annotation) => annotation.level.label
const is = (row: DiffRow, kind: DiffRow['kind']) => row.kind === kind
const counts = (row: DiffRow) => (row.kind === 'file' ? marksText(row) : '')
// The fields of one kind of row: the template checks the kind first with `is`.
const fileOf = (row: DiffRow) => row as Extract<DiffRow, { kind: 'file' }>
const lineOf = (row: DiffRow) => (row as Extract<DiffRow, { kind: 'line' }>).line
const pairOf = (row: DiffRow) => row as Extract<DiffRow, { kind: 'pair' }>
const threadOf = (row: DiffRow) => row as Extract<DiffRow, { kind: 'thread' }>
const annotationOf = (row: DiffRow) => (row as Extract<DiffRow, { kind: 'annotation' }>).annotation
const textOf = (row: DiffRow) => (row.kind === 'hunk' || row.kind === 'note' ? row.text : '')
const urlOf = (row: DiffRow) => (row.kind === 'nopatch' || row.kind === 'file' ? row.url : '')

/** The name of a file, with its counts and its marks. */
const FileRow: TOC<{ Args: { file: Extract<DiffRow, { kind: 'file' }> } }> = <template>
  <div class='kiln-diff-file'>
    <code class='kiln-diff-path'>{{@file.path}}</code>
    {{#if (statusWord @file.status)}}
      <Badge @variant='secondary'>{{statusWord @file.status}}</Badge>
    {{/if}}
    <span class='kiln-counts'>
      <span class='kiln-added'>+{{@file.additions}}</span>
      <span class='kiln-removed'>−{{@file.deletions}}</span>
    </span>
    {{#if (counts @file)}}
      <span class='kiln-muted'>{{counts @file}}</span>
    {{/if}}
  </div>
</template>

const LineRow: TOC<{ Args: { line: DiffLine } }> = <template>
  <div class='kiln-diff-line' data-change={{@line.kind}}>
    <span class='kiln-ln'>{{@line.old}}</span>
    <span class='kiln-ln'>{{@line.new}}</span>
    <span class='kiln-sign'>{{signOf @line}}</span>
    <code class='kiln-code'>{{@line.text}}</code>
  </div>
</template>

/** One side of a pair, or an empty side. */
const Side: TOC<{ Args: { side: SplitSide | null } }> = <template>
  {{#if @side}}
    <div class='kiln-diff-side' data-change={{@side.kind}}>
      <span class='kiln-ln'>{{@side.num}}</span>
      <span class='kiln-sign'>{{signOf @side}}</span>
      <code class='kiln-code'>{{@side.text}}</code>
    </div>
  {{else}}
    <div class='kiln-diff-side' data-change='none'></div>
  {{/if}}
</template>

const PairRow: TOC<{ Args: { pair: Extract<DiffRow, { kind: 'pair' }> } }> = <template>
  <div class='kiln-diff-pair'>
    <Side @side={{@pair.left}} />
    <Side @side={{@pair.right}} />
  </div>
</template>

/** A thread on its line, with its comments. */
const ThreadRow: TOC<{ Args: { mark: Extract<DiffRow, { kind: 'thread' }> } }> = <template>
  <div class='kiln-diff-mark' data-resolved={{if @mark.thread.resolved 'true'}}>
    <p class='kiln-diff-mark-head'>
      {{#if @mark.thread.outdated}}
        Outdated thread, first on line
        {{@mark.thread.originalLine}}
      {{else}}
        Thread on line
        {{if @mark.at @mark.at @mark.thread.line}}
      {{/if}}
      {{#if @mark.thread.resolved}}
        <Badge @variant='secondary'>Resolved</Badge>
      {{/if}}
    </p>
    {{#each @mark.thread.comments as |comment|}}
      <div class='kiln-diff-comment'>
        <b>{{comment.author}}</b>
        <p>{{comment.body}}</p>
      </div>
    {{/each}}
  </div>
</template>

const AnnotationRow: TOC<{ Args: { annotation: Annotation } }> = <template>
  <div class='kiln-diff-mark' data-level={{@annotation.level.value}}>
    <p>
      <b>{{levelWord @annotation}}</b>
      {{#if @annotation.title}}{{@annotation.title}}{{/if}}
    </p>
    <p>{{@annotation.message}}</p>
  </div>
</template>

const NoPatchRow: TOC<{ Args: { url: string; opens: (url: string | null) => boolean } }> =
  <template>
    <p class='kiln-diff-nopatch'>
      GitHub sends no diff for this file.
      {{#if (@opens @url)}}
        <a href={{@url}} target='_blank' rel='noopener noreferrer'>Open on GitHub</a>
      {{/if}}
    </p>
  </template>

/** A thread or an annotation. */
const MarkRow: TOC<{ Args: { row: DiffRow } }> = <template>
  {{#if (is @row 'thread')}}
    <ThreadRow @mark={{threadOf @row}} />
  {{else if (is @row 'annotation')}}
    <AnnotationRow @annotation={{annotationOf @row}} />
  {{/if}}
</template>

/** One row of the diff: the signs + and - say what the colours say. */
const DiffRowView: TOC<{ Args: { row: DiffRow; opens: (url: string | null) => boolean } }> =
  <template>
    {{#if (is @row 'file')}}
      <FileRow @file={{fileOf @row}} />
    {{else if (is @row 'nopatch')}}
      <NoPatchRow @url={{urlOf @row}} @opens={{@opens}} />
    {{else if (is @row 'hunk')}}
      <code class='kiln-diff-hunk'>{{textOf @row}}</code>
    {{else if (is @row 'note')}}
      <span class='kiln-diff-note kiln-muted'>{{textOf @row}}</span>
    {{else if (is @row 'line')}}
      <LineRow @line={{lineOf @row}} />
    {{else if (is @row 'pair')}}
      <PairRow @pair={{pairOf @row}} />
    {{else}}
      <MarkRow @row={{@row}} />
    {{/if}}
  </template>

export default DiffRowView
