<script lang="ts">
  import { COLORS } from './blob.ts'

  const bits = Array.from({ length: 90 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 3, time: 3 + Math.random() * 3, color: COLORS[i % COLORS.length],
  }))
</script>

<div class="confetti" aria-hidden="true">
  {#each bits as b}<i style="left:{b.left}%; background:{b.color}; animation-delay:-{b.delay}s; animation-duration:{b.time}s"></i>{/each}
</div>

<style>
  .confetti { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 1; }
  i { position: absolute; top: -1.5em; width: 0.6em; height: 1em; border-radius: 0.2em; animation: fall linear infinite; }
  @keyframes fall { to { transform: translateY(110vh) rotate(900deg); } }
  @media (prefers-reduced-motion: reduce) { .confetti { display: none; } }
</style>
