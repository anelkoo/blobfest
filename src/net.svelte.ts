import type { ClientMsg, Frame, Fx, ServerMsg, State } from '../shared/types.ts'

const REPLACED = 4000

export class Net {
  state = $state.raw<State | null>(null)
  hello = $state.raw<{ url: string; qr: string } | null>(null)
  error = $state('')
  connected = $state(false)
  replaced = $state(false)
  // Local time at which the current phase ends.
  deadline = $state(0)
  // Not reactive on purpose: arrives 60 times a second and only the canvas reads it.
  frame: Frame | null = null
  frameAt = 0
  // Collected here because the canvas may draw less often than frames arrive.
  fx: Fx[] = []
  onReact: (id: number, kind: number) => void = () => {}

  private ws: WebSocket | null = null
  private onOpen: () => ClientMsg | null

  constructor(onOpen: () => ClientMsg | null) {
    this.onOpen = onOpen
    this.connect()
    // A phone that was locked can hold a dead connection without noticing, so it always gets a new one.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || this.replaced) return
      const old = this.ws
      this.ws = null
      this.connected = false
      old?.close()
      this.connect()
    })
  }

  send(msg: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }

  private connect() {
    if (this.replaced || (this.ws && this.ws.readyState <= WebSocket.OPEN)) return
    const ws = (this.ws = new WebSocket(`ws://${location.host}`))
    ws.onopen = () => {
      this.connected = true
      const first = this.onOpen()
      if (first) this.send(first)
    }
    ws.onmessage = (e) => {
      const msg: ServerMsg = JSON.parse(e.data)
      if (msg.t === 'f') {
        this.frame = msg
        this.frameAt = performance.now()
        // A hidden tab does not draw, so the list must not grow forever.
        if (this.fx.length < 200) this.fx.push(...msg.fx)
      } else if (msg.t === 'state') {
        if (msg.phase !== this.state?.phase) this.error = ''
        this.state = msg
        this.deadline = performance.now() + msg.left * 1000
      } else if (msg.t === 'hello') this.hello = msg
      else if (msg.t === 'react') this.onReact(msg.id, msg.kind)
      else this.error = msg.text
    }
    ws.onclose = (e) => {
      if (this.ws !== ws) return
      this.connected = false
      this.replaced = e.code === REPLACED
      setTimeout(() => this.connect(), 1000)
    }
  }
}
