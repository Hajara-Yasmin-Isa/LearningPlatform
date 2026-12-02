// BM25 retrieval over the course corpus.
//
// Why BM25 and not embeddings: see docs/proposals/004-grounding-v2.md §4. In short, the
// corpus is 18 short sections, BM25 is ~60 lines of TypeScript with no model, no service and
// no index to keep in sync, and on a corpus this size the recall difference is small enough
// that the operational cost of an embedding model is the deciding factor, not quality.
//
// Standard Okapi BM25 with the usual constants: k1 controls how fast term frequency
// saturates, b how strongly length normalisation applies.

import type { Section } from './corpus'

const K1 = 1.5
const B = 0.75

// Words carrying no topical signal. A learner's question is mostly question-words, so
// without this "what is a variable" retrieves on "what" and "is" as much as "variable".
const STOPWORDS = new Set([
    'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'do', 'does', 'did',
    'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why', 'how', 'i', 'me', 'my',
    'you', 'your', 'it', 'its', 'this', 'that', 'these', 'those', 'of', 'in', 'on', 'at', 'to',
    'for', 'with', 'about', 'from', 'by', 'as', 'and', 'or', 'but', 'if', 'then', 'than',
    'so', 'can', 'could', 'would', 'should', 'will', 'shall', 'may', 'might', 'must', 'not',
    'no', 'yes', 'there', 'here', 'have', 'has', 'had', 'get', 'got', 'please', 'tell', 'me',
])

// Lowercase, split on anything that is not a letter or digit, drop stopwords and single
// characters. Deliberately crude: no stemming, so "arrays" and "array" are different terms.
// Section titles repeat their key nouns in both forms often enough that it does not hurt
// here, and a stemmer is one more thing to justify.
export function tokenise(text: string): string[] {
    return text
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length > 1 && !STOPWORDS.has(t))
}

export interface Scored {
    section: Section
    score: number
}

export class Bm25 {
    private docs: { section: Section; terms: string[]; length: number }[]
    private df = new Map<string, number>()
    private avgLength: number

    constructor(sections: Section[]) {
        this.docs = sections.map((section) => {
            // The title is worth more than one mention in the body, so it is counted twice.
            // Without this, "Linked Lists" loses to a section that happens to say "list" a
            // lot in passing.
            const terms = [...tokenise(section.title), ...tokenise(section.title), ...tokenise(section.content)]
            return { section, terms, length: terms.length }
        })

        for (const doc of this.docs) {
            for (const term of new Set(doc.terms)) {
                this.df.set(term, (this.df.get(term) ?? 0) + 1)
            }
        }

        this.avgLength = this.docs.reduce((sum, d) => sum + d.length, 0) / this.docs.length
    }

    private idf(term: string): number {
        const n = this.docs.length
        const df = this.df.get(term) ?? 0
        // Standard BM25 idf, floored at zero so a term present in every document cannot
        // contribute a negative score.
        return Math.max(0, Math.log(1 + (n - df + 0.5) / (df + 0.5)))
    }

    search(query: string, k: number): Scored[] {
        const queryTerms = tokenise(query)

        const scored = this.docs.map(({ section, terms, length }) => {
            const counts = new Map<string, number>()
            for (const t of terms) counts.set(t, (counts.get(t) ?? 0) + 1)

            let score = 0
            for (const term of queryTerms) {
                const tf = counts.get(term) ?? 0
                if (tf === 0) continue
                const norm = tf * (K1 + 1) / (tf + K1 * (1 - B + B * (length / this.avgLength)))
                score += this.idf(term) * norm
            }
            return { section, score }
        })

        return scored
            .filter((s) => s.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, k)
    }
}
