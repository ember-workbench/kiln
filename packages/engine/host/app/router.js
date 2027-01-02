import EmberRouter from '@embroider/router'
import config from './config/environment'

export default class Router extends EmberRouter {
  location = config.locationType
  rootURL = config.rootURL
}

Router.map(function () {
  this.route('sign-in')
  this.route('not-found', { path: '/*path' })
  this.mount('@kiln-ts/engine', { as: 'kiln', path: '/kiln' })
})
