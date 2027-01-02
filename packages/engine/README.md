# @kiln-ts/engine

[Kiln](https://ember-workbench.dev/kiln/) as an Ember engine: the stacks of pull requests, the plans
and the tracker, in a route of your own Ember app. The browser loads the engine at the first visit.
Your app signs the person in. Kiln has no sign-in and no token on the page.

## Mount it

You need `ember-source` `>=7.4.0 <7.7.0`, Vite, `@embroider/compat`, `@embroider/router` 4 and
`ember-resolver` 13.3 or later. The engine runs on
[`@veneer-ts/engines`](https://www.npmjs.com/package/@veneer-ts/engines), which is an early version.

1. Install the engine and the packages that it shares with your app:

   ```bash
   pnpm add @kiln-ts/engine @ember-joinery/ember @ember-formwright/ember \
     @ember-lattice/core @ember-lattice/ember @ember-lattice/theme @ember-lattice/virtual
   ```

2. Mount it in `app/router.js`. The router must be the one of `@embroider/router`:

   ```js
   import EmberRouter from '@embroider/router'

   export default class Router extends EmberRouter {}

   Router.map(function () {
     this.mount('@kiln-ts/engine', { as: 'kiln', path: '/kiln' })
   })
   ```

3. Import the styles of the components in `app/app.js`, and give the engine its service:

   ```js
   import '@ember-joinery/ember/tokens.css'
   import '@ember-joinery/ember/joinery.css'
   import '@ember-lattice/theme/lattice.css'

   export default class App extends Application {
     engines = { kiln: { dependencies: { services: ['kiln-host'] } } }
   }
   ```

4. Write the service in `app/services/kiln-host.ts`:

   ```ts
   import Service, { service } from '@ember/service'
   import type { KilnHost } from '@kiln-ts/engine/host'
   import type SessionService from './session'

   export default class KilnHostService extends Service implements KilnHost {
     @service declare session: SessionService

     readonly api = '/api/kiln'
     readonly github = '/api/github'

     get login(): string {
       return this.session.githubLogin
     }

     fetch(url: string, init?: RequestInit): Promise<Response> {
       return fetch(url, init)
     }
   }
   ```

5. Write the gateway on your server. It sends `/api/kiln` to the Kiln server and `/api/github` to
   GitHub, with the tokens of the person. The comments of `KilnHost` give each request, and the rules
   that keep the tokens safe. Obey each rule.

| Field        | What it is                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------ |
| `login`      | The GitHub login of the person.                                                            |
| `api`        | The path of your app before each path of the Kiln server.                                  |
| `github`     | The path of your app before each path of the GitHub API.                                   |
| `installUrl` | Optional. The page where a person installs your GitHub App. With none, Kiln shows no link. |
| `fetch`      | It sends each request of Kiln. Use it to open your sign-in page after a 401, for example.  |

The Kiln server must accept the tokens of your app: give it the address of your public keys in
`KILN_HOST_ISSUER`. Use a Kiln server of the same version as the engine.

## The styles

The styles and the tokens go on the root element of the engine, `[data-kiln-root]`. They do not
change the page of the host. The fonts have the names `Kiln Inter` and `Kiln JetBrains Mono`.

Kiln is as high as the window. When your app shows a bar above it, give the height of the bar:

```css
[data-kiln-root] {
  --kiln-host-height: 48px;
}
```

Kiln is dark when `<html>` has the class `dark`, as the Joinery components of your app.

## Limits

- Load the page again in each tab after a sign-out or a change of the person. The engine keeps its
  data when a person leaves it.
- A change to the tracker that the server does not have yet is only in memory. It is lost when the
  person loads the page again.
- Some pages of Kiln are not in the engine: the interviews, which need the desktop app.
- Kiln has query parameters, for example `list`, `view`, `mode` and `item`. The `application`
  controller of your app must not use the same names.
- Kiln has no page for an address that does not exist. Give your app a wildcard route for it, such as
  `this.route('not-found', { path: '/*path' })`.
- Use one copy of Joinery, Formwright and Lattice in the app. Scribe 1.1 asks for Joinery 1, so add an
  override for `@ember-joinery/ember` and `@ember-joinery/primitives`.
- While Kiln is open and the focus is in it or on no element, it uses the keys ⌘K (Ctrl+K) and
  ⌘B (Ctrl+B). The files of a pull request also use J, K, N and P.
- On a phone, the drawer covers the bars of the host.
- A content policy of your app needs `style-src 'unsafe-inline'`, and the images of `data:` and of
  `https://avatars.githubusercontent.com`. Kiln needs no more than `'self'` for all the rest.

## How it is built

The engine has no copy of the code. `rollup.config.mjs` builds it from the source of the app
(`app/app`) and of the private packages. The root element is in `src/templates/application.gjs`, and
the rules that only a host needs are in `src/host.css`. `host/` is a host app that mounts the engine
at a path. `pnpm --filter kiln-engine-host test` opens each page of Kiln in it.
