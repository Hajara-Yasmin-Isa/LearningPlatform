'use client'

import Link from 'next/link'
import { MALAMI_ENABLED } from '@/lib/featureFlags'

// The always-there door into Malami: a learner who is stuck on the reading, not on an
// exercise, can ask about the lesson they are on. The lesson id lets the route ground
// Malami in this lesson's text. (AskMalamiButton is the other door, after a wrong answer.)
export default function AskMalamiAboutLesson({ lessonId }: { lessonId: string }) {
    // Flag off means the Malami page 404s, so the button must not exist either.
    if (!MALAMI_ENABLED) return null

    return (
        <Link
            href={`/malami?lessonId=${encodeURIComponent(lessonId)}`}
            className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-800 transition-colors hover:bg-blue-100"
        >
            Ba ka gane ba? Tambayi Malami
        </Link>
    )
}
