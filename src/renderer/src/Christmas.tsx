import { useEffect, useRef } from 'react'

/**
 * Gentle snowfall drawn behind the app (panels are opaque, so it only shows in
 * the background gaps, never over lyrics). Off for reduced motion, paused when
 * the window is hidden.
 */
export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')!
    let w = 0, h = 0, raf = 0, last = performance.now()
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      w = window.innerWidth; h = window.innerHeight
      canvas.width = w * dpr; canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const flakes = Array.from({ length: 110 }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.8 + Math.random() * 1.8,
      vy: 12 + Math.random() * 22,
      sway: Math.random() * Math.PI * 2,
      a: 0.25 + Math.random() * 0.5
    }))
    const frame = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      ctx.clearRect(0, 0, w, h)
      ctx.fillStyle = getComputedStyle(canvas).color
      for (const f of flakes) {
        f.y += f.vy * dt
        f.sway += dt * 0.8
        f.x += Math.sin(f.sway) * 10 * dt
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w }
        ctx.globalAlpha = f.a
        ctx.beginPath()
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2)
        ctx.fill()
      }
      raf = requestAnimationFrame(frame)
    }
    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame) }
    }
    raf = requestAnimationFrame(frame)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <canvas ref={ref} className="snowfall" aria-hidden="true" />
}

/** A Santa hat that sits on top of the logo. */
export function SantaHat({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 42 34" aria-hidden="true">
      <defs>
        <linearGradient id="santa-red" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f0444f" />
          <stop offset="1" stopColor="#a8121e" />
        </linearGradient>
      </defs>
      <path d="M6 25 C8 13 16 4 26 4 C33 4 37 9 38 16 C36 13 33 12 31 13 C32 17 33 21 34 25 Z" fill="url(#santa-red)" />
      <path d="M18 7 C14 11 11 17 10 24" stroke="#fff" strokeOpacity=".18" strokeWidth="2" fill="none" strokeLinecap="round" />
      <rect x="3" y="22.5" width="34" height="8.5" rx="4.25" fill="#f7f4ef" />
      <rect x="3" y="27" width="34" height="4" rx="2" fill="#d9d3ca" opacity=".55" />
      <circle cx="38" cy="17.5" r="3.8" fill="#f7f4ef" />
    </svg>
  )
}

/**
 * A faint silhouette nativity for the footer: three magi walking in from the
 * left, the stable and manger, and the star above it.
 */
export function Nativity() {
  return (
    <svg className="nativity" viewBox="0 0 420 56" aria-hidden="true">
      <defs>
        <radialGradient id="nativity-star-glow">
          <stop offset="0" stopColor="#ffd77a" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffd77a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="nativity-beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd77a" stopOpacity=".35" />
          <stop offset="1" stopColor="#ffd77a" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="nativity-babyglow">
          <stop offset="0" stopColor="#ffd77a" stopOpacity=".45" />
          <stop offset="1" stopColor="#ffd77a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* the star and its light falling on the stable */}
      <path d="M337.5 9 L342.5 9 L351 22 L329 22 Z" fill="url(#nativity-beam)" />
      <circle cx="340" cy="6" r="9" fill="url(#nativity-star-glow)" className="nativity-twinkle" />
      <path d="M340 0 L341.3 4.7 L346 6 L341.3 7.3 L340 12 L338.7 7.3 L334 6 L338.7 4.7 Z" fill="#ffd77a" />

      <g className="nativity-shadow">
        {/* the ground */}
        <path d="M0 56 L0 53 Q110 50.5 220 52 T420 52.5 L420 56 Z" className="nativity-ground" />

        {/* three magi, walking towards the stable */}
        <Magus x={92} scale={0.92} gift="box" />
        <Magus x={128} scale={1.04} gift="urn" />
        <Magus x={166} scale={0.96} gift="box" staff />

        {/* the stable */}
        <path d="M298 27 L340 14.5 L382 27 L378.5 28.6 L340 18 L301.5 28.6 Z" />
        <rect x="306" y="27.5" width="3" height="25" rx="1" />
        <rect x="371" y="27.5" width="3" height="25" rx="1" />

        {/* Mary, kneeling */}
        <circle cx="319" cy="36.4" r="2.7" />
        <path d="M315.5 53 C314.5 45 315.5 40 319 38.5 C322.6 39.8 324 43 324.5 46 L328 53 Z" />

        {/* Joseph, standing with his staff */}
        <circle cx="361.5" cy="31.6" r="2.7" />
        <path d="M357 53 L358.6 37 C359.8 34.8 363.4 34.8 364.6 37 L367 53 Z" />
        <rect x="367.6" y="29" width="1.3" height="24" rx=".6" />

        {/* the manger */}
        <path d="M328.5 44 L351.5 44 L349 48 L331 48 Z" />
        <path d="M331.5 47.5 L336.5 53 M348.5 47.5 L343.5 53" strokeWidth="1.6" strokeLinecap="round" className="nativity-stroke" />
      </g>
      {/* the baby, softly lit */}
      <ellipse cx="340" cy="43.5" rx="11" ry="5" fill="url(#nativity-babyglow)" />
      <g className="nativity-shadow">
        <ellipse cx="341" cy="42.6" rx="6.2" ry="2.3" />
        <circle cx="334.2" cy="41.8" r="2.1" />
      </g>
    </svg>
  )
}

function Magus({ x, scale, gift, staff }: { x: number; scale: number; gift: 'box' | 'urn'; staff?: boolean }) {
  return (
    <g transform={`translate(${x} 53) scale(${scale})`}>
      <path d="M-1.8 -22.6 L-1.8 -26 L-0.6 -24.2 L1 -26.6 L2.6 -24.2 L3.8 -26 L3.8 -22.6 Z" />
      <circle cx="1" cy="-20" r="2.8" />
      <path d="M-1.2 -16.8 C2 -17.4 4.2 -15.2 4.4 -12 L6.8 0 L-6.4 0 C-5.4 -4 -3.8 -9.4 -1.2 -16.8 Z" />
      <path d="M-2 -16 C-6 -13 -8.5 -6 -9.5 0 L-5 0 Z" opacity=".8" />
      <path d="M1.5 -14.2 L6.4 -11.8" strokeWidth="1.7" strokeLinecap="round" className="nativity-stroke" />
      {gift === 'box'
        ? <rect x="6.2" y="-14.2" width="3.8" height="3.6" rx=".6" />
        : <path d="M6.6 -15 L9.8 -15 L9.2 -13.6 C10.4 -12.8 10.4 -10.8 8.2 -10.2 C6 -10.8 6 -12.8 7.2 -13.6 Z" />}
      {staff && <rect x="-5.2" y="-23" width="1.2" height="23" rx=".6" transform="rotate(-6)" />}
    </g>
  )
}
