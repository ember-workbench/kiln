import Service from '@ember/service'

/** The interviews run only in the desktop app: here, the sidebar has none. */
export default class InterviewsService extends Service {
  list = []
  port = null
}
