'use client'

// Thumbs up / down under an assistant reply. Clicking the active thumb again
// clears the rating. Only rendered when the reply has a server id.

export default function ThumbsFeedback({
  helpful,
  onRate,
}: {
  helpful: boolean | null | undefined
  onRate: (helpful: boolean | null) => void
}) {
  const base =
    'rounded-full px-2 py-0.5 text-sm transition-colors hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-gray-400'
  const active = 'bg-gray-900 text-white hover:bg-gray-800'

  return (
    <div className="mt-1 flex items-center gap-1" role="group" aria-label="Was this reply helpful?">
      <button
        type="button"
        aria-label="Helpful"
        aria-pressed={helpful === true}
        onClick={() => onRate(helpful === true ? null : true)}
        className={`${base} ${helpful === true ? active : 'text-gray-500'}`}
      >
        👍
      </button>
      <button
        type="button"
        aria-label="Not helpful"
        aria-pressed={helpful === false}
        onClick={() => onRate(helpful === false ? null : false)}
        className={`${base} ${helpful === false ? active : 'text-gray-500'}`}
      >
        👎
      </button>
    </div>
  )
}
