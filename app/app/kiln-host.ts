import { getOwner } from '@ember/owner'
import type { KilnHost } from '@kiln/host'

/**
 * The service `kiln-host` of the host app, or null when Kiln is the app. Kiln has no such service
 * of its own, so the lookup finds one only when Kiln runs inside a different app.
 */
export function kilnHostOf(object: object): KilnHost | null {
  return (getOwner(object)?.lookup('service:kiln-host') as KilnHost | undefined) ?? null
}
