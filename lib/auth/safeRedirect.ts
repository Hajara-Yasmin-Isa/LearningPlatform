const DEFAULT_REDIRECT = '/dashboard'

/**
 * Validates a post-auth redirect target and returns a safe same-site path.
 * Only relative paths starting with a single `/` are allowed so full URLs,
 * protocol-relative URLs (`//evil.com`), and backslash tricks (`/\evil.com`)
 * cannot cause open redirects.
 */
export function getSafeNextPath(
  next: string | string[] | null | undefined,
  fallback = DEFAULT_REDIRECT
): string {
  const value = Array.isArray(next) ? next[0] : next
  if (typeof value !== 'string') return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return fallback
  }
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback

  try {
    const parsed = new URL(value, 'http://localhost')
    if (parsed.origin !== 'http://localhost' || parsed.pathname.startsWith('//')) {
      return fallback
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return fallback
  }
}

