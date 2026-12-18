'use client'

import { useCallback, useState } from 'react'
import { sendFeedback, sendToMalami } from './malamiApi'
import type { ChatMessage, MalamiContext, MalamiError } from './types'

// Conversation state lives here, client-side only. Every turn goes through
// POST /api/malami with the full running history so the server can hold
// context (the route caps it to the last N turns itself).
//
// B2.3: the server logs each turn. The first reply returns a conversationId
// which is sent back on later turns so they land in the same row; each
// assistant reply returns its messageId so it can be rated.

let nextId = 0
const makeId = () => `m${++nextId}`

export function useMalamiChat(context?: MalamiContext) {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<MalamiError | null>(null)
  const [conversationId, setConversationId] = useState<string>()

  const patch = (id: string, update: (m: ChatMessage) => ChatMessage) =>
    setMessages((prev) => prev.map((m) => (m.id === id ? update(m) : m)))

  // Sends `history` (which must end with a user turn). An empty assistant
  // message is added straight away and filled as frames arrive: tokens
  // append to it, a replace frame swaps its whole content.
  const deliver = useCallback(
    async (history: ChatMessage[]) => {
      const replyId = makeId()
      const setReply = (update: (current: string) => string) =>
        patch(replyId, (m) => ({ ...m, content: update(m.content) }))

      setMessages([...history, { id: replyId, role: 'assistant', content: '' }])
      setError(null)
      setPending(true)

      const result = await sendToMalami(history, context, conversationId, {
        onToken: (chunk) => setReply((current) => current + chunk),
        onReplace: (content) => setReply(() => content),
      })

      if (result.ok) {
        if (result.conversationId) setConversationId(result.conversationId)
        patch(replyId, (m) => ({
          ...m,
          content: result.reply,
          serverId: result.messageId,
          helpful: null,
        }))
      } else {
        // Drop the partial reply so the last turn is the user's and retry can re-send it.
        setMessages(history)
        setError(result.error)
      }
      setPending(false)
    },
    [context, conversationId],
  )

  const send = useCallback(
    (text: string) => {
      const content = text.trim()
      if (!content || pending) return
      return deliver([...messages, { id: makeId(), role: 'user', content }])
    },
    [messages, pending, deliver],
  )

  // Re-sends the last user turn after a failure (503, network drop, error frame).
  const retry = useCallback(() => {
    const last = messages[messages.length - 1]
    if (!last || last.role !== 'user' || pending) return
    return deliver(messages)
  }, [messages, pending, deliver])

  // Thumbs: update optimistically, roll back if the server says no.
  const rate = useCallback(
    async (id: string, helpful: boolean | null) => {
      const target = messages.find((m) => m.id === id)
      if (!target?.serverId) return
      const previous = target.helpful ?? null

      patch(id, (m) => ({ ...m, helpful }))
      const saved = await sendFeedback(target.serverId, helpful)
      if (!saved) patch(id, (m) => ({ ...m, helpful: previous }))
    },
    [messages],
  )

  const reset = useCallback(() => {
    setMessages([])
    setError(null)
    setPending(false)
    setConversationId(undefined)
  }, [])

  return { messages, pending, error, send, retry, rate, reset }
}
