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
