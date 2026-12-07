-- scripts/malami-rls-check.sql
-- Verifies the B2.3 RLS as three personas: student, stranger, instructor.
-- Run in the Supabase SQL editor (or psql) AFTER migration 014 is applied.
-- Everything runs inside one transaction and is rolled back at the end, so
-- it leaves no data behind.
--
-- It prints one line per check. Every line must say PASS.
--
-- Prerequisites it creates for itself: three users (two students, one
-- instructor), one course owned by the instructor, and one lesson.
-- If public.users has extra NOT NULL columns in your schema, add them to the
-- insert below.

begin;

-- ---------------------------------------------------------------------------
-- Fixtures (as superuser / postgres role)
-- ---------------------------------------------------------------------------
\set student   '11111111-1111-1111-1111-111111111111'
\set stranger  '22222222-2222-2222-2222-222222222222'
\set teacher   '33333333-3333-3333-3333-333333333333'
\set course    '44444444-4444-4444-4444-444444444444'
\set lesson    '55555555-5555-5555-5555-555555555555'

insert into auth.users (id, email) values
  (:'student',  'rls-student@example.test'),
  (:'stranger', 'rls-stranger@example.test'),
  (:'teacher',  'rls-teacher@example.test')
on conflict (id) do nothing;

-- Application roles (012: public.users.role drives current_user_role()).
insert into public.users (id, role) values
  (:'student',  'student'),
  (:'stranger', 'student'),
  (:'teacher',  'instructor')
on conflict (id) do update set role = excluded.role;

-- INSTRUCTOR SETUP: mirrors 012, courses.instructor_id = the teacher.
insert into public.courses (id, title, instructor_id)
  values (:'course', 'RLS check course', :'teacher')
  on conflict (id) do nothing;
insert into public.lessons (id, course_id, title)
  values (:'lesson', :'course', 'RLS check lesson')
  on conflict (id) do nothing;

-- Helper to impersonate a user the way PostgREST does.
create or replace function pg_temp.become(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid::text, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create or replace function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  raise notice '% %', case when ok then 'PASS' else 'FAIL' end, label;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Student creates a conversation and two messages
-- ---------------------------------------------------------------------------
select pg_temp.become(:'student');

insert into public.ai_conversations (id, user_id, lesson_id, model, prompt_version)
  values ('66666666-6666-6666-6666-666666666666', :'student', :'lesson', 'test-model', 'v-test');

insert into public.ai_messages (id, conversation_id, role, content) values
  ('77777777-7777-7777-7777-777777777771', '66666666-6666-6666-6666-666666666666', 'user', 'what is a loop?'),
  ('77777777-7777-7777-7777-777777777772', '66666666-6666-6666-6666-666666666666', 'assistant', 'A loop repeats.');

select pg_temp.check('student reads own conversation',
  (select count(*) = 1 from public.ai_conversations));
select pg_temp.check('student reads own messages',
  (select count(*) = 2 from public.ai_messages));

-- Student can rate the assistant reply.
update public.ai_messages set helpful = true
  where id = '77777777-7777-7777-7777-777777777772';
select pg_temp.check('student rates assistant reply',
  (select helpful is true from public.ai_messages where id = '77777777-7777-7777-7777-777777777772'));

-- Student cannot rate their own user turn (no row passes the policy).
update public.ai_messages set helpful = true
  where id = '77777777-7777-7777-7777-777777777771';
select pg_temp.check('student cannot rate a user turn',
  (select helpful is null from public.ai_messages where id = '77777777-7777-7777-7777-777777777771'));

-- Student cannot edit content (column grant). Expect a permission error.
do $$
begin
  update public.ai_messages set content = 'tampered'
    where id = '77777777-7777-7777-7777-777777777772';
  perform pg_temp.check('student cannot edit content', false);
exception when insufficient_privilege then
  perform pg_temp.check('student cannot edit content', true);
end $$;

-- Student cannot insert a conversation as someone else.
do $$
begin
  insert into public.ai_conversations (user_id, model, prompt_version)
    values ('22222222-2222-2222-2222-222222222222', 'm', 'v');
  perform pg_temp.check('student cannot insert as another user', false);
exception when insufficient_privilege or check_violation then
  perform pg_temp.check('student cannot insert as another user', true);
end $$;

-- ---------------------------------------------------------------------------
-- 2. Stranger (another signed-in learner) sees nothing
-- ---------------------------------------------------------------------------
select pg_temp.become(:'stranger');

select pg_temp.check('stranger sees no conversations',
  (select count(*) = 0 from public.ai_conversations));
select pg_temp.check('stranger sees no messages',
  (select count(*) = 0 from public.ai_messages));

update public.ai_messages set helpful = false
  where id = '77777777-7777-7777-7777-777777777772';
select pg_temp.become(:'student');
select pg_temp.check('stranger cannot change a rating',
  (select helpful is true from public.ai_messages where id = '77777777-7777-7777-7777-777777777772'));

-- ---------------------------------------------------------------------------
-- 3. Instructor: aggregates yes, transcripts no
-- ---------------------------------------------------------------------------
select pg_temp.become(:'teacher');

select pg_temp.check('instructor cannot read transcripts (no select policy)',
  (select count(*) = 0 from public.ai_messages));
select pg_temp.check('instructor cannot read conversations directly',
  (select count(*) = 0 from public.ai_conversations));

select pg_temp.check('instructor sees conversations per lesson for own course',
  (select conversations = 1 from public.malami_conversations_per_lesson(:'course') where lesson_id = :'lesson'));
select pg_temp.check('instructor sees helpful rate for own course',
  (select rated = 1 and helpful = 1 from public.malami_helpful_rate(:'course')));

-- Stranger calling the aggregate gets nothing.
select pg_temp.become(:'stranger');
select pg_temp.check('stranger gets no aggregates',
  (select count(*) = 0 from public.malami_conversations_per_lesson(:'course')));

-- ---------------------------------------------------------------------------
-- 4. Anonymous sees nothing
-- ---------------------------------------------------------------------------
select set_config('role', 'anon', true);
select pg_temp.check('anon sees no conversations',
  (select count(*) = 0 from public.ai_conversations));

rollback;
