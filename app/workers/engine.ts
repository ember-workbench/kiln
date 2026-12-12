// The engine of the stick for a job on the page, when the browser refuses the Web Worker. It is
// outside app/, and services/stick-range.ts imports it only when such a job runs, so the engine
// stays out of the scripts of the page (rebuild NFR-1).
export { outlookOf, simulateStick } from '@kiln/tracker'
