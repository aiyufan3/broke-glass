import { EllipsisVertical, Share, SquarePlus } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { browserStorage } from '../state/persist'

/** The offer Chrome, Edge and Samsung Internet hand a page they would install. index.html keeps it from the first moment. */
type InstallOffer = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

declare global {
  interface Window {
    /** The offer kept by index.html, which drops it once the lab is installed. */
    installOffer?: InstallOffer
    /** The lab was opened on a plate: index.html notes it before anything has loaded. */
    installSeen?: boolean
  }
}

/** How this browser installs the lab: its own prompt, or steps in its own menus. */
type Way = 'offer' | 'ios' | 'mac' | 'menu'

const KEY = 'broke-glass/install'

/** How the lab installs here, or null: it is installed already, or this browser cannot install it. */
function wayHere(): Way | null {
  if (matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) return null
  if (window.installOffer) return 'offer'
  const agent = navigator.userAgent
  // Safari, and Chrome, Edge and Firefox on an iPhone or iPad, add to the Home Screen from their Share menus, and all
  // of them name Safari in their agent. An app's own web view (Instagram, Facebook, WeChat) does not, and has no such
  // menu. An iPad asks for desktop pages, so its Safari names a Mac; the touch screen gives it away.
  if ((/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) && /Safari\//.test(agent)) return 'ios'
  // Safari adds a web app to the Dock on macOS Sonoma and later. Safari 26 runs only there; Safari 17 and 18 also run on
  // Ventura and Monterey, which cannot, and an agent does not say which macOS it is on.
  const safari = /Macintosh/.test(agent) && !/Chrome|Chromium|Firefox|Edg|OPR/.test(agent) && /Version\/(\d+)/.exec(agent)
  if (safari && Number(safari[1]) >= 26) return 'mac'
  if (/Android/.test(agent) && /Firefox/.test(agent)) return 'menu'
  return null
}

/** Asked once and answered: the sheet does not open by itself again. */
function answered() {
  try { return !!browserStorage()?.getItem(KEY) } catch { return true }
}

function answer() {
  try { browserStorage()?.setItem(KEY, 'asked') } catch { /* storage refused: it may ask again on another visit */ }
}

/**
 * An offer can come at any moment, before this module has loaded or between a render and its effects:
 * index.html keeps it, and the way is read again whenever one comes or the lab is installed.
 */
function subscribe(change: () => void) {
  const installed = () => {
    window.installOffer = undefined
    answer()
    change()
  }
  addEventListener('beforeinstallprompt', change)
  addEventListener('appinstalled', installed)
  return () => {
    removeEventListener('beforeinstallprompt', change)
    removeEventListener('appinstalled', installed)
  }
}

/**
 * A plate has been on show since the lab loaded. A reader who opened the lab on a plate, or opened one before this
 * module had loaded, has it noted by index.html or in the URL.
 */
let seen = location.hash !== '' || !!window.installSeen
/** The sheet has opened by itself on this visit. */
let offered = false

const steps: Record<Exclude<Way, 'offer'>, [string, React.ReactNode][]> = {
  ios: [
    ['Share', <>Tap <b>Share</b> <Share aria-hidden="true" /> in the toolbar, or in the browser’s <b>⋯</b> menu.</>],
    ['Add', <>Choose <b>Add to Home Screen</b> <SquarePlus aria-hidden="true" />, then <b>Add</b>.</>],
  ],
  mac: [
    ['Dock', <>In Safari’s menu bar, choose <b>File › Add to Dock…</b></>],
    ['Add', <>Click <b>Add</b>.</>],
  ],
  menu: [
    ['Menu', <>Open Firefox’s menu <EllipsisVertical aria-hidden="true" />.</>],
    ['Install', <>Tap <b>Add app to Home screen</b> or <b>Install</b>.</>],
  ],
}

/**
 * The lab as an app. On the index, an entry opens a sheet that says what installing gives and how this
 * browser does it: its own prompt where it offers one, the steps in its menus where it does not. The
 * sheet also opens by itself, once, when the reader comes back to the index from a plate.
 */
export default function Install() {
  const way = useSyncExternalStore(subscribe, wayHere, () => null)
  const [open, setOpen] = useState(false)
  const sheet = useRef<HTMLDialogElement>(null)
  const entry = useRef<HTMLButtonElement>(null)
  /** The press that ends in a click on the backdrop began there too: a selection dragged out of the card does not close it. */
  const pressed = useRef(false)

  // A plate on show is named in the URL's hash. Back on the index after one, the lab offers itself once, when the plate
  // has gone home and the reader has been still for a second: a render, a tap or a key in between starts the wait again,
  // so the sheet never takes a press meant for the index.
  useEffect(() => {
    const note = () => { if (location.hash) seen = true }
    note()
    // Back on the index with nothing to offer yet, the return is spent: an offer that comes later shows only the entry,
    // and the sheet waits for the next return from a plate.
    if (!location.hash && !way) seen = false
    if (location.hash || !seen || offered || !way || answered()) return note
    let timer = 0
    const wait = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => setOpen(true), 1000)
    }
    wait()
    addEventListener('pointerdown', wait, true)
    addEventListener('keydown', wait, true)
    return () => {
      clearTimeout(timer)
      removeEventListener('pointerdown', wait, true)
      removeEventListener('keydown', wait, true)
      note()
    }
  })

  useEffect(() => {
    const dialog = sheet.current
    if (!open || !dialog || dialog.open) return
    // Opened either way, by itself or from the entry, it does not open by itself again on this visit.
    offered = true
    dialog.showModal()
    // The sheet is read from its title, not from a button that would close it unread. Chromium focuses the title by
    // itself, as the sheet's first focusable element; an engine that picks the first button is told.
    dialog.querySelector<HTMLElement>('h2')?.focus()
  }, [open])

  async function install() {
    const offer = window.installOffer
    // An offer is good for one prompt.
    window.installOffer = undefined
    try {
      await offer?.prompt()
      if ((await offer?.userChoice)?.outcome === 'accepted') answer()
    } catch { /* the browser withdrew it */ }
    // Closing renders the entry again, which reads the way afresh: without the offer, it goes, so the focus moves on to
    // the plates rather than falling to the page.
    sheet.current?.close()
    document.querySelector<HTMLElement>('.plate')?.focus({ preventScroll: true })
  }

  if (!way) return null
  return <>
    <button ref={entry} className="install-entry" type="button" onClick={() => setOpen(true)}>Install the lab</button>
    {/* Keys stay in the sheet while it is open: a digit does not open a plate behind it. */}
    <dialog ref={sheet} className="install-sheet" aria-labelledby="install-title" aria-describedby={way === 'offer' ? 'install-gives' : 'install-gives install-steps'}
      onClose={() => { setOpen(false); answer() }} onKeyDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => { pressed.current = event.target === event.currentTarget }}
      onClick={(event) => { if (pressed.current && event.target === event.currentTarget) event.currentTarget.close() }}>
      <div className="install-card">
        <header className="install-head">
          <img src="./icon-192.png" alt="" width="52" height="52" />
          <div>
            <p className="lab-kicker">Next-Era Y3K</p>
            <h2 id="install-title" tabIndex={-1}>Install broke-glass</h2>
          </div>
        </header>
        <p id="install-gives" className="install-gives">It opens on its own, without the browser around it, on the lab’s ink, and starts offline from then on.</p>
        {way !== 'offer' && <ol id="install-steps" className="install-steps" role="list">
          {steps[way].map(([key, text]) => <li key={key}><span>{text}</span></li>)}
        </ol>}
        <div className="install-actions">
          <button type="button" onClick={() => sheet.current?.close()}>{way === 'offer' ? 'Not now' : 'Got it'}</button>
          {way === 'offer' && <button type="button" className="install-go" onClick={() => void install()}>Install</button>}
        </div>
      </div>
    </dialog>
  </>
}
