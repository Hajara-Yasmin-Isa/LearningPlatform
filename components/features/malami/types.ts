export type ChatRole = 'user' | 'assistant'

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  // B2.3: server-side ai_messages.id, set once the reply is logged. Thumbs
  // need it; a reply without one (telemetry failed) simply shows no thumbs.
  serverId?: string
  helpful?: boolean | null
}

// Mirrors the `context` shape accepted by POST /api/malami (B1.3).
export interface MalamiContext {
  lessonId?: string
  exerciseId?: string
  userAnswer?: string
}

export type MalamiError =
  | { kind: 'unauthorised' }
  | { kind: 'rate_limited' }
  | { kind: 'unavailable' }
  | { kind: 'unknown'; message: string }
