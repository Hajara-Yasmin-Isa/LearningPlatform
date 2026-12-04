import type { SupabaseClient } from '@supabase/supabase-js'

// B2.3: write Malami turns to ai_conversations / ai_messages as they happen.
//
// All writes go through the caller's own Supabase session, so RLS applies:
// a learner can only ever create rows in their own conversation. Nothing
// here needs the service role.
//
// Telemetry must never break a chat. Every function swallows its own errors
// and logs them; the route carries on and the learner still gets a reply.

export interface ModelUsage {
  prompt_tokens?: number | null
  completion_tokens?: number | null
  neurons?: number | null
}

interface StartArgs {
  userId: string
  lessonId?: string | null
  exerciseId?: string | null
  model: string
  promptVersion: string
}

/** Creates a conversation row and returns its id, or null if the write failed. */
export async function startConversation(
  supabase: SupabaseClient,
  args: StartArgs,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('ai_conversations')
    .insert({
      user_id: args.userId,
      lesson_id: args.lessonId ?? null,
      exercise_id: args.exerciseId ?? null,
      model: args.model,
      prompt_version: args.promptVersion,
    })
    .select('id')
    .single()

  if (error) {
    console.error('[malami telemetry] startConversation failed:', error.message)
    return null
  }
  return data.id as string
}

/**
 * Confirms a conversationId sent by the client belongs to the caller.
 * RLS already hides other people's rows, so a select returning nothing
 * means "not yours". Returns the id if valid, otherwise null.
 */
export async function verifyConversation(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<string | null> {
  const { data } = await supabase
    .from('ai_conversations')
    .select('id')
    .eq('id', conversationId)
    .maybeSingle()
  return data?.id ?? null
}

interface LogArgs {
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  latencyMs?: number | null
  usage?: ModelUsage | null
}

/** Writes one turn. Returns the message id, or null if the write failed. */
export async function logMessage(
  supabase: SupabaseClient,
  args: LogArgs,
): Promise<string | null> {
  const { data, error } = await supabase
    .from('ai_messages')
    .insert({
      conversation_id: args.conversationId,
      role: args.role,
      content: args.content,
      latency_ms: args.latencyMs ?? null,
      prompt_tokens: args.usage?.prompt_tokens ?? null,
      completion_tokens: args.usage?.completion_tokens ?? null,
      neurons: args.usage?.neurons ?? null,
    })
    .select('id')
    .single()

  if (error) {
    console.error('[malami telemetry] logMessage failed:', error.message)
    return null
  }
  return data.id as string
}

/**
 * Thumbs up / down on an assistant reply. RLS restricts this to the
 * caller's own assistant messages and the column grant to `helpful` only,
 * so a bad id or someone else's message simply updates zero rows.
 * Returns true when exactly one row changed.
 */
export async function rateMessage(
  supabase: SupabaseClient,
  messageId: string,
  helpful: boolean | null,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('ai_messages')
    .update({ helpful })
    .eq('id', messageId)
    .select('id')

  if (error) {
    console.error('[malami telemetry] rateMessage failed:', error.message)
    return false
  }
  return (data?.length ?? 0) === 1
}
