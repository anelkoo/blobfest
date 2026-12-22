<script lang="ts">
  import { ACTION, MAX_NAME } from '../shared/types.ts'
  import Blob from './Blob.svelte'
  import { Net } from './net.svelte.ts'
  import Pad from './Pad.svelte'
  import PhoneQuiz from './PhoneQuiz.svelte'
  import React from './React.svelte'
  import { GAMES, place, winners } from './text.ts'
  import Timer from './Timer.svelte'

  let name = $state(localStorage.getItem('name') ?? '')
  const net = new Net(() => {
    const token = localStorage.getItem('token')
    return token ? { t: 'join', name, token } : null
  })
  const s = $derived(net.state)
  const me = $derived(s?.me ? s.players.find((p) => p.id === s.me!.id) : undefined)
  const titles = $derived(s?.titles.filter((t) => t.id === me?.id) ?? [])

  $effect(() => {
    if (s?.me) localStorage.setItem('token', s.me.token)
  })

  // The keyboard covers the page instead of shrinking it, and iOS then scrolls the question away.
  // Following the visible area keeps question and input on screen together.
  let view = $state({ top: 0, height: innerHeight })
  $effect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const fit = () => {
      if (vv.scale <= 1.01) view = { top: vv.offsetTop, height: vv.height }
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
    }
  })

  function join(e: SubmitEvent) {
    e.preventDefault()
    net.error = ''
    localStorage.setItem('name', name)
    net.send({ t: 'join', name, token: localStorage.getItem('token') ?? '' })
  }

  function leave() {
    net.send({ t: 'leave' })
    localStorage.removeItem('token')
    net.state = null
  }
</script>

<main style="top:{view.top}px; height:{view.height}px; --vh:{view.height}px">
  {#if net.replaced}
    <div class="center">
      <h1>Blobfest ist in einem anderen Tab offen</h1>
      <button onclick={() => location.reload()}>Hier weiterspielen</button>
    </div>
  {:else if !net.connected}
    <div class="center"><h1>Verbinde …</h1><p>Bist du im selben WLAN wie der PC?</p></div>
  {:else if !s || !me}
    <form class="center" onsubmit={join}>
      <h1 class="logo">Blobfest</h1>
      <label for="name">Wie heißt du?</label>
      <input id="name" bind:value={name} maxlength={MAX_NAME} autocomplete="off" enterkeyhint="go" required aria-describedby="join-error" />
      <p id="join-error" class="error" role="alert">{net.error}</p>
      <button>Mitspielen</button>
    </form>
  {:else}
    <header>
      <Blob look={me.color} size="44px" />
      <b>{me.name}</b>
      {#if s.phase === 'lobby'}<button class="plain" onclick={leave}>Name ändern</button>{:else}<span>{me.score} Punkte</span>{/if}
      {#if s.quiz}<Timer deadline={net.deadline} />{/if}
    </header>

    {#if s.phase === 'lobby'}
      <p class="tip">Probier die Steuerung aus, bis es losgeht. Du bist schon am großen Bildschirm.</p>
      <Pad {net} />
      <React {net} />
    {:else if s.phase === 'final'}
      <div class="center">
        <Blob look={me.color} size="150px" />
        <h1>Platz {place(s.players, me)}</h1>
        <p>{winners(s.players)}</p>
        {#each titles as t}<p class="title"><b>{t.title}</b><br />{t.why}</p>{/each}
      </div>
      <React {net} />
    {:else if s.phase === 'result'}
      <div class="center">
        <h1>Platz {place(s.players, me)}</h1>
        <p>+{me.gained} Punkte in dieser Runde</p>
      </div>
      <React {net} />
    {:else if s.phase === 'intro' && s.game}
      <div class="center">
        <h1>{GAMES[s.game].name}</h1>
        <p>{GAMES[s.game].rule}</p>
        {#if s.double}<p class="title"><b>Letzte Runde, doppelte Punkte!</b></p>{/if}
        {#if ACTION.some((a) => a === s.game)}<p>Links lenken, rechts stoßen. Schau auf den großen Bildschirm.</p>{/if}
      </div>
    {:else if s.phase === 'play' && s.game}
      {#if me.inRound && !me.out}
        <p class="tip">{GAMES[s.game].rule}</p>
        <Pad {net} />
      {:else}
        <div class="center">
          <h1>{me.out ? 'Du bist raus' : 'Du schaust gerade zu'}</h1>
          <p>{me.out ? 'Ruf den anderen etwas zu.' : 'Ab der nächsten Runde spielst du mit.'}</p>
        </div>
        <React {net} />
      {/if}
    {:else if s.quiz}
      <PhoneQuiz {net} {s} {me} quiz={s.quiz} />
    {/if}
  {/if}
</main>

<style>
  main {
    position: fixed; inset-inline: 0; overflow-y: auto; display: flex; flex-direction: column; font-size: 1.125rem; line-height: 1.35;
    padding: env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left);
  }
  header { flex: none; display: flex; align-items: center; gap: 0.6rem; padding: 0.3rem 1rem; background: var(--paper); border-bottom: 3px solid var(--ink); }
  header b { flex: 1; }
  .tip { padding: 0.7rem 1.2rem 0; text-align: center; font-weight: 600; }
  .center { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.8rem; padding: 1.2rem; text-align: center; }
  .center p { max-width: 24em; }
  h1 { font-size: 2.1rem; }
  .logo { font-size: 3.6rem; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 0.5rem; }
  label { font-weight: 600; }
  .title { background: var(--paper); border: 3px solid var(--ink); border-radius: 1rem; padding: 0.4rem 1.2rem; }
  .error:empty, main :global(.error:empty) { display: none; }
  main :global(input) { width: 100%; min-width: 0; max-width: 20em; min-height: 56px; padding: 0.3em 0.9em; font-size: 1.3rem; border: 3px solid var(--ink); border-radius: 1rem; background: var(--paper); }
  .center input { text-align: center; }
</style>
