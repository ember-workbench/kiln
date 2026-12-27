import { LinkTo } from '@ember/routing'
import { APP } from 'docs-app/pages'
import { Alert } from '@ember-joinery/ember'

/** How to get the desktop app. */
<template>
  <article class='guide-prose'>
    <h1>Install the desktop app</h1>
    <p>
      The desktop app of Kiln is an Electron app. It uses the accounts of the GitHub CLI (<code
      >gh</code>) on your computer, or the Kiln GitHub App.
    </p>

    <Alert role='status' as |notice|>
      <notice.Title>For a Mac with Apple silicon</notice.Title>
      <notice.Description>
        The desktop app is for a Mac with an Apple chip. On each other computer, use the
        <a href={{APP}}>PWA</a>.
      </notice.Description>
    </Alert>

    <h2>Get a release</h2>
    <p>Each release of the desktop app goes on the Releases page of the repo.</p>
    <ol>
      <li>
        Open
        <a
          href='https://github.com/ember-workbench/kiln/releases'
        >github.com/ember-workbench/kiln/releases</a>.
      </li>
      <li>Download the <code>.dmg</code> file from the newest release.</li>
      <li>Open the file, and install Kiln.</li>
    </ol>

    <h2>Next</h2>
    <p><LinkTo @route='sign-in'>Sign in</LinkTo> to GitHub.</p>
  </article>
</template>
