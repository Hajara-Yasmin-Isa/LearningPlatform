-- Migration 016: an optional instructor video on a section
--
-- Videos live in a PRIVATE Cloudflare R2 bucket, never in a public place. This table stores
-- only the object key (for example 'python-60/rana-04.mp4'), not a URL. The lesson page signs
-- a short-lived link for a signed-in, enrolled learner at request time (lib/video/r2.ts), so a
-- key read from this table is useless on its own.
--
-- video_bytes and video_seconds are shown on the play button ("18 MB · minti 6") so a learner
-- on mobile data can decide before anything downloads. poster_key is a small still image.
--
-- No policy changes: the new columns follow the existing sections policies.

ALTER TABLE public.sections
  ADD COLUMN video_key     TEXT,
  ADD COLUMN video_bytes   BIGINT  CHECK (video_bytes IS NULL OR video_bytes > 0),
  ADD COLUMN video_seconds INTEGER CHECK (video_seconds IS NULL OR video_seconds > 0),
  ADD COLUMN poster_key    TEXT;

COMMENT ON COLUMN public.sections.video_key IS 'Object key in the private R2 video bucket; signed per request, never public';
COMMENT ON COLUMN public.sections.video_bytes IS 'Size of the video file, shown to learners before they choose to play it';
COMMENT ON COLUMN public.sections.video_seconds IS 'Length of the video in seconds';
COMMENT ON COLUMN public.sections.poster_key IS 'Object key of a small still image shown before the video is played';
