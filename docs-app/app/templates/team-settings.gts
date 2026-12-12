import { LinkTo } from '@ember/routing'
import GuideStatus from 'docs-app/components/guide-status'

/** Issue types, custom fields, templates and rules (FR-29, WI-26). */
<template>
  <article class='guide-prose'>
    <h1>Types, fields, templates and rules</h1>
    <GuideStatus @state='In progress'>
      Issue types, custom fields, templates and rules are built, behind the flag tracker.parity. The
      server is not deployed, so the rules do not run yet.
    </GuideStatus>
    <p>
      Each team has its own issue types, custom fields, templates and rules. They are in the team
      document, so they co-edit live and work offline, as the issues do.
    </p>

    <h2>Who changes them</h2>
    <p>
      Only an admin of the team adds a type, a field, a template or a rule. Each other member reads
      them. The team document refuses the change of a person who is not an admin, in the app and on
      the server. To make a person an admin, see
      <LinkTo @route='teams-roles'>Teams, roles and webhooks</LinkTo>.
    </p>

    <h2>Open the settings</h2>
    <ol>
      <li>Open <strong>Issues</strong>.</li>
      <li>Click <strong>Settings</strong> in the head of the page.</li>
      <li>Choose a tab:
        <strong>Types</strong>,
        <strong>Fields</strong>,
        <strong>Templates</strong>
        or
        <strong>Rules</strong>.</li>
    </ol>

    <h2>Custom fields</h2>
    <p>A custom field has a name and a kind. Kiln checks each value by its kind:</p>
    <ul>
      <li><strong>Text</strong>: 1 to 500 characters.</li>
      <li><strong>Number</strong>: a number.</li>
      <li><strong>Date</strong>: a date as YYYY-MM-DD.</li>
      <li><strong>Select</strong>: one of the options of the field. Give the options with commas.</li>
      <li><strong>Url</strong>: an https link.</li>
    </ul>
    <p>
      The issue panel has the form
      <strong>Fields</strong>: the type of the issue and each custom field. Click
      <strong>Save the fields</strong>. The form shows a bad value under its field, and writes
      nothing. Clear a field to remove its value.
    </p>
    <p>
      To show only the issues with one value, use
      <strong>Field filter</strong>
      in the tools of the view. A saved view keeps this filter.
    </p>

    <h2>Templates</h2>
    <p>
      A template gives a new issue its type and the start of its title. On the
      <strong>Templates</strong>
      tab, choose a template, type the title, and click
      <strong>Make the issue</strong>.
    </p>

    <h2>Rules</h2>
    <p>
      A rule sets one field when an issue moves to a state. For example: when an issue moves to In
      review, set the assignee to the reviewer. A rule can set the assignee, the priority or the
      type, or add a label.
    </p>
    <ul>
      <li>The server runs the rules after each change of the team, as the server.</li>
      <li>A rule runs one time for each move. A later edit of the field stays.</li>
      <li>A rule does not run for the moves before the rule was saved.</li>
      <li>A rule never sets the state, so a rule cannot start another rule.</li>
    </ul>
  </article>
</template>
