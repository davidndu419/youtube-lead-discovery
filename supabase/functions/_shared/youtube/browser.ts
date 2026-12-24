import { YouTubeError } from './errors.ts'

const allowedOrigins = new Set([
  'http://127.0.0.1:5173',
  'https://youtube-lead-discovery.vercel.app',
])

export function isYouTubeBrowserOrigin(origin: string) {
  return allowedOrigins.has(origin)
}

export function youtubeBrowserHeaders(origin: string | null) {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'Referrer-Policy': 'no-referrer',
  }
  if (origin && isYouTubeBrowserOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
    headers['Access-Control-Allow-Headers'] =
      'authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-correlation-id'
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS'
  }
  return headers
}

const pkceVerifier = /^[A-Za-z0-9_-]{43}$/

export function readOAuthReturnState(value: string, canonicalOrigin: string) {
  // An authorization started before this deployment may have stored just PKCE.
  if (pkceVerifier.test(value)) return { verifier: value, returnOrigin: canonicalOrigin }

  try {
    const state = JSON.parse(value) as {
      verifier?: unknown
      returnOrigin?: unknown
      enableReplies?: unknown
    } | null
    if (
      typeof state?.verifier === 'string' &&
      pkceVerifier.test(state.verifier) &&
      typeof state.returnOrigin === 'string' &&
      isYouTubeBrowserOrigin(state.returnOrigin)
    ) {
      return {
        verifier: state.verifier,
        returnOrigin: state.returnOrigin,
        enableReplies: state.enableReplies === true,
      }
    }
  } catch {
    // Invalid or malformed state receives the same safe error.
  }
  throw new YouTubeError('OAUTH_STATE_INVALID')
}
