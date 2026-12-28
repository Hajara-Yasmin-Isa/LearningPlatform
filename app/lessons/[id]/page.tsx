import LessonSections from '@/components/features/lessons/LessonSections'
import { createServerClient } from '@/lib/supabase/server'
import { notFound, redirect } from 'next/navigation'
import { signedR2Url } from '@/lib/video/r2'
import type { Section, SectionVideo } from '@/types/database'

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    const supabase = await createServerClient()
    const { data } = await supabase.from('lessons').select('title').eq('id', id).single()
    return { title: data?.title ?? 'Lesson' }
}

export default async function LessonPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params

    const supabase = await createServerClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
        redirect(`/auth/login?next=${encodeURIComponent(`/lessons/${id}`)}`)
    }

    const { data: lesson } = await supabase
        .from('lessons')
        .select('*, sections(*, exercises(*))')
        .eq('id', id)
        .order('section_order', { referencedTable: 'sections', ascending: true })
        .single()

    if (!lesson) notFound()

    const courseId = lesson.course_id
    const { data: enrollment } = await supabase
        .from('enrollments')
        .select('id')
        .eq('user_id', user.id)
        .eq('course_id', courseId)
        .single()

    if (!enrollment) {
        redirect(`/courses/${courseId}?message=enroll-first`)
    }

    // Videos: signed only here, after the login and enrollment checks, so a link exists only
    // for a learner allowed to watch. Links last 6 hours; the keys themselves stay on the server.
    const sections = (lesson.sections ?? []).map((section: Section & Record<string, unknown>) => {
        const { video_key, poster_key, video_bytes, video_seconds, ...rest } = section
        const src = video_key ? signedR2Url(video_key) : null
        const video: SectionVideo | null = src
            ? {
                  src,
                  poster: poster_key ? signedR2Url(poster_key) : null,
                  bytes: video_bytes ?? null,
                  seconds: video_seconds ?? null,
              }
            : null
        return { ...rest, video }
    })

    return (
        <div className="max-w-3xl mx-auto px-6 py-10">
            <h1 className="text-2xl font-bold">{lesson.title}</h1>

            <LessonSections
                sections={sections}
                courseId={lesson.course_id}
                userId={user?.id ?? null}
                lessonId={lesson.id}
                lessonOrder={lesson.lesson_order}
            />
        </div>
    )
}
