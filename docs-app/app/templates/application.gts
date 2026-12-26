import { LinkTo } from '@ember/routing'
import WorkbenchFooter from 'docs-app/components/workbench-footer'
import WorkbenchHeader from 'docs-app/components/workbench-header'
import GuidePalette from 'docs-app/guide-palette'
import { GROUPS } from 'docs-app/pages'

/** On a phone the contents start closed, so the page is not under a long list. */
const WIDE = matchMedia('(min-width: 861px)').matches

/**
 * The frame of the guide: the shared Workbench header and footer, the contents in groups, and the
 * page.
 */
<template>
  <div class='guide'>
    <div data-test-kiln-guide-bar class='guide-bar'>
      <WorkbenchHeader />
    </div>
    <GuidePalette />

    <div class='guide-layout'>
      <details class='guide-sidebar' open={{WIDE}}>
        <summary>Contents</summary>
        <nav aria-label='Guide' data-test-kiln-guide-nav>
          <ul>
            {{#each GROUPS as |group|}}
              <li>
                <h2 class='guide-group'>{{group.name}}</h2>
                <ul>
                  {{#each group.pages as |page|}}
                    <li><LinkTo @route={{page.route}}>{{page.name}}</LinkTo></li>
                  {{/each}}
                </ul>
              </li>
            {{/each}}
          </ul>
        </nav>
      </details>
      <main class='guide-main' data-test-kiln-guide-page>
        {{outlet}}
      </main>
    </div>

    <WorkbenchFooter />
  </div>
</template>
