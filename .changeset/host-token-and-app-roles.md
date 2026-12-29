---
'kiln': patch
---

The Kiln server can accept the signed token of a host app (`KILN_HOST_ISSUER`), so a person signs in
one time. `POST /rooms/token` gives that person a token of 60 seconds for the live rooms. The server
can also have the roles of other apps (`KILN_ROLE_APPS`), and tells each app the roles of a person at
`GET /service/roles/<login>?app=<app>` (`KILN_ROLE_APP_SECRETS`). Each setting is off by default.
