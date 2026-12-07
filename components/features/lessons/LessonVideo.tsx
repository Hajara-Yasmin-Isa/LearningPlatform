'use client'

import { useState } from 'react'
import { SectionVideo } from '@/types/database'

// The instructor's video for a section, built to save learners' mobile data:
// nothing but a small still image loads until the learner taps play, and the button says how
// much data the video will use. The <video> element is not even created before that tap, so
// the browser cannot start downloading it on its own.

function formatSize(bytes: number | null): string | null {
    if (!bytes) return null
    const mb = bytes / 1_000_000
    return mb < 10 ? `${mb.toFixed(1)} MB` : `${Math.round(mb)} MB`
}

function formatLength(seconds: number | null): string | null {
    if (!seconds) return null
    const minutes = Math.max(1, Math.round(seconds / 60))
    return `minti ${minutes}`
}

export default function LessonVideo({ video }: { video: SectionVideo }) {
    const [playing, setPlaying] = useState(false)
    const [failed, setFailed] = useState(false)

    const details = [formatSize(video.bytes), formatLength(video.seconds)].filter(Boolean).join(' · ')

    if (failed) {
        return (
            <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                Bidiyon bai buɗe ba. Idan shafin ya daɗe a buɗe, ka sake loda shafin (refresh) ka gwada.
            </div>
        )
    }

    if (playing) {
        return (
            <div className="mb-6 flex justify-center">
                <video
                    src={video.src}
                    controls
                    autoPlay
                    playsInline
                    preload="auto"
                    controlsList="nodownload noremoteplayback"
                    disablePictureInPicture
                    onContextMenu={(e) => e.preventDefault()}
                    onError={() => setFailed(true)}
                    className="max-h-[75vh] w-auto max-w-full rounded-xl bg-black"
                />
            </div>
        )
    }

    return (
        <div className="mb-6 flex justify-center">
            <button
                type="button"
                onClick={() => setPlaying(true)}
                className="group relative w-full max-w-xs overflow-hidden rounded-xl bg-gray-900 text-left"
                aria-label={`Kalli bidiyon malami${details ? ` (${details})` : ''}`}
            >
                {video.poster ? (
                    // A plain <img>: next/image would re-host the signed link through the optimizer.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={video.poster} alt="" className="aspect-[9/16] w-full object-cover opacity-60" />
                ) : (
                    <div className="aspect-[9/16] w-full" />
                )}
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-white">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-2xl text-gray-900 transition-transform group-hover:scale-110">
                        ▶
                    </span>
                    <span className="font-semibold">Kalli bidiyon malami</span>
                    {details && <span className="text-sm text-white/80">{details}</span>}
                    <span className="text-xs text-white/70">
                        Bidiyon ba zai fara saukewa ba sai ka danna.
                    </span>
                </div>
            </button>
        </div>
    )
}
