import { kilnRoutes } from 'kiln/route-map'
import { LEFT_OUT } from '../left-out.mjs'

// A host loads this file before the engine: keep it free of other imports.
export default function () {
  kilnRoutes.call({
    route: (name, options) => {
      if (!LEFT_OUT.includes(name)) this.route(name, options)
    },
  })
}
