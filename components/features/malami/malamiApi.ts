import type { ChatMessage, MalamiContext, MalamiError } from './types'

// The only place the page talks to the server. No AI logic lives here, just
// the HTTP call to our own route and the decoding of its reply.
//
// Streaming shape agreed with B2.2: NDJSON, one frame per line.
//   { type: 'token',   content } — append to the message being shown
//   { type: 'replace', content } — discard what is shown and show this instead
//                                  (fires when the answer-leak guard trips mid-reply)
//   { type: 'error',   message } — stop; show a friendly error
//   { type: 'done', conversationId?, messageId? } — reply complete
// B2.3 adds the two ids to `done` (and to the non-streaming JSON) so the
// client can continue the same conversation and rate the reply.

type Frame =
  | { type: 'token'; content: string }
  | { type: 'replace'; content: string }
  | { type: 'error'; message?: string }
  | { type: 'done'; conversationId?: string; messageId?: string }

export interface StreamHandlers {
  onToken: (content: string) => void
  onReplace: (content: string) => void
}

export interface ReplyIds {
  conversationId?: string
  messageId?: string
}

export type SendResult =
  | ({ ok: true; reply: string } & ReplyIds)
  | { ok: false; error: MalamiError }

export async function sendToMalami(
  messages: ChatMessage[],
  context: MalamiContext | undefined,
  conversationId: string | undefined,
  handlers: StreamHandlers,
): Promise<SendResult> {
  const body = {
    messages: messages.map(({ role, content }) => ({ role, content })),
    ...(context && Object.keys(context).length > 0 ? { context } : {}),
    ...(conversationId ? { conversationId } : {}),
  }

  let res: Response
  try {
    res = await fetch('/api/malami', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    return { ok: false, error: { kind: 'unavailable' } }
  }

  if (res.status === 401) return { ok: false, error: { kind: 'unauthorised' } }
  if (res.status === 429) return { ok: false, error: { kind: 'rate_limited' } }
  if (res.status === 503) return { ok: false, error: { kind: 'unavailable' } }

  if (!res.ok) {
    const data = await res.json().catch(() => null)
    const message =
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`
    return { ok: false, error: { kind: 'unknown', message } }
  }

  const contentType = res.headers.get('content-type') ?? ''
  if (contentType.includes('application/x-ndjson') && res.body) {
    return readStream(res.body, handlers)
  }

  // Non-streaming JSON: { reply, conversationId?, messageId? }
  const data = await res.json().catch(() => null)
  if (typeof data?.reply !== 'string') {
    return { ok: false, error: { kind: 'unknown', message: 'Empty reply from server' } }
  }
  handlers.onReplace(data.reply)
  return { ok: true, reply: data.reply, ...pickIds(data) }
}

function pickIds(obj: { conversationId?: unknown; messageId?: unknown }): ReplyIds {
  return {
    conversationId: typeof obj.conversationId === 'string' ? obj.conversationId : undefined,
    messageId: typeof obj.messageId === 'string' ? obj.messageId : undefined,
  }
}

async function readStream(
  stream: ReadableStream<Uint8Array>,
  handlers: StreamHandlers,
): Promise<SendResult> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let reply = ''

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? '' // keep any partial last line for the next chunk

      for (const line of lines) {
        if (!line.trim()) continue
        const frame = JSON.parse(line) as Frame

        if (frame.type === 'token') {
          reply += frame.content
          handlers.onToken(frame.content)
        } else if (frame.type === 'replace') {
          reply = frame.content
          handlers.onReplace(frame.content)
        } else if (frame.type === 'error') {
          return {
            ok: false,
            error: { kind: 'unknown', message: frame.message ?? 'Malami could not finish' },
          }
        } else if (frame.type === 'done') {
          return { ok: true, reply, ...pickIds(frame) }
        }
      }
    }
  } catch {
    return { ok: false, error: { kind: 'unavailable' } }
  }

  // Stream ended without a done frame: treat what we have as the reply.
  return { ok: true, reply }
}

/** Thumbs up / down on an assistant reply. Resolves true when saved. */
export async function sendFeedback(
  messageId: string,
  helpful: boolean | null,
): Promise<boolean> {
  try {
    const res = await fetch('/api/malami/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageId, helpful }),
    })
    return res.ok
  } catch {
    return false
  }
}
