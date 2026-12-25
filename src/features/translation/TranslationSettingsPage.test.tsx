import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import {
  CommentTranslationBlock,
  OutgoingTranslationPanel,
  TranslationSettingsPage,
} from './TranslationSettingsPage'

const mockState = vi.hoisted(() => ({
  rpcCalls: [] as { name: string; args: Record<string, unknown> }[],
  role: 'owner',
  enabled: true,
  paused: false,
  charsUsed30d: 120,
  charLimit: 50000,
}))

vi.mock('@/features/workspace/WorkspaceProvider', () => ({
  useWorkspace: () => ({
    workspace: { id: '11111111-1111-4111-8111-111111111111', name: 'Test Workspace' },
    role: mockState.role,
    capabilities:
      mockState.role === 'member'
        ? ['workspace.read', 'settings.read']
        : ['workspace.read', 'settings.read', 'campaigns.manage', 'publishing.manage'],
  }),
}))

vi.mock('@/lib/supabase', () => ({
  getSupabaseClient: () => ({
    rpc: (name: string, args: Record<string, unknown>) => {
      mockState.rpcCalls.push({ name, args })
      if (name === 'phase7') {
        const action = args.p_action
        const data = (args.p_data ?? {}) as Record<string, unknown>
        if (action === 'status') {
          return Promise.resolve({
            data: {
              enabled: mockState.enabled,
              paused: mockState.paused,
              provider: 'deepl_free',
              fallbackProvider: 'azure_translator_f0',
              autoFallback: true,
              preferredLanguage: 'en',
              automaticTranslation: false,
              outgoingEnabled: true,
              defaultReplyLanguage: 'PROSPECT',
              charLimit: mockState.charLimit,
              requestLimit: 200,
              configVersion: 1,
              liveDispatchLocked: true,
              lockReason:
                'Free-only provider isolation and external data-processing permission remain unverified until Phase 12.',
              usage: {
                charsUsed30d: mockState.charsUsed30d,
                charsLimit: mockState.charLimit,
                estimatedCharsRemaining: Math.max(
                  0,
                  mockState.charLimit - mockState.charsUsed30d,
                ),
                requests24h: 2,
                requestLimit24h: 200,
                estimatedRequestsRemaining: 198,
                cacheHits30d: 4,
                errors30d: 0,
                blocked30d: 1,
              },
              cache: { validEntries: 3, supersededEntries: 1 },
              recent: [],
              recentErrors: [],
            },
            error: null,
          })
        }
        if (action === 'requestTranslation') {
          if (mockState.charsUsed30d >= mockState.charLimit) {
            return Promise.resolve({ data: { state: 'QUOTA_EXHAUSTED' }, error: null })
          }
          if (data.entityType === 'draft') {
            return Promise.resolve({
              data: {
                state: 'CACHED',
                record: {
                  id: '22222222-2222-4222-8222-222222222222',
                  text: '¡Hola! ¿Qué tipo de videos necesitas editar?',
                  sourceLanguage: 'en',
                  targetLanguage: 'es',
                  provider: 'deepl_free',
                  model: 'deepl-v2-free',
                  status: 'COMPLETED',
                },
              },
              error: null,
            })
          }
          return Promise.resolve({ data: { state: 'QUEUED' }, error: null })
        }
        if (action === 'confirmTranslationDraft') {
          return Promise.resolve({
            data: { state: 'CONFIRMED', approvedHash: 'abc', targetLanguage: 'es' },
            error: null,
          })
        }
        return Promise.resolve({ data: { state: 'Saved' }, error: null })
      }
      return Promise.resolve({ data: null, error: null })
    },
    functions: {
      invoke: () =>
        Promise.resolve({
          data: {
            data: {
              providers: {
                deepl_free: {
                  configured: false,
                  freeKeyFormatValid: false,
                  connectivityVerified: false,
                  freeVerified: false,
                  transferAllowed: false,
                },
                azure_translator_f0: {
                  configured: false,
                  freeKeyFormatValid: false,
                  connectivityVerified: false,
                  freeVerified: false,
                  transferAllowed: false,
                },
              },
              liveDispatchLocked: true,
              supportedLanguages: ['en', 'es', 'fr'],
            },
          },
          error: null,
        }),
    },
  }),
}))

function wrap(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>{node}</QueryClientProvider>
    </MemoryRouter>,
  )
}

describe('Phase 7 translation UI', () => {
  beforeEach(() => {
    mockState.rpcCalls = []
    mockState.role = 'owner'
    mockState.enabled = true
    mockState.paused = false
    mockState.charsUsed30d = 120
    mockState.charLimit = 50000
  })

  it('renders Translation Settings with safety lock, usage estimates, and saves configuration', async () => {
    const user = userEvent.setup()
    wrap(<TranslationSettingsPage />)

    expect(
      await screen.findByRole('heading', { name: 'Translation Settings' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(/Live external dispatch safety lock active/),
    ).toBeInTheDocument()
    expect(screen.getByText(/120 \/ 50,000/)).toBeInTheDocument()
    expect(screen.getByText(/4 cache hits · 3 cached/)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText(/Operator preferred language/), 'es')
    await user.click(screen.getByRole('button', { name: 'Save translation settings' }))

    expect(await screen.findByText('Translation settings saved.')).toBeInTheDocument()
    expect(
      mockState.rpcCalls.some(
        (c) =>
          c.name === 'phase7' &&
          c.args.p_action === 'configure' &&
          (c.args.p_data as Record<string, unknown>).preferredLanguage === 'es',
      ),
    ).toBe(true)
  })

  it('switches between Original and Translated comment views and preserves original text on exhaustion', async () => {
    const user = userEvent.setup()
    wrap(
      <CommentTranslationBlock
        entityType="comment"
        entityId="33333333-3333-4333-8333-333333333333"
        originalText="Necesito ayuda con la edición de mis videos."
        languageCode="es"
        detectionSource="local_heuristic"
        cachedTranslation={{
          id: '44444444-4444-4444-8444-444444444444',
          text: 'I need help editing my videos.',
          sourceLanguage: 'es',
          targetLanguage: 'en',
          provider: 'deepl_free',
          model: 'deepl-v2-free',
          status: 'COMPLETED',
        }}
        preferredLanguage="en"
        translationEnabled={true}
      />,
    )

    expect(screen.getByText('Original · Spanish (es)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Translated' }))
    expect(screen.getByText('Translated · English (en)')).toBeInTheDocument()
    expect(screen.getByText('I need help editing my videos.')).toBeInTheDocument()
    expect(
      screen.getByText(/Original \(Spanish \(es\)\): Necesito ayuda/),
    ).toBeInTheDocument()
  })

  it('displays clear quota exhaustion message without hiding original text', async () => {
    mockState.charsUsed30d = 50000
    const user = userEvent.setup()
    wrap(
      <CommentTranslationBlock
        entityType="comment"
        entityId="33333333-3333-4333-8333-333333333333"
        originalText="Necesito ayuda con la edición de mis videos."
        languageCode="es"
        detectionSource="local_heuristic"
        cachedTranslation={null}
        preferredLanguage="en"
        translationEnabled={true}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Translate to en' }))
    expect(
      await screen.findByText(
        /Translation allowance is temporarily exhausted\. You can still read original messages and write replies\./,
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Necesito ayuda con la edición de mis videos.'),
    ).toBeInTheDocument()
  })

  it('enforces exact-text confirmation on outgoing translations and invalidates confirmation on edit', async () => {
    const user = userEvent.setup()
    const onReady = vi.fn()
    wrap(
      <OutgoingTranslationPanel
        draftId="55555555-5555-4555-8555-555555555555"
        targetId="66666666-6666-4666-8666-666666666666"
        follow={false}
        authorText="Hi! What kind of videos are you looking to edit?"
        onAuthorTextChange={vi.fn()}
        suggestedTargetLanguage="es"
        onFinalTextReady={onReady}
      />,
    )

    const toggle = await screen.findByRole('checkbox', {
      name: /Translate outgoing reply/,
    })
    await user.click(toggle)
    await user.click(screen.getByRole('button', { name: 'Generate translation preview' }))

    const previewTextarea = await screen.findByLabelText(/Final translated text/)
    expect(previewTextarea).toHaveValue('¡Hola! ¿Qué tipo de videos necesitas editar?')
    expect(onReady).toHaveBeenLastCalledWith(
      expect.objectContaining({ requiresConfirmation: true, confirmed: false }),
    )

    await user.click(screen.getByRole('button', { name: 'Confirm exact final reply' }))
    expect(onReady).toHaveBeenLastCalledWith(
      expect.objectContaining({
        requiresConfirmation: true,
        confirmed: true,
        finalText: '¡Hola! ¿Qué tipo de videos necesitas editar?',
      }),
    )

    // Editing translated text immediately clears confirmation
    await user.type(previewTextarea, ' Hoy')
    expect(onReady).toHaveBeenLastCalledWith(
      expect.objectContaining({ requiresConfirmation: true, confirmed: false }),
    )
  })
})
