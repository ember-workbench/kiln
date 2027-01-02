import { getOwner } from '@ember/owner'
import type { KilnHost } from '@kiln/host'

/**
 * The service `kiln-host` of the host app, or null when Kiln is the app. Kiln has no such service
 * of its own, so the lookup finds one only when Kiln runs inside a different app.
 */
export function kilnHostOf(object: object): KilnHost | null {
  return (getOwner(object)?.lookup('service:kiln-host') as KilnHost | undefined) ?? null
}

/**
 * True when a key is for the host app: it took the key, or the focus is on a part of the page that is
 * not of Kiln. With no focus, the target is the body, and the key is for Kiln.
 */
export function isHostKey(app: KilnHost | null, event: KeyboardEvent): boolean {
  if (app === null) return false
  const { target } = event
  const outside =
    target instanceof Element &&
    target !== target.ownerDocument.body &&
    target.closest('.kiln-frame') === null
  return event.defaultPrevented || outside
}
