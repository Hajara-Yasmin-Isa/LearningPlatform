-- 013_instructor_lesson_write_policies.sql (A3.1): instructors can author lessons in their own courses
--
-- Lets an instructor INSERT and UPDATE lessons and sections, but only inside courses they own
-- (courses.instructor_id = auth.uid()). The existing admin policies from 010 stay as they are;
-- policies stack, so a write is allowed if either the admin or the instructor policy passes.
--
-- Ownership check, following A2.1 (012):
--   lessons:  lesson.course_id -> courses.instructor_id                      (one hop)
--   sections: section.lesson_id -> lessons.course_id -> courses.instructor_id (two hops)
--
-- UPDATE policies have both clauses. USING checks the row before the change (is it yours now?),
-- WITH CHECK checks the row after it (is it still yours?). Without WITH CHECK an instructor could
-- move their own lesson into another instructor's course by changing course_id, or move a section
-- into another instructor's lesson by changing lesson_id.
--
-- No recursion risk (012 review note 9): the lookups read lessons and courses, and neither table's
-- SELECT policies read sections. Instructors can read their own courses (012) and every signed-in
-- user can read lessons (001), so the EXISTS lookups see the rows they need.
-- Indexes: lessons.course_id (007), sections.lesson_id (006) and courses.instructor_id (004)
-- already exist, so no new indexes are needed (012 review note 6).

-- lessons: INSERT ------------------------------------------------------------------------------
CREATE POLICY "Instructors can insert lessons for their courses"
ON public.lessons FOR INSERT TO authenticated
WITH CHECK (
    public.current_user_role() = 'instructor'
    AND EXISTS (
        SELECT 1 FROM public.courses AS co
        WHERE co.id = lessons.course_id AND co.instructor_id = (SELECT auth.uid())
    )
);

-- lessons: UPDATE ------------------------------------------------------------------------------
CREATE POLICY "Instructors can update lessons for their courses"
ON public.lessons FOR UPDATE TO authenticated
USING (
    public.current_user_role() = 'instructor'
    AND EXISTS (
        SELECT 1 FROM public.courses AS co
        WHERE co.id = lessons.course_id AND co.instructor_id = (SELECT auth.uid())
    )
)
WITH CHECK (
    public.current_user_role() = 'instructor'
    AND EXISTS (
        SELECT 1 FROM public.courses AS co
        WHERE co.id = lessons.course_id AND co.instructor_id = (SELECT auth.uid())
    )
);

-- sections: INSERT (two hops: section -> lesson -> course) -------------------------------------
CREATE POLICY "Instructors can insert sections for their lessons"
ON public.sections FOR INSERT TO authenticated
WITH CHECK (
    public.current_user_role() = 'instructor'
    AND EXISTS (
        SELECT 1 FROM public.lessons AS l, public.courses AS co
        WHERE l.id = sections.lesson_id
          AND l.course_id = co.id
          AND co.instructor_id = (SELECT auth.uid())
    )
);

-- sections: UPDATE -----------------------------------------------------------------------------
CREATE POLICY "Instructors can update sections for their lessons"
ON public.sections FOR UPDATE TO authenticated
USING (
    public.current_user_role() = 'instructor'
    AND EXISTS (
        SELECT 1 FROM public.lessons AS l, public.courses AS co
        WHERE l.id = sections.lesson_id
          AND l.course_id = co.id
          AND co.instructor_id = (SELECT auth.uid())
    )
)
WITH CHECK (
    public.current_user_role() = 'instructor'
    AND EXISTS (
        SELECT 1 FROM public.lessons AS l, public.courses AS co
        WHERE l.id = sections.lesson_id
          AND l.course_id = co.id
          AND co.instructor_id = (SELECT auth.uid())
    )
);
