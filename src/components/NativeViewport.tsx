import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

const SURFACE_WIDTH = 377
const SURFACE_HEIGHT = 836

export default function NativeViewport({ children, background, label }: { children: ReactNode; background: string; label: string }) {
  const viewport = useRef<HTMLDivElement>(null)
  // Unmeasured until the first layout, so the specimen mounts once at its real scale.
  const [scale, setScale] = useState<number | null>(null)

  useLayoutEffect(() => {
    const element = viewport.current!
    const fit = () => setScale(Math.min(element.clientWidth / SURFACE_WIDTH, element.clientHeight / SURFACE_HEIGHT))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return <div className="native-viewport" ref={viewport} style={{ background, '--native-scale': scale ?? 1 } as CSSProperties}>
    {scale !== null && <div className="native-surface" tabIndex={-1} role="region" aria-label={label}>{children}</div>}
  </div>
}
