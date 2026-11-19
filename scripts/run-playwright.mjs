import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const host = '127.0.0.1'
const port = 4173
const baseUrl = `http://${host}:${port}`

function spawnNode(modulePath, args, options = {}) {
  return spawn(process.execPath, [modulePath, ...args], {
    cwd: process.cwd(),
    stdio: 'inherit',
    ...options,
  })
}

async function waitForServer(url) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // The preview server is still starting.
    }
    await delay(250)
  }

  throw new Error(`Preview server did not become ready at ${url}.`)
}

function waitForExit(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (signal) reject(new Error(`Process exited from signal ${signal}.`))
      else resolve(code ?? 1)
    })
  })
}

const preview = spawnNode(
  'node_modules/vite/bin/vite.js',
  ['preview', '--host', host, '--port', String(port), '--strictPort'],
  { windowsHide: true },
)

const stopPreview = () => {
  if (!preview.killed) preview.kill()
}

process.once('SIGINT', () => {
  stopPreview()
  process.exitCode = 130
})
process.once('SIGTERM', () => {
  stopPreview()
  process.exitCode = 143
})

try {
  await waitForServer(baseUrl)
  const playwright = spawnNode(
    'node_modules/@playwright/test/cli.js',
    ['test', ...process.argv.slice(2)],
    {
      env: { ...process.env, PLAYWRIGHT_EXTERNAL_SERVER: '1' },
      windowsHide: true,
    },
  )
  process.exitCode = await waitForExit(playwright)
} finally {
  stopPreview()
}
