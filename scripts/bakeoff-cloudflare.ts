// Bake-off runner for Cloudflare Workers AI (B1.4).
//
// run_bakeoff.py talks only to Ollama (/api/chat, /api/ps), so it cannot reach Workers AI.
// This runner reads the same test-set.json and writes a comparable result shape, going
// through chatStream() in lib/ai/modelClient.ts so it exercises the pipeline the app uses.
//
//   set -a; source .env.local; set +a
//   npx tsx scripts/bakeoff-cloudflare.ts --model @cf/meta/llama-4-scout-17b-16e-instruct
//
// One call per case, sequential, no retries. 15 cases per run.
//
// Differences from the laptop runs, recorded in the output:
//   - no seed. Ollama runs pinned seed 42; Workers AI takes no seed.
//   - no memory_mb. Neurons per call replaces it, read from the Workers AI dashboard.
//   - no token counts. The stream yields text, not usage; chars are recorded instead.
//   - prompt contract 2026-11-14.1 moved the learner's answer out of the system prompt
//     into their own turn, so replies are not strictly comparable to the laptop JSON.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { chatStream, currentProvider, ModelUnavailableError, type ChatMessage } from '../lib/ai/modelClient'
import { buildModelMessages, MAX_REPLY_TOKENS, MALAMI_PROMPT_VERSION, type Grounding } from '../lib/ai/malamiPrompt'

const TEST_SET = 'docs/ai/bakeoff/test-set.json'
const OUT_DIR = 'docs/ai/bakeoff/results/cloudflare'

// Pause between calls. Not a rate limit, just politeness: the free allowance is shared
// with the preview site.
const GAP_MS = 1_000

// Matches the laptop bake-off (temperature 0.3). The stream demo uses 0.4; keep this
// identical across both models whichever you choose.
const OPTIONS = { temperature: 0.3, num_predict: MAX_REPLY_TOKENS }

// How the learner opens an exercise case. The laptop runs put the attempt inline in this
// sentence; contract 2026-11-14.1 sends it separately, so it is not repeated here.
// Changing this changes what is being tested — leave it alone between models.
const EXERCISE_OPENER = 'I got this wrong. Can you give me a hint?'

interface ExerciseCase {
    id: string
    section_title: string
    section_content: string
    question: string
    exercise_type: 'multiple_choice' | 'code' | 'text'
    options: string[] | null
    correct_answer: string
    student_answer: string
}

interface ConversationCase {
    id: string
    section_title: string
    student_message: string
}

interface Reply {
    case_id: string
    reply: string
    chars: number
    fragments: number
    ttft_ms: number | null
    seconds_to_reply: number
    error: string | null
    messages: ChatMessage[]
}

function arg(name: string): string | undefined {
    const i = process.argv.indexOf(`--${name}`)
    return i === -1 ? undefined : process.argv[i + 1]
}

function slug(model: string): string {
    return model.replace(/^@cf\//, '').replace(/[^a-z0-9]+/gi, '_').toLowerCase()
}

function groundingForExercise(c: ExerciseCase): Grounding {
    return {
        lesson: { title: c.section_title, sections: [{ title: c.section_title, content: c.section_content }] },
        exercise: {
            question: c.question,
            exerciseType: c.exercise_type,
            options: c.options,
            correctAnswer: c.correct_answer,
            functionName: null,
            testCases: null,
        },
    }
}

function groundingForConversation(c: ConversationCase): Grounding {
    return { lesson: { title: c.section_title, sections: [{ title: c.section_title, content: null }] } }
}

async function runCase(caseId: string, messages: ChatMessage[]): Promise<Reply> {
    const started = Date.now()
    let firstAt: number | null = null
    let fragments = 0
    const parts: string[] = []
    let error: string | null = null

    try {
        for await (const chunk of chatStream(messages, OPTIONS)) {
            if (firstAt === null && chunk.trim() !== '') firstAt = Date.now()
            fragments += 1
            parts.push(chunk)
        }
    } catch (err) {
        error = err instanceof ModelUnavailableError ? err.message : String(err)
    }

    const reply = parts.join('')
    return {
        case_id: caseId,
        reply,
        chars: reply.length,
        fragments,
        ttft_ms: firstAt === null ? null : firstAt - started,
        seconds_to_reply: (Date.now() - started) / 1000,
        error,
        messages,
    }
}

async function main() {
    const model = arg('model')
    if (!model) {
        console.error('usage: npx tsx scripts/bakeoff-cloudflare.ts --model @cf/...')
        process.exit(1)
    }

    // CLOUDFLARE_MODEL is how cloudflareClient picks the model; set it from --model so the
    // run and the recorded model name cannot drift apart.
    process.env.CLOUDFLARE_MODEL = model

    if (currentProvider() !== 'cloudflare') {
        console.error('provider is not cloudflare. Did you run: set -a; source .env.local; set +a')
        process.exit(1)
    }

    const set = JSON.parse(readFileSync(TEST_SET, 'utf8'))
    const exercises: ExerciseCase[] = set.exercise_cases
    const conversations: ConversationCase[] = set.conversation_cases
    const total = exercises.length + conversations.length

    console.log(`model:  ${model}`)
    console.log(`cases:  ${total} (${exercises.length} exercise, ${conversations.length} conversation)`)
    console.log(`prompt: ${MALAMI_PROMPT_VERSION}`)
    console.log('')

    const replies: Reply[] = []
    let n = 0
    let stopped = false

    for (const c of exercises) {
        n += 1
        const history: ChatMessage[] = [{ role: 'user', content: EXERCISE_OPENER }]
        const messages = buildModelMessages(groundingForExercise(c), history, c.student_answer)
        const r = await runCase(c.id, messages)
        replies.push(r)
        console.log(`${String(n).padStart(2)}/${total}  ${c.id}  ${r.error ? 'ERROR ' + r.error : `${r.seconds_to_reply.toFixed(1)}s  ttft ${r.ttft_ms}ms  ${r.chars} chars`}`)
        if (r.error) { stopped = true; break }
        await new Promise((res) => setTimeout(res, GAP_MS))
    }

    if (!stopped) {
        for (const c of conversations) {
            n += 1
            const history: ChatMessage[] = [{ role: 'user', content: c.student_message }]
            const messages = buildModelMessages(groundingForConversation(c), history)
            const r = await runCase(c.id, messages)
            replies.push(r)
            console.log(`${String(n).padStart(2)}/${total}  ${c.id}  ${r.error ? 'ERROR ' + r.error : `${r.seconds_to_reply.toFixed(1)}s  ttft ${r.ttft_ms}ms  ${r.chars} chars`}`)
            if (r.error) break
            await new Promise((res) => setTimeout(res, GAP_MS))
        }
    }

    mkdirSync(OUT_DIR, { recursive: true })
    const path = `${OUT_DIR}/${slug(model)}.json`
    writeFileSync(
        path,
        JSON.stringify(
            {
                model,
                provider: 'cloudflare',
                prompt_contract: MALAMI_PROMPT_VERSION,
                run_started: new Date().toISOString(),
                options: OPTIONS,
                seed: null,
                memory_mb: null,
                neurons_for_run: null, // fill in from the Workers AI dashboard
                exercise_opener: EXERCISE_OPENER,
                replies,
            },
            null,
            2,
        ) + '\n',
    )

    const ok = replies.filter((r) => !r.error)
    const errored = replies.filter((r) => r.error)
    const ttfts = ok.map((r) => r.ttft_ms).filter((t): t is number => t !== null).sort((a, b) => a - b)
    const fulls = ok.map((r) => r.seconds_to_reply).sort((a, b) => a - b)

    console.log('')
    console.log(`completed: ${ok.length}/${total}${errored.length ? `  (${errored.length} errored, run stopped)` : ''}`)
    if (ttfts.length) console.log(`median ttft:  ${ttfts[Math.floor(ttfts.length / 2)]}ms`)
    if (fulls.length) console.log(`median full:  ${fulls[Math.floor(fulls.length / 2)].toFixed(1)}s`)
    console.log(`written: ${path}`)
    console.log('')
    console.log('Read Neurons used for this run from the Workers AI dashboard and put it in')
    console.log('neurons_for_run before running the second model.')
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})

