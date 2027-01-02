# kiln

## 0.6.0

### Minor Changes

- 58bce6d: The issues: click a value in the issue panel to edit it, then save it with the check mark or reject
  it with the cross. The board has the look of the Inlay board, with the lanes Backlog and Done, and
  says how an issue in triage gets there. The filters are in one row with "Clear filters", and "Save
  view" opens a small form.

  On a phone, an issue that you open comes into view. A screen reader hears which card is open.

- b9936f5: An estimate is optional: an issue leaves triage, an agent takes an issue, and an import puts its
  issues in Backlog, also with no estimate. A project names its repos of GitHub, and the panel of each
  issue of the project links to them. Set the project of an issue in the panel, in New issue, in the
  sheet, in the palette, or with a drag to another swimlane. Deploy the server
  before the app: an earlier server refuses these changes.
- 6d4ed46: On a phone, Kiln shows the page first. The sidebar is a drawer: open it with **Menu** at the top of
  the page. A link to a pull request opens on that pull request, with the way back to its stack, one
  row of tabs, and **Open on GitHub** at the bottom.
- a9f57dd: The sidebar stays in the window, with your account, the settings and the theme at its foot. It has
  one line for each open stack: the name of its plan, its repo, and how many pull requests fail and are
  ready. On the page of a pull request, its stack also shows its pull requests. Line icons take the
  place of the typed characters. The account menu shows the GitHub points that are left.
- d2eb38c: The Stacks list shows more on one screen. Each pull request is one line of 52 px with its whole title,
  each group leads with the name of its plan, and a rail joins the stack down to its base. A normal
  state is grey, so a colour says that someone must act. The panel draws the stack, and has the button
  **Merge** for the pull request that is ready at the base.

### Patch Changes

- f9ae41b: With `KILN_ROLES=benchdog`, an owner of Kiln gives and removes the roles of Kiln, Benchdog and
  Lumberyard on the Access pages of Benchdog. Only an active member of the GitHub org can get a role.
  The dashboard role `admin` does not write a grant.
- 25aeb20: The PWA can open the socket of the Kiln server. The content security policy blocked it, so each edit
  of an issue stayed "Offline" and waited.
- 281852b: The stack list shows its rows after a small first query. The checks and the line counts follow when
  the full query answers.
- 55d3ff2: The Kiln server: a pull request moves its issue when the author has a role in the repo or in the
  GitHub org, at open and at the merge. A pull request of a person with no role moves no issue; a
  maintainer moves the issue by hand. For Dependabot and Renovate, only the branch and the title name
  the issue. The log names `KILN_CLIENT_ID` and `KILN_CLIENT_SECRET` at the start when one has no
  value.
- 3dc99e8: The Kiln server can accept the signed token of a host app (`KILN_HOST_ISSUER`), so a person signs in
  one time. `POST /rooms/token` gives that person a token of 60 seconds for the live rooms. The server
  can also have the roles of other apps (`KILN_ROLE_APPS`), and tells each app the roles of a person at
  `GET /service/roles/<login>?app=<app>` (`KILN_ROLE_APP_SECRETS`). Each setting is off by default.
- eae8cac: The Issues page shows your issues when you open its address directly. Before, it could say that you are
  in no team.
- de1d16f: Each form of Planning has a name, so a screen reader can tell the four forms from each other.
- 92f8462: The app uses six text sizes. The tabs of a pull request stay in one row and scroll to the side when
  they do not fit, and the four cards of a stack go two by two. The tabs have one order on each screen:
  Conversation, Files changed, Checks, Commits, Documents, Polish.
- 52491cd: The setting `KILN_ROLES` of the server selects the source of the roles: `github` (the teams of the
  GitHub org, the default) or `benchdog` (the grants of Benchdog, only for an active member of the org).
- be6c3b7: The Kiln server: the pull requests in the repos of the GitHub org of `KILN_GITHUB_ORG` move issues.
  With `KILN_CLIENT_ID` and `KILN_CLIENT_SECRET`, `POST /session` asks GitHub if the token is of the
  Kiln GitHub App. Set the two on your server.
- b567c5d: Kiln uses Ember 7.4, Joinery 2.6, Lattice 1.7, Formwright 4.4, Dovetail 2.4, Scribe 1.1 and Benchdog
  0.10. The pages look the same. The dashboard of Benchdog on the Kiln server fits a phone.
- 593018d: The stack list: in a window of about 1200 px or less, the Tree keeps the title of each pull request. Before, the title had no width. The signals that have no room scroll to the side.

## 0.5.1

### Patch Changes

- 1bba8f1: Interviews: when the person denies a change of an approved page, the feature keeps the approved page.
- 0582ab2: A search result of the guide for a section keeps its page in the address, so a reload opens the same page. The search of the guide loads again after a load that failed.
- b5f2b20: The issues: a card goes between two cards with the same rank on the board. A time in hours shows at
  most two decimals of a day. The tile In flight says "1 issue".
- 21577a6: Two pull requests on the branches of each other stay in the list. A long run of spaces in a description no longer stops the page.
- 8621334: Operate: a read-only flag with the same key as the flag of the rollout shows no Step and no Halt.
- 5ae88ad: The Plan page: a link of the list "On this page" goes to its section. Before, it left the plan and
  opened the stacks.
- ad4527a: The PR frame: Files changed of a commit with no file, and the log of a job with no line, say so. The
  Polish tab opens each pull request at its newest round. Documents gives no link to a page that the
  pull request deletes.
- b9248f3: Files changed shows each annotation when two jobs report the same one, and a pull request that you open during a slow read keeps its own error.
- c374c99: The Kiln server: the projection of a team works with more than 7,281 changes of state or 3,276
  issues. The livery with no `?team` comes from the first team where you have a role. An import with
  an issue that Kiln cannot read gives 400, not 500. An import with an old key that is no key of Kiln
  writes the issue, and the answer names the key in `refused`.
- 463b77d: The sidebar says "1 flag", and its likely days have at most two decimals. A drag of a side bar ends
  when the browser cancels it. A logo that Kiln reads after the person leaves White label changes
  nothing.
- 69817a8: The stacks: a click on the row of a repo shows its pull requests in the inspector. The plan panel of
  a stack shows only the decisions of its plan.
- 66c371b: The report of an import shows only on its plan. The page of a feature opens at the tab of its own
  last document. An estimate in hours shows at most two decimals in the panel of the story stick.

## 0.5.0

### Minor Changes

- 622f266: Benchdog Observe: kiln-server and kiln-auth send their traces, logs and errors to the OTel
  Collector when `KILN_OTLP_ENDPOINT` is set. The Observe pages of the Benchdog dashboard read
  ClickHouse when `KILN_OBSERVE_CLICKHOUSE_URL` is set. The PWA sends page views, web vitals and
  errors with no ID and no cookie when its build sets a Collector.

### Patch Changes

- 7400667: The demo of the site hides the tracker. The address `?tracker=on` shows it.
- 90e5de0: The demo of the site has the interviews with Foreman. It shows one recorded feature from its idea to its PRD, its ADR and the Stack step.
- a5706d5: An interview is now a feature. The page of a feature shows the steps Idea, PRD, ADRs and Stack, and the documents of the feature in tabs. After you approve the idea page, Kiln starts the PRD interview in the same repo folder. Each document has its own approval.
- 67392d0: Kiln keeps each feature and its approved documents for the next start. The chat of an interview does not come back after a restart. You can start the PRD interview of a kept feature after you pick its repo folder again.
- e048be3: The desktop app can run an interview with Foreman. The agent runs in the main process, in the repo
  folder that the user picks, and the page talks to it through five new IPC channels.
- cf7f904: When Foreman ends a question with numbered choices, the interview shows a question card. A click on a choice sends it as your answer. The interview no longer shows the session panel of Foreman.
- ee8d469: The question card of an interview answers to the number key of a choice. When Foreman says "Question 4 of 9", the card shows that count.
- 156e016: The interview screen shows the page that Foreman asks to write, in the inspector, before the user
  approves the write. The page shows in a sandboxed frame that runs no script.
- 7206317: The desktop app has an Interviews page. The user picks a kind (idea or PRD), writes one line and
  picks a repo folder, and Foreman starts the interview. A host with no Foreman has no Interviews link.
- 38e5c60: The empty Interviews list says that Kiln keeps each feature for the next start. In the dark theme, the scrollbars are dark.
- 9d360b1: Add the Benchdog flag `tracker`. When it is off, each `tracker.*` flag is off, so one flag hides the whole tracker.

## 0.4.0

### Minor Changes

- da762f1: Estimates are in time, not points. Each issue has an optimistic, a likely and a pessimistic time in days from the start to Live. Type a number of days, or `6h`, `2d` or `1w`. Kiln has no point scale. The real days to Live of each Live issue go back into the forecast as the bias of the team, and the range check counts the issues that went Live between the optimistic and the pessimistic time. Kiln does not read the old estimates in points, and it does not send estimates to Linear, because Linear keeps points. A `links.json` of version 3 gives the estimates of a plan in days. Kiln reads version 2 with no estimates.

## 0.3.0

### Minor Changes

- e698d41: Kiln shows the connections of the Kiln GitHub App at `#/settings/connections`. The account menu opens the page. Each connection shows its account, its repositories and the date of the install. The page links to Add a connection and to Change repositories on GitHub. Remove deletes a whole install on the Kiln server, and Disconnect Kiln deletes the grant of the user and signs out. Each remove asks for a confirm. The Kiln server needs `KILN_APP_ID` and `KILN_APP_PRIVATE_KEY` for Remove. With no key, the page has no Remove and says why.
- 5ddc594: Kiln shows its three panes at once. On the first visit, the sidebar, the list and the inspector show skeleton bars until GitHub answers. On a later visit, the last list of the account shows at once, and Kiln updates it in place.

### Patch Changes

- 342a517: The requirements of the Plan page and the contrast checks of the White label screen are Lattice
  grids, as each other table of Kiln is. The guide pages Flag sources and Feature cycles show their
  tables as Lattice grids too.
- 6850387: Each control that a click acts on shows the pointer cursor: buttons, links, tabs, toggle groups,
  checkboxes, switches and selects. The click test of the demo now fails a control that shows the
  arrow.

## 0.2.0

### Minor Changes

- 3f57edd: Agents take ready work (Kiln Tracker WI-25). An owner makes a token for an agent of a team with `POST /teams/<KEY>/agents`. The agent connects to `POST /mcp` of the Kiln server, and gets the tools `kiln_ready_issues`, `kiln_issue`, `kiln_take_issue` and `kiln_comment_issue`. The server writes each change as the agent. An agent cannot move an issue to Done, In release or Live, and the server refuses each other change of an agent.
- 3f57edd: Kiln shows the Coder insights of each repo at `#/repo/<owner>/<repo>/insights` (FR-23 of the ladders and insights PRD). Each group shows its kind, its live state, its evidence pull requests, its insight pull request and its recurrence. The stack list shows the link "Coder insights", with the badge "1 insight" for a new insight pull request (FR-25). A live merged or closed state of an insight pull request wins over the Open that `links.json` records.
- 3f57edd: The feature cycles in Insights (Kiln Tracker WI-32), behind the flag `tracker.cycles`. `#/insights/cycles` shows the Live features each week, the days from the merge to Live, the halt rate with the sources that report halts, and the time to restore. It also shows the feature now with its prediction, the check of the predictions, the 10 Live features most like the feature now, and the cycles of the last 12 features. The Kiln server gives the cycles at `GET /cycles`, from each configured flag source.
- 3f57edd: Forecasts, the range check and the insights of the estimates (Kiln Tracker WI-23), behind the flag `tracker.forecast`. The issues page gets a Plan card with the forecast of a started project, and the hint of a size says how many issues went over their maximum. Select **Insights** to see the range check, the build time and the ship time of each size, the progress of each project and cycle, and the issues in each state, for the team or for one project.
- 75119a7: The Graph view of the Stacks list draws a lane beside the rows of each stack. The colour of each node shows the next step of its pull request: ready to merge, checks fail, needs restack, or waits. A key under the lanes names each colour. Each row shows its branch and its link words, and grows with its text.
- 3f57edd: The palette and search of the issues (Kiln Tracker WI-21), behind the flag `tracker.palette`. Press Mod+K, or click **Search or run a command**. The palette sets the estimates, the state, the priority or the assignee of the open issue, and Mod+Z takes the change back. Search finds the issues of your team by key, old key and title with no network. With the network, it also finds the issues of your other teams.
- 3f57edd: The story stick over the issues of a project or a cycle (Kiln Tracker WI-16), behind the flag `tracker.issue-stick`. The Forecast panel says when what is left lands, the chance to land by each count of weeks, where the plan ends in 2,000 runs, and how many Live issues landed inside their range. Drag the end of a bar, or press Shift and an arrow key, to change its median. The panel moves an issue to another lane and adds a blocker. Mod+Z undoes your last edit.
- 3f57edd: The views of the issues (Kiln Tracker WI-20), behind the flag `tracker.views`. The board has swimlanes for the assignee, the priority, the project or the cycle, and a move to another swimlane sets that field. The table shows the sub-issues as tree rows, and the sheet sets the state, the priority or the assignee of many issues at a time. A saved view keeps the surface, the filters, the groups, the swimlanes and the columns, for you or for the team.
- 3f57edd: The issues of a team (Kiln Tracker WI-13), behind the flag `tracker.issues`. `#/issues` shows the issues by state or on a board, from the local copy of the team document. The issue panel has the three estimates, the stages, the blockers, the effect on the plan and the activity. Edits with no network wait until the sync, and Mod+Z takes back only your own change.
- 3f57edd: Linear-backed teams and imports (Kiln Tracker WI-24). An owner links a team of Kiln to a Linear team. Linear is then the only source of its issues: the server mirrors them, and an edit of the title, the state, the priority or the estimate goes to Linear first, behind the flag `tracker.linear`. With no network, Kiln says that this team needs the network. An owner can also import issues from Linear, Jira or GitHub Issues. Each issue gets a key of Kiln, and a search for its old key opens it.
- 3f57edd: Issue types, custom fields, templates, rules, roles, webhooks out, and a Kiln server of your own (Kiln Tracker WI-26). Behind the flag `tracker.parity`, the issue panel has a Formwright form for the type and the custom fields, the view filters on a custom field, and `#/issues/settings` lists the types, fields, templates and rules of the team. Only an admin of the team changes them. The server adds the members and their roles, sends each change of state to the webhooks of a team, and runs the rules. `docker compose -f server/compose.yaml up` runs the server with Postgres.
- 3f57edd: Import a plan into your team (Kiln Tracker WI-14), behind the flag `tracker.import`. The story stick of a plan has the button **Import into KLN**. Each work item becomes an issue with its estimates, and each blocker becomes a `blocks` relation. A second import changes the issues and makes no copy. **Delete the import** removes the issues that nobody moved.
- 3f57edd: The Plan page at `#/plan/:owner/:repo/*key`, and the link Plans in the bar. Plans lists the plans of the knowledge bases of the repos of your stacks. The Plan page shows each work item of one plan, its pull requests and their polish ladders. The bar shows Plans with no flag. The Plan page also shows the forecast of what is left, the chance to land within 1, 2 and 3 weeks, the check of the ranges, and the story stick of the plan. A selected bar shows its three estimates and a link to its issue.
- 3f57edd: The polish report of a round at `#/pr/:owner/:repo/:number/polish/:round`. "Open the report" in the Polish tab opens it. Kiln reads the report page from the quality folder of the knowledge base and shows it in a sandboxed frame with no token. The page has the crumbs, a round switch, "Back to the Polish tab" and "Open in the knowledge base". The Polish tab has the look of the design canvas: round cards with the health and the open findings, the count of fixed, accepted and not fixed findings, and "Copy the team link".
- 3f57edd: The polish ladder of each pull request, as the design canvas shows it. Each card in Cards and on the stack page has a numbered place on the rail of the stack and a ladder strip. The strip has a bar for each round with its health and its open findings, and the health from before round 1 to after the last round, for example "6.8 → 8.7 +1.9". It says "Up to date at a1c9e02", "Stale: 2 commits after round 1" with a due round, or "Restacked after round 2". "Open the ladder" opens the Polish tab, and "Run round 2" copies the polish-once command. A pull request with no round has a box with "Copy the command". The Tree has no Polish column: the ladder is on the card. The stack rail and the header of the PR frame show the polish signal, for example "Polish 74, due". The bar lists Stacks, Review requests and Plans in the order of the canvas.
- 3f57edd: The PR frame has a fifth tab, Polish. It lists the polish rounds of the pull request, newest first. A round shows its health and its findings, or the marker review of the round. A pull request in a Coder insights group shows a hint with a link to the group.
- 3f57edd: Projects, cycles, triage and the inbox (Kiln Tracker WI-22), behind the flag `tracker.planning`. Select **Projects and cycles** on the issues page. Projects have a lead, a status, milestones and updates, and initiatives group them. A cycle compares the medians of its issues with its capacity in points. The issue panel accepts, declines or marks a triage issue as a duplicate. It also subscribes you and attaches https links. The inbox shows the moves of others on the issues that you follow.
- 3f57edd: Pull requests move issues (Kiln Tracker WI-15). The Kiln server takes the `pull_request` webhook of the Kiln GitHub App at `POST /hooks/github`. An open pull request moves its issue to In review, and a merge into the default branch moves it to Done. A collapse of a stack moves each issue of the stack to Done. Set `KILN_GITHUB_WEBHOOK_SECRET` to turn it on.
- 3f57edd: Rollouts move issues and file OPS issues (Kiln Tracker WI-18). The server takes the audit sink of Benchdog at `POST /hooks/benchdog`: the first rollout step moves the merged issues of a flag to In release, and `rollout.completed` moves them to Live. A halted rollout or a stale flag files one issue in the team OPS. Operate shows the open issues that Benchdog filed. Kiln sends the client errors and the route timings of each flag variation to Benchdog through `POST /metrics`, for the guards.
- 3f57edd: The Polish tab has the button "Run a round" (FR-27 of the ladders and insights PRD). It copies `/polish-once pr=<n>`, and a toast says "Copied". If Kiln cannot copy the command, a toast says so.
- 35a449b: The sidebar is 314 px wide. A separator on the line of the sidebar and of the inspector resizes each bar: drag it, or use the arrow keys, Home and End. A double click gives the width of the start. Enter, or a drag far under the minimum, stows the bar, and ⌘B or the button of the toolbar shows it again.
- 3f57edd: The stack page at `#/stack/:owner/:repo/:number`. The name of a stack is the title of its PRD when the stack has one plan, else "Stack #n". The page shows four tiles (Plan, Polish, Review and Checks), the pull requests top first, and the plan panel. The plan panel reads the PRD page at the head of the default branch and shows each work item of the stack with the text of its requirements. The label of a stack in the list opens its stack page.
- 3f57edd: The story stick of a plan (Kiln Tracker WI-9), behind the flag `tracker.story-stick`. `#/stick` lists the plans of the knowledge bases of the repos in your stacks. A plan of links.json version 2 shows its work items as bars in points, with the range of each item and of the plan. The demo of the site turns the flag on.
- 3f57edd: Kiln has the Ember Workbench look. The bar is dark, with the Kiln gem, in the PWA and in the desktop app. The page canvas is warm, and links and primary buttons are amber. The Workbench footer is at the end of each page.

## 0.1.0

### Minor Changes

- e9cf435: The first release of Kiln: version 0.1.0 of the app and of the macOS desktop build.
