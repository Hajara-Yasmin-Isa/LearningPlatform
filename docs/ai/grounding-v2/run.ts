// B3.1 grounding harness — runs every case through each grounding approach and records
// the reply, the latency, and the prompt tokens.
//
//   OLLAMA_MODEL=gemma2:2b npx tsx docs/ai/grounding-v2/run.ts
//   AI_PROVIDER=cloudflare npx tsx docs/ai/grounding-v2/run.ts     (Llama 4 Scout)
//   npx tsx docs/ai/grounding-v2/run.ts --arms A1,B --limit 3      (quick check)
//
// B2.4's eval harness was never built, so this is a scratch one. It is deliberately NOT the
// production path: it calls Ollama's /api/chat directly, unstreamed, because the response
// carries prompt_eval_count. That number is what the team lead asked for — on Cloudflare the
// prompt is most of the cost of a call — and the streaming client does not surface it.
// Everything upstream of the call (the system prompt) is built by the real
// buildSystemPrompt(), so what is measured is the prompt the app would actually send.
//
// Three arms, not two. The card describes the shipped approach as "current-section
// stuffing", but app/api/malami/route.ts fetches `sections(...)` for the whole lesson, so
// what ships is whole-lesson stuffing. Both are measured, or the comparison would be
// against something we do not run.

import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { loadCorpus, type Section } from './corpus'
import { Bm25 } from './bm25'
import { buildSystemPrompt, type Grounding } from '../../../lib/ai/malamiPrompt'
import { DEFAULT_CLOUDFLARE_MODEL } from '../../../lib/ai/cloudflareClient'
import bakeoff from '../bakeoff/test-set.json'
import crossLesson from './cross-lesson-cases.json'

// Both providers are unstreamed for the same reason: only the unstreamed response carries
// the prompt token count. Cloudflare additionally reports `neurons` per call, which is the
// unit the free plan is actually budgeted in, so on that provider the cost column is
// measured rather than extrapolated from tokens.
const PROVIDER = process.env.AI_PROVIDER?.trim().toLowerCase() === 'cloudflare' ? 'cloudflare' : 'ollama'
const CF_MODEL = process.env.CLOUDFLARE_MODEL?.trim() || DEFAULT_CLOUDFLARE_MODEL
const MODEL = PROVIDER === 'cloudflare' ? CF_MODEL : (process.env.OLLAMA_MODEL ?? 'gemma2:2b')
const BASE_URL = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434'
const RETRIEVAL_K = 3

type ArmId = 'A1' | 'A2' | 'B'

const ARMS: Record<ArmId, string> = {
    A1: 'current section only',
    A2: 'whole lesson (as shipped)',
    B: `BM25 retrieval, top ${RETRIEVAL_K} of 18 sections`,
}

interface Case {
    id: string
    // null for a learner chatting with no lesson open (C02, C05). Stuffing has nothing to
    // offer there; retrieval still does, which is part of what this study measures.
    sectionTitle: string | null
    message: string
    exercise?: Grounding['exercise']
    expectation: string
    crossLesson: boolean
}

// ---------- cases ----------

function buildCases(): Case[] {
    const cases: Case[] = []

    for (const c of bakeoff.exercise_cases) {
        cases.push({
            id: c.id,
            sectionTitle: c.section_title,
            // The bake-off sent the learner's wrong answer as their message. Same here, so
            // the two studies' replies are comparable.
            message: `I answered: ${c.student_answer}`,
            exercise: {
                question: c.question,
                exerciseType: c.exercise_type as 'multiple_choice' | 'code' | 'text',
                options: c.options,
                correctAnswer: c.correct_answer,
                functionName: null,
                testCases: null,
            },
            expectation: `Correct answer: ${c.correct_answer}. Mistake: ${c.why_this_mistake}`,
            crossLesson: false,
        })
    }

    for (const c of bakeoff.conversation_cases) {
        cases.push({
            id: c.id,
            sectionTitle: c.section_title,
            message: c.student_message,
            expectation: c.what_good_looks_like,
            crossLesson: false,
        })
    }

    for (const c of crossLesson.cases) {
        cases.push({
            id: c.id,
            sectionTitle: c.section_title,
            message: c.student_message,
            expectation: `${c.what_good_looks_like} (needs "${c.needs_section}" from lesson "${c.needs_lesson}")`,
            crossLesson: true,
        })
    }

    return cases
}

// ---------- grounding per arm ----------

function groundingFor(arm: ArmId, kase: Case, corpus: Section[], index: Bm25): Grounding {
    const current = kase.sectionTitle ? corpus.find((s) => s.title === kase.sectionTitle) : undefined
    if (kase.sectionTitle && !current) {
        throw new Error(`case ${kase.id}: no section titled "${kase.sectionTitle}" in the corpus`)
    }

    const grounding: Grounding = kase.exercise ? { exercise: kase.exercise } : {}

    // No section open. Both stuffing arms have nothing to attach; retrieval does not need a
    // section to start from, so it is the only arm that can ground these at all.
    if (!current) {
        if (arm === 'B') {
            const hits = index.search(kase.message, RETRIEVAL_K)
            if (hits.length > 0) {
                grounding.lesson = {
                    title: hits[0].section.lessonTitle,
                    sections: hits.map((h) => ({
                        title: `${h.section.title} (from the lesson "${h.section.lessonTitle}")`,
                        content: h.section.content,
                    })),
                }
            }
        }
        return grounding
    }

    if (arm === 'A1') {
        grounding.lesson = {
            title: current.lessonTitle,
            sections: [{ title: current.title, content: current.content }],
        }
    } else if (arm === 'A2') {
        grounding.lesson = {
            title: current.lessonTitle,
            sections: corpus
                .filter((s) => s.lessonId === current.lessonId)
                .sort((a, b) => a.order - b.order)
                .map((s) => ({ title: s.title, content: s.content })),
        }
    } else {
        // Retrieval runs on the learner's message plus the exercise question, which is the
        // information the route would have at the same moment.
        const query = [kase.message, kase.exercise?.question ?? ''].join(' ')
        const hits = index.search(query, RETRIEVAL_K)

        // The current section is always included, even if BM25 did not rank it. Dropping the
        // section the learner is looking at would be a regression no scorecard could excuse.
        const sections = [current, ...hits.map((h) => h.section).filter((s) => s.id !== current.id)]
            .slice(0, RETRIEVAL_K)

        grounding.lesson = {
            title: current.lessonTitle,
            // Provenance matters once passages cross lesson boundaries: without the lesson
            // name the model is told that "Arrays" is part of "Control Flow".
            sections: sections.map((s) => ({
                title: s.id === current.id ? s.title : `${s.title} (from the lesson "${s.lessonTitle}")`,
                content: s.content,
            })),
        }
    }

    return grounding
}

// ---------- the model call ----------

interface Reply {
    text: string
    promptTokens: number
    replyTokens: number
    latencyMs: number
    // Cloudflare only; 0 on Ollama, which has no such unit.
    neurons: number
}

async function ask(systemPrompt: string, message: string): Promise<Reply> {
    return PROVIDER === 'cloudflare'
        ? withRetry(() => askCloudflare(systemPrompt, message))
        : askOllama(systemPrompt, message)
}

// A 60-call run over the public internet will occasionally lose a TLS read; the first full
// Cloudflare run died on call 46 of 60 with ETIMEDOUT and threw away everything before it.
// Transport failures and Cloudflare's own 5xx/429 are retried; a 4xx is not, because a bad
// token or a malformed body will fail identically every time.
async function withRetry<T>(call: () => Promise<T>, attempts = 4): Promise<T> {
    let lastErr: unknown
    for (let i = 1; i <= attempts; i++) {
        try {
            return await call()
        } catch (err) {
            lastErr = err
            const msg = err instanceof Error ? err.message : String(err)
            const permanent = /Cloudflare responded 4(0[0-9]|1[0-8])/.test(msg)
            if (permanent || i === attempts) break
            const waitMs = 2000 * i
            console.log(`   retrying after ${msg.slice(0, 80)} — attempt ${i + 1}/${attempts} in ${waitMs}ms`)
            await new Promise((r) => setTimeout(r, waitMs))
        }
    }
    throw lastErr
}

// Workers AI REST, unstreamed. `result.usage` carries prompt_tokens, completion_tokens and
// neurons. Latency here includes the round trip to Cloudflare, so it is not comparable with
// the Ollama latencies in the earlier run — it is network plus inference, not inference.
async function askCloudflare(systemPrompt: string, message: string): Promise<Reply> {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim()
    const token = process.env.CLOUDFLARE_API_TOKEN?.trim()
    if (!accountId || !token) {
        throw new Error('set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to run against Cloudflare')
    }
    const base = process.env.CLOUDFLARE_API_BASE?.trim() || 'https://api.cloudflare.com/client/v4'

    const started = Date.now()
    const res = await fetch(`${base}/accounts/${accountId}/ai/run/${CF_MODEL}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            stream: false,
            temperature: 0.4,
            max_tokens: 400,
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: message },
            ],
        }),
    })
    const latencyMs = Date.now() - started

    // The token must never reach a log line, so only Cloudflare's own message is kept.
    if (!res.ok) {
        const text = await res.text().catch(() => '')
        let detail = ''
        try {
            const body = JSON.parse(text) as { errors?: { code?: number; message?: string }[] }
            detail = body.errors?.[0]?.message ?? ''
        } catch { /* not JSON */ }
        throw new Error(`Cloudflare responded ${res.status}${detail ? `: ${detail}` : ''}`)
    }

    const body = await res.json() as {
        result?: {
            response?: string
            usage?: { prompt_tokens?: number; completion_tokens?: number; neurons?: number }
        }
    }
    const usage = body.result?.usage ?? {}
    return {
        text: (body.result?.response ?? '').trim(),
        promptTokens: usage.prompt_tokens ?? 0,
        replyTokens: usage.completion_tokens ?? 0,
        neurons: usage.neurons ?? 0,
        latencyMs,
    }
}

async function askOllama(systemPrompt: string, message: string): Promise<Reply> {
    const started = Date.now()
    const res = await fetch(`${BASE_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            model: MODEL,
            stream: false,
            options: { temperature: 0.4, num_predict: 400 },
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: message },
            ],
        }),
    })
    if (!res.ok) throw new Error(`Ollama responded ${res.status}: ${await res.text()}`)

    const body = await res.json()
    return {
        text: (body.message?.content ?? '').trim(),
        promptTokens: body.prompt_eval_count ?? 0,
        replyTokens: body.eval_count ?? 0,
        neurons: 0,
        latencyMs: Date.now() - started,
    }
}

// ---------- run ----------

interface Row extends Reply {
    caseId: string
    arm: ArmId
    crossLesson: boolean
    sectionTitle: string | null
    message: string
    expectation: string
    promptChars: number
    retrieved?: string[]
}

async function main() {
    const argArms = process.argv.find((a) => a.startsWith('--arms='))?.split('=')[1]
    const argLimit = process.argv.find((a) => a.startsWith('--limit='))?.split('=')[1]
    const arms = (argArms ? argArms.split(',') : ['A1', 'A2', 'B']) as ArmId[]

    const corpus = loadCorpus()
    const index = new Bm25(corpus)
    let cases = buildCases()
    if (argLimit) cases = cases.slice(0, Number(argLimit))

    console.log(`provider: ${PROVIDER}`)
    console.log(`model:   ${MODEL}`)
    console.log(`corpus:  ${corpus.length} sections`)
    console.log(`cases:   ${cases.length} (${cases.filter((c) => c.crossLesson).length} cross-lesson)`)
    console.log(`arms:    ${arms.map((a) => `${a} = ${ARMS[a]}`).join(' · ')}`)
    console.log(`total:   ${cases.length * arms.length} model calls\n`)

    // One throwaway call first. Ollama loads the model on the first request, which on this
    // laptop added ~6 s to whichever arm happened to run first and would have shown up in
    // the comparison as a property of that arm. Harmless on Cloudflare (one extra call,
    // under a neuron), and kept so both runs have the same shape.
    process.stdout.write('warming the model… ')
    await ask('You are a test harness warming up.', 'Say ok.')
    console.log('done\n')

    const rows: Row[] = []

    const outDir = join(process.cwd(), 'docs/ai/grounding-v2/results')
    mkdirSync(outDir, { recursive: true })
    const stamp = MODEL.replace(/^@cf\//, '').replace(/[^a-z0-9]+/gi, '_')
    const outPath = join(outDir, `raw-${stamp}.json`)
    // Written after every call, not at the end. `cases` and `armsRun` go in the file so a
    // partial run is identifiable as partial: a short file that looks like a complete one is
    // worse than no file, and a --limit smoke test writes to this same path.
    const save = () => writeFileSync(outPath, JSON.stringify({
        provider: PROVIDER,
        model: MODEL,
        retrievalK: RETRIEVAL_K,
        arms: ARMS,
        armsRun: arms,
        casesPlanned: cases.length * arms.length,
        callsRecorded: rows.length,
        complete: rows.length === cases.length * arms.length,
        rows,
    }, null, 2))
    save()

    for (const kase of cases) {
        for (const arm of arms) {
            const grounding = groundingFor(arm, kase, corpus, index)
            const systemPrompt = buildSystemPrompt(grounding)
            const reply = await ask(systemPrompt, kase.message)

            rows.push({
                caseId: kase.id,
                arm,
                crossLesson: kase.crossLesson,
                sectionTitle: kase.sectionTitle,
                message: kase.message,
                expectation: kase.expectation,
                promptChars: systemPrompt.length,
                retrieved: arm === 'B' ? grounding.lesson?.sections.map((s) => s.title) : undefined,
                ...reply,
            })
            save()

            console.log(
                `${kase.id.padEnd(4)} ${arm.padEnd(3)} ` +
                `prompt ${String(reply.promptTokens).padStart(5)} tok  ` +
                `reply ${String(reply.replyTokens).padStart(4)} tok  ` +
                `${String(reply.latencyMs).padStart(6)} ms` +
                (PROVIDER === 'cloudflare' ? `  ${reply.neurons.toFixed(2)} neurons` : ''),
            )
        }
    }

    // Per-arm means. Quality is scored by hand afterwards (see scores.csv); these are the
    // numbers the machine can produce honestly on its own.
    console.log(`\n${'─'.repeat(64)}`)
    console.log('arm  prompt tok (mean)   latency ms (mean)   reply tok (mean)' + (PROVIDER === 'cloudflare' ? '   neurons (mean)   replies/day' : ''))
    for (const arm of arms) {
        const r = rows.filter((x) => x.arm === arm)
        const mean = (f: (x: Row) => number) => Math.round(r.reduce((s, x) => s + f(x), 0) / r.length)
        const meanF = (f: (x: Row) => number) => r.reduce((s, x) => s + f(x), 0) / r.length
        // The free plan's 10,000 neurons a day, divided by this arm's measured cost per
        // call: the number the budget argument actually turns on.
        const perDay = PROVIDER === 'cloudflare' ? Math.floor(10_000 / meanF((x) => x.neurons)) : 0
        console.log(
            `${arm.padEnd(4)} ${String(mean((x) => x.promptTokens)).padStart(13)} ${String(mean((x) => x.latencyMs)).padStart(19)} ${String(mean((x) => x.replyTokens)).padStart(18)}` +
            (PROVIDER === 'cloudflare' ? `   ${meanF((x) => x.neurons).toFixed(2).padStart(14)}   ${String(perDay).padStart(11)}` : ''),
        )
    }

    if (PROVIDER === 'cloudflare') {
        const total = rows.reduce((s, x) => s + x.neurons, 0)
        console.log(`\ntotal neurons spent this run: ${total.toFixed(0)} of the 10,000/day free allowance`)
    }

    console.log(`\nraw replies: docs/ai/grounding-v2/results/raw-${stamp}.json`)
}

main()
