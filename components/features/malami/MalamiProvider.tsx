'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

// Shared state for the hovering Malami: whether the chat is open, which lesson the learner
// is reading, and the exercise they last asked for help with. It lives in the root layout,
// so the conversation survives moving from page to page.

export interface ExerciseAsk {
  exerciseId: string
  userAnswer?: string
  // Changes on every ask, so asking twice about the same exercise still starts a new chat.
  token: string
}

interface MalamiState {
  open: boolean
  setOpen: (open: boolean) => void
  lessonId: string | null
  setLessonId: (lessonId: string | null) => void
  exerciseAsk: ExerciseAsk | null
  askAboutExercise: (exerciseId: string, userAnswer?: string) => void
  clearExerciseAsk: () => void
}

const MalamiStateContext = createContext<MalamiState | null>(null)

export function MalamiProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [lessonId, setLessonId] = useState<string | null>(null)
  const [exerciseAsk, setExerciseAsk] = useState<ExerciseAsk | null>(null)

  const askAboutExercise = useCallback((exerciseId: string, userAnswer?: string) => {
    setExerciseAsk({ exerciseId, userAnswer, token: `${exerciseId}:${Date.now()}` })
    setOpen(true)
  }, [])
  const clearExerciseAsk = useCallback(() => setExerciseAsk(null), [])

  const value = useMemo(
    () => ({ open, setOpen, lessonId, setLessonId, exerciseAsk, askAboutExercise, clearExerciseAsk }),
    [open, lessonId, exerciseAsk, askAboutExercise, clearExerciseAsk],
  )
  return <MalamiStateContext.Provider value={value}>{children}</MalamiStateContext.Provider>
}

export function useMalami(): MalamiState {
  const state = useContext(MalamiStateContext)
  if (!state) throw new Error('useMalami must be used inside MalamiProvider')
  return state
}

// A lesson page calls this so Malami knows which lesson the learner is on. Leaving the
// lesson forgets it, and forgets the exercise too: it belonged to that page.
export function useMalamiLesson(lessonId: string) {
  const { setLessonId, clearExerciseAsk } = useMalami()
  useEffect(() => {
    setLessonId(lessonId)
    return () => {
      setLessonId(null)
      clearExerciseAsk()
    }
  }, [lessonId, setLessonId, clearExerciseAsk])
}
