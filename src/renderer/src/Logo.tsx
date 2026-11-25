import { useId } from 'react'

/**
 * The Shirah mark: a golden cross whose foot becomes a music note head, inside
 * a halo of glory, on a royal-purple tile. Same artwork as the app icon
 * (scripts/logo.mjs), simplified for small sizes (no rays at tile < 48px).
 */
export function Logo({ size = 32, className, rays = size >= 48 }: { size?: number; className?: string; rays?: boolean }) {
  const id = useId().replace(/:/g, '')
  const bg = `${id}bg`, glow = `${id}glow`, gold = `${id}gold`, sheen = `${id}sheen`, clip = `${id}clip`
  return (
    <svg className={`logo ${className ?? ''}`} width={size} height={size} viewBox="24 24 976 976" role="img" aria-label="Shirah">
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a33b8" />
          <stop offset=".55" stopColor="#2b1d78" />
          <stop offset="1" stopColor="#170f45" />
        </linearGradient>
        <radialGradient id={glow} cx="512" cy="430" r="380" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ffd27a" stopOpacity=".55" />
          <stop offset=".45" stopColor="#ff9f5a" stopOpacity=".16" />
          <stop offset="1" stopColor="#ff9f5a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff6dc" />
          <stop offset=".5" stopColor="#ffd773" />
          <stop offset="1" stopColor="#f0a92e" />
        </linearGradient>
        <linearGradient id={sheen} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".14" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={clip}><rect x="24" y="24" width="976" height="976" rx="216" /></clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect x="24" y="24" width="976" height="976" fill={`url(#${bg})`} />
        <rect x="24" y="24" width="976" height="976" fill={`url(#${glow})`} />
        {rays && (
          <g stroke="#ffd98a" strokeLinecap="round" opacity=".11" strokeWidth="6">
            {RAYS.map(([x1, y1, x2, y2], i) => <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />)}
          </g>
        )}
        <rect x="24" y="24" width="976" height="488" fill={`url(#${sheen})`} />
      </g>
      <circle cx="512" cy="430" r="178" fill="none" stroke="#ffd98a" strokeOpacity=".55" strokeWidth={size < 40 ? 22 : 12} />
      <g fill={`url(#${gold})`}>
        <rect x="478" y="222" width="68" height="520" rx="20" />
        <rect x="334" y="364" width="356" height="68" rx="20" />
        <ellipse cx="452" cy="742" rx="104" ry="74" transform="rotate(-24 452 742)" />
      </g>
    </svg>
  )
}

const RAYS = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2
  return [512 + Math.cos(a) * 230, 430 + Math.sin(a) * 230, 512 + Math.cos(a) * 560, 430 + Math.sin(a) * 560]
})
