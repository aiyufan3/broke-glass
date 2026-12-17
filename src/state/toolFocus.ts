import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { modules } from '../data/osData'
import type { ModuleId } from '../data/osData'

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** The last press was a finger's or a pen's: a field focused now would raise a keyboard nobody asked for. */
let fingered = false
if (typeof window !== 'undefined') {
  addEventListener('pointerdown', (event) => { fingered = event.pointerType !== 'mouse' }, true)
  addEventListener('keydown', () => { fingered = false }, true)
}
export const byFinger = () => fingered

/**
 * Focuses an element without the browser scrolling on its own, then brings it into view, as little as it takes,
 * when it is off the screen. It is laid out first: WebKit scrolls to a field focused before its first layout,
 * whatever preventScroll says.
 */
export function focusInView(element: HTMLElement | null | undefined) {
  element?.getBoundingClientRect()
  element?.focus({ preventScroll: true })
  // 'nearest' does nothing to an element already in view.
  element?.scrollIntoView({ block: 'nearest' })
}

function reachable(element: Element | null): element is HTMLElement {
  return element instanceof HTMLElement && element.isConnected && !element.closest('[inert]') && element.matches(FOCUSABLE)
}

type Find = {
  /** Selector of the open tool's root, inside the host. */
  tool: string
  /** Selector of the controls that open a module from the home state: one per module, in registry order. */
  launchers: string
}

/**
 * The keyboard contract every paradigm keeps, whatever its geometry: opening a tool moves focus
 * into it, and closing it returns focus to the control the operator opened it from, or to that
 * module's launcher. Nothing is shared but the rule; each paradigm says where its tool and launchers are.
 */
export function useToolFocus(host: RefObject<HTMLElement | null>, active: ModuleId | null, interactive: boolean, find: Find) {
  const latest = useRef(find)
  const shown = useRef<ModuleId | null>(null)
  const origin = useRef<HTMLElement | null>(null)
  const mounted = useRef(false)
  useEffect(() => { latest.current = find })

  // Whatever held focus inside the paradigm before a tool opened is where closing it leads back to.
  useEffect(() => {
    const element = host.current
    if (!element || !interactive) return
    const remember = (event: FocusEvent) => {
      // A tool's own controls take focus as it mounts, before this hook has seen it open; they are not an origin.
      if (!shown.current && event.target instanceof HTMLElement && !event.target.closest(latest.current.tool)) origin.current = event.target
    }
    element.addEventListener('focusin', remember)
    return () => element.removeEventListener('focusin', remember)
  }, [host, interactive])

  useEffect(() => {
    const before = shown.current
    const first = !mounted.current
    mounted.current = true
    shown.current = active
    const root = host.current
    // A paradigm that mounts with a tool already open leaves focus where it is: the operator is switching
    // paradigms, not opening a tool, and the number keys must keep working.
    if (!interactive || !root || before === active || first) return
    const focused = document.activeElement
    const tool = active ? root.querySelector<HTMLElement>(latest.current.tool) : null
    // Into the tool: its command prompt if it has one, otherwise its first button. Never a text field the operator
    // did not ask for, which would raise a keyboard on touch and swallow shortcuts: a tool opened by a finger is read.
    const usable = tool ? [...tool.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((element) => !element.closest('[inert]')) : []
    const entry = usable.find((element) => !fingered && element.matches('[data-os-command]')) ?? usable.find((element) => element.matches('button')) ?? usable[0]
    // A command prompt that outlives the tool (QuantumOS) keeps the focus it is being typed in, and stays in view.
    const typing = focused instanceof HTMLElement && focused.matches('[data-os-command]') && reachable(focused) && !tool?.contains(focused)
    // A tool opened at the foot of a plate taller than the screen is brought up into view, as little as it takes;
    // one taller than the screen itself shows its entry, the first of its controls. A tool that opens by growing and
    // moving, as StrataOS's gallery does, is brought into view once more when it has opened, unless the reader has
    // pressed a key or the screen since, or the tool or the paradigm has gone.
    let stop = () => {}
    if (tool && !typing) {
      const bring = () => (tool.getBoundingClientRect().height > innerHeight ? entry : tool)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
      bring()
      const last = setTimeout(bring, 1500)
      stop = () => clearTimeout(last)
      for (const type of ['keydown', 'pointerdown']) addEventListener(type, stop, { capture: true, once: true })
    }
    const place = () => {
      // Focus that the operator has placed outside the paradigm, on the lab's own controls, is theirs to keep. The frame
      // around it is not such a place: Safari and Firefox on a Mac give a click's focus to the screen, not the button.
      if (focused instanceof HTMLElement && !focused.contains(root) && !root.contains(focused)) return
      if (active) {
        if (!tool || tool.contains(focused) || typing) return
        // Laid out before it is focused, as a prompt that takes the focus does (useCommandLine's takeFocus): WebKit
        // scrolls to a field focused before its first layout, whatever preventScroll says.
        entry?.getBoundingClientRect()
        entry?.focus({ preventScroll: true })
        return
      }
      if (!before) return
      // Back to where the operator came from, unless that was another module's launcher: a tool that was
      // reached from inside another one closes onto its own launcher.
      const all = [...root.querySelectorAll<HTMLElement>(latest.current.launchers)]
      const launcher = all[modules.findIndex((module) => module.id === before)] ?? null
      const from = origin.current
      const back = reachable(from) && (from === launcher || !all.includes(from)) ? from : launcher
      back?.focus({ preventScroll: true })
      if (document.activeElement !== back) launcher?.focus({ preventScroll: true })
    }
    place()
    return stop
  }, [host, active, interactive])
}
