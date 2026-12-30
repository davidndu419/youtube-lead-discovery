import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Setup } from './FoundationDashboard'
import { Button } from '@/components/ui/Button'
const steps = [
  [
    'Campaign',
    'Editing tutorials · One-time scan',
    'A campaign groups videos around a goal. This example looks for questions about editing.',
  ],
  [
    'Comment',
    'Mira · “How do I edit a video on my phone?”',
    'Read the original in context. In this example the positive phrase is “edit”. The exclusion “job offer” is absent.',
  ],
  [
    'Review',
    'Relevant · Example rule outcome',
    'A positive match worth 40 meets this example threshold of 40. A hard exclusion would prevent a match. Check earlier outreach before drafting.',
  ],
  [
    'Draft',
    'Try trimming a short clip first. Which phone are you using?',
    'A draft is private to your workspace. A published reply is visible to everyone on YouTube.',
  ],
  [
    'Translation',
    'Prueba a recortar un vídeo corto primero. ¿Qué teléfono usas?',
    'This fixed Spanish example uses no translation service. Check the final language and wording.',
  ],
  [
    'Confirm exact wording',
    'Prueba a recortar un vídeo corto primero. ¿Qué teléfono usas?',
    'Example channel · Editing tutorials · Public YouTube thread. Nothing will be sent.',
  ],
  [
    'Waiting for a response',
    'Simulated publication only',
    'Only a later reply by the same contact in this thread opens a conversation.',
  ],
  [
    'Conversation',
    'Mira · Uso un teléfono Android.',
    'Write your own follow-up. Replies remain public. A new response appears in Notifications.',
  ],
] as const
export default function Help() {
  const [step, set] = useState(0)
  const current = steps[step]!
  return (
    <div className="stack">
      <div>
        <h1>Help &amp; Setup</h1>
        <p className="hint">
          Start with a workspace and a draft. AI and translation are optional.
        </p>
      </div>
      <div className="cols">
        <Setup guide />
        <section className="panel space-y-4">
          <h2>Common questions</h2>
          <details>
            <summary>What does manual mode do?</summary>It uses your keyword rules where
            permitted. Replying is a separate decision. Live scoring is awaiting
            permission.
          </details>
          <details>
            <summary>Why can’t I scan?</summary>Check{' '}
            <Link to="/youtube-connection">channel access</Link> and{' '}
            <Link to="/quota-guard">daily allowance</Link>. Policy restrictions still
            apply when both are ready.
          </details>
          <details>
            <summary>Can I send private messages?</summary>No. Conversations are replies
            on public YouTube threads. Check the account and exact text first.
          </details>
          <details>
            <summary>What if publication is uncertain?</summary>Do not send it again.
            Check the thread and review the publication status in Engagements.
          </details>
          <details>
            <summary>Are providers required?</summary>No. Live AI, translation and
            automatic publishing are locked. Adding credentials alone does not permit
            processing.
          </details>
          <Link className="jump" to="/settings#privacy">
            Privacy and deletion requests
          </Link>
        </section>
      </div>
      <section className="panel space-y-4" id="example">
        <details>
          <summary>Compare keyword decisions</summary>
          <p>
            Recorded examples from the synthetic Editors rules test. Threshold 40. Open an
            example to see why.
          </p>
          <details>
            <summary>busco video-editor?</summary>Relevant. Positive matches for busco
            (20) and video editor (40), plus a question bonus (15). No exclusions. Score
            75.
          </details>
          <details>
            <summary>video editor hire me</summary>Excluded. The positive phrase video
            editor matches but hire me is a hard exclusion.
          </details>
          <details>
            <summary>video editor portfolio</summary>Below threshold. The positive phrase
            video editor (40) and the exclusion portfolio (-30) leave 10 points.
          </details>
        </details>
        <span className="eyebrow">
          Synthetic example · {step + 1} of {steps.length}
        </span>
        <h2>Explore a public reply</h2>
        <p className="hint">
          Practice only. No workspace records, provider calls or publication.
        </p>
        <div className="space-y-3 rounded-lg bg-indigo-50 p-5" aria-live="polite">
          <h3 className="font-semibold">{current[0]}</h3>
          <blockquote dir="auto">{current[1]}</blockquote>
          <p>{current[2]}</p>
        </div>
        <div className="lineup">
          <Button variant="secondary" disabled={!step} onClick={() => set(step - 1)}>
            Back
          </Button>
          <Button onClick={() => set((step + 1) % steps.length)}>
            {step === 5
              ? 'Simulate publication'
              : step === 7
                ? 'Start again'
                : 'Next example'}
          </Button>
          <Link to="/notifications">Open notifications</Link>
        </div>
      </section>
    </div>
  )
}
