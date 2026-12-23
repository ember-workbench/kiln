import type Owner from '@ember/owner'
import { fakeForeman, FakeClock } from '@kiln/host'
import { InterviewKind } from 'kiln/enums'
import type ClockService from 'kiln/services/clock'
import type HostService from 'kiln/services/host'
import type InterviewsService from 'kiln/services/interviews'
import { memoryStorage, type default as PreferencesService } from 'kiln/services/preferences'
import { START, storyHost } from 'kiln/stories/seed'

export const STORY_LINE = 'Virtual scroll for long lists'

/**
 * A desktop host that runs Foreman, with the interview of the fixtures (plan "Kiln, pared down",
 * K-5). With `started`, the user started the idea interview, and Foreman asked its question.
 */
export function withInterviews(options: { started?: boolean } = {}) {
  return async ({ owner }: { owner: Owner }): Promise<void> => {
    ;(owner.lookup('service:clock') as ClockService).use(new FakeClock(START))
    ;(owner.lookup('service:preferences') as PreferencesService).use(memoryStorage())
    const host = storyHost()
    host.foreman = fakeForeman()
    await (owner.lookup('service:host') as HostService).use(host)
    if (options.started)
      await (owner.lookup('service:interviews') as InterviewsService).start(
        InterviewKind.Idea,
        STORY_LINE,
      )
  }
}
