import Link from 'next/link'
import type { MalamiError } from './types'

export default function ErrorNotice({
  error,
  onRetry,
}: {
  error: MalamiError
  onRetry: () => void
}) {
  if (error.kind === 'unauthorised') {
    return (
      <Notice>
        Lokacin shigarka ya ƙare.{' '}
        <Link href="/auth/login" className="font-medium underline">
          Ka sake shiga
        </Link>{' '}
        domin ka ci gaba.
      </Notice>
    )
  }

  if (error.kind === 'rate_limited') {
    return (
      <Notice>
        Kana aika saƙonni da sauri. Ka ɗan jira, sannan ka{' '}
        <RetryButton onRetry={onRetry} />.
      </Notice>
    )
  }

  if (error.kind === 'unavailable') {
    // Friendly 503 state: the model server is down or unreachable.
    return (
      <Notice>
        Malami yana yin wani aiki, ba zai iya amsawa yanzu ba. Bayan minti ɗaya ka{' '}
        <RetryButton onRetry={onRetry} />.
      </Notice>
    )
  }

  return (
    <Notice>
      An samu matsala: {error.message}. Ka <RetryButton onRetry={onRetry} />.
    </Notice>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      {children}
    </div>
  )
}

function RetryButton({ onRetry }: { onRetry: () => void }) {
  return (
    <button type="button" onClick={onRetry} className="font-medium underline">
      sake gwadawa
    </button>
  )
}
