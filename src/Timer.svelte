<script lang="ts">
  import { play } from './sound.ts'

  let { deadline, ticking = false }: { deadline: number; ticking?: boolean } = $props()
  let now = $state(performance.now())
  const left = $derived(Math.max(0, Math.ceil((deadline - now) / 1000)))

  $effect(() => {
    if (ticking && left > 0 && left <= 5) play('tick')
  })

  $effect(() => {
    const t = setInterval(() => (now = performance.now()), 200)
    return () => clearInterval(t)
  })
</script>

<span class={['timer', { soon: left <= 5 }]} role="timer" aria-label="Noch {left} Sekunden">{left}</span>

<style>
  .timer {
    display: inline-grid; place-items: center; flex: none;
    min-width: 2.2em; height: 2.2em; padding: 0 0.3em; border-radius: 1.1em;
    background: var(--ink); color: #fff; font-weight: 700; font-variant-numeric: tabular-nums;
  }
  .soon { background: var(--alarm); }
</style>
