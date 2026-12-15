---
'kiln': minor
'@kiln/desktop': minor
---

Kiln shows the connections of the Kiln GitHub App at `#/settings/connections`. The account menu opens the page. Each connection shows its account, its repositories and the date of the install. The page links to Add a connection and to Change repositories on GitHub. Remove deletes a whole install on the Kiln server, and Disconnect Kiln deletes the grant of the user and signs out. Each remove asks for a confirm. The Kiln server needs `KILN_APP_ID` and `KILN_APP_PRIVATE_KEY` for Remove. With no key, the page has no Remove and says why.
