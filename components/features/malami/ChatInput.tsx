'use client'

import { useState, type FormEvent, type KeyboardEvent } from 'react'

// Matches MAX_MESSAGE_CHARS in lib/ai/malamiPrompt.ts, repeated here on purpose. This is a
// client component, and importing that module would bundle Malami's whole system prompt
// into the browser for anyone to read.
const MAX_LENGTH = 2000

export default function ChatInput({
  onSend,
  disabled,
  autoFocus = false,
}: {
  onSend: (text: string) => void
  disabled: boolean
  autoFocus?: boolean
}) {
  const [value, setValue] = useState('')
  const canSend = !disabled && value.trim().length > 0

  const submit = () => {
    if (!canSend) return
    onSend(value)
    setValue('')
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    submit()
  }

  // Enter sends, Shift+Enter adds a new line.
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-2">
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled}
        maxLength={MAX_LENGTH}
        rows={1}
        autoFocus={autoFocus}
        placeholder={disabled ? 'Malami yana amsawa…' : 'Ka tambayi Malami'}
        aria-label="Saƙo zuwa ga Malami"
        className="max-h-40 min-h-[44px] flex-1 resize-none rounded-xl border border-gray-300 px-4 py-2.5 text-sm text-gray-900 focus:border-gray-900 focus:outline-none disabled:bg-gray-50 disabled:text-gray-400"
      />
      <button
        type="submit"
        disabled={!canSend}
        className="h-11 rounded-xl bg-gray-900 px-5 text-sm font-medium text-white disabled:bg-gray-300"
      >
        Aika
      </button>
    </form>
  )
}
