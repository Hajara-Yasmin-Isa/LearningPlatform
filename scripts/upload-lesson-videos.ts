// Uploads prepared lesson videos and their poster images to the private R2 bucket.
//
//   npx tsx scripts/upload-lesson-videos.ts <folder> <key-prefix>
//   e.g. npx tsx scripts/upload-lesson-videos.ts ~/videos/out python-60
//
// Uploads every .mp4 and .jpg in <folder> to <key-prefix>/<file name>, then prints one SQL
// line per video with its key, size and length, ready to paste into the Supabase SQL editor
// (fill in which section each video belongs to). Needs R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
// and R2_BUCKET in .env.local, from an R2 token with write access. Does not print them.
//
// Prepare videos first (smaller files save learners' data; 480p keeps phone-recorded code readable):
//   ffmpeg -i in.mp4 -vf "scale=480:-2,fps=24" -c:v libx264 -preset slow -crf 30 -pix_fmt yuv420p \
//          -c:a aac -b:a 48k -ac 1 -movflags +faststart out/rana-14.mp4
//   ffmpeg -ss 3 -i out/rana-14.mp4 -frames:v 1 -q:v 6 out/rana-14.jpg

import { readdirSync, readFileSync, statSync, existsSync } from 'fs'
import { execFileSync } from 'child_process'
import path from 'path'
import { signedR2Url } from '../lib/video/r2'

if (existsSync('.env.local')) process.loadEnvFile('.env.local')

const [folder, prefix] = process.argv.slice(2)
if (!folder || !prefix) {
    console.error('usage: npx tsx scripts/upload-lesson-videos.ts <folder> <key-prefix>')
    process.exit(1)
}

function durationSeconds(file: string): number | null {
    try {
        const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])
        return Math.round(parseFloat(out.toString()))
    } catch {
        return null
    }
}

async function upload(file: string, key: string, contentType: string) {
    const url = signedR2Url(key, { method: 'PUT', expiresSeconds: 900 })
    if (!url) throw new Error('R2 is not configured: set R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET in .env.local')
    const res = await fetch(url, { method: 'PUT', body: readFileSync(file), headers: { 'Content-Type': contentType } })
    if (!res.ok) {
        // R2 error bodies are XML with a Code element; they never echo the secret.
        const code = (await res.text()).match(/<Code>([^<]+)<\/Code>/)?.[1] ?? ''
        throw new Error(`${path.basename(file)}: HTTP ${res.status} ${code}`)
    }
}

async function main() {
    const files = readdirSync(folder).filter((f) => /\.(mp4|jpg)$/i.test(f)).sort()
    const sql: string[] = []
    for (const name of files) {
        const file = path.join(folder, name)
        const key = `${prefix}/${name}`
        const isVideo = name.toLowerCase().endsWith('.mp4')
        await upload(file, key, isVideo ? 'video/mp4' : 'image/jpeg')
        console.log(`uploaded ${key}`)
        if (isVideo) {
            const poster = name.replace(/\.mp4$/i, '.jpg')
            const posterKey = files.includes(poster) ? `'${prefix}/${poster}'` : 'NULL'
            sql.push(
                `UPDATE sections SET video_key = '${key}', video_bytes = ${statSync(file).size}, ` +
                    `video_seconds = ${durationSeconds(file) ?? 'NULL'}, poster_key = ${posterKey} WHERE id = '<section id>';`
            )
        }
    }
    console.log('\n-- SQL for the Supabase SQL editor (replace <section id>):')
    console.log(sql.join('\n'))
}

main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
})
