const errors = {
  DUPLICATE_VIDEO: [
    409,
    'CONFLICT',
    false,
    'This video already belongs to the campaign.',
    'Choose another video.',
  ],
  NO_VIDEOS: [
    400,
    'VALIDATION',
    false,
    'Add at least one validated video before starting.',
    'Open the Videos section.',
  ],
  INVALID_VIDEO_URL: [
    400,
    'VALIDATION',
    false,
    'Enter a YouTube video URL.',
    'Paste a watch, Shorts, live, embed or youtu.be link.',
  ],
  VIDEO_UNAVAILABLE: [
    404,
    'PROVIDER',
    false,
    'The video is unavailable.',
    'Check the video URL and its visibility.',
  ],
  COMMENTS_DISABLED: [
    403,
    'PROVIDER',
    false,
    'Comments are disabled on this video.',
    'Choose a video with public comments.',
  ],
  INVALID_PAGE_TOKEN: [
    409,
    'PROVIDER',
    true,
    'The saved page token expired.',
    'Resume from recent comments.',
  ],
  OAUTH_STATE_INVALID: [
    400,
    'VALIDATION',
    false,
    'This connection link expired or was already used.',
    'Start a new connection.',
  ],
  OAUTH_CANCELLED: [
    400,
    'AUTHORIZATION',
    false,
    'Google consent was cancelled.',
    'Connect again when ready.',
  ],
  GOOGLE_CONFIGURATION_MISSING: [
    503,
    'INTERNAL',
    false,
    'Google OAuth is not configured.',
    'Ask a deployment administrator to check the OAuth settings.',
  ],
  YOUTUBE_ENCRYPTION_KEY_INVALID: [
    503,
    'INTERNAL',
    false,
    'The server cannot encrypt YouTube credentials.',
    'Ask a deployment administrator to check the versioned encryption key.',
  ],
  QUOTA_CONFIGURATION_MISSING: [
    503,
    'INTERNAL',
    false,
    'YouTube quota configuration is unavailable.',
    'Ask a deployment administrator to verify the Google Cloud project.',
  ],
  TOKEN_EXCHANGE_FAILED: [
    502,
    'PROVIDER',
    false,
    'Google could not complete the token exchange.',
    'Start a new connection.',
  ],
  REFRESH_TOKEN_MISSING: [
    502,
    'PROVIDER',
    false,
    'Google did not grant offline access.',
    'Reconnect and approve the requested access.',
  ],
  WRITE_SCOPE_REQUIRED: [
    403,
    'AUTHORIZATION',
    false,
    'Reply consent is required.',
    'Enable YouTube Replies on the connection page.',
  ],
  THREAD_UNAVAILABLE: [
    404,
    'PROVIDER',
    false,
    'The YouTube thread is unavailable.',
    'Review the original comment on YouTube.',
  ],
  TOKEN_REFRESH_FAILED: [
    502,
    'PROVIDER',
    true,
    'Google could not refresh the connection.',
    'Try verifying the channel again later.',
  ],
  REAUTHORIZATION_REQUIRED: [
    409,
    'AUTHORIZATION',
    false,
    'The channel needs Google authorization again.',
    'Reconnect the intended YouTube channel.',
  ],
  CONNECTION_CHANGED: [
    409,
    'CONFLICT',
    false,
    'The connection changed during this request.',
    'Refresh the page and try again.',
  ],
  CONNECTION_ACTIVE: [
    409,
    'CONFLICT',
    false,
    'A different channel is still connected.',
    'Disconnect it before connecting another channel.',
  ],
  CHANNEL_MISSING: [
    422,
    'PROVIDER',
    false,
    'Google did not return a YouTube channel for this account.',
    'Choose the Google account with the intended channel.',
  ],
  MULTIPLE_CHANNELS: [
    422,
    'PROVIDER',
    false,
    'Google returned more than one channel.',
    'Select the intended channel when connecting again.',
  ],
  YOUTUBE_UNAUTHORIZED: [
    403,
    'AUTHORIZATION',
    false,
    'YouTube did not authorize this request.',
    'Reconnect the intended channel.',
  ],
  PROVIDER_FORBIDDEN: [
    403,
    'AUTHORIZATION',
    false,
    'Google denied the YouTube API request.',
    'Ask an administrator to verify access to the YouTube Data API.',
  ],
  WORKLOAD_PAUSED: [
    409,
    'CONFLICT',
    false,
    'YouTube activity is paused for this workspace.',
    'Ask an owner or admin to review the pause control.',
  ],
  DAILY_LIMIT_REACHED: [
    429,
    'RATE_LIMIT',
    true,
    'The estimated daily YouTube limit has been reached.',
    'Wait for the next Pacific quota reset.',
  ],
  BUCKET_LIMIT_REACHED: [
    429,
    'RATE_LIMIT',
    true,
    'This YouTube quota bucket has reached its limit.',
    'Wait for the next Pacific quota reset.',
  ],
  PROVIDER_QUOTA_EXHAUSTED: [
    429,
    'RATE_LIMIT',
    true,
    'Google reported that the YouTube quota is exhausted.',
    'Check Google Cloud Console or wait for the next quota reset.',
  ],
  PROVIDER_RATE_LIMIT: [
    429,
    'RATE_LIMIT',
    true,
    'Google is limiting requests temporarily.',
    'Wait before trying again.',
  ],
  PROVIDER_OUTAGE: [
    503,
    'PROVIDER',
    true,
    'YouTube is temporarily unavailable.',
    'Try again later.',
  ],
  NETWORK_TIMEOUT: [
    504,
    'PROVIDER',
    true,
    'Google did not respond before the request timed out.',
    'Try again later.',
  ],
  NETWORK_FAILURE: [
    502,
    'PROVIDER',
    true,
    'The connection to Google did not complete.',
    'Try again later.',
  ],
  UNEXPECTED_RESPONSE: [
    502,
    'PROVIDER',
    true,
    'Google returned an unexpected response.',
    'Try again later.',
  ],
  INVALID_REQUEST: [
    400,
    'VALIDATION',
    false,
    'The request is invalid.',
    'Check the input and submit again.',
  ],
  METHOD_NOT_ACTIVE: [
    400,
    'VALIDATION',
    false,
    'This YouTube operation is unavailable.',
    'Use the YouTube Connection page to verify a channel.',
  ],
  INTERNAL: [
    500,
    'INTERNAL',
    true,
    'The YouTube integration could not complete the request.',
    'Try again or share the reference ID with an administrator.',
  ],
} as const

export type YouTubeErrorCode = keyof typeof errors

export class YouTubeError extends Error {
  retryAfter: number | null = null
  readonly status: number
  readonly category: (typeof errors)[YouTubeErrorCode][1]
  readonly retryable: boolean
  readonly recoveryAction: string

  constructor(readonly code: YouTubeErrorCode) {
    const [status, category, retryable, message, recoveryAction] = errors[code]
    super(message)
    this.status = status
    this.category = category
    this.retryable = retryable
    this.recoveryAction = recoveryAction
  }
}

export function safeYouTubeError(error: unknown) {
  return error instanceof YouTubeError ? error : new YouTubeError('INTERNAL')
}

export function asYouTubeError(code: string) {
  return Object.hasOwn(errors, code)
    ? new YouTubeError(code as YouTubeErrorCode)
    : new YouTubeError('INTERNAL')
}
