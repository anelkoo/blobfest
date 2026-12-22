<script lang="ts">
  import { MAX_BLUFF, type BrainName, type PlayerView, type QuizView, type State } from '../shared/types.ts'
  import Blob from './Blob.svelte'
  import Drawing from './Drawing.svelte'
  import DrawPad from './DrawPad.svelte'
  import type { Net } from './net.svelte.ts'
  import React from './React.svelte'
  import { namesOf, number, origin, parseNumber, TASKS } from './text.ts'

  let { net, s, quiz, me }: { net: Net; s: State; quiz: QuizView; me: PlayerView } = $props()

  const game = $derived(s.game as BrainName)
  const phase = $derived(s.phase as 'write' | 'vote' | 'reveal')
  const waitingFor = $derived(s.players.filter((p) => p.inRound && p.online && !p.ready).length)
  const canVote = $derived(phase === 'vote' && me.inRound && !me.ready)
  let input = $state('')

  // Runs only when the question changes, not on every update from other players.
  const key = $derived(`${s.round}.${quiz.nr}`)
  $effect(() => {
    void key
    input = ''
  })

  function submit(e: SubmitEvent) {
    e.preventDefault()
    net.error = ''
    if (game === 'bluff') return net.send({ t: 'bluff', text: input })
    const value = parseNumber(input)
    if (Number.isFinite(value)) net.send({ t: 'guess', value })
    else net.error = 'Tipp eine Zahl ein, zum Beispiel 1500 oder 2,5.'
  }
</script>

<div class="question">
  <small>Frage {quiz.nr} von {quiz.of}{s.double ? ', doppelte Punkte' : ''}</small>
  <h2>{quiz.question}</h2>
</div>

<div class="body">
  {#if phase === 'reveal'}
    {#if me.inRound}<p class={['gain', { none: !me.last }]}>{me.last ? `+${me.last} Punkte` : 'Diesmal keine Punkte'}</p>{/if}
    {#if quiz.answer !== undefined}
      <p class="answer">Richtig ist <b>{number(quiz.answer, quiz.unit)}</b></p>
      <ol class="guesses">
        {#each quiz.guesses ?? [] as g (g.id)}
          <li class={{ mine: g.id === me.id }}><span>{namesOf(s.players, [g.id])}</span><b>{number(g.value, quiz.unit)}</b></li>
        {/each}
      </ol>
    {/if}
  {:else if me.inRound && me.ready}
    <p class="sent">{phase === 'write' ? 'Abgeschickt.' : 'Stimme abgegeben.'} Es {waitingFor === 1 ? 'fehlt noch 1 Person' : `fehlen noch ${waitingFor} Leute`}.</p>
  {:else if me.inRound}
    <p class="task">{TASKS[game][phase]}</p>
  {:else}
    <p class="task">Du schaust diese Runde zu. Ab der nächsten spielst du mit.</p>
  {/if}

  {#if phase === 'write' && me.inRound && !me.ready}
    {#if game === 'draw'}
      {#key key}<DrawPad {net} />{/key}
    {:else}
      <form onsubmit={submit}>
        <div class="field">
          <input bind:value={input} aria-label={TASKS[game].write} maxlength={MAX_BLUFF} autocomplete="off" enterkeyhint="send"
            inputmode={game === 'guess' ? 'decimal' : 'text'} required aria-describedby="input-error" />
          {#if quiz.unit}<span>{quiz.unit}</span>{/if}
        </div>
        <p id="input-error" class="error" role="alert">{net.error}</p>
        <button>Abschicken</button>
      </form>
    {/if}
  {/if}

  {#if quiz.options.length}
    <div class={['options', { drawings: game === 'draw', people: game === 'who' }]}>
      {#each quiz.options as o, i}
        <button class={['plain', { chosen: i === s.me!.vote, truth: o.truth }]} disabled={!canVote || i === s.me!.ownOption}
          onclick={() => net.send({ t: 'vote', option: i })}>
          {#if o.look !== undefined}<Blob look={o.look} size="2.6rem" />{/if}
          {#if o.strokes}<Drawing strokes={o.strokes} />{/if}
          {o.text}
          {#if phase === 'reveal'}
            <small>{origin(game, o, s.players)}</small>
            {#if o.votes?.length}<small>Gewählt von {namesOf(s.players, o.votes)}</small>{/if}
          {:else if i === s.me!.ownOption}
            <small>{game === 'draw' ? 'Dein Bild' : 'Dein Bluff'}</small>
          {:else if i === s.me!.vote}
            <small>Deine Wahl</small>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
  {#if phase === 'reveal' || (me.ready && phase === 'write') || !me.inRound}<React {net} />{/if}
</div>

<style>
  .question { flex: none; padding: 0.7rem 1.2rem 0.8rem; background: var(--ink); color: #fff; }
  .question small { font-size: 0.95rem; }
  h2 { font-size: clamp(1.25rem, 5.6vw, 1.7rem); line-height: 1.15; }
  .body { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 0.7rem; padding: 0.8rem 1.1rem calc(1rem + env(safe-area-inset-bottom)); }
  .task, .sent { font-weight: 600; }
  .gain { font-size: 1.8rem; font-weight: 800; }
  .gain.none { font-size: 1.3rem; font-weight: 600; }
  .answer { font-size: 1.3rem; }
  .guesses { list-style: none; padding: 0; display: grid; gap: 0.35rem; }
  .guesses li { display: flex; justify-content: space-between; padding: 0.35rem 0.9rem; border-radius: 1rem; background: var(--paper); font-variant-numeric: tabular-nums; }
  .guesses .mine { outline: 3px solid var(--ink); }
  form { display: grid; gap: 0.7rem; justify-items: start; }
  .field { display: flex; align-items: center; gap: 0.6rem; width: 100%; font-weight: 700; }
  .field input { flex: 1; }
  .options { display: grid; gap: 0.6rem; }
  .options button { min-height: 56px; border-radius: 1.1rem; line-height: 1.15; overflow-wrap: anywhere; font-weight: 700; color: inherit; }
  .options button:disabled { background: var(--paper); }
  .options button.chosen { outline: 4px solid var(--ink); outline-offset: -1px; }
  .options button.truth { background: var(--coral); }
  .options small { display: block; font-weight: 500; }
  .options small:empty { display: none; }
  .people, .drawings { grid-template-columns: 1fr 1fr; }
  .people button { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 0.4rem; padding: 0.3rem 0.5rem; }
  .people small { flex-basis: 100%; }
  .drawings button { padding: 0.4rem; }
</style>
