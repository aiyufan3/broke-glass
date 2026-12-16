import { EllipsisVertical, Share, SquarePlus } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { browserStorage } from '../state/persist'

/** The offer Chrome, Edge and Samsung Internet hand a page they would install. index.html keeps it from the first moment. */
type InstallOffer = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

declare global {
  interface Window { installOffer?: InstallOffer }
}

/** How this browser installs the lab: its own prompt, or steps in its own menus. */
type Way = 'offer' | 'ios' | 'mac' | 'menu'

const KEY = 'broke-glass/install'

/** How the lab installs here, or null: it is installed already, or this browser cannot install it. */
function wayHere(): Way | null {
  if (matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) return null
  if (window.installOffer) return 'offer'
  const agent = navigator.userAgent
  // Every browser on an iPhone or iPad adds to the Home Screen from its Share menu. An iPad asks for
  // desktop pages, so its Safari names a Mac; the touch screen gives it away.
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return 'ios'
  // Safari 17 and later adds a web app to the Dock.
  const safari = /Macintosh/.test(agent) && !/Chrome|Chromium|Firefox|Edg|OPR/.test(agent) && /Version\/(\d+)/.exec(agent)
  if (safari && Number(safari[1]) >= 17) return 'mac'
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
 * A plate has been on show since the lab loaded. A reader quick enough to open one before this module
 * has loaded has it in the URL as it does.
 */
let seen = location.hash !== ''
/** The sheet has opened by itself on this visit. */
let offered = false

const steps: Record<Exclude<Way, 'offer'>, [string, React.ReactNode][]> = {
  ios: [
    ['Share', <>Tap <b>Share</b> <Share aria-hidden="true" /> in Safari’s toolbar, or in its <b>⋯</b> menu.</>],
    ['Add', <>Choose <b>Add to Home Screen</b> <SquarePlus aria-hidden="true" />, then <b>Add</b>.</>],
  ],
  mac: [
    ['Dock', <>In Safari’s menu bar, choose <b>File › Add to Dock…</b></>],
    ['Add', <>Click <b>Add</b>.</>],
  ],
  menu: [
    ['Menu', <>Open Firefox’s menu <EllipsisVertical aria-hidden="true" />.</>],
    ['Install', <>Tap <b>Install</b> or <b>Add to Home screen</b>.</>],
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

  // A plate on show is named in the URL's hash. Back on the index after one, the lab offers itself once,
  // when the plate has gone home: every render in between waits a little longer.
  useEffect(() => {
    const note = () => { if (location.hash) seen = true }
    note()
    if (location.hash || !seen || offered || !way || answered()) return note
    const timer = setTimeout(() => {
      offered = true
      setOpen(true)
    }, 1000)
    return () => {
      clearTimeout(timer)
      note()
    }
  })

  useEffect(() => {
    const dialog = sheet.current
    if (open && dialog && !dialog.open) dialog.showModal()
  }, [open])

  async function install() {
    const offer = window.installOffer
    // An offer is good for one prompt.
    window.installOffer = undefined
    try {
      await offer?.prompt()
      if ((await offer?.userChoice)?.outcome === 'accepted') answer()
    } catch { /* the browser withdrew it */ }
    // Closing renders the entry again, which reads the way afresh: without the offer, it goes.
    sheet.current?.close()
  }

  if (!way) return null
  return <>
    <button ref={entry} className="install-entry" type="button" onClick={() => setOpen(true)}>Install the lab</button>
    <dialog ref={sheet} className="install-sheet" aria-labelledby="install-title" aria-describedby="install-gives"
      onClose={() => { setOpen(false); answer() }}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close() }}>
      <div className="install-card">
        <header className="install-head">
          <img src="./icon-192.png" alt="" width="52" height="52" />
          <div>
            <p className="lab-kicker">Next-Era Y3K</p>
            <h2 id="install-title">Install broke-glass</h2>
          </div>
        </header>
        <p id="install-gives" className="install-gives">It opens on its own, without the browser around it, on the lab’s ink, and starts offline from then on.</p>
        {way !== 'offer' && <ol className="install-steps">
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
