// Malami's face: a friendly robot teacher in a Hausa hula (embroidered cap) and the
// embroidered neckline of a babbar riga. Indigo for the Kano dye pits, gold from the
// Littafin Fasaha logo. Pure SVG so it stays sharp at any size and costs no image download.
//
// Decorative by default: whatever wraps it (a button, a heading) carries the accessible name.

export default function MalamiMascot({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 132" className={className} aria-hidden="true" focusable="false">
      {/* babbar riga: shoulders and embroidered neckline */}
      <path d="M14 132 Q16 104 42 100 L78 100 Q104 104 106 132 Z" className="fill-indigo-700" />
      <path d="M46 100 L60 124 L74 100 Z" className="fill-amber-50" />
      <path
        d="M49 100 L60 119 L71 100 M53.5 100 L60 112 L66.5 100"
        className="fill-none stroke-amber-500"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="60" cy="126" r="3.2" className="fill-none stroke-amber-400" strokeWidth="1.6" />
      <path d="M30 108 q4 -3 8 0 M82 108 q4 -3 8 0" className="fill-none stroke-amber-400" strokeWidth="1.6" strokeLinecap="round" />

      {/* neck */}
      <rect x="52" y="92" width="16" height="10" rx="3" className="fill-indigo-400" />

      {/* ears */}
      <rect x="12" y="58" width="12" height="20" rx="5" className="fill-amber-400" />
      <rect x="96" y="58" width="12" height="20" rx="5" className="fill-amber-400" />

      {/* head and face screen */}
      <rect x="20" y="36" width="80" height="60" rx="24" className="fill-indigo-600" />
      <rect x="29" y="47" width="62" height="40" rx="17" className="fill-slate-900" />

      {/* eyes blink together */}
      <g className="origin-center [transform-box:fill-box] motion-safe:animate-malami-blink">
        <ellipse cx="46" cy="63" rx="6" ry="7.5" className="fill-amber-200" />
        <ellipse cx="74" cy="63" rx="6" ry="7.5" className="fill-amber-200" />
        <circle cx="48" cy="60.5" r="2" className="fill-white" />
        <circle cx="76" cy="60.5" r="2" className="fill-white" />
      </g>
      <circle cx="37" cy="74" r="3.5" className="fill-rose-400/70" />
      <circle cx="83" cy="74" r="3.5" className="fill-rose-400/70" />
      <path d="M51 75 Q60 83 69 75" className="fill-none stroke-amber-200" strokeWidth="3" strokeLinecap="round" />

      {/* hula: cap with embroidered bands */}
      <path d="M31 41 L36 15 Q60 5 84 15 L89 41 Q60 33 31 41 Z" className="fill-amber-50 stroke-indigo-900" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M32 36 Q60 28 88 36 L89 41 Q60 33 31 41 Z" className="fill-amber-500" />
      <path
        d="M38 28 l4.4 -6 l4.4 6 l4.4 -6 l4.4 6 l4.4 -6 l4.4 6 l4.4 -6 l4.4 6 l4.4 -6 l4.4 6"
        className="fill-none stroke-emerald-700"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d="M41 16.5 Q60 9.5 79 16.5" className="fill-none stroke-red-700" strokeWidth="2" strokeLinecap="round" />
      <path d="M60 11 l3 3 l-3 3 l-3 -3 Z M48 13.5 l2.5 2.5 l-2.5 2.5 l-2.5 -2.5 Z M72 13.5 l2.5 2.5 l-2.5 2.5 l-2.5 -2.5 Z" className="fill-indigo-700" />
    </svg>
  )
}
