import { NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase/server'
import { rateMessage } from '@/lib/ai/telemetry'

// POST /api/malami/feedback { messageId, helpful }
// helpful: true (thumbs up), false (thumbs down), null (clear the rating)

export async function POST(req: Request) {
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: { messageId?: unknown; helpful?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const { messageId, helpful } = body
  if (typeof messageId !== 'string' || messageId.length === 0) {
    return NextResponse.json({ error: 'messageId is required' }, { status: 400 })
  }
  if (helpful !== true && helpful !== false && helpful !== null) {
    return NextResponse.json({ error: 'helpful must be true, false or null' }, { status: 400 })
  }

  // RLS does the ownership check: zero rows means not theirs or not an assistant turn.
  const ok = await rateMessage(supabase, messageId, helpful)
  if (!ok) {
    return NextResponse.json({ error: 'Message not found' }, { status: 404 })
  }

  return NextResponse.json({ ok: true })
}
