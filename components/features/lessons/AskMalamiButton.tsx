'use client'

import { MALAMI_ENABLED } from '@/lib/featureFlags'
import { useMalami } from '@/components/features/malami/MalamiProvider'

// A learner who just got an exercise wrong hands that exact moment to Malami, rather than
// retrying blind. Rendered beside retry, and only after a failed attempt — never before the
// learner has tried. It opens the hovering Malami on this page, already asking about this
// exercise, so the learner keeps their place in the lesson.

// A code answer can be long. A trimmed one still tells Malami what the learner was
// attempting, which is all the grounding needs.
const MAX_ANSWER = 600

interface AskMalamiButtonProps {
    exerciseId: string
    userAnswer: string
}

export default function AskMalamiButton({ exerciseId, userAnswer }: AskMalamiButtonProps) {
    const { askAboutExercise } = useMalami()

    // Flag off means there is no Malami to open, so the button must not exist either.
    if (!MALAMI_ENABLED) return null

    const trimmed = userAnswer.trim().slice(0, MAX_ANSWER)

    return (
        <button
            type="button"
            onClick={() => askAboutExercise(exerciseId, trimmed || undefined)}
            className="inline-flex items-center rounded-lg border border-indigo-200 bg-indigo-50 px-5 py-2 text-indigo-800 transition-colors hover:bg-indigo-100"
        >
            Tambayi Malami
        </button>
    )
}
