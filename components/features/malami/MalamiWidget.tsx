'use client'

import { useEffect, useMemo, useState } from 'react'
import { usePathname } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase/client'
import { MALAMI_ENABLED } from '@/lib/featureFlags'
import type { ExerciseSummary } from './ExerciseContextPanel'
import MalamiChat from './MalamiChat'
import MalamiMascot from './MalamiMascot'
import { useMalami } from './MalamiProvider'
import type { MalamiContext } from './types'

// The hovering Malami: a small character in the corner of every page. Tapping it opens the
// chat right there, over the page the learner is on, so they never leave their lesson to
// ask a question. On a lesson page it already knows which lesson that is.
export default function MalamiWidget() {
  // Flag off: no character, no chat, nothing downloaded.
  if (!MALAMI_ENABLED) return null
  return <HoveringMalami />
}

function HoveringMalami() {
  const pathname = usePathname()
  const { open, setOpen, lessonId, exerciseAsk, clearExerciseAsk } = useMalami()
  const [user, setUser] = useState<User | null>(null)
  // The chat is created the first time it is opened and then kept, hidden, while closed,
  // so closing the pop-up does not throw the conversation away.
  const [everOpened, setEverOpened] = useState(false)
  const [focusInput, setFocusInput] = useState(false)
  const [exercise, setExercise] = useState<ExerciseSummary | undefined>()

  // Malami only talks to signed-in learners (the API enforces it too).
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user))
    const { data } = supabase.auth.onAuthStateChange((_, session) => setUser(session?.user ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!open) return
    setEverOpened(true)
    // On a phone, focusing the box would raise the keyboard over the greeting.
    setFocusInput(window.matchMedia('(min-width: 640px)').matches)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  // On a phone the pop-up covers the exercise, so show the question inside it. Question
  // and options only: the correct answer is deliberately not selected.
  useEffect(() => {
    setExercise(undefined)
    if (!exerciseAsk) return
    let cancelled = false
    supabase
      .from('exercises')
      .select('question, options')
      .eq('id', exerciseAsk.exerciseId)
      .single()
      .then(({ data }) => {
        if (cancelled || !data) return
        setExercise({ question: data.question, options: data.options, userAnswer: exerciseAsk.userAnswer })
      })
    return () => {
      cancelled = true
    }
  }, [exerciseAsk])

  const context = useMemo<MalamiContext | undefined>(() => {
    if (exerciseAsk) return { exerciseId: exerciseAsk.exerciseId, userAnswer: exerciseAsk.userAnswer }
    if (lessonId) return { lessonId }
    return undefined
  }, [exerciseAsk, lessonId])

  // The /malami page is already a full-screen Malami.
  if (!user || pathname === '/malami') return null

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Buɗe Malamin AI"
          className="group fixed bottom-20 right-4 z-50 rounded-full motion-safe:animate-malami-float sm:right-6"
        >
          <span className="absolute right-full top-4 mr-1 hidden whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-sm font-medium text-indigo-900 opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 sm:block">
            Tambayi Malami
          </span>
          <MalamiMascot className="h-20 w-20 drop-shadow-xl transition-transform group-hover:scale-110" />
        </button>
      )}

      {everOpened && (
        <div
          role="dialog"
          aria-label="Malamin AI"
          className={`fixed inset-x-0 bottom-0 z-[60] h-[85dvh] overflow-hidden rounded-t-2xl border border-gray-200 bg-white shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[36rem] sm:max-h-[calc(100dvh-3rem)] sm:w-96 sm:rounded-2xl ${
            open ? '' : 'hidden'
          }`}
        >
          <MalamiChat
            layout="panel"
            context={context}
            exercise={exercise}
            autoStartKey={exerciseAsk?.token}
            autoFocus={focusInput}
            onClose={() => setOpen(false)}
            onNewConversation={clearExerciseAsk}
          />
        </div>
      )}
    </>
  )
}
