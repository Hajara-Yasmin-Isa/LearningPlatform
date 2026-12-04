-- supabase/queries/malami_aggregates.sql
-- Starter aggregate queries for sprint 4 (B4.2 / B4.3 / A4.3).
--
-- Two audiences:
--   * Instructors call the SECURITY DEFINER functions from migration 013.
--     Those are the ONLY sanctioned path for instructors. They return counts
--     and rates, never content, and return nothing unless the caller teaches
--     the course.
--   * The team (service role, SQL editor) can run the raw queries below for
--     whole-platform numbers. Even here, do not select `content` into a
--     report. Transcripts are learner-private.
--
-- Privacy line: if a request comes in for instructors to see transcripts,
-- or for "just a few example messages" in a dashboard, that is a lead
-- decision, not a query change. Flag it on the card.

-- ---------------------------------------------------------------------------
-- Instructor path (what the dashboard should call)
-- ---------------------------------------------------------------------------

-- Conversations and questions per lesson in one course.
select * from public.malami_conversations_per_lesson('<course-uuid>');

-- Exercises learners ask Malami about most, in one course.
select * from public.malami_top_exercises('<course-uuid>', 10);

-- Thumbs-up rate across one course.
select * from public.malami_helpful_rate('<course-uuid>');

-- From the app (supabase-js), the same calls:
--   supabase.rpc('malami_conversations_per_lesson', { p_course_id })
--   supabase.rpc('malami_top_exercises', { p_course_id, p_limit: 10 })
--   supabase.rpc('malami_helpful_rate', { p_course_id })

-- ---------------------------------------------------------------------------
-- Platform-wide (service role only; never expose to instructors as-is)
-- ---------------------------------------------------------------------------

-- Conversations per lesson, all courses.
select
  l.course_id,
  l.id   as lesson_id,
  l.title,
  count(distinct c.id) as conversations,
  count(m.id) filter (where m.role = 'user') as questions
from public.lessons l
left join public.ai_conversations c on c.lesson_id = l.id
left join public.ai_messages m on m.conversation_id = c.id
group by l.course_id, l.id, l.title
order by conversations desc;

-- Most-asked-about lessons and exercises, last 30 days.
select
  coalesce(c.exercise_id::text, 'lesson:' || c.lesson_id::text) as target,
  count(*) as conversations
from public.ai_conversations c
where c.created_at > now() - interval '30 days'
  and (c.lesson_id is not null or c.exercise_id is not null)
group by target
order by conversations desc
limit 20;

-- Percentage helpful, overall and by prompt version (did a prompt change help?).
select
  c.prompt_version,
  count(*) filter (where m.helpful is not null) as rated,
  round(100.0 * count(*) filter (where m.helpful) / nullif(count(*) filter (where m.helpful is not null), 0), 1) as helpful_pct
from public.ai_messages m
join public.ai_conversations c on c.id = m.conversation_id
where m.role = 'assistant'
group by c.prompt_version
order by c.prompt_version;

-- Cost per conversation (Cloudflare neurons) and latency, by model.
select
  c.model,
  count(distinct c.id) as conversations,
  round(avg(m.latency_ms)) as avg_latency_ms,
  sum(m.prompt_tokens) as prompt_tokens,
  sum(m.completion_tokens) as completion_tokens,
  sum(m.neurons) as neurons,
  round(sum(m.neurons) / nullif(count(distinct c.id), 0), 2) as neurons_per_conversation
from public.ai_messages m
join public.ai_conversations c on c.id = m.conversation_id
where m.role = 'assistant'
group by c.model;

-- Hint-mode repeat rate: how often the same exercise sees the same first
-- question. Feeds the hint-caching decision on the hardening card. Uses a
-- hash of the normalised text so no content leaves the database.
select
  c.exercise_id,
  md5(lower(regexp_replace(m.content, '\s+', ' ', 'g'))) as question_hash,
  count(*) as times_asked
from public.ai_conversations c
join lateral (
  select content from public.ai_messages
  where conversation_id = c.id and role = 'user'
  order by created_at limit 1
) m on true
where c.exercise_id is not null
group by c.exercise_id, question_hash
having count(*) > 1
order by times_asked desc
limit 50;
