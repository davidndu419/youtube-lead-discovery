import { readdirSync, readFileSync } from 'node:fs'
for (const root of ['src', 'supabase/functions']) {
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue
    const path = root + '/' + file.replaceAll('\\', '/')
    if (path === 'supabase/functions/_shared/ai.ts') continue
    if (
      /generativelanguage\.googleapis|api\.groq\.com|groq-sdk|@google\/genai|VITE_\w*(GEMINI|GROQ)/i.test(
        readFileSync(path, 'utf8'),
      )
    )
      throw Error(path)
  }
}
