/**
 * A swipe that starts on a slider and turns out to be a scroll: Chrome moves the slider as the finger lands, before it
 * knows, then cancels the pointer once it does. The slider is put back, through the input event its owner listens to,
 * so a Design DNA setting or a playhead is not changed, let alone saved, by reading down the page. Only a move the
 * browser made under the finger is undone: a playing seek bar that its owner moved on meanwhile is left where it is.
 * Loaded just after the first script, which it does not need to be part of.
 */
let held: [HTMLInputElement, string, number] | undefined
let moved = false
addEventListener('pointerdown', ({ target, pointerId }) => {
  held = target instanceof HTMLInputElement && target.type === 'range' ? [target, target.value, pointerId] : undefined
  moved = false
}, true)
// The browser's own move arrives as a trusted input event; the owner's re-render and this guard's put-back do not.
addEventListener('input', (event) => { if (event.isTrusted && event.target === held?.[0]) moved = true }, true)
addEventListener('pointercancel', ({ pointerId }) => {
  if (!held || !moved || held[2] !== pointerId || held[0].value === held[1]) return
  const [input, value] = held
  // Past React's own record of the value, so that it sees the change and calls the slider's owner.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}, true)

export {}
