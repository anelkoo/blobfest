<script lang="ts">
  import { drawBlob } from './blob.ts'

  // size is a CSS length, so blobs scale with the text around them.
  let { look, size = '3em', faded = false }: { look: number; size?: string; faded?: boolean } = $props()

  const PX = 240
  let canvas: HTMLCanvasElement

  $effect(() => {
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, PX, PX)
    drawBlob(ctx, PX / 2, PX * 0.58, PX * 0.36, look, { time: 1 })
  })
</script>

<canvas bind:this={canvas} width={PX} height={PX} style:width={size} style:height={size} class={{ faded }} aria-hidden="true"></canvas>

<style>
  canvas { display: block; flex: none; }
  .faded { opacity: 0.35; }
</style>
