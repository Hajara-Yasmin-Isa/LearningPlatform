# Lesson videos

Any lesson section can have one instructor video. Learners see a still image and a button that
says how much data the video uses ("Kalli bidiyon malami · 5.9 MB · minti 7"). Nothing downloads
until they tap it. This matters: most learners are on mobile data.

## Where videos live

Videos sit in a **private** Cloudflare R2 bucket. They are never public and never on YouTube, so
the authors keep the rights to their content. The database stores only the file's key
(`sections.video_key`, migration 016). When an enrolled, signed-in learner opens the lesson, the
page signs a link to the file that expires after 6 hours (`lib/video/r2.ts`). A key copied out
of the database, or a link shared after it expires, does not play.

Be honest about the limit: anyone who can watch a video can screen-record it. The private bucket
stops people copying and sharing the file, not recording the screen.

## Settings

In `.env.local` for local work, and in Vercel (Preview and Production), never in git:

```
R2_BUCKET=<bucket name>
R2_ACCESS_KEY_ID=<from an R2 API token>
R2_SECRET_ACCESS_KEY=<from the same token>
# R2_ACCOUNT_ID defaults to CLOUDFLARE_ACCOUNT_ID
```

The site only needs **read** access. Use a separate token with write access for uploading,
keep it on the uploader's laptop, and do not put it in Vercel.

Without these settings the lesson page works and simply shows no video.

## Adding a video

1. Shrink it. 480 px wide keeps code typed on a phone readable at about a twelfth of the size:
   ```
   ffmpeg -i in.mp4 -vf "scale=480:-2,fps=24" -c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p \
          -c:a aac -b:a 48k -ac 1 -movflags +faststart out/rana-14.mp4
   ffmpeg -ss 3 -i out/rana-14.mp4 -frames:v 1 -q:v 6 out/rana-14.jpg
   ```
2. Upload it: `npx tsx scripts/upload-lesson-videos.ts out python-60`
3. Paste the `UPDATE sections ...` line the script prints into the Supabase SQL editor, with the
   section's id filled in.

## Lesson text formatting

Section content is plain text. Blank lines separate paragraphs, and `[[tip:...]]` callouts work
as before. Also:

- Three backticks open a code box. ` ```python ` is code, ` ```output ` is what it prints, and
  ` ```answer ` is a worked answer hidden behind "Duba amsa".
- A paragraph whose lines all start with `- ` or `1. ` becomes a list.

## Tests

`npx tsx scripts/r2-presign-test.ts` checks the link signer against the AWS reference example.
No account or network needed.
