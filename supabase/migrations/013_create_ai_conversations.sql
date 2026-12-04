-- 013_create_ai_conversations.sql
-- B2.3: conversation telemetry for Malami (ai_conversations + ai_messages).
--
-- Privacy line (do not cross): message content is sensitive learner data.
--   * Students read and write only their own conversations.
--   * Instructors NEVER get a SELECT policy on either table. They see aggregates only,
--     through the SECURITY DEFINER functions at the bottom, and only for courses they
--     teach (same "course-owner visibility" test as 012_create_classes.sql).
--   * No PII is stored beyond user_id.
-- Retention: open question on the Trello card; the lead will answer before the beta.
-- Nothing here deletes rows. When the answer comes, add a scheduled delete (pg_cron) or
-- a deleted_at column in a later migration.
-- Depends on: 012 (public.current_user_role()), public.users, public.courses,
-- public.lessons, public.exercises.

-- tables ------------------------------------------------------------------------------------

CREATE TABLE public.ai_conversations (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    lesson_id      UUID REFERENCES public.lessons(id) ON DELETE SET NULL,
    exercise_id    UUID REFERENCES public.exercises(id) ON DELETE SET NULL,
    model          TEXT NOT NULL,
    prompt_version TEXT NOT NULL,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.ai_conversations IS
    'One row per Malami chat session. Content lives in ai_messages. Learner-private.';

CREATE TABLE public.ai_messages (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id   UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    role              TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content           TEXT NOT NULL,
    latency_ms        INTEGER,
    -- Cloudflare usage per assistant reply (NULL on user turns). Added per the lead's
    -- sprint 3 note so the cost of each conversation can be seen.
    prompt_tokens     INTEGER,
    completion_tokens INTEGER,
    neurons           NUMERIC,
    -- Thumbs feedback. NULL = not rated, TRUE = helpful, FALSE = not helpful.
    helpful           BOOLEAN,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.ai_messages IS
    'Each turn of a Malami conversation. Sensitive learner data: students read their own only; instructors read aggregates via functions.';

CREATE INDEX idx_ai_conversations_user     ON public.ai_conversations(user_id);
CREATE INDEX idx_ai_conversations_lesson   ON public.ai_conversations(lesson_id);
CREATE INDEX idx_ai_conversations_exercise ON public.ai_conversations(exercise_id);
CREATE INDEX idx_ai_messages_conversation  ON public.ai_messages(conversation_id);

-- row level security ------------------------------------------------------------------------

ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages      ENABLE ROW LEVEL SECURITY;

-- Students read their own conversations.
CREATE POLICY ai_conversations_select_own ON public.ai_conversations
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));

-- Students start a conversation only as themselves. /api/malami inserts with the learner's
-- session, so this is the policy that lets the route write.
CREATE POLICY ai_conversations_insert_own ON public.ai_conversations
FOR INSERT TO authenticated
WITH CHECK (user_id = (SELECT auth.uid()));

-- Students read messages only inside conversations they own.
CREATE POLICY ai_messages_select_own ON public.ai_messages
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.ai_conversations c
        WHERE c.id = ai_messages.conversation_id AND c.user_id = (SELECT auth.uid())
    )
);

-- Students append messages only to conversations they own. The route inserts both the user
-- turn and the assistant reply under the learner's session, so the assistant row is "theirs".
CREATE POLICY ai_messages_insert_own ON public.ai_messages
FOR INSERT TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.ai_conversations c
        WHERE c.id = ai_messages.conversation_id AND c.user_id = (SELECT auth.uid())
    )
);

-- Students rate an assistant reply in their own conversation. The policy picks the rows; the
-- column grant below restricts WHAT can change to `helpful` alone, so content, tokens and
-- latency can never be edited from the client. User-role rows match no update policy.
CREATE POLICY ai_messages_update_own_rating ON public.ai_messages
FOR UPDATE TO authenticated
USING (
    role = 'assistant'
    AND EXISTS (
        SELECT 1 FROM public.ai_conversations c
        WHERE c.id = ai_messages.conversation_id AND c.user_id = (SELECT auth.uid())
    )
)
WITH CHECK (
    role = 'assistant'
    AND EXISTS (
        SELECT 1 FROM public.ai_conversations c
        WHERE c.id = ai_messages.conversation_id AND c.user_id = (SELECT auth.uid())
    )
);

-- Column-level grant: authenticated may UPDATE only ai_messages.helpful.
REVOKE UPDATE ON public.ai_messages FROM authenticated;
GRANT  UPDATE (helpful) ON public.ai_messages TO authenticated;

-- No DELETE policies: learners cannot delete rows (retention is the lead's call, see header).
-- No instructor or admin policies on either table: see the functions below.
-- anon has no policies at all, so a signed-out visitor sees nothing.

-- instructor aggregates ---------------------------------------------------------------------
-- SECURITY DEFINER so RLS on the raw tables does not apply inside; each function first checks
-- the caller teaches the course and never selects `content`. This is the only sanctioned way
-- for an instructor to see anything from these tables.

-- Same test 012 uses for course-owner visibility. Admins are left out on purpose: an admin
-- view of Malami usage is a separate decision for the lead.
CREATE OR REPLACE FUNCTION public.is_instructor_of_course(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT public.current_user_role() = 'instructor'
       AND EXISTS (
           SELECT 1 FROM public.courses co
           WHERE co.id = p_course_id AND co.instructor_id = (SELECT auth.uid())
       );
$$;

COMMENT ON FUNCTION public.is_instructor_of_course(UUID) IS
    'TRUE when the caller is an instructor who owns the course. Gate for the Malami aggregate functions.';

-- Conversations and questions per lesson in one course: how much Malami is being used.
CREATE OR REPLACE FUNCTION public.malami_conversations_per_lesson(p_course_id UUID)
RETURNS TABLE (lesson_id UUID, lesson_title TEXT, conversations BIGINT, questions BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        l.id,
        l.title,
        COUNT(DISTINCT c.id)                       AS conversations,
        COUNT(m.id) FILTER (WHERE m.role = 'user') AS questions
    FROM public.lessons l
    LEFT JOIN public.ai_conversations c ON c.lesson_id = l.id
    LEFT JOIN public.ai_messages      m ON m.conversation_id = c.id
    WHERE l.course_id = p_course_id
      AND public.is_instructor_of_course(p_course_id)
    GROUP BY l.id, l.title
    ORDER BY conversations DESC, l.title;
$$;

COMMENT ON FUNCTION public.malami_conversations_per_lesson(UUID) IS
    'Instructor aggregate: conversation and question counts per lesson. No rows unless the caller teaches the course. Never returns content.';

-- Exercises learners ask Malami about most, in one course: where they get stuck.
CREATE OR REPLACE FUNCTION public.malami_top_exercises(p_course_id UUID, p_limit INT DEFAULT 10)
RETURNS TABLE (exercise_id UUID, lesson_id UUID, conversations BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT e.id, e.lesson_id, COUNT(DISTINCT c.id) AS conversations
    FROM public.exercises e
    JOIN public.lessons l          ON l.id = e.lesson_id
    JOIN public.ai_conversations c ON c.exercise_id = e.id
    WHERE l.course_id = p_course_id
      AND public.is_instructor_of_course(p_course_id)
    GROUP BY e.id, e.lesson_id
    ORDER BY conversations DESC
    LIMIT p_limit;
$$;

COMMENT ON FUNCTION public.malami_top_exercises(UUID, INT) IS
    'Instructor aggregate: exercises with the most Malami conversations. Gated to the course instructor. Never returns content.';

-- Thumbs-up rate across one course: are replies landing.
CREATE OR REPLACE FUNCTION public.malami_helpful_rate(p_course_id UUID)
RETURNS TABLE (rated BIGINT, helpful BIGINT, helpful_pct NUMERIC)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
    SELECT
        COUNT(*) FILTER (WHERE m.helpful IS NOT NULL) AS rated,
        COUNT(*) FILTER (WHERE m.helpful IS TRUE)     AS helpful,
        ROUND(
            100.0 * COUNT(*) FILTER (WHERE m.helpful IS TRUE)
            / NULLIF(COUNT(*) FILTER (WHERE m.helpful IS NOT NULL), 0),
            1
        )                                             AS helpful_pct
    FROM public.ai_messages m
    JOIN public.ai_conversations c ON c.id = m.conversation_id
    JOIN public.lessons l          ON l.id = c.lesson_id
    WHERE l.course_id = p_course_id
      AND m.role = 'assistant'
      AND public.is_instructor_of_course(p_course_id);
$$;

COMMENT ON FUNCTION public.malami_helpful_rate(UUID) IS
    'Instructor aggregate: thumbs-up rate across a course. Gated to the course instructor. Never returns content.';

-- Only signed-in users may call the aggregate functions; each returns nothing unless the
-- caller teaches the course.
REVOKE ALL ON FUNCTION public.is_instructor_of_course(UUID)            FROM PUBLIC;
REVOKE ALL ON FUNCTION public.malami_conversations_per_lesson(UUID)    FROM PUBLIC;
REVOKE ALL ON FUNCTION public.malami_top_exercises(UUID, INT)          FROM PUBLIC;
REVOKE ALL ON FUNCTION public.malami_helpful_rate(UUID)                FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_instructor_of_course(UUID)         TO authenticated;
GRANT EXECUTE ON FUNCTION public.malami_conversations_per_lesson(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.malami_top_exercises(UUID, INT)       TO authenticated;
GRANT EXECUTE ON FUNCTION public.malami_helpful_rate(UUID)             TO authenticated;
