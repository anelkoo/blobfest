import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadContent } from './quiz.ts'
import { startServer } from './server.ts'

const root = join(import.meta.dirname, '..')
const port = Number(process.env.PORT ?? 4321)

try {
  const content = loadContent((file) => readFileSync(join(root, 'inhalte', file), 'utf8'))
  const server = await startServer({ port, dist: join(root, 'dist'), content })
  console.log(`\n  Blobfest läuft.\n\n  Bildschirm (dieser PC):  http://localhost:${port}/host\n  Handys (gleiches WLAN):  ${await server.url()}\n\n  Beenden mit Strg+C\n`)
} catch (e) {
  const err = e as NodeJS.ErrnoException
  console.error(err.code === 'EADDRINUSE' ? `Port ${port} ist belegt. Läuft Blobfest schon in einem anderen Fenster?` : err.message)
  process.exit(1)
}
