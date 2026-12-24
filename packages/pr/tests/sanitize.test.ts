// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { safeHtml } from '@kiln/pr'

const html = (input: string) => {
  const box = document.createElement('div')
  box.append(safeHtml(input, document))
  return box.innerHTML
}

describe('safeHtml (FR-10, NFR-4)', () => {
  it('keeps the elements and attributes of the allowlist', () => {
    expect(
      html(
        '<p>Fixes <a href="https://linear.app/x/issue/LAT-42" class="x">LAT-42</a> and <code>measure()</code></p>',
      ),
    ).toBe(
      '<p>Fixes <a href="https://linear.app/x/issue/LAT-42" target="_blank" rel="noopener noreferrer">LAT-42</a> and <code>measure()</code></p>',
    )
  })

  it('shows the text of a script tag, and no script runs', () => {
    expect(html('<p>a</p><script>window.hacked = true</script>')).toBe(
      '<p>a</p>&lt;script&gt;window.hacked = true&lt;/script&gt;',
    )
    expect((window as unknown as { hacked?: boolean }).hacked).toBeUndefined()
  })

  it('drops each event handler, style and javascript: link', () => {
    expect(
      html(
        '<img src="x" onerror="alert(1)"><a href="javascript:alert(1)" style="color:red" onclick="x()">go</a>',
      ),
    ).toBe('<a>go</a>')
  })

  it('keeps an https image and a task list box, which it turns off', () => {
    expect(
      html(
        '<img src="https://user-images.githubusercontent.com/1.png" alt="a" width="10"><input type="checkbox" checked>',
      ),
    ).toBe(
      '<img src="https://user-images.githubusercontent.com/1.png" alt="a" width="10"><input type="checkbox" checked="" disabled="">',
    )
  })

  it('shows an iframe, a form and an svg as text', () => {
    expect(html('<iframe src="https://evil.example"></iframe>')).toBe(
      '&lt;iframe src="https://evil.example"&gt;&lt;/iframe&gt;',
    )
    expect(html('<form action="/x"><button>b</button></form>')).toContain('&lt;form')
    expect(html('<svg onload="x()"></svg>')).toContain('&lt;svg')
  })

  it('shows an element with the name of an object property as text', () => {
    expect(html('<p>a</p><constructor>b</constructor>')).toBe(
      '<p>a</p>&lt;constructor&gt;b&lt;/constructor&gt;',
    )
  })

  it('drops an input that is not a box, an image with no source and a comment', () => {
    expect(html('a<input type="text"><img alt="x"><!-- c -->b')).toBe('ab')
  })

  it('keeps the table in the table wrapper of GitHub, and drops only the wrapper', () => {
    // GitHub writes each Markdown table of `bodyHTML` in this element (with this spelling).
    expect(
      html(
        '<markdown-accessiblity-table data-x="1"><table><tbody><tr><td><code>pnpm lint</code></td></tr></tbody></table><script>x()</script></markdown-accessiblity-table>',
      ),
    ).toBe(
      '<table><tbody><tr><td><code>pnpm lint</code></td></tr></tbody></table>&lt;script&gt;x()&lt;/script&gt;',
    )
  })
})
