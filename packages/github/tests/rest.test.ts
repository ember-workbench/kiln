import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { Method, REST } from '@kiln/github'

// Each REST call of Kiln must be in the description of @octokit/openapi 24.0.0, with the fields
// that Kiln reads. This is the check of spike FW-1 for REST: no path comes from memory.
const require = createRequire(import.meta.url)
const description = JSON.parse(
  readFileSync(require.resolve('@octokit/openapi/generated/api.github.com.json'), 'utf8'),
) as {
  paths: Record<string, Record<string, { responses: Record<string, unknown> }>>
  components: { schemas: Record<string, { properties?: Record<string, unknown> }> }
}

describe('the REST calls are in the GitHub description', () => {
  for (const [name, call] of Object.entries(REST))
    it(`${name}: ${call.method} ${call.template}`, () => {
      const operation = description.paths[call.template]?.[call.method.toLowerCase()]
      expect(operation, 'the path and the method').toBeDefined()
      expect(Object.keys(operation!.responses)).toContain(String(call.status))
      for (const [schema, fields] of Object.entries(call.reads))
        for (const field of fields)
          expect(
            description.components.schemas[schema]?.properties,
            `${schema}.${field}`,
          ).toHaveProperty(field)
    })

  it('the path of a call puts each value through encodeURIComponent', () => {
    expect(REST.pullFiles.path('o', 'r/x', 7, 2)).toBe(
      '/repos/o/r%2Fx/pulls/7/files?per_page=100&page=2',
    )
    expect(REST.commit.path('o', 'r', 'abc')).toBe('/repos/o/r/commits/abc')
    expect(REST.merge.path('o', 'r/x', 224)).toBe('/repos/o/r%2Fx/pulls/224/merge')
    expect(REST.merge.method).toBe(Method.Put)
    expect(REST.jobLog.path('o', 'r', 399444496)).toBe('/repos/o/r/actions/jobs/399444496/logs')
    expect(REST.compare.path('o', 'r', '32303eb', 'a'.repeat(40))).toBe(
      `/repos/o/r/compare/32303eb...${'a'.repeat(40)}?per_page=1`,
    )
  })
})
