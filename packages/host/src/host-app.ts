// What a host app gives to Kiln, when Kiln runs inside it. This file has only types and no import.

/**
 * The service `kiln-host` of the host app. Its server is a gateway: the page has no token, and the
 * gateway adds the tokens of the person. The gateway must obey these rules:
 *
 * - The login and the tokens are of one session. After a sign-out or a change of the person, each
 *   tab loads the page again, and the gateway closes the WebSockets of the old session.
 * - It checks the `Origin` of each POST, each PUT and each WebSocket. Kiln cannot do it after the
 *   gateway, because the gateway makes a token from a cookie.
 * - It sends only the requests of this page, and refuses all others. It reads the path after it
 *   decodes the path, and refuses `..`.
 * - It does not send the headers `Authorization`, `Cookie` and `Origin` of the browser, and does not
 *   give `Set-Cookie` back. Each answer has `Cache-Control: no-store`.
 * - It does not follow a redirect with a token.
 */
export interface KilnHost {
  /** The GitHub login of the person that signed in to the host app. */
  readonly login: string
  /**
   * The path before each path of the Kiln server, for example `/api/kiln`. The gateway adds the host
   * token of the person. The requests of Kiln are:
   *
   * - `GET` `/flags`, `/teams`, `/cycles`, `/operate`, `/team/livery` and `/github/connections`
   * - `PUT /team/livery`
   * - `POST` `/rooms/token`, `/scribe/search-results`, `/operate/flags/:key/:control` and
   *   `/teams/:key/linear/issues/:id`
   * - the WebSocket `/dovetail/ws`. The page sends its room token in the first message, so the
   *   gateway adds no token.
   */
  readonly api: string
  /**
   * The path before each path of `https://api.github.com`, for example `/api/github`. The gateway
   * adds the GitHub token of the person. The requests of Kiln are:
   *
   * - `POST /graphql`, with a query. Kiln sends no mutation, so the gateway refuses one.
   * - `GET` `/user/installations`, `/user/installations/:id/repositories`,
   *   `/repos/:owner/:repo/pulls/:number/files`, `/repos/:owner/:repo/commits/:ref` and
   *   `/repos/:owner/:repo/compare/:basehead`
   */
  readonly github: string
  /** The page where a person installs the Kiln GitHub App on a repo. With none, Kiln has no link. */
  readonly installUrl?: string
  /**
   * Sends each request of Kiln. The host app can start its sign-in here when the session ended. It
   * must not sign in a different person and send the request again.
   */
  fetch(url: string, init?: RequestInit): Promise<Response>
}
