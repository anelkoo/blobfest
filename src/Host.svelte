<script lang="ts">
  import { ACTION, LENGTHS, REACTIONS, type BrainName } from '../shared/types.ts'
  import Arena from './Arena.svelte'
  import Blob from './Blob.svelte'
  import Confetti from './Confetti.svelte'
  import Drawing from './Drawing.svelte'
  import { Net } from './net.svelte.ts'
  import { enableSound, isMuted, play, setMuted, startMusic } from './sound.ts'
  import { GAMES, namesOf, number, origin, place, ranked, TASKS, winners } from './text.ts'
  import Timer from './Timer.svelte'

  const net = new Net(() => ({ t: 'host' }))
  const s = $derived(net.state)
  const online = $derived(s?.players.filter((p) => p.online).length ?? 0)
  const quiz = $derived(s?.quiz)
  const player = (id: number) => s?.players.find((p) => p.id === id)
  const isAction = $derived(ACTION.some((a) => a === s?.game))
  let rounds = $state(LENGTHS[1])
  let muted = $state(isMuted())

  const SHOUT_MS = 2500
  let shouts = $state<{ key: number; id: number; word: string; left: number }[]>([])
  let shoutNr = 0
  net.onReact = (id, kind) => {
    const key = ++shoutNr
    shouts.push({ key, id, word: REACTIONS[kind], left: (shoutNr % 2 ? 3 : 74) + Math.random() * 15 })
    play('react')
    setTimeout(() => (shouts = shouts.filter((x) => x.key !== key)), SHOUT_MS)
  }

  $effect(enableSound)

  const phase = $derived(s?.phase)
  const step = $derived(`${s?.round}.${s?.quiz?.nr}`)
  $effect(() => {
    void step
    if (phase === 'intro') play('round')
    if (phase === 'reveal' || phase === 'result') play('reveal')
    if (phase === 'final') play('win')
    if (phase === 'play') return startMusic()
  })

  const crowd = $derived(s?.players.length ?? 0)
  let before = 0
  $effect(() => {
    if (crowd > before) play('join')
    before = crowd
  })

  function toggleSound() {
    muted = !muted
    setMuted(muted)
  }

  const start = () => net.send({ t: 'start', rounds })

  function stop() {
    if (confirm('Turnier abbrechen? Alle Punkte gehen verloren.')) net.send({ t: 'stop' })
  }
</script>

<main>
  {#if net.error}
    <div class="center"><h1>{net.error}</h1></div>
  {:else if !s || !net.connected}
    <div class="center">
      <h1>Verbinde mit dem Spiel …</h1>
      <p>Läuft Blobfest noch im Terminal?</p>
    </div>
  {:else if s.phase === 'lobby'}
    <div class="lobby">
      <section class="join">
        <h1 class="logo">Blobfest</h1>
        {#if net.hello}
          <img src={net.hello.qr} alt="QR-Code zum Mitspielen" />
          <p>Scannen oder im Browser öffnen:<br /><strong>{net.hello.url.replace('http://', '')}</strong></p>
          <p class="small">Handy und PC müssen im selben WLAN sein.</p>
        {/if}
      </section>
      <section class="crew">
        <div class="arena">
          <Arena {net} players={s.players} />
          {#if !s.players.length}<p class="empty">Noch niemand im Pool. Wer springt zuerst rein?</p>{/if}
        </div>
        <div class="setup">
          <fieldset>
            <legend>Runden</legend>
            {#each LENGTHS as n}<label><input type="radio" name="rounds" value={n} bind:group={rounds} />{n}</label>{/each}
          </fieldset>
          <button onclick={start} disabled={online < 2}>{online < 2 ? 'Mindestens 2 Leute' : 'Turnier starten'}</button>
        </div>
      </section>
    </div>
  {:else}
    {#if s.phase !== 'final'}
      <header>
        <span>Runde {s.round + 1} von {s.rounds}{s.double ? ', doppelte Punkte' : ''}</span>
        <span class="game">{s.game && GAMES[s.game].name}{s.quiz ? `, Frage ${s.quiz.nr} von ${s.quiz.of}` : ''}</span>
        {#if s.phase !== 'play' || s.left > 0}<Timer deadline={net.deadline} ticking={['play', 'write', 'vote'].includes(s.phase)} />{/if}
        <button class="plain" onclick={stop}>Abbrechen</button>
      </header>
    {/if}

    {#if s.phase === 'intro' && s.game}
      <div class="center">
        <h1 class="logo">{GAMES[s.game].name}</h1>
        <p class="rule">{GAMES[s.game].rule}</p>
        {#if isAction}<p class="how">Am Handy links lenken, rechts stoßen</p>{/if}
        {#if s.double}<p class="double">Letzte Runde, alles zählt doppelt!</p>{/if}
      </div>
    {:else if s.phase === 'play'}
      <div class="arena"><Arena {net} players={s.players} game={s.game} /></div>
    {:else if quiz}
      <div class={['quiz', { crowded: quiz.options.length > 4 }]}>
        <h1>{quiz.question}</h1>
        {#if quiz.options.length}
          <ol class={['options', { reveal: s.phase === 'reveal', cards: s.game === 'draw' || s.game === 'who' }]}>
            {#each quiz.options as o}
              <li class={{ truth: o.truth }}>
                {#if o.look !== undefined}<Blob look={o.look} size="4em" />{/if}
                {#if o.strokes}<Drawing strokes={o.strokes} />{/if}
                {#if o.text}<b>{o.text}</b>{/if}
                {#if s.phase === 'reveal'}
                  <span>{origin(s.game, o, s.players)}</span>
                  {#if o.votes?.length}<span>Gewählt von {namesOf(s.players, o.votes)}</span>{/if}
                {/if}
              </li>
            {/each}
          </ol>
        {/if}
        {#if quiz.answer !== undefined}
          <p class="answer">{number(quiz.answer, quiz.unit)}</p>
          <ol class="guesses">
            {#each quiz.guesses ?? [] as g (g.id)}
              <li><Blob look={player(g.id)?.color ?? 7} size="3em" /><span>{player(g.id)?.name}</span><b>{number(g.value, quiz.unit)}</b><span>+{player(g.id)?.last}</span></li>
            {/each}
          </ol>
        {/if}
        {#if s.phase === 'write' || s.phase === 'vote'}
          <p>{TASKS[s.game as BrainName][s.phase]}</p>
          <ul class="ready">
            {#each s.players.filter((p) => p.inRound && p.online) as p (p.id)}
              <li><Blob look={p.color} size={quiz.options.length ? '3.4em' : '5.5em'} faded={!p.ready} />{p.name}<small>{p.ready ? 'fertig' : 'denkt …'}</small></li>
            {/each}
          </ul>
        {/if}
      </div>
    {:else}
      <div class={['center', { ceremony: s.titles.length }]}>
        <h1 class={{ winner: s.phase === 'final' }}>{s.phase === 'final' ? winners(s.players) : 'Zwischenstand'}</h1>
        {#if s.phase === 'final'}
          <Confetti />
          <div class="podium">
            {#each ranked(s.players).slice(0, 3) as p, i (p.id)}
              <div class="step s{i}">
                <Blob look={p.color} size="8em" />
                <b>{p.name}</b>
                <div class="block">{place(s.players, p)}.<small>{p.score}</small></div>
              </div>
            {/each}
          </div>
        {/if}
        <ol class={['scores', { rest: s.phase === 'final' }]}>
          {#each ranked(s.players).slice(s.phase === 'final' ? 3 : 0) as p (p.id)}
            <li>
              <span class="rank">{place(s.players, p)}.</span>
              <Blob look={p.color} size="2.4em" faded={!p.online} />
              <span class="name">{p.name}</span>
              {#if s.phase === 'result' && p.inRound}<span>+{p.gained}</span>{/if}
              <b>{p.score}</b>
            </li>
          {/each}
        </ol>
        {#if s.titles.length}
          <ul class="titles">
            {#each s.titles as t}<li><b>{t.title}</b><span>{namesOf(s.players, [t.id])}</span><small>{t.why}</small></li>{/each}
          </ul>
        {/if}
        {#if s.phase === 'final'}
          <div class="actions">
            <button onclick={start} disabled={online < 2}>Nochmal spielen</button>
            <button class="plain" onclick={() => net.send({ t: 'stop' })}>Zur Lobby</button>
          </div>
        {/if}
      </div>
    {/if}
  {/if}
  {#if s}
    {#each shouts as x (x.key)}
      <div class="shout" style:left="{x.left}%"><b>{x.word}</b><Blob look={player(x.id)?.color ?? 7} size="4em" />{player(x.id)?.name}</div>
    {/each}
  {/if}
  <button class="plain sound" onclick={toggleSound}>{muted ? 'Ton an' : 'Ton aus'}</button>
</main>

<style>
  /* Everything is in em, so the page scales with the TV. */
  main { font-size: clamp(14px, 2.5vmin, 56px); height: 100dvh; display: flex; flex-direction: column; overflow: auto; }
  ul, ol { list-style: none; padding: 0; }
  h1 { font-size: 2.6em; }
  .logo { font-size: 5em; font-weight: 800; letter-spacing: -0.02em; }
  .winner { font-size: 3.8em; font-weight: 800; }
  .small { font-size: 0.85em; }

  header { display: flex; align-items: center; gap: 1em; padding: 0.8em 1.2em; font-weight: 600; }
  .game { flex: 1; }

  .center { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.2em; padding: 1em 2em; text-align: center; }
  .rule { font-size: 1.6em; max-width: 26em; line-height: 1.35; }

  .lobby { flex: 1; display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
  .join { background: var(--paper); padding: 2em; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.9em; text-align: center; border-right: 4px solid var(--ink); }
  .join .logo { font-size: 4.2em; }
  .join img { width: min(100%, 17em); image-rendering: pixelated; }
  .join strong { font-size: 1.5em; overflow-wrap: anywhere; }
  .crew { display: flex; flex-direction: column; min-height: 0; }
  .crew .empty { position: absolute; inset: 0; display: grid; place-content: center; margin: auto; font-size: 1.6em; font-weight: 600; text-align: center; max-width: 12em; }
  .setup { display: flex; align-items: center; justify-content: center; gap: 1.5em; padding: 0 1em 1.4em; }
  .setup button { font-size: 1.5em; }
  fieldset { display: flex; align-items: center; gap: 0.4em; border: 0; padding: 0; font-size: 1.2em; font-weight: 700; }
  legend { float: left; margin-right: 0.4em; padding: 0; }
  fieldset label { position: relative; display: grid; place-items: center; min-width: 2.6em; min-height: 2.4em; border: 3px solid var(--ink); border-radius: 0.8em; background: var(--paper); cursor: pointer; }
  fieldset label:has(:checked) { background: var(--ink); color: #fff; }
  fieldset label:has(:focus-visible) { outline: 4px solid var(--ink); outline-offset: 3px; }
  fieldset input { position: absolute; opacity: 0; inset: 0; cursor: pointer; }

  .arena { flex: 1; min-height: 0; position: relative; }
  .how { font-size: 1.3em; font-weight: 600; }
  .double { font-size: 1.6em; font-weight: 800; background: var(--coral); border: 4px solid var(--ink); border-radius: 1em; padding: 0.2em 1em; }

  .quiz { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1.4em; padding: 1em 3em 2em; text-align: center; }
  .quiz h1 { font-size: 3.1em; max-width: 20em; line-height: 1.2; }
  .quiz p { font-size: 1.4em; }
  .options { display: grid; grid-template-columns: repeat(auto-fit, minmax(17em, 1fr)); gap: 0.9em; width: min(100%, 62em); }
  .options li { background: var(--paper); border: 4px solid var(--ink); border-radius: 1.2em; padding: 0.7em 1em; display: grid; align-content: center; min-height: 4.4em; }
  .options b { font-size: 1.4em; line-height: 1.15; overflow-wrap: anywhere; }
  .options.reveal li:not(.truth) { background: #cdeeea; }
  .options .truth { background: var(--coral); }
  .options.cards { display: flex; flex-wrap: wrap; justify-content: center; }
  .options.cards li { width: 13.5em; justify-items: center; padding: 0.5em; }
  .options.cards b { font-size: 1.25em; }
  .crowded { gap: 0.7em; padding-block: 0 0.6em; }
  .crowded h1 { font-size: 2.3em; }
  .crowded .options li { min-height: 0; padding-block: 0.4em; }
  .options.cards :global(svg) { width: 100%; max-width: 9em; }
  .crowded .options.cards :global(svg) { max-width: 6.6em; }
  .quiz .answer { font-size: 4.2em; font-weight: 800; line-height: 1; }
  .guesses { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5em 1em; width: min(100%, 52em); }
  .guesses li { display: flex; align-items: center; gap: 0.7em; background: var(--paper); border-radius: 1.6em; padding: 0.15em 1.2em; font-size: 1.15em; font-variant-numeric: tabular-nums; }
  .guesses span:first-of-type { flex: 1; text-align: left; font-weight: 700; }
  .ready { display: flex; flex-wrap: wrap; justify-content: center; gap: 1em; }
  .ready li { font-size: 1.15em; display: grid; justify-items: center; font-weight: 700; line-height: 1.15; }
  .ready small { font-weight: 500; font-size: 0.85em; }

  .scores { width: min(100%, 30em); display: grid; gap: 0.35em; }
  .scores li { display: flex; align-items: center; gap: 0.7em; background: var(--paper); border-radius: 1.6em; padding: 0.15em 1.2em; font-size: 1.15em; font-variant-numeric: tabular-nums; }
  .scores.rest { width: min(100%, 48em); grid-template-columns: 1fr 1fr; gap: 0.35em 0.8em; }
  .rank { width: 1.6em; text-align: left; }
  .name { flex: 1; text-align: left; font-weight: 700; }
  .scores b { min-width: 3em; text-align: right; }

  .podium { display: flex; align-items: flex-end; gap: 0.6em; }
  .step { display: grid; justify-items: center; width: 9em; animation: rise 0.5s cubic-bezier(0.2, 1.3, 0.4, 1) backwards; }
  .s0 { order: 2; animation-delay: 1s; }
  .s1 { order: 1; animation-delay: 0.5s; }
  .s2 { order: 3; }
  .block { width: 100%; border: 4px solid var(--ink); border-bottom: 0; border-radius: 0.6em 0.6em 0 0; background: var(--coral); font-size: 1.6em; font-weight: 800; line-height: 1.15; }
  .block small { display: block; font-size: 0.65em; font-weight: 600; }
  .s0 .block { height: 4em; }
  .s1 .block { height: 2.8em; background: var(--paper); }
  .s2 .block { height: 1.9em; background: var(--mat); }
  .ceremony { display: grid; grid-template-columns: minmax(0, 44em) auto; align-content: center; justify-items: center; gap: 0.8em 2em; }
  .ceremony > h1, .ceremony > .actions { grid-column: 1 / -1; }
  .ceremony > .podium, .ceremony > .scores { grid-column: 1; }
  .titles { grid-column: 2; grid-row: 2 / 4; align-self: center; display: grid; gap: 0.5em; }
  .titles li { display: grid; background: var(--paper); border: 3px solid var(--ink); border-radius: 1em; padding: 0.3em 1em; line-height: 1.2; }
  .shout { position: fixed; bottom: 4em; z-index: 2; display: grid; justify-items: center; font-weight: 700; pointer-events: none; animation: shout 2.5s ease-out forwards; }
  .shout b { font-size: 1.6em; background: var(--paper); border: 3px solid var(--ink); border-radius: 1em; padding: 0 0.7em; }
  @keyframes shout { from { transform: translateY(60%); opacity: 0; } 12% { transform: none; opacity: 1; } 75% { opacity: 1; } to { transform: translateY(-9em); opacity: 0; } }
  .sound { position: fixed; left: 1em; bottom: 1em; z-index: 3; }
  .actions { display: flex; gap: 1em; align-items: center; font-size: 1.2em; }
  @keyframes rise { from { transform: translateY(40%); opacity: 0; } }

  @media (max-width: 700px) {
    .lobby { grid-template-columns: 1fr; }
    .join { border-right: 0; border-bottom: 4px solid var(--ink); }
  }
</style>
