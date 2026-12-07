// Database type definitions
// These should match your Supabase schema

export interface Lesson {
  id: string
  course_id: string
  title: string
  description: string | null
  lesson_order: number
  created_at: string
  updated_at: string
}

export interface Section {
  id: string
  lesson_id: string
  title: string
  content: string | null
  section_order: number
  created_at: string
  // Optional instructor video (migration 016). Keys point into the private R2 bucket;
  // the lesson page turns them into short-lived links (see SectionVideo).
  video_key?: string | null
  video_bytes?: number | null
  video_seconds?: number | null
  poster_key?: string | null
}

// What the browser gets for a section's video: signed links that expire, never the keys.
export interface SectionVideo {
  src: string
  poster: string | null
  bytes: number | null
  seconds: number | null
}

export interface Exercise {
  id: string
  section_id: string
  question: string
  exercise_type: 'multiple_choice' | 'code' | 'text'
  correct_answer: string
  options: string[] | null
  exercise_order: number
  created_at: string
  function_name: string | null
  test_cases: Array<{ input: unknown[], expected: unknown }> | null
}

export interface UserProgress {
  id: string
  user_id: string
  lesson_id: string
  section_id: string | null
  completed: boolean
  last_accessed: string
  created_at: string
}

// Example: Type for a lesson with its sections
export interface LessonWithSections extends Lesson {
  sections: Section[]
}

export interface Course {
  id: string
  title: string
  description: string | null
  thumbnail_url: string | null
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced'
  duration_minutes: number | null
  instructor_id: string
  published: boolean
  created_at: string
}

export interface Enrollment {
  id: string
  user_id: string
  course_id: string
  enrolled_at: string
}

// A course a user is enrolled in, with how many sections they've completed
export interface EnrolledCourseWithProgress {
  course: Course
  sectionsCompleted: number
  totalSections: number
}

// Course joined with instructor's basic info from the users table
export interface CourseWithInstructor extends Course {
  users: {
    name: string
    username: string
  } | null
  lessonCount: number
}

// A lesson with the current user's completion status
export interface UserLesson {
  id: string
  title: string
  completed: boolean
  total: number
}

// Roles a user can hold, matching the CHECK constraint on users.role
export type UserRole = 'student' | 'instructor' | 'admin'

// Classes model (A2.1). Row types are singular, like every other type in this file.
export interface Class {
  id: string
  course_id: string
  instructor_id: string | null
  name: string
  join_code: string | null
  is_general: boolean
  created_at: string
}

export interface ClassMember {
  id: string
  class_id: string
  user_id: string
  joined_at: string
}

// Instructor dashboard (A1.3 "My students", A1.4 "Real analytics").
// One place for these shapes: the data layer and both tabs import them from here.
export interface InstructorCourseStats {
  courseId: string
  title: string
  enrollments: number
  totalSections: number
  /** 0–100: mean over enrolled students of (sections completed / total sections) */
  averageCompletion: number
}

export interface EnrolledStudentCourse {
  courseId: string
  courseTitle: string
  sectionsCompleted: number
  totalSections: number
}

export interface EnrolledStudent {
  studentId: string
  name: string | null
  courses: EnrolledStudentCourse[]
}

// What the Create Lesson form sends to createLesson (A3.1). No lesson_order or section_order:
// create_lesson() numbers the lesson within its course and the sections by their array position.
export type NewLesson = Pick<Lesson, 'course_id' | 'title' | 'description'>
export type NewSection = Pick<Section, 'title' | 'content'>
