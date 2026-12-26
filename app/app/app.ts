import Application from '@ember/application'
import compatModules from '@embroider/virtual/compat-modules'
import Resolver from 'ember-resolver'
import loadInitializers from 'ember-load-initializers'
import config from 'kiln/config/environment'
// The pointer cursor of each control, first in the layer of Joinery (styles/cursor.css).
import './styles/cursor.css'
// The Joinery tokens and styles. Each Kiln component builds on them.
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'
// The Lattice styles on the Joinery tokens: the Tree view is a Lattice treegrid.
import '@ember-lattice/theme/lattice.css'
import './styles/app.css'
// The loading state of the three panes (boards Loading A and Loading B).
import './styles/loading.css'
// The phone layout, after the rules of the wide window.
import './styles/phone.css'
// Inter and JetBrains Mono, the fonts of the boards, as local files (no font CDN: the policy is 'self').
import './fonts.css'

export default class App extends Application {
  modulePrefix = config.modulePrefix
  podModulePrefix = config.podModulePrefix
  Resolver = Resolver.withModules(compatModules)
}

loadInitializers(App, config.modulePrefix, compatModules)
