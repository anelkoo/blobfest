import { createSocket } from 'node:dgram'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createServer, type IncomingMessage } from 'node:http'
import { networkInterfaces } from 'node:os'
import { extname, join } from 'node:path'
import QRCode from 'qrcode'
import { WebSocketServer, type WebSocket } from 'ws'
import { REACTIONS, type ClientMsg, type GameName, type ServerMsg } from '../shared/types.ts'
import { Game } from './game.ts'
import type { Content } from './quiz.ts'

const STEP = 1 / 60
const HEARTBEAT_MS = 4000
const REACT_MS = 500
// Tells a phone that another tab took over, so it must not reconnect.
const REPLACED = 4000

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
}

// Reading everything once means a request can never reach other files.
function loadFiles(dir: string) {
  const files = new Map<string, Buffer>()
  if (!existsSync(dir)) return files
  for (const f of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!f.isFile()) continue
    const full = join(f.parentPath, f.name)
    files.set('/' + full.slice(dir.length + 1).replaceAll('\\', '/'), readFileSync(full))
  }
  return files
}

// Docker and WSL add their own network cards. The one with the default route is the WiFi or LAN card.
// Connecting a UDP socket only picks the route, it sends nothing.
async function lanAddress(): Promise<string> {
  if (process.env.HOST_IP) return process.env.HOST_IP
  const socket = createSocket('udp4')
  try {
    return await new Promise<string>((resolve, reject) => {
      socket.once('error', reject)
      socket.connect(53, '1.1.1.1', () => resolve(socket.address().address))
    })
  } catch {
    const all = Object.values(networkInterfaces()).flat()
    return all.find((a) => a?.family === 'IPv4' && !a.internal)?.address ?? 'localhost'
  } finally {
    socket.close()
  }
}

const isLocal = (req: IncomingMessage) =>
  /^(::1|(::ffff:)?127\.0\.0\.1)$/.test(req.socket.remoteAddress ?? '') &&
  /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')

interface Client {
  ws: WebSocket
  local: boolean
  host: boolean
  player: number | null
  seen: boolean
  reacted: number
}

export async function startServer(opts: { port: number; dist: string; content: Content; speed?: number; playlist?: GameName[] }) {
  const files = loadFiles(opts.dist)
  const game = new Game(opts.content, opts.playlist)
  const clients = new Set<Client>()

  const http = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0]
    const name = path === '/' || path === '/host' ? '/index.html' : path
    const file = files.get(name)
    if (!file) return void res.writeHead(404).end('Nicht gefunden')
    res.writeHead(200, {
      'content-type': MIME[extname(name)] ?? 'application/octet-stream',
      'cache-control': name.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache',
    })
    res.end(file)
  })

  const wss = new WebSocketServer({
    server: http,
    // A full drawing needs up to about 20 KB.
    maxPayload: 32 * 1024,
    // Other websites open in the same browser must not control the game.
    verifyClient: ({ origin, req }: { origin?: string; req: IncomingMessage }) =>
      !origin || origin === `http://${req.headers.host}`,
  })

  const send = (c: Client, msg: ServerMsg) => {
    if (c.ws.readyState === c.ws.OPEN) c.ws.send(JSON.stringify(msg))
  }

  const complain = (c: Client, error: string | null) => {
    if (error) send(c, { t: 'error', text: error })
  }

  async function handle(c: Client, msg: ClientMsg) {
    if (msg.t === 'host') {
      if (!c.local) return send(c, { t: 'error', text: 'Der Spielbildschirm geht nur am PC, auf dem Blobfest läuft.' })
      const url = `http://${await lanAddress()}:${(http.address() as { port: number }).port}`
      c.host = true
      send(c, { t: 'hello', url, qr: await QRCode.toDataURL(url, { margin: 1, width: 640, color: { dark: '#12303B' } }) })
      return send(c, game.state(null))
    }
    if (c.host) {
      if (msg.t === 'start') game.start(Number(msg.rounds))
      if (msg.t === 'stop') game.stop()
      return
    }
    if (msg.t === 'join') {
      if (c.player !== null) return
      const joined = game.join(String(msg.name ?? ''), String(msg.token ?? ''))
      if ('error' in joined) return send(c, { t: 'error', text: joined.error })
      const id = joined.player.id
      for (const other of clients) {
        if (other === c || other.player !== id) continue
        other.player = null
        other.ws.close(REPLACED)
      }
      c.player = id
      return
    }
    if (c.player === null) return
    switch (msg.t) {
      case 'leave':
        game.leave(c.player)
        if (!game.players.some((p) => p.id === c.player)) c.player = null
        return
      case 'move':
        if (Number.isFinite(msg.x) && Number.isFinite(msg.y)) game.arena?.move(c.player, msg.x, msg.y)
        return
      case 'dash':
        return game.arena?.dash(c.player)
      case 'bluff':
        return complain(c, game.bluff(c.player, String(msg.text ?? '')))
      case 'guess':
        return complain(c, game.guess(c.player, typeof msg.value === 'number' ? msg.value : NaN))
      case 'draw':
        return complain(c, game.draw(c.player, msg.strokes, msg.done === true))
      case 'react': {
        const now = performance.now()
        if (!REACTIONS[msg.kind] || now - c.reacted < REACT_MS) return
        c.reacted = now
        for (const other of clients) if (other.host) send(other, { t: 'react', id: c.player, kind: msg.kind })
        return
      }
      case 'vote':
        return game.vote(c.player, Number(msg.option))
    }
  }

  wss.on('connection', (ws, req) => {
    const c: Client = { ws, local: isLocal(req), host: false, player: null, seen: true, reacted: 0 }
    clients.add(c)
    ws.on('pong', () => (c.seen = true))
    ws.on('error', () => ws.terminate())
    ws.on('close', () => {
      clients.delete(c)
      if (c.player !== null) game.offline(c.player)
    })
    ws.on('message', (data) => {
      c.seen = true
      let msg: ClientMsg
      try {
        msg = JSON.parse(String(data))
      } catch {
        return
      }
      if (msg && typeof msg === 'object') handle(c, msg).catch((e) => console.error(e))
    })
  })

  // Phones that lose WiFi or lock the screen often never close the connection.
  const heartbeat = setInterval(() => {
    for (const c of clients) {
      if (!c.seen) c.ws.terminate()
      c.seen = false
      c.ws.ping()
    }
  }, HEARTBEAT_MS)

  let last = performance.now()
  let owed = 0
  const loop = setInterval(() => {
    const now = performance.now()
    owed += Math.min(0.25, (now - last) / 1000) * (opts.speed ?? 1)
    last = now
    for (; owed >= STEP; owed -= STEP) game.tick(STEP)

    if (game.dirty) {
      game.dirty = false
      for (const c of clients) if (c.host || c.player !== null) send(c, game.state(c.player))
    }
    if (game.arena) {
      const frame = game.arena.frame()
      for (const c of clients) if (c.host) send(c, frame)
    }
  }, 1000 * STEP)

  await new Promise<void>((resolve, reject) => {
    // ws passes http errors on to its own listeners, so both need one.
    wss.once('error', reject)
    http.once('error', reject)
    http.listen(opts.port, '0.0.0.0', resolve)
  })

  return {
    game,
    port: (http.address() as { port: number }).port,
    url: async () => `http://${await lanAddress()}:${(http.address() as { port: number }).port}`,
    close() {
      clearInterval(loop)
      clearInterval(heartbeat)
      for (const c of clients) c.ws.terminate()
      http.close()
    },
  }
}
