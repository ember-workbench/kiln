// The page is dark, so the live demo in its frame (the same origin) gets the dark theme of Kiln
// too. The demo keeps its own switch: this page changes nothing in the storage of the demo.
const frame = document.querySelector('.demo-frame iframe')
const dark = () => {
  try {
    frame.contentDocument.documentElement.classList.add('dark')
  } catch {
    // The browser blocks the frame: the demo keeps the theme of the system.
  }
}
frame.addEventListener('load', dark)
