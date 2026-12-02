-- Verification for 013_create_lesson_function.sql (A3.1).
--
-- How to run: like verify_classes_rls.sql. In the Supabase SQL editor (or psql) against a DEV
-- database with 013 applied, fill in the three ids and run the whole file. It ends with a row
-- saying PASS, or stops at the first check that fails with an error starting "FAIL n".
-- Everything runs in a transaction that is rolled back, so nothing is saved.

BEGIN;

-- >>> fill these in <<<  instructor1 owns course1; instructor2 is an instructor who does not.
SELECT set_config('test.instructor1', '00000000-0000-0000-0000-000000000000', true);
SELECT set_config('test.instructor2', '00000000-0000-0000-0000-000000000000', true);
SELECT set_config('test.course1',     '00000000-0000-0000-0000-000000000000', true);

-- Signed in as instructor1, the same way PostgREST does it
SELECT set_config('request.jwt.claims', json_build_object('sub', current_setting('test.instructor1'), 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

-- 1. instructor1 creates a two-section lesson in their own course: sections ordered 1, 2
DO $$
DECLARE
    new_id UUID;
    orders INTEGER[];
BEGIN
    new_id := public.create_lesson(current_setting('test.course1')::uuid, 'Verify lesson', NULL,
        '[{"title": "First", "content": "a"}, {"title": "Second", "content": null}]'::jsonb);
    SELECT array_agg(section_order ORDER BY section_order) INTO orders
    FROM public.sections WHERE lesson_id = new_id;
    IF orders IS DISTINCT FROM ARRAY[1, 2] THEN
        RAISE EXCEPTION 'FAIL 1: expected sections ordered {1,2}, got %', orders;
    END IF;
END $$;

-- 2. (Hisa) one section has an empty title: rejected, and no lesson row is left behind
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
