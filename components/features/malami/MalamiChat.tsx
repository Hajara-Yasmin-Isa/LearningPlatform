'use client'

import { useEffect, useRef } from 'react'
import ChatInput from './ChatInput'
import ContextChip from './ContextChip'
import ErrorNotice from './ErrorNotice'
import ExerciseContextPanel, { type ExerciseSummary } from './ExerciseContextPanel'
import MalamiMascot from './MalamiMascot'
import MessageBubble from './MessageBubble'
import TypingIndicator from './TypingIndicator'
import WelcomeState from './WelcomeState'
import { useMalamiChat } from './useMalamiChat'
import type { MalamiContext } from './types'

// Opens the conversation for a learner arriving from a failed exercise, so the first thing
// they see is a hint rather than an empty box they have to find words for. Sent as their
// turn because it is their request — they asked for help by coming here.
const EXERCISE_OPENING = 'Ban amsa wannan tambayar daidai ba. Za ka taimaka min in fahimce ta?'

// The conversation itself. Used twice: filling the /malami page ('page'), and inside the
// hovering Malami's pop-up ('panel'), which also gets close and new-conversation buttons.
export default function MalamiChat({
  context,
  exercise,
  layout = 'page',
  autoStartKey,
  autoFocus = false,
  onClose,
  onNewConversation,
}: {
  context?: MalamiContext
  exercise?: ExerciseSummary
  layout?: 'page' | 'panel'
  // When this changes to a new value, a fresh conversation starts by asking for help with
  // the exercise in `context`. The page passes the exercise id; the pop-up passes a value
  // that changes every time the learner presses "Tambayi Malami".
  autoStartKey?: string
  autoFocus?: boolean
  onClose?: () => void
  onNewConversation?: () => void
}) {
  const { messages, pending, error, send, retry, start, reset } = useMalamiChat(context)
  const scrollRef = useRef<HTMLDivElement>(null)
  const startedFor = useRef<string | null>(null)

  // Keep the newest turn in view as the conversation grows. Scrolls the message list
  // itself, never the page behind a pop-up.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [messages, pending])

  // The ref guard matters: effects run twice in development under StrictMode, and without
  // it the learner would open on two identical turns.
  useEffect(() => {
    if (!autoStartKey || startedFor.current === autoStartKey) return
    startedFor.current = autoStartKey
    start(EXERCISE_OPENING)
  }, [autoStartKey, start])

  const hasConversation = messages.length > 0
  // While waiting, the reply bubble exists but is empty; show the dots until
  // the first token arrives, then the bubble itself grows.
  const last = messages[messages.length - 1]
  const awaitingFirstToken = pending && last?.role === 'assistant' && last.content === ''

  const newConversation = () => {
    reset()
    onNewConversation?.()
  }

  return (
    <div
      className={`flex flex-col bg-white ${
        layout === 'page' ? 'h-[calc(100vh-8rem)] rounded-2xl border border-gray-200' : 'h-full'
      }`}
    >
      <header className="flex items-center gap-3 border-b border-gray-200 px-4 py-2.5">
        <MalamiMascot className="h-10 w-10 shrink-0" />
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-semibold text-gray-900">Malamin AI</h1>
          {context && <ContextChip context={context} />}
        </div>
        {hasConversation && (
          <button
            type="button"
            onClick={newConversation}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
          >
            Sabuwar hira
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Rufe Malami"
            className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900"
          >
            <svg viewBox="0 0 20 20" className="h-5 w-5" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" className="fill-none stroke-current" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </header>

      {exercise && <ExerciseContextPanel exercise={exercise} />}

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4">
        {hasConversation ? (
          // aria-live makes a screen reader announce text added here, so Malami's reply is
          // read out when it arrives instead of sitting silently on the page. "polite" waits
          // for the user to finish what they are doing first.
          <div role="log" aria-live="polite" className="flex flex-col gap-3">
            {messages.map((m) =>
              m.content === '' ? null : <MessageBubble key={m.id} message={m} />,
            )}
            {awaitingFirstToken && <TypingIndicator />}
            {error && <ErrorNotice error={error} onRetry={retry} />}
          </div>
        ) : (
          <WelcomeState onSuggestion={send} />
        )}
      </div>

      <div className="border-t border-gray-200 px-4 py-3">
        <ChatInput onSend={send} disabled={pending} autoFocus={autoFocus} />
      </div>
    </div>
  )
}
