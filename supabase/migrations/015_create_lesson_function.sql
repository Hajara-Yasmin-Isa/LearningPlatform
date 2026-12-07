-- 015_create_lesson_function.sql (A3.1): instructors create a lesson and its sections in one step
--
-- Design decided with Hisa (Slack, Dec 1 2026), modelled on create_regular_class in 012:
--  - create_lesson() is the ONLY way an instructor creates a lesson. There are no instructor INSERT
--    policies on lessons or sections, so nobody can skip the checks below by inserting rows
--    directly (012 review note 3).
--  - A function runs in one transaction. If any section fails, the lesson is never saved, so there
--    is nothing to clean up.
--  - No UPDATE in this card (editing a lesson is not part of the flow), and no instructor DELETE:
--    user_progress cascades on lesson delete (006), so a delete would wipe students' progress.
--  - Error messages are shown inline in the Create Lesson form, so they are written for instructors.

CREATE OR REPLACE FUNCTION public.create_lesson(
    p_course_id UUID,
    p_title TEXT,
    p_description TEXT,
    p_sections JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    caller UUID := auth.uid();
    caller_role TEXT := public.current_user_role();
    course_owner UUID;
    next_order INTEGER;
    new_lesson_id UUID;
BEGIN
    IF caller IS NULL THEN
        RAISE EXCEPTION 'You must be logged in to create a lesson';
    END IF;
    -- COALESCE: a caller with no users row has a NULL role, and NULL NOT IN (...) is not true,
    -- so without it this check would let them through.
    IF COALESCE(caller_role, '') NOT IN ('instructor', 'admin') THEN
        RAISE EXCEPTION 'Only instructors can create lessons';
    END IF;

    -- The card's rule: instructors only in their own courses. Admins may use any course. An
    -- instructor gets the same message whether the course is someone else's or does not exist,
    -- like create_regular_class, so the message does not reveal which course ids exist.
    SELECT instructor_id INTO course_owner FROM public.courses WHERE id = p_course_id;
    IF caller_role = 'instructor' AND course_owner IS DISTINCT FROM caller THEN
        RAISE EXCEPTION 'You can only create lessons in your own courses';
    END IF;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Course not found';
    END IF;

    -- ~ '\S' means "has at least one character that is not whitespace" (spaces, tabs, newlines).
    IF p_title IS NULL OR p_title !~ '\S' THEN
        RAISE EXCEPTION 'A lesson needs a title';
    END IF;
    IF p_sections IS NULL OR jsonb_typeof(p_sections) <> 'array' THEN
        RAISE EXCEPTION 'A lesson needs at least one section';
    END IF;
    IF jsonb_array_length(p_sections) = 0 THEN
        RAISE EXCEPTION 'A lesson needs at least one section';
    END IF;
    -- Each section must be an object whose title is a JSON string with real text in it.
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_sections) AS s(elem)
        WHERE jsonb_typeof(s.elem -> 'title') IS DISTINCT FROM 'string'
           OR (s.elem ->> 'title') !~ '\S'
    ) THEN
        RAISE EXCEPTION 'Every section needs a title';
    END IF;
    -- Content is optional, but when it is there it must be text.
    IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_sections) AS s(elem)
        WHERE COALESCE(jsonb_typeof(s.elem -> 'content'), 'null') NOT IN ('string', 'null')
    ) THEN
        RAISE EXCEPTION 'Section content must be text';
    END IF;

    -- Lock the course row (only after the checks pass) until the function ends, so two lessons
    -- saved at the same moment cannot both get the same lesson_order. NO KEY UPDATE is the
    -- weakest lock that does this; it does not block students enrolling in the course meanwhile.
    PERFORM 1 FROM public.courses WHERE id = p_course_id FOR NO KEY UPDATE;

    SELECT COALESCE(MAX(lesson_order), 0) + 1 INTO next_order
    FROM public.lessons
    WHERE course_id = p_course_id;

    -- Titles lose surrounding whitespace. Section content is stored exactly as typed (leading
    -- spaces matter in code), and becomes NULL only when it is blank.
    INSERT INTO public.lessons (course_id, title, description, lesson_order)
    VALUES (p_course_id, regexp_replace(p_title, '^\s+|\s+$', '', 'g'),
            CASE WHEN p_description ~ '\S' THEN p_description END, next_order)
    RETURNING id INTO new_lesson_id;

    -- WITH ORDINALITY numbers the array's elements 1, 2, 3..., which becomes section_order.
    INSERT INTO public.sections (lesson_id, title, content, section_order)
    SELECT new_lesson_id,
           regexp_replace(s.elem ->> 'title', '^\s+|\s+$', '', 'g'),
           CASE WHEN (s.elem ->> 'content') ~ '\S' THEN s.elem ->> 'content' END,
           s.ord
    FROM jsonb_array_elements(p_sections) WITH ORDINALITY AS s(elem, ord);

    RETURN new_lesson_id;
END;
$$;
REVOKE ALL ON FUNCTION public.create_lesson(UUID, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_lesson(UUID, TEXT, TEXT, JSONB) TO authenticated;
