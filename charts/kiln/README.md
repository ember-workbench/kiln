# Kiln Helm chart

The chart installs Kiln's existing web/PWA app, tracker server, GitHub auth worker, and optional Postgres.
The frontend serves the main app at `/`. Benchdog's admin dashboard is at `/benchdog/`.

The chart source stays beside the application. Each release publishes three matching images and one OCI chart.
Helm and Flux can pull the chart without cloning the repository.

## Install a release

Use Helm 3.8 or later, or Helm 4, and Kubernetes 1.25 or later.
Choose a published release version. Chart versions omit `v`; image tags include it.

Prepare your Secrets first, then install:

```sh
helm upgrade --install kiln oci://ghcr.io/joegaudet/charts/kiln \
  --version <release-version> \
  --namespace kiln --create-namespace \
  -f values.yaml --wait --timeout 10m
```

Set `publicURL` to the exact browser origin. HTTPS is required.
The image uses `/identity` for auth and `/api` for the tracker.
The browser resolves both paths against its current origin.
Nginx forwards those paths to the chart's worker and server Services.
The same release image works under different installation hostnames.

Helm mounts the frontend CSP header through a ConfigMap.
The policy permits same-origin services, GitHub API requests, and the WebSocket origin from `publicURL`.
The frontend applies this policy to its static app responses.
Proxied applications retain their own response policies.

```yaml
publicURL: https://kiln.example.com
frontend:
  ingress:
    enabled: true
    className: your-ingress-class
    hosts:
      - host: kiln.example.com
        paths:
          - path: /
            pathType: Prefix
    tls:
      - secretName: kiln-tls
        hosts: [kiln.example.com]
```

Only the frontend needs public ingress. It forwards these routes to the internal Services:

| Public path       | Service                                                |
| ----------------- | ------------------------------------------------------ |
| `/`               | Main Kiln web UI and static assets                     |
| `/api/*`          | Tracker API; removes the `/api` prefix                 |
| `/api/dovetail/*` | Tracker room connections, including WebSocket upgrades |
| `/identity/*`     | GitHub auth worker; removes the `/identity` prefix     |
| `/benchdog/*`     | Server's Benchdog dashboard and login routes           |

Use your cluster's ingress controller and TLS Secret.
Preserve paths and allow long-lived WebSocket connections through your controller.
Use ingress annotations for your controller's WebSocket timeouts or certificate issuer settings.
Ingress remains optional for each component; server and worker ingresses are disabled by default.
The frontend proxy removes the `/api` and `/identity` prefixes before it forwards requests.
Your ingress only needs to route the installation host to the frontend Service.
It needs no path-rewrite annotations.

The frontend health probe uses `/healthz`. The server starts after database migrations and probes `/health`.
The worker uses TCP probes because its `/health` endpoint calls GitHub.
Postgres can cause initial server restarts while it initializes; readiness stays false until migrations finish.

### GitHub App and Secrets

Create the following Secrets in the release namespace. The chart does not create credentials.
External Secrets or another secret controller can provide them.

| Default Secret  | Required keys                                                             | Purpose                     |
| --------------- | ------------------------------------------------------------------------- | --------------------------- |
| `kiln-server`   | `KILN_DATABASE_URL`                                                       | Tracker database connection |
| `kiln-worker`   | `KILN_APP_ID`, `KILN_CLIENT_ID`, `KILN_CLIENT_SECRET`, `KILN_PRIVATE_KEY` | Your GitHub App credentials |
| `kiln-postgres` | `password`                                                                | Bundled Postgres password   |

With `publicURL` set, the chart configures the matching origin on the server and worker.
The server also accepts `kiln://app`. Explicit `server.env` and `worker.env` entries override these defaults.
If you omit `publicURL`, supply the required `KILN_ALLOWED_ORIGINS` settings yourself.

For release name `kiln`, the default bundled database URL is:

```text
postgres://kiln:<URL-encoded-password>@kiln-kiln-postgresql:5432/kiln
```

Use the same password in the server URL and the Postgres Secret. URL-encode it in the URL only.
Resource name overrides and the Helm release name affect the database hostname.
The install notes show the actual hostname.

Register these callbacks on your GitHub App:

- `<publicURL>/` for the main PWA login.
- `<publicURL>/benchdog/callback` for the admin dashboard login.

For dashboard login, also put `KILN_CLIENT_ID` and `KILN_CLIENT_SECRET` in the server Secret.
Set `server.env.KILN_OWNERS` to the GitHub logins that should receive owner access.
The main app uses the worker's credentials; the browser never receives the client secret or private key.

For PR review, grant read access to Pull requests, Contents, Checks, and Commit statuses.
Install the App on the repositories you want to review, then sign in again after changing access.
A new App with no repository installation can have a much smaller PR list than your GitHub CLI account.

See [`server/till.yml`](../../server/till.yml) for the remaining server settings.

### Existing Postgres or CloudNativePG

Disable bundled Postgres to use an existing database:

```yaml
postgresql:
  enabled: false
server:
  existingSecret: kiln-server
```

The Secret supplies `KILN_DATABASE_URL`. Keep TLS verification enabled for the external database.
For a private CA, supply its PEM certificate through `KILN_DATABASE_CA`.

The chart can also reference CNPG's existing application and CA Secrets directly:

```yaml
postgresql:
  enabled: false
server:
  existingSecret: ''
  extraEnv:
    - name: KILN_DATABASE_URL
      valueFrom:
        secretKeyRef:
          name: kiln-db-app
          key: fqdn-uri
    - name: KILN_DATABASE_CA
      valueFrom:
        secretKeyRef:
          name: kiln-db-ca
          key: ca.crt
```

Use your actual Secret names. Both Secrets must exist in the Kiln namespace.
Use `server.envFrom` for other server credential Secrets when `existingSecret` is empty.
The application URI points to CNPG's primary Service.
See [CNPG application Secrets](https://cloudnative-pg.io/docs/1.27/applications/)
and [CA certificates](https://cloudnative-pg.io/docs/1.28/certificates/).

### Bundled database storage

```yaml
postgresql:
  storage:
    className: your-storage-class
    size: 10Gi
```

An empty `className` uses the cluster default. Use `'-'` to request no storage class.
CNPG installations configure storage in the CNPG Cluster resource.
With bundled Postgres disabled, this chart creates no database PVC.

### External Secrets

The chart references ordinary Kubernetes Secrets. It does not install or require External Secrets CRDs.
For example, an existing store can supply the worker credentials:

```yaml
apiVersion: external-secrets.io/v1
kind: ExternalSecret
metadata:
  name: kiln-worker
  namespace: kiln
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: your-secret-store
    kind: ClusterSecretStore
  target:
    name: kiln-worker
    creationPolicy: Owner
  dataFrom:
    - extract:
        key: kiln/worker
```

The remote record supplies the worker keys in the table above. Create corresponding resources for the other Secrets.
Wait for the target Secrets before installation. Restart affected application Deployments after rotating credentials.
Environment variables do not reload when a Secret changes. For initialized Postgres, rotate the database password too.

## Configuration

[`values.yaml`](values.yaml) documents each setting. Common overrides:

| Values                                                      | Behavior                                                                  |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| `publicURL`                                                 | HTTPS browser origin for the dashboard, allowed API/auth origins, and CSP |
| `frontend.image`, `server.image`, `worker.image`            | Repository, tag, digest, and pull policy; digest overrides tag            |
| `imagePullSecrets`                                          | Pull credentials for private packages                                     |
| `frontend.enabled`                                          | Disable when serving the UI elsewhere                                     |
| `worker.enabled`                                            | Disable when using a separately hosted worker                             |
| `frontend.apiUpstream`, `frontend.authUpstream`             | Internal proxy destinations; defaults use chart Services                  |
| Component `existingSecret`, `envFrom`, `env`, `extraEnv`    | Secret references and component configuration                             |
| Component `ingress`, `service`, `resources`                 | Network and resource settings                                             |
| `postgresql.enabled`                                        | Disable bundled Postgres                                                  |
| `postgresql.storage`                                        | PVC size and storage class                                                |
| `podAnnotations`, `nodeSelector`, `tolerations`, `affinity` | Application Pod metadata and scheduling                                   |

Component `env` settings override chart defaults and values imported with `envFrom`.
Use `extraEnv` for individual Secret key references. The chart supports every server setting in Compose.

If the frontend stays enabled while the worker is disabled, set `frontend.authUpstream` explicitly.
Its GitHub App must allow your frontend callback and browser origin.

Application containers run as non-root users without Linux capabilities or Kubernetes API tokens.
The frontend uses unprivileged Nginx with a read-only filesystem and a writable `/tmp` volume. Application replicas default to one.
Every tracker replica polls flags when `CRON_SECRET` is set; plan for this before increasing replica count.

### Production build configuration

The image builds the app with these settings in `app/config/environment.js`:

```text
KILN_CSP=header
KILN_SERVER=/identity
KILN_TRACKER_SERVER=/api
```

The build remains in production mode. It omits the CSP meta tag so Nginx can supply the header.
The Pages build keeps its existing absolute service URLs and embedded policy.

## Local testing and release operation

Build all three images without publishing:

```sh
docker build -f frontend/Dockerfile -t kiln-frontend:dev .
docker build -f server/Dockerfile -t kiln-server:dev .
docker build -f worker/Dockerfile -t kiln-worker:dev .
```

OrbStack Kubernetes shares its Docker images. Override the chart repositories to the local names above,
set each image tag to `dev`, and set `pullPolicy: Never`. Use an isolated test namespace and an explicit context.
Expose the frontend through an HTTPS ingress with a locally trusted certificate.
Set that HTTPS URL as `publicURL` and register its two callbacks on the development App.
The browser client requires HTTPS, including for local installations.
The web UI itself is served at `/`; the desktop build still has its existing tracker limitations.

Local checks:

```sh
helm lint charts/kiln --strict
node --test scripts/image-release.test.mjs scripts/chart-tests/chart.test.mjs
```

CI builds and smokes all three images on amd64 and arm64 without publishing from PRs.
The frontend smoke test opens Chrome/Chromium and checks the sign-in screen and CSP connection permissions.
It runs the same image under two hostnames.
Proxy tests cover API responses and WebSocket upgrades. Kubernetes schema validation covers chart variants.

The Kiln-owned `release images` workflow follows successful tagged releases.
It validates the source run, tag, app version, commit, and main ancestry before publishing exact image version tags.
The chart publishes after all three images succeed. It uses the release version and matching image tags.
Version-PR runs on main do not publish. Rerun failed publishing jobs when needed.

Merge workflows to main before releasing. The `release` environment must permit the follow-up workflow on main.
Publishing uses GITHUB_TOKEN with package-write permission and needs no stored registry token.
The published release images and OCI chart must support anonymous pulls.
New personal-account GHCR packages default to private.
After first publication, the package owner must set these four packages to Public:

- `kiln-frontend`
- `kiln-server`
- `kiln-worker`
- `charts/kiln`

Verify the image platform indexes and anonymous image and chart pulls before the first production install.
The chart's `imagePullSecrets` option remains available for operator-owned image mirrors.
