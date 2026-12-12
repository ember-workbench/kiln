import Service from '@ember/service'
import { waitForPromise } from '@ember/test-waiters'
import { toast } from '@ember-joinery/ember'

type Write = (text: string) => Promise<void>

/**
 * The clipboard of the page. In the desktop app, the main process allows only this write
 * (`clipboard-sanitized-write`). A test gives its own write, so no test uses the real clipboard.
 */
export default class ClipboardService extends Service {
  #write: Write = text => navigator.clipboard.writeText(text)

  use(write: Write): void {
    this.#write = write
  }

  write(text: string): Promise<void> {
    return this.#write(text)
  }

  /** Copies a command, then says "Copied" or that the copy failed in a toast (FR-27). */
  copy(text: string): Promise<void> {
    return waitForPromise(
      this.write(text).then(
        () => toast('Copied'),
        () => toast.error('Kiln could not copy the command'),
      ),
    ).then(() => {})
  }
}

declare module '@ember/service' {
  interface Registry {
    clipboard: ClipboardService
  }
}
