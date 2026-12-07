-- Verification for 015_create_lesson_function.sql (A3.1).
--
-- How to run: like verify_classes_rls.sql. In the Supabase SQL editor (or psql) against a DEV
-- database with 015 applied, fill in the three ids and run the whole file. It ends with a row
-- saying PASS, or stops at the first check that fails with an error starting "FAIL n".
-- Everything runs in a transaction that is rolled back, so nothing is saved.

BEGIN;

-- >>> fill these in <<<  instructor1 owns course1; instructor2 is an instructor who does not.
SELECT set_config('test.instructor1', '00000000-0000-0000-0000-000000000000', true);
SELECT set_config('test.instructor2', '00000000-0000-0000-0000-000000000000', true);
SELECT set_config('test.course1',     '00000000-0000-0000-0000-000000000000', true);

-- Setup check, so a wrong id gives a clear message instead of a misleading FAIL
DO $$
BEGIN
    IF (SELECT role FROM public.users WHERE id = current_setting('test.instructor1')::uuid) IS DISTINCT FROM 'instructor'
       OR (SELECT role FROM public.users WHERE id = current_setting('test.instructor2')::uuid) IS DISTINCT FROM 'instructor' THEN
        RAISE EXCEPTION 'SETUP: instructor1 and instructor2 must both be users with role instructor';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.courses
                   WHERE id = current_setting('test.course1')::uuid
                     AND instructor_id = current_setting('test.instructor1')::uuid) THEN
        RAISE EXCEPTION 'SETUP: course1 must be a course whose instructor is instructor1';
    END IF;
END $$;

-- Signed in as instructor1, the same way PostgREST does it
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('test.instructor1'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

-- 1. instructor1 creates a two-section lesson in their own course: it becomes the course's next
--    lesson, and its sections are ordered 1, 2
DO $$
DECLARE
    before_max INTEGER;
    new_id UUID;
    new_order INTEGER;
    orders INTEGER[];
BEGIN
    SELECT COALESCE(MAX(lesson_order), 0) INTO before_max
    FROM public.lessons WHERE course_id = current_setting('test.course1')::uuid;
    new_id := public.create_lesson(current_setting('test.course1')::uuid, 'Verify lesson', NULL,
        '[{"title": "First", "content": "a"}, {"title": "Second", "content": null}]'::jsonb);
    SELECT lesson_order INTO new_order FROM public.lessons WHERE id = new_id;
    IF new_order IS DISTINCT FROM before_max + 1 THEN
        RAISE EXCEPTION 'FAIL 1: expected lesson_order %, got %', before_max + 1, new_order;
    END IF;
    SELECT array_agg(section_order ORDER BY section_order) INTO orders
    FROM public.sections WHERE lesson_id = new_id;
    IF orders IS DISTINCT FROM ARRAY[1, 2] THEN
        RAISE EXCEPTION 'FAIL 1: expected sections ordered {1,2}, got %', orders;
    END IF;
END $$;

-- 2. (Hisa) one section has an empty title: rejected, and no lesson row is left behind.
--    The input check catches this before anything is inserted. That a failure later in the
--    function also undoes the lesson insert is Postgres's guarantee (one call, one transaction).
DO $$
DECLARE err TEXT;
BEGIN
    BEGIN
        PERFORM public.create_lesson(current_setting('test.course1')::uuid, 'Half lesson', NULL,
            '[{"title": "Fine", "content": null}, {"title": "   ", "content": null}]'::jsonb);
    EXCEPTION WHEN OTHERS THEN
        err := SQLERRM;
    END;
    IF err IS DISTINCT FROM 'Every section needs a title' THEN
        RAISE EXCEPTION 'FAIL 2: expected the empty-title error, got: %', COALESCE(err, 'no error');
    END IF;
    IF EXISTS (SELECT 1 FROM public.lessons WHERE title = 'Half lesson') THEN
        RAISE EXCEPTION 'FAIL 2: a lesson row was left behind';
    END IF;
END $$;

-- 3. even the course owner cannot skip the function with a direct insert (no back door)
DO $$
DECLARE err TEXT;
BEGIN
    BEGIN
        INSERT INTO public.lessons (course_id, title, lesson_order)
        VALUES (current_setting('test.course1')::uuid, 'Back door lesson', 999);
    EXCEPTION WHEN OTHERS THEN
        err := SQLERRM;
    END;
    IF err IS NULL OR err NOT LIKE '%row-level security%' THEN
        RAISE EXCEPTION 'FAIL 3: a direct insert into lessons was not blocked by RLS (got: %)', COALESCE(err, 'no error');
    END IF;

    -- same for sections, into the lesson check 1 created
    err := NULL;
    BEGIN
        INSERT INTO public.sections (lesson_id, title, section_order)
        SELECT id, 'Back door section', 99 FROM public.lessons
        WHERE course_id = current_setting('test.course1')::uuid AND title = 'Verify lesson';
    EXCEPTION WHEN OTHERS THEN
        err := SQLERRM;
    END;
    IF err IS NULL OR err NOT LIKE '%row-level security%' THEN
        RAISE EXCEPTION 'FAIL 3: a direct insert into sections was not blocked by RLS (got: %)', COALESCE(err, 'no error');
    END IF;
END $$;
RESET ROLE;

-- 4. (Hisa) instructor2 tries to create a lesson in instructor1's course: must fail
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('test.instructor2'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE err TEXT;
BEGIN
    BEGIN
        PERFORM public.create_lesson(current_setting('test.course1')::uuid, 'Sneaky lesson', NULL,
            '[{"title": "x", "content": null}]'::jsonb);
    EXCEPTION WHEN OTHERS THEN
        err := SQLERRM;
    END;
    IF err IS DISTINCT FROM 'You can only create lessons in your own courses' THEN
        RAISE EXCEPTION 'FAIL 4: expected the own-course error, got: %', COALESCE(err, 'no error, the lesson was created');
    END IF;
END $$;
RESET ROLE;

SELECT 'PASS: all 4 checks' AS result;

ROLLBACK;
