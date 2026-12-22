<script lang="ts">
  import { REACTIONS } from '../shared/types.ts'
  import type { Net } from './net.svelte.ts'

  let { net }: { net: Net } = $props()
</script>

<div class="react" role="group" aria-label="Ruf etwas auf den großen Bildschirm">
  {#each REACTIONS as word, kind}
    <button class="plain" onclick={() => net.send({ t: 'react', kind })}>{word}</button>
  {/each}
</div>

<style>
  .react { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; padding: 0.7rem 0.8rem; margin-top: auto; width: 100%; }
  button { padding: 0.3em 0; }
</style>
