// The check of one change of the team document (Kiln Tracker WI-11): each map, each refusal, and
// what each actor may write. The forms and the server use this check.
import { describe, expect, it } from 'vitest'
import type { JsonValue } from '@dovetail-ts/crdt'
import {
  ActorKind,
  checkChange,
  DocProblem,
  SERVER_ACTOR,
  type Actor,
  type MapName,
} from '@kiln/tracker-docs'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [A, B, TYPE, FIELD, RULE] = [id(1), id(2), id(3), id(4), id(5)]

const ana: Actor = { kind: ActorKind.Person, id: 'ana' }
const admin: Actor = { kind: ActorKind.Person, id: 'root' }
const guest: Actor = { kind: ActorKind.Person, id: 'gil' }
const agent: Actor = { kind: ActorKind.Agent, id: 'claude' }
const linear: Actor = { kind: ActorKind.Linear, id: 'linear' }
const github: Actor = { kind: ActorKind.GitHub, id: 'github' }

/** The document after the change, by `<map>/<key>`. */
const DOC: Record<string, JsonValue> = {
  'roles/root': 'admin',
  'roles/gil': 'guest',
  [`types/${TYPE}`]: { name: 'Bug', by: 'root', at: 1 },
  [`fields/${FIELD}`]: { name: 'Size', kind: 'number', options: [], by: 'root', at: 1 },
}

/** The problem of the change of `map/key` from `before` to `after`, by `actor`. */
function check(
  map: MapName,
  key: string,
  after: JsonValue | undefined,
  { actor = ana, before, doc = {} }: { actor?: Actor; before?: JsonValue; doc?: typeof DOC } = {},
) {
  const all = { ...DOC, ...doc }
  return checkChange({ map, key, before, after }, (m, k) => all[`${m}/${k}`], actor)
}

describe('the map team', () => {
  it('takes the settings that Kiln knows, and no other name', () => {
    expect(check('team', 'name', 'Kiln')).toBeNull()
    expect(check('team', 'name', undefined)).toBeNull()
    expect(check('team', 'name', '')).toBe(DocProblem.BadValue)
    expect(check('team', 'color', 'red')).toBe(DocProblem.BadValue)
  })

  it('refuses a name that each object has, such as constructor', () => {
    for (const key of ['constructor', 'toString', 'valueOf', 'hasOwnProperty'])
      expect(check('team', key, { a: 1 }), key).toBe(DocProblem.BadValue)
  })
})
