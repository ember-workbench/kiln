import { LinkTo } from '@ember/routing'
import WorkbenchFooter from 'docs-app/components/workbench-footer'
import GuidePalette from 'docs-app/guide-palette'
import { APP, DEMO, DOCS, GROUPS, REPO, SITE } from 'docs-app/pages'

const LOGO = `${import.meta.env.BASE_URL}logo.svg`

/**
 * The frame of the guide: the bar of the Kiln site (ember-workbench.dev/BRAND.md, section 2), the
 * contents in groups, the page and the Workbench footer.
 */
<template>
  <div class='guide'>
    <nav aria-label='Site' class='site-nav' data-test-kiln-guide-bar>
      <div class='container'>
        <a class='brand' href={{SITE}}>
          <img src={{LOGO}} alt='' width='28' height='28' />
          Kiln
        </a>
        <ul>
          <li><GuidePalette /></li>
          <li><a href='{{SITE}}guide/' aria-current='page'>Guide</a></li>
          <li><a href={{DEMO}}>Demo</a></li>
          <li class='wide-only'><a href={{DOCS}}>Docs</a></li>
          <li class='wide-only'><a href={{REPO}}>GitHub</a></li>
          <li><a class='bar-action' href={{APP}}>Open Kiln</a></li>
        </ul>
      </div>
    </nav>

    <div class='guide-layout'>
      <nav aria-label='Guide' class='guide-nav' data-test-kiln-guide-nav>
        {{#each GROUPS as |group|}}
          <h2 class='guide-group'>{{group.name}}</h2>
          <ul>
            {{#each group.pages as |page|}}
              <li><LinkTo @route={{page.route}}>{{page.name}}</LinkTo></li>
            {{/each}}
          </ul>
        {{/each}}
      </nav>
      <main class='guide-main' data-test-kiln-guide-page>
        {{outlet}}
      </main>
    </div>

    <WorkbenchFooter />
  </div>
</template>
