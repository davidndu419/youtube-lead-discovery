import { readdirSync, readFileSync } from 'node:fs'

for (const root of ['src', 'supabase/functions']) {
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/\.[cm]?[jt]sx?$/.test(file)) continue
    const path = root + '/' + file.replaceAll('\\', '/')
    if (
      path === 'supabase/functions/_shared/translation.ts' ||
      path === 'supabase/functions/_shared/translation_test.ts'
    )
      continue
    if (
      /api(?:-free)?\.deepl\.com|api\.cognitive\.microsofttranslator\.com|translation\.googleapis\.com|deepl-node|VITE_\w*(DEEPL|TRANSLAT)/i.test(
        readFileSync(path, 'utf8'),
      )
    ) {
      throw Error(`Direct translation provider transport outside gateway: ${path}`)
    }
  }
}

console.info('Translation transport boundary passed.')
