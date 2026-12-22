<script lang="ts">
  import { MAX_DRAWING, type Strokes } from '../shared/types.ts'
  import Drawing from './Drawing.svelte'
  import type { Net } from './net.svelte.ts'

  let { net }: { net: Net } = $props()

  const MIN_STEP = 3
  let strokes = $state.raw<Strokes>([])
  let pointer: number | null = null

  const send = (done: boolean) => net.send({ t: 'draw', strokes, done })

  function add(e: PointerEvent, fresh: boolean) {
    if (strokes.flat().length >= MAX_DRAWING) return
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const to255 = (v: number, size: number) => Math.max(0, Math.min(255, Math.round((v / size) * 255)))
    const x = to255(e.clientX - box.left, box.width)
    const y = to255(e.clientY - box.top, box.height)
    if (fresh) return void (strokes = [...strokes, [x, y]])
    const last = strokes[strokes.length - 1]
    if (Math.hypot(x - last[last.length - 2], y - last[last.length - 1]) < MIN_STEP) return
    strokes = [...strokes.slice(0, -1), [...last, x, y]]
  }

  function down(e: PointerEvent) {
    if (pointer !== null) return
    pointer = e.pointerId
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    add(e, true)
  }

  function up(e: PointerEvent) {
    if (pointer !== e.pointerId) return
    pointer = null
    // Sent after every line, so the drawing counts even if the time runs out.
    send(false)
  }

  function change(next: Strokes) {
    strokes = next
    send(false)
  }
</script>

<div class="sheet" role="application" aria-label="Zeichenfläche" onpointerdown={down}
  onpointermove={(e) => pointer === e.pointerId && strokes.length && add(e, false)} onpointerup={up} onpointercancel={up}>
  <Drawing {strokes} />
</div>
<div class="tools">
  <button class="plain" disabled={!strokes.length} onclick={() => change(strokes.slice(0, -1))}>Zurück</button>
  <button class="plain" disabled={!strokes.length} onclick={() => change([])}>Leeren</button>
  <button disabled={!strokes.length} onclick={() => send(true)}>Fertig</button>
</div>

<style>
  .sheet { width: min(100%, var(--vh, 100dvh) - 17rem); min-width: 12rem; align-self: center; background: var(--paper); border: 3px solid var(--ink); border-radius: 1rem; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .tools { display: flex; justify-content: center; gap: 0.6rem; }
  .tools button { padding-inline: 1rem; }
</style>
