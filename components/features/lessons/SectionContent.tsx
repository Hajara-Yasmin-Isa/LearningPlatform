'use client'

import { Fragment } from 'react'
import CalloutIcon from './CalloutIcon'
import { parseCallouts } from '@/lib/content/parseCallouts'
import { parseBlocks, ContentBlock } from '@/lib/content/parseBlocks'

interface SectionContentProps {
  content: string | null
}

function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseCallouts(text).map((segment, i) =>
        segment.type === 'text' ? (
          <Fragment key={i}>{segment.value}</Fragment>
        ) : (
          <CalloutIcon key={i} kind={segment.kind} text={segment.value} />
        )
      )}
    </>
  )
}

function CodeBlock({ block }: { block: Extract<ContentBlock, { type: 'code' }> }) {
  const pre = (
    <pre
      dir="ltr"
      className={
        block.kind === 'output'
          ? 'overflow-x-auto rounded-lg border border-gray-200 bg-gray-100 p-4 font-mono text-sm text-gray-800'
          : 'overflow-x-auto rounded-lg bg-slate-900 p-4 font-mono text-sm text-slate-100'
      }
    >
      <code>{block.code}</code>
    </pre>
  )

  if (block.kind === 'output') {
    return (
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">Zai nuna</p>
        {pre}
      </div>
    )
  }

  if (block.kind === 'answer') {
    return (
      <details className="rounded-lg border border-green-200 bg-green-50 p-3">
        <summary className="cursor-pointer select-none font-medium text-green-800">Duba amsa</summary>
        <div className="mt-3">{pre}</div>
      </details>
    )
  }

  return pre
}

export default function SectionContent({ content }: SectionContentProps) {
  if (!content) return null

  return (
    <div className="text-gray-700 leading-relaxed mb-4 space-y-4">
      {parseBlocks(content).map((block, i) => {
        if (block.type === 'code') return <CodeBlock key={i} block={block} />
        if (block.type === 'list') {
          const List = block.ordered ? 'ol' : 'ul'
          return (
            <List key={i} className={`${block.ordered ? 'list-decimal' : 'list-disc'} space-y-1 pl-6`}>
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineText text={item} />
                </li>
              ))}
            </List>
          )
        }
        return (
          <p key={i}>
            <InlineText text={block.text} />
          </p>
        )
      })}
    </div>
  )
}
