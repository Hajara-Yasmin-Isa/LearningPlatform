// The course corpus for the grounding bake-off, read straight out of the seed file.
//
// Why parse SQL instead of querying Supabase: the seed has never been applied to the shared
// instance (the catalog there holds Hausa content only), so the database cannot supply the
// English demo course these cards are specified against. The seed file is the only place the
// course exists, and it is the same source the model bake-off drew its cases from, so the two
// studies compare like with like.
//
// Scratch quality on purpose — this parses the one file it is pointed at, not SQL in general.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface Section {
    id: string
    lessonId: string
    title: string
    content: string
    order: number
    lessonTitle: string
    courseTitle: string
}

const SEED = join(process.cwd(), 'supabase/seed/seed_lessons.sql')

// Splits one VALUES row into its literals. Handles '' as an escaped quote inside a string,
// which is the only escaping the seed uses.
function splitRow(row: string): string[] {
    const out: string[] = []
    let i = 0
    while (i < row.length) {
        while (i < row.length && /[\s,]/.test(row[i])) i++
        if (i >= row.length) break

        if (row[i] === "'") {
            i++
            let value = ''
            while (i < row.length) {
                if (row[i] === "'" && row[i + 1] === "'") { value += "'"; i += 2; continue }
                if (row[i] === "'") { i++; break }
                value += row[i++]
            }
            out.push(value)
        } else {
            let value = ''
            while (i < row.length && !/[\s,]/.test(row[i])) value += row[i++]
            out.push(value)
        }
    }
    return out
}

// Every row of every `INSERT INTO <table> (cols) VALUES (...), (...)` block.
//
// The statement end is found by scanning, not by regex: section content contains JavaScript
// and CSS, so a `;` inside a quoted string would otherwise cut the statement short. That bug
// silently dropped 4 of the 18 sections on the first run.
function rowsFor(sql: string, table: string): string[][] {
    const rows: string[][] = []
    const starts = [...sql.matchAll(new RegExp(`INSERT INTO ${table}\\s*\\(`, 'g'))].map((m) => m.index!)

    for (const start of starts) {
        // Skip the column list, then read to the statement's unquoted semicolon.
        const valuesAt = sql.indexOf('VALUES', start)
        let end = valuesAt
        let quoted = false
        while (end < sql.length) {
            if (quoted) {
                if (sql[end] === "'" && sql[end + 1] === "'") { end += 2; continue }
                if (sql[end] === "'") quoted = false
            } else if (sql[end] === "'") {
                quoted = true
            } else if (sql[end] === ';') {
                break
            }
            end++
        }

        const body = sql.slice(valuesAt + 'VALUES'.length, end)
        // Walk the body tracking quote state, so parentheses inside strings do not split rows.
        let depth = 0
        let current = ''
        let inString = false
        for (let i = 0; i < body.length; i++) {
            const ch = body[i]
            if (inString) {
                if (ch === "'" && body[i + 1] === "'") { current += "''"; i++; continue }
                if (ch === "'") inString = false
                current += ch
                continue
            }
            if (ch === "'") { inString = true; current += ch; continue }
            if (ch === '(') { depth++; if (depth === 1) { current = ''; continue } }
            if (ch === ')') { depth--; if (depth === 0) { rows.push(splitRow(current)); continue } }
            if (depth > 0) current += ch
        }
    }
    return rows
}

export function loadCorpus(): Section[] {
    const sql = readFileSync(SEED, 'utf8')

    const courses = new Map(rowsFor(sql, 'courses').map((r) => [r[0], r[1]]))
    const lessons = new Map(
        rowsFor(sql, 'lessons').map((r) => [r[0], { title: r[1], courseId: r[3] }]),
    )

    return rowsFor(sql, 'sections').map((r) => {
        const lesson = lessons.get(r[1])
        return {
            id: r[0],
            lessonId: r[1],
            title: r[2],
            content: r[3],
            order: Number(r[4]),
            lessonTitle: lesson?.title ?? '(unknown lesson)',
            courseTitle: courses.get(lesson?.courseId ?? '') ?? '(unknown course)',
        }
    })
}

// Run directly to see what the corpus holds.
if (process.argv[1]?.endsWith('corpus.ts')) {
    const sections = loadCorpus()
    console.log(`${sections.length} sections\n`)
    let lesson = ''
    for (const s of sections) {
        if (s.lessonTitle !== lesson) {
            lesson = s.lessonTitle
            console.log(`\n${s.courseTitle} / ${lesson}`)
        }
        console.log(`  ${s.order}. ${s.title}  (${s.content.length} chars)`)
    }
}
