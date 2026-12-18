import ThumbsFeedback from './ThumbsFeedback'
import type { ChatMessage } from './types'

export default function MessageBubble({
  message,
  onRate,
}: {
  message: ChatMessage
  onRate?: (helpful: boolean | null) => void
}) {
  const isUser = message.role === 'user'
  // Thumbs only on assistant replies the server has logged (serverId set).
  const showThumbs = !isUser && !!message.serverId && !!onRate

  return (
    <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
          isUser
            ? 'rounded-br-sm bg-gray-900 text-white'
            : 'rounded-bl-sm bg-gray-100 text-gray-900'
        }`}
      >
        {message.content}
      </div>
      {showThumbs && <ThumbsFeedback helpful={message.helpful} onRate={onRate} />}
    </div>
  )
}
