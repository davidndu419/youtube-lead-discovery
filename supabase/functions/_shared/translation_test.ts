import { assertEquals } from 'jsr:@std/assert@1'
import {
  detectLanguageLocal,
  detectSourceLanguageRemote,
  normalizeBcp47FromProvider,
  requestTranslation,
  TranslationGateway,
  validateProviderConfig,
  type ProviderAccess,
} from './translation.ts'

const freeDeepL: ProviderAccess = {
  key: 'test-key-12345:fx',
  freeVerified: true,
  transferAllowed: true,
  model: 'deepl-v2-free',
}

const freeAzure: ProviderAccess = {
  key: 'azure-test-key',
  region: 'eastus',
  freeVerified: true,
  transferAllowed: true,
  model: 'azure-v3-f0',
}

Deno.test(
  'detectLanguageLocal handles multilingual fixtures and avoids fabricated confidence',
  () => {
    assertEquals(detectLanguageLocal('Necesito ayuda con la edición de mis videos.'), {
      language: 'es',
      source: 'local_heuristic',
      confidence: null,
    })
    assertEquals(
      detectLanguageLocal('Hi! What kind of videos are you looking to edit?'),
      {
        language: 'en',
        source: 'local_heuristic',
        confidence: null,
      },
    )
    assertEquals(detectLanguageLocal('Bonjour, pouvez-vous m’aider à investir ?'), {
      language: 'fr',
      source: 'local_heuristic',
      confidence: null,
    })
    assertEquals(detectLanguageLocal('Olá, preciso de ajuda para editar vídeos.'), {
      language: 'pt',
      source: 'local_heuristic',
      confidence: null,
    })
    assertEquals(detectLanguageLocal('أحتاج إلى مساعدة في تعديل الفيديوهات'), {
      language: 'ar',
      source: 'local_heuristic',
      confidence: null,
    })
    assertEquals(detectLanguageLocal('मुझे वीडियो एडिट करने में मदद चाहिए'), {
      language: 'hi',
      source: 'local_heuristic',
      confidence: null,
    })
    assertEquals(detectLanguageLocal('動画の編集を手伝ってほしいです'), {
      language: 'ja',
      source: 'local_heuristic',
      confidence: null,
    })
    assertEquals(detectLanguageLocal('我需要帮忙剪辑视频'), {
      language: 'zh-Hans',
      source: 'local_heuristic',
      confidence: null,
    })
    // Ambiguous, short, emoji-only, URLs/handles, and mixed-language inputs stay 'und'
    assertEquals(detectLanguageLocal('🔥🙌🎬').language, 'und')
    assertEquals(detectLanguageLocal('ok').language, 'und')
    assertEquals(detectLanguageLocal('https://example.com @CreatorName').language, 'und')
    assertEquals(
      detectLanguageLocal('Hello necesito ayuda with editing acciones').language,
      'und',
    )
  },
)

Deno.test(
  'validateProviderConfig enforces strict zero-cost :fx key and compliance lock',
  () => {
    assertEquals(
      validateProviderConfig('deepl_free', { ...freeDeepL, key: 'paid-key-without-fx' }),
      { ok: false, error: 'FREE_PLAN_REQUIRED' },
    )
    assertEquals(
      validateProviderConfig('deepl_free', { ...freeDeepL, freeVerified: false }),
      { ok: false, error: 'POLICY_BLOCKED' },
    )
    assertEquals(
      validateProviderConfig('deepl_free', { ...freeDeepL, transferAllowed: false }),
      { ok: false, error: 'POLICY_BLOCKED' },
    )
    assertEquals(validateProviderConfig('deepl_free', { ...freeDeepL, key: '' }), {
      ok: false,
      error: 'MISSING_KEY',
    })
    assertEquals(validateProviderConfig('deepl_free', freeDeepL), { ok: true })
  },
)

Deno.test(
  'requestTranslation handles DeepL valid response, error codes, malformed JSON, and timeouts',
  async () => {
    let calledUrl = ''
    const okTransport: typeof fetch = async (input) => {
      calledUrl = String(input)
      return new Response(
        JSON.stringify({
          translations: [
            { text: 'I need help editing my videos.', detected_source_language: 'ES' },
          ],
        }),
        { status: 200 },
      )
    }

    const ok = await requestTranslation(
      'deepl_free',
      freeDeepL,
      {
        text: 'Necesito ayuda con la edición de mis videos.',
        sourceLanguage: 'es',
        targetLanguage: 'en',
      },
      okTransport,
    )
    assertEquals(calledUrl, 'https://api-free.deepl.com/v2/translate')
    if (!('translatedText' in ok)) throw new Error('Expected success')
    assertEquals(ok.translatedText, 'I need help editing my videos.')
    assertEquals(ok.detectedSourceLanguage, 'es')
    assertEquals(ok.confidence, null)

    // Quota exhaustion (HTTP 456)
    const quotaRes = await requestTranslation(
      'deepl_free',
      freeDeepL,
      { text: 'Hola', sourceLanguage: 'es', targetLanguage: 'en' },
      async () => new Response('', { status: 456 }),
    )
    assertEquals('error' in quotaRes && quotaRes.error, 'QUOTA')

    // Malformed provider response
    const badJson = await requestTranslation(
      'deepl_free',
      freeDeepL,
      { text: 'Hola', sourceLanguage: 'es', targetLanguage: 'en' },
      async () => new Response('{bad', { status: 200 }),
    )
    assertEquals('error' in badJson && badJson.error, 'MALFORMED_RESPONSE')

    // Timeout
    const timeoutRes = await requestTranslation(
      'deepl_free',
      freeDeepL,
      { text: 'Hola', sourceLanguage: 'es', targetLanguage: 'en' },
      async () => {
        const e = new Error('Timed out')
        e.name = 'TimeoutError'
        throw e
      },
    )
    assertEquals('error' in timeoutRes && timeoutRes.error, 'TIMEOUT')

    // Unsupported language and empty text
    const emptyRes = await requestTranslation(
      'deepl_free',
      freeDeepL,
      { text: '   ', sourceLanguage: 'es', targetLanguage: 'en' },
      okTransport,
    )
    assertEquals('error' in emptyRes && emptyRes.error, 'INVALID_REQUEST')

    const unsupported = await requestTranslation(
      'deepl_free',
      freeDeepL,
      { text: 'Hola', sourceLanguage: 'es', targetLanguage: 'xx' },
      okTransport,
    )
    assertEquals('error' in unsupported && unsupported.error, 'UNSUPPORTED_LANGUAGE')
  },
)

Deno.test(
  'TranslationGateway enforces reservation, records usage, and falls back only among free providers',
  async () => {
    const recorded: string[] = []
    const transport: typeof fetch = async (input) => {
      const url = String(input)
      if (url.includes('api-free.deepl.com')) {
        return new Response('', { status: 429 })
      }
      return new Response(
        JSON.stringify([
          {
            detectedLanguage: { language: 'es', score: 0.99 },
            translations: [{ text: 'I need help editing my videos.', to: 'en' }],
          },
        ]),
        { status: 200 },
      )
    }

    const result = await TranslationGateway(
      ['deepl_free', 'azure_translator_f0'],
      {
        text: 'Necesito ayuda con la edición de mis videos.',
        sourceLanguage: 'es',
        targetLanguage: 'en',
      },
      (p) => (p === 'deepl_free' ? freeDeepL : freeAzure),
      transport,
      async () => true,
      async (provider, res) => {
        recorded.push(`${provider}:${'translatedText' in res ? 'ok' : res.error}`)
      },
    )

    assertEquals(result, 'COMPLETED')
    assertEquals(recorded, ['deepl_free:RATE_LIMIT', 'azure_translator_f0:ok'])

    // Compliance lock blocks before calling transport or reserving
    let reserved = false
    const blocked = await TranslationGateway(
      ['deepl_free', 'azure_translator_f0'],
      { text: 'Hola', sourceLanguage: 'es', targetLanguage: 'en' },
      () => ({ ...freeDeepL, transferAllowed: false }),
      transport,
      async () => {
        reserved = true
        return true
      },
      async () => {},
    )
    assertEquals(blocked, 'POLICY_BLOCKED')
    assertEquals(reserved, false)
  },
)

Deno.test(
  'detectSourceLanguageRemote uses Azure detect confidence and normalizes BCP 47 tags',
  async () => {
    const res = await detectSourceLanguageRemote(
      'azure_translator_f0',
      freeAzure,
      'Necesito ayuda',
      async () =>
        new Response(
          JSON.stringify([{ language: 'es', score: 0.98, isTranslationSupported: true }]),
          {
            status: 200,
          },
        ),
    )
    assertEquals(res, { language: 'es', confidence: 0.98, source: 'provider' })
    assertEquals(normalizeBcp47FromProvider('deepl_free', 'ZH'), 'zh-Hans')
    assertEquals(normalizeBcp47FromProvider('deepl_free', 'PT-BR'), 'pt-BR')
  },
)
