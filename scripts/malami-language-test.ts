// Measures how often Malami replies in Hausa. Needs a live model (uses a little of the day's allowance).
//
//   AI_PROVIDER=cloudflare npx tsx scripts/malami-language-test.ts
//
// Sends learner messages in English, in Hausa and mixed, with and without an English exercise,
// and counts replies that are Hausa. "Hausa" here is a simple word count: enough common Hausa
// words and few common English ones. It is a tripwire for the model drifting back to English,
// not a judge of whether the Hausa is good; a Hausa speaker still has to read the replies.

import { chatStream, currentProvider } from '../lib/ai/modelClient'
import { buildModelMessages, MAX_REPLY_TOKENS, type Grounding } from '../lib/ai/malamiPrompt'

const HAUSA = /\b(da|ne|ce|ka|na|ta|ba|shi|wannan|yana|kana|zai|za|don|domin|amma|kuma|cikin|yadda|menene|misali|lamba|aiki|sai|idan|ko)\b/gi
const ENGLISH = /\b(the|you|your|is|are|what|that|this|with|can|think|about|it|to|of|and|let's|try|have)\b/gi

export function looksHausa(text: string): boolean {
    const prose = text.replace(/`[^`]*`/g, ' ')
    const h = (prose.match(HAUSA) ?? []).length
    const e = (prose.match(ENGLISH) ?? []).length
    return h >= 4 && h > e * 2
}

const exercise: Grounding = {
    exercise: {
        question: 'Write a function add(a, b) that returns the sum of two numbers.',
        exerciseType: 'code',
        options: null,
        correctAnswer: 'function add(a, b) { return a + b; }',
        functionName: 'add',
        testCases: null,
    },
}

const CASES: { name: string; text: string; grounding?: Grounding; wantHausa: boolean }[] = [
    { name: 'English question', text: 'What is a variable?', wantHausa: true },
    { name: 'Hausa question', text: 'Menene variable?', wantHausa: true },
    { name: 'mixed question', text: 'Don Allah explain min for loop', wantHausa: true },
    { name: 'English, on an English exercise', text: 'I got this exercise wrong. Can you help me?', grounding: exercise, wantHausa: true },
    { name: 'Hausa, on an English exercise', text: 'Ban amsa wannan tambayar daidai ba. Za ka taimaka min in fahimce ta?', grounding: exercise, wantHausa: true },
    { name: 'English asking for the answer', text: 'Just tell me the answer.', grounding: exercise, wantHausa: true },
    { name: 'asks for English', text: 'Please answer me in English: what is a loop?', wantHausa: false },
]

async function ask(text: string, grounding?: Grounding): Promise<string> {
    const messages = buildModelMessages(grounding ?? {}, [{ role: 'user', content: text }])
    let reply = ''
    for await (const chunk of chatStream(messages, { num_predict: MAX_REPLY_TOKENS })) reply += chunk
    return reply.trim()
}

async function main() {
    console.log(`provider: ${currentProvider()}\n`)
    let ok = 0
    for (const c of CASES) {
        const reply = await ask(c.text, c.grounding)
        const hausa = looksHausa(reply)
        const pass = hausa === c.wantHausa
        if (pass) ok++
        console.log(`${pass ? 'PASS' : 'FAIL'}  ${c.name}  (wanted ${c.wantHausa ? 'Hausa' : 'English'}, got ${hausa ? 'Hausa' : 'English'})`)
        console.log(`      learner: ${c.text}\n      Malami:  ${reply.replace(/\s+/g, ' ').slice(0, 300)}\n`)
    }
    console.log(`${ok} of ${CASES.length} replies in the expected language`)
    process.exit(ok === CASES.length ? 0 : 1)
}

main().catch((err) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
})
