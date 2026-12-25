import { z } from 'npm:zod@4'

export const translationProviders = {
  deepl_free: {
    id: 'deepl_free',
    name: 'DeepL API Free',
    model: 'deepl-v2-free',
    apiVersion: 'v2',
    endpoint: 'https://api-free.deepl.com',
    docsUrl: 'https://developers.deepl.com/docs/api-reference/translate',
    requiresFreeKeySuffix: true,
    verifiedDate: '2026-12-24',
  },
  azure_translator_f0: {
    id: 'azure_translator_f0',
    name: 'Azure AI Translator (F0 Free)',
    model: 'azure-v3-f0',
    apiVersion: '3.0',
    endpoint: 'https://api.cognitive.microsofttranslator.com',
    docsUrl:
      'https://learn.microsoft.com/en-us/azure/ai-services/translator/reference/v3-0-translate',
    requiresFreeKeySuffix: false,
    verifiedDate: '2026-12-24',
  },
} as const

export type TranslationProvider = keyof typeof translationProviders

export interface SupportedLanguage {
  code: string
  label: string
  deeplSource: string | null
  deeplTarget: string | null
  azureCode: string
  rtl?: boolean
}

export const supportedLanguages: readonly SupportedLanguage[] = [
  {
    code: 'en',
    label: 'English',
    deeplSource: 'EN',
    deeplTarget: 'EN-US',
    azureCode: 'en',
  },
  { code: 'es', label: 'Spanish', deeplSource: 'ES', deeplTarget: 'ES', azureCode: 'es' },
  { code: 'fr', label: 'French', deeplSource: 'FR', deeplTarget: 'FR', azureCode: 'fr' },
  {
    code: 'pt',
    label: 'Portuguese',
    deeplSource: 'PT',
    deeplTarget: 'PT-PT',
    azureCode: 'pt',
  },
  {
    code: 'pt-BR',
    label: 'Portuguese (Brazil)',
    deeplSource: 'PT',
    deeplTarget: 'PT-BR',
    azureCode: 'pt-BR',
  },
  { code: 'de', label: 'German', deeplSource: 'DE', deeplTarget: 'DE', azureCode: 'de' },
  {
    code: 'ar',
    label: 'Arabic',
    deeplSource: 'AR',
    deeplTarget: 'AR',
    azureCode: 'ar',
    rtl: true,
  },
  { code: 'hi', label: 'Hindi', deeplSource: 'HI', deeplTarget: 'HI', azureCode: 'hi' },
  {
    code: 'ja',
    label: 'Japanese',
    deeplSource: 'JA',
    deeplTarget: 'JA',
    azureCode: 'ja',
  },
  {
    code: 'zh-Hans',
    label: 'Chinese (Simplified)',
    deeplSource: 'ZH',
    deeplTarget: 'ZH-HANS',
    azureCode: 'zh-Hans',
  },
  {
    code: 'zh-Hant',
    label: 'Chinese (Traditional)',
    deeplSource: 'ZH',
    deeplTarget: 'ZH-HANT',
    azureCode: 'zh-Hant',
  },
]

export type TranslationErrorCategory =
  | 'POLICY_BLOCKED'
  | 'FREE_PLAN_REQUIRED'
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'UNSUPPORTED_LANGUAGE'
  | 'INVALID_REQUEST'
  | 'RATE_LIMIT'
  | 'QUOTA'
  | 'TIMEOUT'
  | 'OUTAGE'
  | 'MALFORMED_RESPONSE'
  | 'REQUEST_REJECTED'

export interface ProviderAccess {
  key: string
  region?: string
  freeVerified: boolean
  transferAllowed: boolean
  model: string
}

export interface TranslationTask {
  text: string
  sourceLanguage: string
  targetLanguage: string
}

export type TranslationResult =
  | {
      translatedText: string
      detectedSourceLanguage: string | null
      confidence: number | null
      characterCount: number
      providerReportedCount?: number
      providerReportedLimit?: number
      latencyMs: number
      reachedProvider: true
    }
  | {
      error: TranslationErrorCategory
      reachedProvider: boolean
      latencyMs: number
    }

const deeplTranslateSchema = z.object({
  translations: z
    .array(
      z.object({
        text: z.string().min(1),
        detected_source_language: z.string().optional(),
      }),
    )
    .min(1),
})

const deeplUsageSchema = z.object({
  character_count: z.number().int().nonnegative(),
  character_limit: z.number().int().positive(),
})

const azureTranslateSchema = z
  .array(
    z.object({
      detectedLanguage: z
        .object({
          language: z.string().min(2),
          score: z.number().min(0).max(1),
        })
        .optional(),
      translations: z
        .array(
          z.object({
            text: z.string().min(1),
            to: z.string().min(2),
          }),
        )
        .min(1),
    }),
  )
  .min(1)

const azureDetectSchema = z
  .array(
    z.object({
      language: z.string().min(2),
      score: z.number().min(0).max(1),
      isTranslationSupported: z.boolean().optional(),
    }),
  )
  .min(1)

export function isSupportedProvider(value: unknown): value is TranslationProvider {
  return value === 'deepl_free' || value === 'azure_translator_f0'
}

export function findSupportedLanguage(code: string | null | undefined) {
  if (!code) return null
  const lower = code.trim().toLowerCase()
  return (
    supportedLanguages.find((l) => l.code.toLowerCase() === lower) ??
    supportedLanguages.find((l) => l.code.toLowerCase() === lower.split('-')[0]) ??
    null
  )
}

export function normalizeBcp47FromProvider(
  provider: TranslationProvider,
  raw: string | undefined,
) {
  if (!raw) return null
  const norm = raw.trim().toLowerCase()
  if (provider === 'deepl_free') {
    if (norm === 'zh') return 'zh-Hans'
    if (norm === 'pt-br') return 'pt-BR'
    if (norm === 'pt-pt' || norm === 'pt') return 'pt'
    if (norm.startsWith('en')) return 'en'
    if (norm.startsWith('es')) return 'es'
  }
  return findSupportedLanguage(raw)?.code ?? norm
}

export function detectLanguageLocal(text: string): {
  language: string
  source: 'local_heuristic' | 'unknown'
  confidence: null
} {
  const cleaned = text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/@[A-Za-z0-9_.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (cleaned.length < 2) {
    return { language: 'und', source: 'unknown', confidence: null }
  }

  const arCount = (cleaned.match(/[\u0600-\u06FF]/g) ?? []).length
  const hiCount = (cleaned.match(/[\u0900-\u097F]/g) ?? []).length
  const jaCount = (cleaned.match(/[\u3040-\u30FF]/g) ?? []).length
  const zhCount = (cleaned.match(/[\u4E00-\u9FFF]/g) ?? []).length

  const scriptsActive = [arCount > 0, hiCount > 0, jaCount > 0, zhCount > 0].filter(
    Boolean,
  ).length
  if (jaCount >= 2 && arCount === 0 && hiCount === 0) {
    return { language: 'ja', source: 'local_heuristic', confidence: null }
  }
  if (arCount >= 3 && scriptsActive === 1) {
    return { language: 'ar', source: 'local_heuristic', confidence: null }
  }
  if (hiCount >= 3 && scriptsActive === 1) {
    return { language: 'hi', source: 'local_heuristic', confidence: null }
  }
  if (zhCount >= 2 && scriptsActive === 1) {
    return { language: 'zh-Hans', source: 'local_heuristic', confidence: null }
  }
  if (scriptsActive > 1) {
    return { language: 'und', source: 'unknown', confidence: null }
  }

  const words = cleaned
    .toLowerCase()
    .replace(/[^a-z\u00C0-\u024F\s¿¡]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  if (words.length < 2) {
    if (/[ñ¿¡]/i.test(cleaned))
      return { language: 'es', source: 'local_heuristic', confidence: null }
    if (/[ãõ]/i.test(cleaned))
      return { language: 'pt', source: 'local_heuristic', confidence: null }
    if (/ß/i.test(cleaned))
      return { language: 'de', source: 'local_heuristic', confidence: null }
    return { language: 'und', source: 'unknown', confidence: null }
  }

  const esWords = new Set([
    'necesito',
    'ayuda',
    'para',
    'como',
    'cómo',
    'puedo',
    'invertir',
    'acciones',
    'videos',
    'edición',
    'edicion',
    'hola',
    'gracias',
    'sí',
    'quiero',
    'mis',
    'con',
    'una',
    'qué',
    'estás',
    'estas',
    'cinco',
    'cada',
    'semana',
    'editar',
  ])
  const frWords = new Set([
    'bonjour',
    'merci',
    'comment',
    'avec',
    'pour',
    'vous',
    'nous',
    'suis',
    'besoin',
    'aide',
    'vidéo',
    'vidéos',
    'investir',
    'actions',
    'pouvez',
    'est',
  ])
  const ptWords = new Set([
    'não',
    'nao',
    'olá',
    'ola',
    'obrigado',
    'obrigada',
    'você',
    'voce',
    'preciso',
    'ajuda',
    'como',
    'posso',
    'investir',
    'ações',
    'acoes',
    'vídeos',
    'editar',
  ])
  const deWords = new Set([
    'ich',
    'nicht',
    'wie',
    'bitte',
    'danke',
    'für',
    'fuer',
    'und',
    'mit',
    'ein',
    'eine',
    'hilfe',
    'brauche',
    'kann',
    'investieren',
    'aktien',
    'hallo',
  ])
  const enWords = new Set([
    'the',
    'and',
    'is',
    'are',
    'how',
    'what',
    'can',
    'you',
    'your',
    'help',
    'need',
    'with',
    'for',
    'about',
    'this',
    'that',
    'thanks',
    'hello',
    'hi',
    'want',
    'editing',
    'videos',
    'invest',
    'investing',
    'stocks',
    'shares',
    'yes',
  ])

  const count = (set: Set<string>) => words.filter((w) => set.has(w)).length
  const scores = {
    es: count(esWords) + (/[ñ¿¡áéíóú]/i.test(cleaned) ? 2 : 0),
    fr: count(frWords) + (/[çœàèùêîôûëï]/i.test(cleaned) ? 2 : 0),
    pt:
      count(ptWords) + (/[ãõ]/i.test(cleaned) ? 3 : /[çêôáéíóú]/i.test(cleaned) ? 1 : 0),
    de: count(deWords) + (/[ßäöü]/i.test(cleaned) ? 2 : 0),
    en: count(enWords),
  }

  const maxScore = Math.max(...Object.values(scores))
  if (maxScore < 2) {
    return { language: 'und', source: 'unknown', confidence: null }
  }
  const strongTies = Object.entries(scores).filter(
    ([, score]) => score >= 2 && score >= maxScore - 1,
  )
  if (strongTies.length !== 1) {
    return { language: 'und', source: 'unknown', confidence: null }
  }

  return { language: strongTies[0][0], source: 'local_heuristic', confidence: null }
}

export function validateProviderConfig(
  provider: TranslationProvider,
  access: ProviderAccess,
): { ok: true } | { ok: false; error: TranslationErrorCategory } {
  const spec = translationProviders[provider]
  if (!spec || access.model !== spec.model) {
    return { ok: false, error: 'POLICY_BLOCKED' }
  }
  if (!access.freeVerified || !access.transferAllowed) {
    return { ok: false, error: 'POLICY_BLOCKED' }
  }
  if (!access.key || !access.key.trim()) {
    return { ok: false, error: 'MISSING_KEY' }
  }
  if (spec.requiresFreeKeySuffix && !access.key.trim().endsWith(':fx')) {
    return { ok: false, error: 'FREE_PLAN_REQUIRED' }
  }
  return { ok: true }
}

export function normalizeProviderError(
  provider: TranslationProvider,
  status: number,
): TranslationErrorCategory {
  if (status === 401 || status === 403) return 'INVALID_KEY'
  if (status === 429) return 'RATE_LIMIT'
  if (status === 402 || (provider === 'deepl_free' && status === 456)) return 'QUOTA'
  if (status === 400) return 'REQUEST_REJECTED'
  if (status >= 500) return 'OUTAGE'
  return 'REQUEST_REJECTED'
}

export async function requestTranslation(
  provider: TranslationProvider,
  access: ProviderAccess,
  task: TranslationTask,
  transport: typeof fetch,
): Promise<TranslationResult> {
  const started = Date.now()
  const configCheck = validateProviderConfig(provider, access)
  if (!configCheck.ok) {
    return {
      error: configCheck.error,
      reachedProvider: false,
      latencyMs: Date.now() - started,
    }
  }

  const trimmed = task.text.trim()
  if (!trimmed) {
    return {
      error: 'INVALID_REQUEST',
      reachedProvider: false,
      latencyMs: Date.now() - started,
    }
  }

  const target = findSupportedLanguage(task.targetLanguage)
  if (!target) {
    return {
      error: 'UNSUPPORTED_LANGUAGE',
      reachedProvider: false,
      latencyMs: Date.now() - started,
    }
  }

  const sourceKnown =
    task.sourceLanguage && task.sourceLanguage !== 'und'
      ? findSupportedLanguage(task.sourceLanguage)
      : null
  if (task.sourceLanguage && task.sourceLanguage !== 'und' && !sourceKnown) {
    return {
      error: 'UNSUPPORTED_LANGUAGE',
      reachedProvider: false,
      latencyMs: Date.now() - started,
    }
  }

  const charCount = [...trimmed].length
  const spec = translationProviders[provider]

  let response: Response
  try {
    if (provider === 'deepl_free') {
      if (!target.deeplTarget) {
        return {
          error: 'UNSUPPORTED_LANGUAGE',
          reachedProvider: false,
          latencyMs: Date.now() - started,
        }
      }
      const payload: Record<string, unknown> = {
        text: [trimmed],
        target_lang: target.deeplTarget,
      }
      if (sourceKnown?.deeplSource) payload.source_lang = sourceKnown.deeplSource

      response = await transport(`${spec.endpoint}/v2/translate`, {
        method: 'POST',
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `DeepL-Auth-Key ${access.key.trim()}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      })
    } else {
      const params = new URLSearchParams({
        'api-version': '3.0',
        to: target.azureCode,
      })
      if (sourceKnown?.azureCode) params.set('from', sourceKnown.azureCode)
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Ocp-Apim-Subscription-Key': access.key.trim(),
      }
      if (access.region?.trim()) {
        headers['Ocp-Apim-Subscription-Region'] = access.region.trim()
      }
      response = await transport(`${spec.endpoint}/translate?${params.toString()}`, {
        method: 'POST',
        redirect: 'error',
        headers,
        body: JSON.stringify([{ Text: trimmed }]),
        signal: AbortSignal.timeout(15000),
      })
    }
  } catch (e) {
    const isTimeout = e instanceof Error && /Timeout|Abort/.test(e.name)
    return {
      error: isTimeout ? 'TIMEOUT' : 'OUTAGE',
      reachedProvider: isTimeout,
      latencyMs: Date.now() - started,
    }
  }

  if (!response.ok) {
    return {
      error: normalizeProviderError(provider, response.status),
      reachedProvider: true,
      latencyMs: Date.now() - started,
    }
  }

  try {
    const raw = await response.json()
    if (provider === 'deepl_free') {
      const parsed = deeplTranslateSchema.safeParse(raw)
      if (!parsed.success) {
        return {
          error: 'MALFORMED_RESPONSE',
          reachedProvider: true,
          latencyMs: Date.now() - started,
        }
      }
      const first = parsed.data.translations[0]
      return {
        translatedText: first.text,
        detectedSourceLanguage: normalizeBcp47FromProvider(
          provider,
          first.detected_source_language,
        ),
        confidence: null,
        characterCount: charCount,
        latencyMs: Date.now() - started,
        reachedProvider: true,
      }
    }

    const parsed = azureTranslateSchema.safeParse(raw)
    if (!parsed.success) {
      return {
        error: 'MALFORMED_RESPONSE',
        reachedProvider: true,
        latencyMs: Date.now() - started,
      }
    }
    const item = parsed.data[0]
    return {
      translatedText: item.translations[0].text,
      detectedSourceLanguage: normalizeBcp47FromProvider(
        provider,
        item.detectedLanguage?.language,
      ),
      confidence: item.detectedLanguage?.score ?? null,
      characterCount: charCount,
      latencyMs: Date.now() - started,
      reachedProvider: true,
    }
  } catch {
    return {
      error: 'MALFORMED_RESPONSE',
      reachedProvider: true,
      latencyMs: Date.now() - started,
    }
  }
}

export async function detectSourceLanguageRemote(
  provider: TranslationProvider,
  access: ProviderAccess,
  text: string,
  transport: typeof fetch,
): Promise<
  | {
      language: string
      confidence: number | null
      source: 'provider' | 'local_heuristic' | 'unknown'
    }
  | { error: TranslationErrorCategory }
> {
  if (provider === 'deepl_free') {
    // DeepL API v2 does not provide a standalone detect-only endpoint.
    return detectLanguageLocal(text)
  }
  const check = validateProviderConfig(provider, access)
  if (!check.ok) return { error: check.error }
  const trimmed = text.trim()
  if (!trimmed) return { language: 'und', confidence: null, source: 'unknown' }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Ocp-Apim-Subscription-Key': access.key.trim(),
  }
  if (access.region?.trim())
    headers['Ocp-Apim-Subscription-Region'] = access.region.trim()
  try {
    const res = await transport(
      `${translationProviders.azure_translator_f0.endpoint}/detect?api-version=3.0`,
      {
        method: 'POST',
        redirect: 'error',
        headers,
        body: JSON.stringify([{ Text: trimmed }]),
        signal: AbortSignal.timeout(15000),
      },
    )
    if (!res.ok) return { error: normalizeProviderError(provider, res.status) }
    const parsed = azureDetectSchema.safeParse(await res.json())
    if (!parsed.success) return { error: 'MALFORMED_RESPONSE' }
    const item = parsed.data[0]
    return {
      language: normalizeBcp47FromProvider(provider, item.language) ?? 'und',
      confidence: item.score,
      source: 'provider',
    }
  } catch (e) {
    return {
      error: e instanceof Error && /Timeout|Abort/.test(e.name) ? 'TIMEOUT' : 'OUTAGE',
    }
  }
}

export async function fetchProviderUsage(
  provider: TranslationProvider,
  access: ProviderAccess,
  transport: typeof fetch,
): Promise<{ count: number; limit: number } | null> {
  if (provider !== 'deepl_free') return null
  if (!validateProviderConfig(provider, access).ok) return null
  try {
    const res = await transport(`${translationProviders.deepl_free.endpoint}/v2/usage`, {
      method: 'GET',
      redirect: 'error',
      headers: { Authorization: `DeepL-Auth-Key ${access.key.trim()}` },
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return null
    const parsed = deeplUsageSchema.safeParse(await res.json())
    if (!parsed.success) return null
    return { count: parsed.data.character_count, limit: parsed.data.character_limit }
  } catch {
    return null
  }
}

export async function TranslationGateway(
  order: TranslationProvider[],
  task: TranslationTask,
  accessFor: (provider: TranslationProvider) => ProviderAccess,
  transport: typeof fetch,
  reserve: (provider: TranslationProvider) => Promise<boolean>,
  record: (provider: TranslationProvider, result: TranslationResult) => Promise<void>,
): Promise<'COMPLETED' | TranslationErrorCategory | 'UNAVAILABLE'> {
  const uniqueProviders = [...new Set(order)].filter(isSupportedProvider)
  if (!uniqueProviders.length) return 'POLICY_BLOCKED'

  let lastFailure: TranslationErrorCategory | 'UNAVAILABLE' = 'UNAVAILABLE'
  for (const provider of uniqueProviders) {
    const access = accessFor(provider)
    const configCheck = validateProviderConfig(provider, access)
    if (!configCheck.ok) {
      if (
        configCheck.error === 'POLICY_BLOCKED' ||
        configCheck.error === 'FREE_PLAN_REQUIRED'
      ) {
        return configCheck.error
      }
      lastFailure = configCheck.error
      continue
    }

    if (!(await reserve(provider))) {
      lastFailure = 'QUOTA'
      continue
    }

    const result = await requestTranslation(provider, access, task, transport)
    if ('translatedText' in result) {
      const providerUsage = await fetchProviderUsage(provider, access, transport)
      if (providerUsage) {
        result.providerReportedCount = providerUsage.count
        result.providerReportedLimit = providerUsage.limit
      }
      await record(provider, result)
      return 'COMPLETED'
    }

    await record(provider, result)
    lastFailure = result.error
    if (!['OUTAGE', 'RATE_LIMIT', 'QUOTA', 'TIMEOUT'].includes(result.error)) {
      return result.error
    }
  }
  return lastFailure
}
