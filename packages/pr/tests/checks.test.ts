import { describe, expect, it } from 'vitest'
import { jobLog, prNode } from '@kiln/host'
import { checksOf, logTail, JobState, AnnotationLevel } from '@kiln/pr'

describe('checksOf (FR-11)', () => {
  it('groups the jobs by workflow, with the failed job first and a summary', () => {
    const checks = checksOf(prNode(229))

    expect(checks.summary).toBe('1 failing, 3 passed')
    expect(checks.groups.map(group => group.workflow)).toEqual(['CI'])
    expect(checks.groups[0]!.jobs.map(job => [job.name, job.state])).toEqual([
      ['test / unit (node 24)', JobState.Failed],
      ['lint', JobState.Passed],
      ['test / unit (node 22)', JobState.Passed],
      ['typecheck', JobState.Passed],
    ])
    expect(checks.groups[0]!.jobs[0]).toMatchObject({
      id: 9001,
      url: 'https://github.com/ember-workbench/ember-lattice/actions/runs/7001/job/9001',
      annotations: [
        {
          path: 'packages/virtual/tests/measure.test.ts',
          line: 40,
          level: AnnotationLevel.Failure,
          title: 'measure > reads the size of a row',
          message: 'AssertionError: expected 0 to be 32',
        },
      ],
    })
  })

  it('counts a job that runs as pending', () => {
    expect(checksOf(prNode(231)).summary).toBe('1 pending, 3 passed')
  })

  it('puts a commit status in the group "Commit statuses"', () => {
    const node = prNode(226)
    node.statusCheckRollup!.contexts.nodes.push({
      __typename: 'StatusContext',
      context: 'netlify/deploy-preview',
      state: 'SUCCESS',
      description: 'Deploy preview ready',
      targetUrl: 'https://example.netlify.app',
      createdAt: '2026-12-04T08:40:00Z',
    })

    const checks = checksOf(node)

    expect(checks.groups.map(group => group.workflow)).toEqual(['CI', 'Commit statuses'])
    expect(checks.groups[1]!.jobs[0]).toMatchObject({
      name: 'netlify/deploy-preview',
      state: JobState.Passed,
      id: null,
    })
  })
})

describe('logTail', () => {
  it('gives the last 200 lines, with no time stamp and no colour codes', () => {
    const tail = logTail(jobLog(250))

    expect(tail).toHaveLength(200)
    expect(tail[0]).toBe('step 51 ok')
    expect(tail.at(-1)).toBe('##[error]Process completed with exit code 1.')
  })
})
