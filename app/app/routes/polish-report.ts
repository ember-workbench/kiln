import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { reportPage, type ReportPage } from '@kiln/stacks'
import type { PrFrame } from '@kiln/pr'
import type HostService from 'kiln/services/host'
import type PrFrameService from 'kiln/services/pr-frame'
import type { PrRef } from 'kiln/services/pr-frame'
import type StackListService from 'kiln/services/stack-list'
import type { ReportRead } from 'kiln/services/stack-list'

/** The polish report of one round: the pull request, its rounds, and the read of the page. */
export interface PolishReportModel {
  ref: PrRef
  round: number
  /** The pull request, or null when Kiln cannot read it. */
  frame: PrFrame | null
  /** The round numbers of the ladder, first round first. */
  rounds: number[]
  /** The report page of the round in the knowledge base, or null. */
  report: ReportPage | null
  read: ReportRead
}

export interface Params {
  owner: string
  repo: string
  number: string
  round: string
}

const failed = (message: string): ReportRead => ({ text: null, message })

/**
 * The polish report of a round (FR-16 of the ladders and insights PRD, board PolishReport). The
 * route reads the pull request, its ladder, and the report page of the round from the knowledge
 * base, at the head commit of the pull request. With no account, the page shows the list.
 */
export default class PolishReportRoute extends Route<PolishReportModel | null> {
  @service declare host: HostService
  @service declare router: RouterService
  @service('pr-frame') declare prFrame: PrFrameService
  @service('stack-list') declare stackList: StackListService

  override async model(raw: Record<string, unknown>): Promise<PolishReportModel | null> {
    if (!this.host.ready) {
      void this.router.replaceWith('index')
      return null
    }
    return loadPolishReport(this.stackList, this.prFrame, raw as unknown as Params)
  }
}

/**
 * Reads the pull request, its ladder, and the report page of the round, at the head commit of the
 * pull request. The route and the Jig story use it.
 */
export async function loadPolishReport(
  stackList: StackListService,
  prFrame: PrFrameService,
  params: Params,
): Promise<PolishReportModel> {
  const number = Number(params.number)
  const round = Number(params.round)
  const ref = { owner: params.owner, repo: params.repo, number }
  const repo = `${ref.owner}/${ref.repo}`
  const base = { ref, round, frame: null, rounds: [], report: null }
  if (stackList.list === null) await stackList.load()
  else if (!stackList.fresh) void stackList.load()
  await prFrame.open(ref)
  const frame = prFrame.current ? prFrame.frame : null
  if (frame === null)
    return { ...base, read: failed(prFrame.error ?? `Kiln cannot read #${number}.`) }
  const pr = stackList.memberOf(repo, number)?.member.pr ?? frame.pr
  await stackList.readLadder(pr)
  const rungs = stackList.ladderOf(pr)?.rungs ?? []
  const found = { ...base, frame, rounds: rungs.map(rung => rung.round) }
  const rung = rungs.find(item => item.round === round)
  if (rung === undefined)
    return { ...found, read: failed(`#${number} has no polish round ${round}.`) }
  return { ...found, ...(await readRound(stackList, { repo, frame }, rung)) }
}

/** The report page of a round in the knowledge base, and its read at the head commit. */
async function readRound(
  stackList: StackListService,
  { repo, frame }: { repo: string; frame: PrFrame },
  { round, url }: { round: number; url: string },
): Promise<Pick<PolishReportModel, 'report' | 'read'>> {
  const links = stackList.repoLinks.get(repo)
  const report = links?.state === 'ok' ? reportPage(links.docs, url) : null
  if (report === null)
    return {
      report,
      read: failed(`The report of round ${round} is not a page of the knowledge base.`),
    }
  return {
    report,
    read: await stackList.readReport(repo, frame.pr.number, frame.pr.headOid, report.path),
  }
}
