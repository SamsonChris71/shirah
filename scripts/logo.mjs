// Shirah logo: a cross whose foot becomes a music note head, inside a halo of glory.
// variant 'mac' = Apple icon grid (824px body with 100px margin); 'full' = near full-bleed.
export function logoSvg(variant = 'full') {
  const [o, s, r] = variant === 'mac' ? [100, 824, 185] : [24, 976, 216]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#4a33b8"/>
      <stop offset=".55" stop-color="#2b1d78"/>
      <stop offset="1" stop-color="#170f45"/>
    </linearGradient>
    <radialGradient id="glow" cx="512" cy="430" r="380" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ffd27a" stop-opacity=".55"/>
      <stop offset=".45" stop-color="#ff9f5a" stop-opacity=".16"/>
      <stop offset="1" stop-color="#ff9f5a" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff6dc"/>
      <stop offset=".5" stop-color="#ffd773"/>
      <stop offset="1" stop-color="#f0a92e"/>
    </linearGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".14"/>
      <stop offset=".5" stop-color="#fff" stop-opacity="0"/>
    </linearGradient>
    <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#0b0628" flood-opacity=".55"/>
    </filter>
    <clipPath id="body"><rect x="${o}" y="${o}" width="${s}" height="${s}" rx="${r}"/></clipPath>
  </defs>
  <g clip-path="url(#body)">
    <rect x="${o}" y="${o}" width="${s}" height="${s}" fill="url(#bg)"/>
    <rect x="${o}" y="${o}" width="${s}" height="${s}" fill="url(#glow)"/>
    <g stroke="#ffd98a" stroke-linecap="round" opacity=".11" stroke-width="6">
      ${Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2
        const x1 = 512 + Math.cos(a) * 230, y1 = 430 + Math.sin(a) * 230
        const x2 = 512 + Math.cos(a) * 560, y2 = 430 + Math.sin(a) * 560
        return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`
      }).join('')}
    </g>
    <rect x="${o}" y="${o}" width="${s}" height="${s / 2}" fill="url(#sheen)"/>
  </g>
  <circle cx="512" cy="430" r="178" fill="none" stroke="#ffd98a" stroke-opacity=".55" stroke-width="12"/>
  <g filter="url(#shadow)" fill="url(#gold)">
    <rect x="478" y="222" width="68" height="520" rx="20"/>
    <rect x="334" y="364" width="356" height="68" rx="20"/>
    <ellipse cx="452" cy="742" rx="104" ry="74" transform="rotate(-24 452 742)"/>
  </g>
</svg>`
}
