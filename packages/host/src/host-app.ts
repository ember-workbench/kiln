// What a host app gives to Kiln, when Kiln runs inside it. This file has only types and no import.

/** The service `kiln-host` of the host app. */
export interface KilnHost {
  /** The GitHub login of the person that signed in to the host app. */
  readonly login: string
  /**
   * The path before each path of the Kiln server, for example `/api/kiln`. The server of the host
   * app adds the token of the person. It also forwards the WebSocket `<api>/dovetail/ws`.
   */
  readonly api: string
  /**
   * The path before each path of `https://api.github.com`, for example `/api/github`. The server of
   * the host app adds the GitHub token of the person. Kiln sends queries to `<github>/graphql`, and
   * it reads the REST routes of `REST` in `packages/github`.
   */
  readonly github: string
  /** The page where a person installs the Kiln GitHub App on a repo. With none, Kiln has no link. */
  readonly installUrl?: string
  /** Sends each request of Kiln. The host app can start its sign-in here when the session ended. */
  fetch(url: string, init?: RequestInit): Promise<Response>
}
