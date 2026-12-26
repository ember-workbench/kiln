import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { currentURL, visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { prAnswer, prNode } from '@kiln/host'
import { REST, type DiffEntry } from '@kiln/github'
import { FilesHarness } from '@kiln/test-support'
import { atWidth, callsOf, fakeHost, resetWidth, startKiln } from 'kiln/tests/helpers/kiln'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { value } from 'kiln/tests/helpers/value'

const PR = '/pr/joegaudet/ember-lattice'
const oid = (seed: string) => seed.padEnd(40, '0')

/** The 7 files of #226 in the order of the tree: folders first. */
const TREE_226 = [
  'packages/virtual/src/index.ts +12 −2',
  'packages/virtual/src/virtualizer.ts +40 −12',
  'packages/virtual/tests/fixtures/rows.json +24 −0',
  'packages/virtual/tests/measure.test.ts +120 −0',
  'packages/virtual/tests/virtualizer.test.ts +420 −0',
  'packages/virtual/package.json +3 −1',
  'PORT_MAP.md +6 −0',
]
const paths = TREE_226.map(entry => entry.split(' ')[0]!)

const entry = (filename: string, patch: string): DiffEntry => ({
  filename,
  status: 'modified',
  additions: 2,
  deletions: 2,
  patch,
  blob_url: `https://github.com/joegaudet/ember-lattice/blob/${oid('h')}/${filename}`,
})

module('Acceptance | Files changed (FR-12)', function (hooks) {
  setupApplicationTest(hooks)
  hooks.afterEach(() => resetWidth())

  test('the tree lists the 7 files of #226 with their counts, and j and k go to each file of the diff', async function () {
    await startKiln(this.owner)
    await visit(`${PR}/226/files`)

    const files = new FilesHarness(ember())
    await files.tree.should.eql(TREE_226)
    await files.current.should.equal(paths[0])
    await value(async () => (await files.drawnFiles())[0]).should.equal(paths[0])
    // The diff draws only the rows on the screen, with the virtual scroll of Lattice.
    await files.total.should.be.above(640)
    await files.drawn.should.be.below(120)
    await a11yAuditChecked()

    for (const path of paths.slice(1)) {
      await files.press('j')
      await files.current.should.equal(path)
      await files.drawnFiles.should.include(path)
    }
    await files.press('j')
    await files.current.should.equal('PORT_MAP.md')
    await files.press('k')
    await files.current.should.equal('packages/virtual/package.json')
    await files.open('packages/virtual/src/virtualizer.ts')
    await files.current.should.equal('packages/virtual/src/virtualizer.ts')
  })

  test('Split shows the base on the left and the head on the right, and the choice stays for the next pull request', async function () {
    const host = fakeHost().respond(
      `GET ${REST.pullFiles.path('joegaudet', 'ember-lattice', 224, 1)}`,
      { data: [entry('packages/virtual/src/range.ts', '@@ -1,2 +1,2 @@\n-a\n+b\n c')] },
    )
    await startKiln(this.owner, host)
    await atWidth(1280)
    await visit(`${PR}/226/files`)

    const files = new FilesHarness(ember())
    await files.views.should.eql(['Unified', 'Split'])
    await files.view.should.equal('Unified')
    await files.selectView('Split')
    await files.view.should.equal('Split')
    // A removed line is next to the added line.
    await files
      .rowsOf(paths[0]!)
      .should.include('4 - expect(rows(1001)).toBe(32032) 4 + expect(rows(2001)).toBe(64032)')
    await a11yAuditChecked()

    await visit(`${PR}/224/files`)
    await files.view.should.equal('Split')
    await files
      .rowsOf('packages/virtual/src/range.ts')
      .should.eql([
        'packages/virtual/src/range.ts +2 −2',
        '@@ -1,2 +1,2 @@',
        '1 - a 1 + b',
        '2 c 2 c',
      ])

    // Under 1,024 CSS px, the diff is Unified and the switch does not show.
    await atWidth(800)
    await files.views.should.eql([])
    await files
      .rowsOf('packages/virtual/src/range.ts')
      .should.eql([
        'packages/virtual/src/range.ts +2 −2',
        '@@ -1,2 +1,2 @@',
        '1 - a',
        '1 + b',
        '2 2 c',
      ])
  })

  test('a file that GitHub sends with no patch says so, with a link to GitHub', async function () {
    await startKiln(this.owner)
    await visit(`${PR}/226/files`)

    const files = new FilesHarness(ember())
    await files.open('packages/virtual/tests/fixtures/rows.json')
    await files
      .rowsOf('packages/virtual/tests/fixtures/rows.json')
      .should.eql([
        'packages/virtual/tests/fixtures/rows.json Added +24 −0',
        'GitHub sends no diff for this file. Open on GitHub',
      ])
    await files
      .linkOf('Open on GitHub')
      .should.equal(
        `https://github.com/joegaudet/ember-lattice/blob/${oid('c4bbbbb')}/packages/virtual/tests/fixtures/rows.json`,
      )
    await a11yAuditChecked()
  })

  test('Hide whitespace shows a change of white space only as a line of context', async function () {
    const host = fakeHost().respond(
      `GET ${REST.pullFiles.path('joegaudet', 'ember-lattice', 226, 1)}`,
      { data: [entry('src/a.ts', '@@ -1,3 +1,3 @@\n-if (a){\n+if (a) {\n b()\n-c()\n+d()')] },
    )
    await startKiln(this.owner, host)
    await visit(`${PR}/226/files`)

    const files = new FilesHarness(ember())
    await files
      .rowsOf('src/a.ts')
      .should.eql([
        'src/a.ts +2 −2',
        '@@ -1,3 +1,3 @@',
        '1 - if (a){',
        '1 + if (a) {',
        '2 2 b()',
        '3 - c()',
        '3 + d()',
      ])
    await files.toggleWhitespace()
    await files.hidesWhitespace.should.equal(true)
    await files
      .rowsOf('src/a.ts')
      .should.eql([
        'src/a.ts +2 −2',
        '@@ -1,3 +1,3 @@',
        '1 1 if (a) {',
        '2 2 b()',
        '3 - c()',
        '3 + d()',
      ])
  })

  test('the threads and the annotations show on their lines, and n and p go to each one', async function () {
    // The checks of #229 have a failure on line 40 of measure.test.ts, which #226 adds.
    const host = fakeHost().respond(
      'KilnPr',
      prAnswer({ 226: { statusCheckRollup: prNode(229).statusCheckRollup } }),
    )
    await startKiln(this.owner, host)
    await visit(`${PR}/226/files`)

    const files = new FilesHarness(ember())
    await files.marksOf('packages/virtual/src/index.ts').should.equal('1 open thread')
    await files.marksOf('packages/virtual/src/virtualizer.ts').should.equal('1 open thread')
    await files.marksOf('packages/virtual/tests/measure.test.ts').should.equal('1 annotation')
    await files.marksOf('PORT_MAP.md').should.equal('')

    await files.press('n')
    await files.currentMark.should.eql([
      'Outdated thread, first on line 3 octo-reviewer Export the type too.',
      'packages/virtual/src/index.ts +12 −2 1 open thread',
    ])
    await files.press('n')
    await files.currentMark.should.eql([
      'Thread on line 12 octo-reviewer Why 32 here? joegaudet The default row height.',
      '12 + expect(rows(2009)).toBe(64288)',
    ])
    await files.current.should.equal('packages/virtual/src/virtualizer.ts')
    await a11yAuditChecked()
    await files.press('n')
    await files.currentMark.should.eql([
      'Failure measure > reads the size of a row AssertionError: expected 0 to be 32',
      '40 + expect(rows(40)).toBe(1280)',
    ])
    await files.press('p')
    await files.currentMark.should.eql([
      'Thread on line 12 octo-reviewer Why 32 here? joegaudet The default row height.',
      '12 + expect(rows(2009)).toBe(64288)',
    ])
  })

  test('the range menu shows the changes of one commit, and All changes again', async function () {
    const sha = oid('c3bbbbb')
    const host = fakeHost().respond(`GET ${REST.commit.path('joegaudet', 'ember-lattice', sha)}`, {
      data: {
        sha,
        files: [entry('packages/virtual/tests/measure.test.ts', '@@ -1,2 +1,2 @@\n-a\n+b\n c')],
      },
    })
    await startKiln(this.owner, host)
    await visit(`${PR}/226/files?range=c3bbbbb`)

    const files = new FilesHarness(ember())
    await files.ranges.should.eql([
      'All changes (7 files)',
      'c1aaaaa Port the virtualizer tests',
      'c2aaaaa Port the measure tests',
      'c3bbbbb Fix the scroll offset test',
      'c4bbbbb Port the range extractor tests',
    ])
    await files.range.should.equal('c3bbbbb Fix the scroll offset test')
    await files.tree.should.eql(['packages/virtual/tests/measure.test.ts +2 −2'])
    await value(() => callsOf(host)).should.include(
      `GET /repos/joegaudet/ember-lattice/commits/${sha} joegaudet`,
    )
    await a11yAuditChecked()

    await files.selectRange('all')
    await value(currentURL).should.equal(`${PR}/226/files`)
    await files.range.should.equal('All changes (7 files)')
    await files.tree.should.eql(TREE_226)
  })
  test('a commit that changes no file says so', async function () {
    const sha = oid('c3bbbbb')
    const host = fakeHost().respond(`GET ${REST.commit.path('joegaudet', 'ember-lattice', sha)}`, {
      data: { sha, files: [] },
    })
    await startKiln(this.owner, host)
    await visit(`${PR}/226/files?range=c3bbbbb`)

    const files = new FilesHarness(ember())
    await files.empty.should.equal('No file changes here.')
    await files.range.should.equal('c3bbbbb Fix the scroll offset test')
    await a11yAuditChecked()

    await files.selectRange('all')
    await files.empty.should.equal('')
    await files.tree.should.eql(TREE_226)
  })
})
