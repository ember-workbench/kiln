import postcss from 'postcss'

const ROOT = '[data-kiln-root]'

/** The selector on the root of the engine, with the same specificity. */
function scopedSelector(selector) {
  const own = selector
    .replace(/^body$/, ROOT)
    .replace(/^(?::where\(\.dark\)|\.dark)$/, match =>
      match === '.dark' ? `:where(.dark) ${ROOT}` : `:where(.dark ${ROOT})`,
    )
    .replace(':root:not(.dark)', `${ROOT}:not(.dark *)`)
    .replace(':root', ROOT)
  return own.includes(ROOT) || own.includes('.kiln-') ? own : `:where(${ROOT}) ${own}`
}

/**
 * The styles of the app for a host app: each rule of the page is on the root element of the engine,
 * and each rule with no class of Kiln is only for the elements in it.
 */
export async function scoped(css) {
  const scope = {
    postcssPlugin: 'kiln-scope',
    Rule(rule) {
      const parent = rule.parent
      if (parent.type === 'atrule' && /keyframes$/.test(parent.name)) return
      if (parent.type === 'rule') return
      const selectors = rule.selectors.map(scopedSelector)
      if (selectors.join() !== rule.selectors.join()) rule.selectors = selectors
    },
  }
  return (await postcss([scope]).process(css, { from: undefined })).css
}

/**
 * The theme of Formwright without its color schemes: they follow the system and `data-fw-scheme`.
 * Kiln gives these colors, for the scheme of the host (`.kiln-fw`).
 */
export function withoutSchemes(css) {
  const root = postcss.parse(css)
  root.walkAtRules('media', rule => {
    if (rule.params.includes('prefers-color-scheme')) rule.remove()
  })
  root.walkRules(rule => {
    rule.selectors = rule.selectors.filter(selector => !selector.includes('data-fw-scheme'))
    if (!rule.selector) rule.remove()
  })
  root.walkDecls('color-scheme', declaration => void declaration.remove())
  return root.toString()
}
