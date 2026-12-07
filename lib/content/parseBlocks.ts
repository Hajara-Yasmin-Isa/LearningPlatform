// Splits section content into blocks: prose paragraphs, lists, and fenced code.
//
// Fences use three backticks. The word after the opening fence says what the block is:
//   ```python   code the learner reads and types (any word other than the two below works)
//   ```output   what the program prints, shown under the code
//   ```answer   a worked answer, hidden until the learner taps "Duba amsa"
// Prose keeps its old behaviour: blank lines separate paragraphs, and [[tip:...]] callouts
// still work inside them. A paragraph whose every line starts with "- " or "1. " becomes a list.

export type ContentBlock =
    | { type: 'paragraph'; text: string }
    | { type: 'list'; ordered: boolean; items: string[] }
    | { type: 'code'; kind: 'code' | 'output' | 'answer'; language: string; code: string }

const FENCE = /```([\w-]*)[^\S\n]*\n([\s\S]*?)\n?```/g

function proseBlocks(text: string): ContentBlock[] {
    return text
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p): ContentBlock => {
            const lines = p.split('\n').map((l) => l.trim())
            if (lines.every((l) => /^- /.test(l))) {
                return { type: 'list', ordered: false, items: lines.map((l) => l.slice(2)) }
            }
            if (lines.every((l) => /^\d+\. /.test(l))) {
                return { type: 'list', ordered: true, items: lines.map((l) => l.replace(/^\d+\. /, '')) }
            }
            return { type: 'paragraph', text: p }
        })
}

export function parseBlocks(content: string): ContentBlock[] {
    const blocks: ContentBlock[] = []
    let last = 0
    FENCE.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = FENCE.exec(content)) !== null) {
        blocks.push(...proseBlocks(content.slice(last, match.index)))
        const tag = match[1].toLowerCase()
        const kind = tag === 'output' ? 'output' : tag === 'answer' ? 'answer' : 'code'
        blocks.push({ type: 'code', kind, language: kind === 'code' ? tag || 'python' : 'python', code: match[2] })
        last = FENCE.lastIndex
    }
    blocks.push(...proseBlocks(content.slice(last)))
    return blocks
}
