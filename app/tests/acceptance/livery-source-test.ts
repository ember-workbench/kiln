import { module, test } from 'qunit'
import { setupApplicationTest } from 'ember-qunit'
import { visit } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { linksAnswer, type FakeHost } from '@kiln/host'
import { ShellHarness, SidebarHarness } from '@kiln/test-support'
import { a11yAuditChecked } from 'kiln/tests/helpers/a11y-audit-checked'
import { fakeHost, startKiln } from 'kiln/tests/helpers/kiln'
import { cssColor } from 'kiln/tests/helpers/livery'
import { value } from 'kiln/tests/helpers/value'

const ACME = { name: 'Acme Review', accent: '#2f5bd3', paper: '#f2f4f8' }
const NORTHWIND = { name: 'Northwind', accent: '#0f766e', paper: '#eff5f3' }

/** ember-lattice with a livery block in its .skillsaw/config.json. */
const withRepoLivery = (host: FakeHost, livery: unknown) =>
  host.respond(
    'KilnLinks',
    linksAnswer({
      'joegaudet/ember-lattice': {
        '.skillsaw/config.json': JSON.stringify({ livery }),
        'docs/links.json': JSON.stringify({ version: 1, issues: {}, items: {}, pages: {} }),
      },
    }),
  )

const brand = async () => {
  const { mark, sidebar } = await new ShellHarness(ember()).liveryColors()
  return { mark, sidebar }
}

// The source of the livery (TP-7 of the three-pane plan, FR-7, ADR-0009): the team on the Kiln
// server, then the livery block of the repo, then the Kiln look.
module('Acceptance | the livery source', function (hooks) {
  setupApplicationTest(hooks)

  test('with no livery, Kiln has its own name, mark, title and colours', async function () {
    await startKiln(this.owner)
    await visit('/')
    const shell = new ShellHarness(ember())
    const sidebar = new SidebarHarness(ember())

    await shell.brand.should.equal('Kiln')
    await sidebar.mark.should.equal('K')
    await sidebar.logo.should.equal('')
    await value(() => document.title).should.equal('Kiln')
    await value(brand).should.eql({ mark: cssColor('#b45309'), sidebar: cssColor('#f5f4f1') })
    await a11yAuditChecked()
  })

  // TP-9: the Kiln server keeps the choice of "Built on Kiln" with the livery.
  test('the team livery of the Kiln server gives the choice of "Built on Kiln"', async function () {
    const host = fakeHost().serve('GET', '/team/livery', 200, { ...ACME, builtOnKiln: false })
    await startKiln(this.owner, host)
    await visit('/')

    await new ShellHarness(ember()).brand.should.equal('Acme Review')
    await new SidebarHarness(ember()).builtOn.should.equal('')
    await a11yAuditChecked()
  })

  test('the team livery of the Kiln server wins over the livery of the repo', async function () {
    const host = withRepoLivery(fakeHost(), NORTHWIND).serve('GET', '/team/livery', 200, ACME)
    await startKiln(this.owner, host)
    await visit('/')
    const shell = new ShellHarness(ember())

    await shell.brand.should.equal('Acme Review')
    await new SidebarHarness(ember()).mark.should.equal('A')
    await value(() => document.title).should.equal('Acme Review')
    await value(brand).should.eql({ mark: cssColor('#2f5bd3'), sidebar: cssColor('#f2f4f8') })
    await a11yAuditChecked()
  })

  test('with no team livery, the livery block of the repo gives the look', async function () {
    const host = withRepoLivery(fakeHost(), NORTHWIND).serve('GET', '/team/livery', 404, {})
    await startKiln(this.owner, host)
    await visit('/')

    await new ShellHarness(ember()).brand.should.equal('Northwind')
    await value(brand).should.eql({ mark: cssColor('#0f766e'), sidebar: cssColor('#eff5f3') })
    await value(() => document.title).should.equal('Northwind')
    await a11yAuditChecked()
  })

  test('a bad value of the server gives way to the repo; a logo shows as a cleaned image', async function () {
    const logo =
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="1" height="1"/></svg>'
    const host = withRepoLivery(fakeHost(), NORTHWIND).serve('GET', '/team/livery', 200, {
      name: 'Acme Review',
      accent: 'javascript:alert(1)',
      logo,
    })
    await startKiln(this.owner, host)
    await visit('/')
    const sidebar = new SidebarHarness(ember())

    await new ShellHarness(ember()).brand.should.equal('Acme Review')
    await value(brand).should.eql({ mark: '', sidebar: cssColor('#eff5f3') })
    await sidebar.logo.should.equal(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>')}`,
    )
    await a11yAuditChecked()
  })
})
