<script lang="ts">
  import type { Strokes } from '../shared/types.ts'

  let { strokes }: { strokes: Strokes } = $props()

  // A tap is a single point. Doubling it gives a line of length 0, which the round ends turn into a dot.
  const points = (s: number[]) => (s.length === 2 ? [...s, ...s] : s).join(' ')
</script>

<svg viewBox="0 0 255 255" role="img" aria-label="Zeichnung">
  {#each strokes as s}<polyline points={points(s)} />{/each}
</svg>

<style>
  svg { display: block; width: 100%; aspect-ratio: 1; }
  polyline { fill: none; stroke: var(--ink); stroke-width: 6; stroke-linecap: round; stroke-linejoin: round; }
</style>
