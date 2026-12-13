import { PWA } from '@kiln/host'
import { harnessedInsightsHost } from 'kiln/stories/seed'

/**
 * The data set of the board InsightsCoder: Stack #5 of ember-workbench/harnessed, the draft insight pull
 * request #147, and the 4 groups of links.json: open, listed, measured and dismissed.
 */
export const insightsHost = () => harnessedInsightsHost()

/** The PWA host of the same data set. */
export const insightsPwaHost = () => harnessedInsightsHost(PWA)

export const REPO = 'ember-workbench/harnessed'
