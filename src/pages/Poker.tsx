import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { LuArrowRight, LuLogOut } from 'react-icons/lu'
import { THEMES, THEME_KEYS } from '../themes'
import type { ThemeKey } from '../themes'
import { BACKS, BACK_KEYS } from '../cardbacks'
import type { BackKey } from '../cardbacks'
import { playSfx } from '../sfx'
import { useAudioSettings } from '../audioPrefs'
import { useWallet, formatUSD } from '../wallet'
import {
  createInitialState,
  dealHand,
  applyAction,
  advanceStreet,
  resolveShowdown,
  prepareNextHand,
  totalPot,
  getCallAmount,
  getMinRaise,
  canCheck,
  BUY_IN,
  BB_AMOUNT,
  SB_AMOUNT,
} from '../game/pokerEngine'
import { best5from7 } from '../game/pokerEval'
import { decideBotAction } from '../game/pokerBot'
import type {
  HandState,
  PlayerAction,
  PokerPlayer,
  SeatIndex,
  ShowdownResult,
} from '../game/pokerTypes'
import {
  Header,
  GameShell,
  HoldemTable,
  ActionPanel,
  RulesMenu,
} from '../components/game/poker'
import type { HumanActionType } from '../components/game/poker'

const HUMAN_SEAT: SeatIndex = 0

const NEXT_STREET: Record<HandState['street'], string> = {
  preflop: 'flop',
  flop: 'turn',
  turn: 'river',
  river: 'showdown',
}

const isLive = (p: PokerPlayer) => p.status === 'active' || p.status === 'allIn'

// How an action reads on the acting seat's nameplate, e.g. "Raise to $200".
// Worked out against the state *before* the action is applied.
function describeAction(state: HandState, action: PlayerAction): string {
  const p = state.players[action.seatIndex]
  switch (action.type) {
    case 'fold':
      return 'Fold'
    case 'check':
      return 'Check'
    case 'call':
      return `Call ${formatUSD(Math.min(state.currentBet - p.currentBet, p.stack))}`
    case 'raise': {
      const to = Math.min(action.amount, p.stack + p.currentBet)
      return state.currentBet === 0 ? `Bet ${formatUSD(to)}` : `Raise to ${formatUSD(to)}`
    }
    case 'allIn':
      return 'All in'
  }
}

// Name of a seat's best hand with the current board, e.g. "Two Pair".
// Pre-flop there's only a pocket pair or nothing to speak of.
function handNameFor(p: PokerPlayer, board: HandState['communityCards']) {
  if (p.holeCards.length < 2) return undefined
  if (board.length < 3)
    return p.holeCards[0].rank === p.holeCards[1].rank ? 'Pocket Pair' : undefined
  return best5from7([...p.holeCards, ...board]).eval.name
}

// One line per pot, e.g. "You win $450 · Flush" or "Side pot: Viper wins $120".
function summarize(
  results: ShowdownResult[],
  players: PokerPlayer[],
  showdown: boolean,
): string[] {
  return results.map((r, i) => {
    const names = r.winners.map((s) => (s === HUMAN_SEAT ? 'You' : players[s].name))
    const verb =
      r.winners.length > 1 ? 'split' : r.winners[0] === HUMAN_SEAT ? 'win' : 'wins'
    const pot = results.length > 1 ? (i === 0 ? 'Main pot: ' : 'Side pot: ') : ''
    const how = showdown ? ` · ${r.winnerHandName}` : ''
    return `${pot}${names.join(' & ')} ${verb} ${formatUSD(r.amount)}${how}`
  })
}

export default function Poker() {
  const wallet = useWallet()
  const [theme, setTheme] = useState<ThemeKey>('neo')
  const [back, setBack] = useState<BackKey>('lattice')
  const audio = useAudioSettings()

  const [seated, setSeated] = useState(false)
  const [hand, setHand] = useState<HandState>(() => createInitialState(0))
  const [results, setResults] = useState<ShowdownResult[]>([])
  // Each seat's stack when the hand was dealt, for the result's money swing.
  const [startStacks, setStartStacks] = useState<number[]>([])
  // What each seat last did this street ("Check", "Raise to $200", …).
  const [seatActions, setSeatActions] = useState<(string | undefined)[]>([])

  // The latest hand state for timers and handlers, so a bot move or street
  // advance always builds on the current state rather than a stale closure.
  const handRef = useRef(hand)
  const commit = useCallback((next: HandState) => {
    handRef.current = next
    setHand(next)
  }, [])

  // Leaving the page while seated (e.g. the header's back link) cashes out
  // the chips in front of you; anything already in the pot is forfeited, as
  // if you'd folded.
  const walletRef = useRef(wallet)
  const seatedRef = useRef(seated)
  useEffect(() => {
    walletRef.current = wallet
    seatedRef.current = seated
  })
  useEffect(
    () => () => {
      if (!seatedRef.current) return
      const stack = handRef.current.players[HUMAN_SEAT].stack
      if (stack > 0) walletRef.current.adjust(stack)
    },
    [],
  )

  // --- Hand flow -----------------------------------------------------------

  const deal = useCallback(
    (from: HandState) => {
      setResults([])
      setSeatActions([])
      setStartStacks(from.players.map((p) => p.stack))
      commit(dealHand(from))
      playSfx('card_shuffle')
      setTimeout(() => playSfx('card_deal'), 500)
    },
    [commit],
  )

  const act = useCallback(
    (action: PlayerAction) => {
      const prev = handRef.current
      const label = describeAction(prev, action)
      commit(applyAction(prev, action))
      setSeatActions((a) => {
        const next = [...a]
        next[action.seatIndex] = label
        return next
      })
      playSfx(
        action.type === 'allIn'
          ? 'chip_stack'
          : action.type === 'call' || action.type === 'raise'
            ? 'chip_place'
            : 'button_click',
      )
    },
    [commit],
  )

  // Bot turns: a short think, then the bot's move.
  useEffect(() => {
    const seat = hand.actingIndex
    if (!seated || hand.phase !== 'betting' || seat === null || seat === HUMAN_SEAT) return
    const t = setTimeout(
      () => {
        const cur = handRef.current
        const p = cur.players[seat]
        if (cur.phase !== 'betting' || cur.actingIndex !== seat || p.status !== 'active') return
        let action: PlayerAction
        try {
          action = decideBotAction(p, cur)
        } catch {
          // Never let a bot error stall the table.
          action = { seatIndex: seat, type: canCheck(cur, seat) ? 'check' : 'fold', amount: 0 }
        }
        act(action)
      },
      650 + Math.random() * 550,
    )
    return () => clearTimeout(t)
  }, [seated, hand.phase, hand.actingIndex, hand.lastAction, hand.handNumber, act])

  // Betting round over: deal the next street, or settle the hand. When an
  // all-in leaves nobody able to bet, the engine skips betting and this runs
  // the board out one street at a time.
  useEffect(() => {
    if (!seated || hand.phase !== 'betting' || hand.actingIndex !== null) return
    const finish =
      hand.players.filter(isLive).length <= 1 || hand.street === 'river'
    const t = setTimeout(
      () => {
        const cur = handRef.current
        if (cur.phase !== 'betting' || cur.actingIndex !== null) return
        if (!finish) {
          commit(advanceStreet(cur))
          setSeatActions([])
          playSfx('card_flip')
          return
        }
        const { state: settled, results: res } = resolveShowdown(cur)
        commit(settled)
        setResults(res)
        const delta =
          settled.players[HUMAN_SEAT].stack -
          (startStacks[HUMAN_SEAT] ?? settled.players[HUMAN_SEAT].stack)
        const contested = cur.players.filter(isLive).length > 1
        if (contested) playSfx('card_flip')
        setTimeout(() => {
          if (delta > 0) playSfx('win_jingle')
          else if (delta < 0 && cur.players[HUMAN_SEAT].status !== 'folded')
            playSfx('lose_sting')
          playSfx('chip_slide')
        }, 450)
      },
      finish ? 1100 : 900,
    )
    return () => clearTimeout(t)
  }, [
    seated,
    hand.phase,
    hand.actingIndex,
    hand.street,
    hand.handNumber,
    hand.players,
    startStacks,
    commit,
  ])

  function sitDown() {
    if (wallet.balance < BUY_IN) return
    wallet.adjust(-BUY_IN)
    setSeated(true)
    deal(createInitialState(BUY_IN))
  }

  function nextHand() {
    playSfx('button_click')
    deal(prepareNextHand(handRef.current))
  }

  function cashOut() {
    const stack = handRef.current.players[HUMAN_SEAT].stack
    if (stack > 0) {
      wallet.adjust(stack)
      playSfx('chip_slide')
    } else playSfx('button_click')
    setSeated(false)
    setResults([])
    setSeatActions([])
    commit(createInitialState(0))
  }

  // Bust out, then buy straight back in at the same table.
  function rebuy() {
    if (wallet.balance < BUY_IN) return
    wallet.adjust(-BUY_IN)
    const cur = handRef.current
    deal(
      prepareNextHand({
        ...cur,
        players: cur.players.map((p) =>
          p.seatIndex === HUMAN_SEAT ? { ...p, stack: BUY_IN } : p,
        ),
      }),
    )
  }

  function onHumanAction(type: HumanActionType, raiseTo?: number) {
    const cur = handRef.current
    if (cur.phase !== 'betting' || cur.actingIndex !== HUMAN_SEAT) return
    const p = cur.players[HUMAN_SEAT]
    let amount = 0
    if (type === 'call') amount = p.currentBet + getCallAmount(cur, HUMAN_SEAT)
    else if (type === 'raise') amount = raiseTo ?? getMinRaise(cur, HUMAN_SEAT)
    else if (type === 'allIn') amount = p.stack + p.currentBet
    act({ seatIndex: HUMAN_SEAT, type, amount })
  }

  // --- Shared chrome ---------------------------------------------------------

  const themeOptions = THEME_KEYS.map((k) => [k, THEMES[k].label] as [ThemeKey, string])
  const backOptions = BACK_KEYS.map((k) => [k, BACKS[k].label] as [BackKey, string])
  const header = (
    <Header
      title="Texas Hold'em"
      theme={theme}
      setTheme={setTheme}
      back={back}
      setBack={setBack}
      themeOptions={themeOptions}
      backOptions={backOptions}
      balance={wallet.balance}
      {...audio}
    />
  )
  const shellClass = THEMES[theme].className

  // --- Buy-in screen -------------------------------------------------------

  if (!seated) {
    const canBuyIn = wallet.balance >= BUY_IN
    return (
      <GameShell themeClass={shellClass} header={header}>
        <AmbientGlow />
        <div className="p-4">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="relative mx-auto mt-6 w-full max-w-2xl rounded-(--hud-radius) border border-white/10 bg-black/35 p-6 shadow-2xl shadow-black/30 backdrop-blur"
          >
            <div className="flex items-center gap-3">
              <div
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-(--hud-radius) bg-black/20 text-4xl ring-1 ring-white/10"
                style={{ color: 'var(--hud-accent)' }}
              >
                ♠
              </div>
              <div className="flex flex-col">
                <h2 className="font-display text-2xl font-semibold tracking-tight [.theme-neo_&]:text-lg [.theme-neo_&]:uppercase">
                  Take a seat
                </h2>
                <p className="mt-1 text-sm leading-tight opacity-70">
                  No-limit Texas Hold'em against four bots — Viper, Lucky Lou,
                  The Nit and Bluffmaster. Buy in from your wallet and cash out
                  whatever's in front of you after any hand.
                </p>
              </div>
            </div>

            {/* How-to-play primer */}
            <div className="mt-5 rounded-(--hud-radius-sm) bg-white/5 p-4 ring-1 ring-white/10">
              <h3 className="hud-label text-sm font-semibold uppercase tracking-wide opacity-80">
                How to play
              </h3>
              <p className="mt-1 text-sm leading-snug opacity-70">
                You get two private cards; five shared cards come out over the{' '}
                <b>flop</b>, <b>turn</b> and <b>river</b>. Make the best
                five-card hand from any seven, or make everyone else{' '}
                <b>fold</b>. Each street you can <b>check</b>, <b>call</b>,{' '}
                <b>bet / raise</b> or go <b>all in</b>.
              </p>
            </div>

            {/* Table stakes */}
            <div className="mt-5 grid grid-cols-3 gap-3">
              {(
                [
                  ['Buy-in', formatUSD(BUY_IN)],
                  ['Blinds', `${formatUSD(SB_AMOUNT)} / ${formatUSD(BB_AMOUNT)}`],
                  ['Players', '5'],
                ] as const
              ).map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-(--hud-radius-sm) bg-white/5 p-3 text-center ring-2 ring-white/15"
                >
                  <div className="hud-label text-[11px] uppercase tracking-wide opacity-60">
                    {label}
                  </div>
                  <div className="mt-0.5 text-lg font-bold tabular-nums">{value}</div>
                </div>
              ))}
            </div>

            <button
              onClick={sitDown}
              disabled={!canBuyIn}
              className="hud-btn mt-6 flex w-full items-center justify-center gap-1.5 rounded-(--hud-radius-sm) px-5 py-3 text-sm font-bold shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100"
              style={{
                background: 'linear-gradient(to bottom, var(--hud-accent), var(--hud-accent-2))',
                color: 'var(--hud-accent-ink)',
              }}
            >
              {canBuyIn ? (
                <>
                  Sit down · buy in {formatUSD(BUY_IN)} <LuArrowRight className="h-4 w-4" />
                </>
              ) : (
                `You need ${formatUSD(BUY_IN)} to sit down`
              )}
            </button>

            <p className="mt-5 text-sm opacity-70">
              Your balance:{' '}
              <b
                style={{
                  color: `color-mix(in srgb, ${
                    wallet.balance < 0 ? 'var(--hud-negative)' : 'var(--hud-positive)'
                  } 65%, white)`,
                }}
              >
                {formatUSD(wallet.balance)}
              </b>
            </p>
            {!canBuyIn && (
              <button
                onClick={() => wallet.reset()}
                className="mt-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium transition hover:bg-white/20"
              >
                Reset wallet to {formatUSD(1000)}
              </button>
            )}
          </motion.div>
        </div>
      </GameShell>
    )
  }

  // --- At the table ----------------------------------------------------------

  const { phase, players, communityCards, actingIndex, street } = hand
  const me = players[HUMAN_SEAT]
  const done = phase === 'result'
  const isMyTurn = phase === 'betting' && actingIndex === HUMAN_SEAT
  const live = players.filter(isLive)
  const activeCount = players.filter((p) => p.status === 'active').length
  const pot = totalPot(hand.pots)

  // Hands are tabled at a contested showdown, or as soon as an all-in leaves
  // nobody able to bet (the board then just runs out).
  const contested = done
    ? players.filter((p) => p.status !== 'folded' && p.status !== 'sitting-out').length > 1
    : false
  const runout = phase === 'betting' && actingIndex === null && activeCount < 2 && live.length > 1
  const revealCards = contested || runout

  const deltas = done ? players.map((p, i) => p.stack - (startStacks[i] ?? p.stack)) : undefined
  const winners = [...new Set(results.flatMap((r) => r.winners))]
  const handNames = contested
    ? players.map((p) => (p.status === 'folded' ? undefined : handNameFor(p, communityCards)))
    : undefined

  // Who the human is facing, for the action sheet's status line.
  const raiser = hand.lastRaiserIndex
  const facing =
    isMyTurn &&
    hand.currentBet > 0 &&
    raiser !== null &&
    raiser !== HUMAN_SEAT &&
    seatActions[raiser]
      ? `${players[raiser].name}: ${seatActions[raiser]}`
      : undefined

  // What the table is waiting on, for the slim bar under the felt.
  const waitingText =
    actingIndex !== null
      ? `${players[actingIndex].name} is thinking…`
      : live.length <= 1
        ? 'Hand over…'
        : runout
          ? `All in — running out the ${NEXT_STREET[street]}…`
          : street === 'river'
            ? 'Showdown…'
            : `Dealing the ${NEXT_STREET[street]}…`
  const myState =
    me.status === 'folded' ? 'You folded' : me.status === 'allIn' ? "You're all in" : null

  const busted = done && me.stack === 0
  const controls = busted ? (
    <div className="mt-1 flex flex-col items-center gap-2">
      <span className="text-sm font-semibold" style={{ color: 'var(--hud-negative)' }}>
        You're out of chips
      </span>
      <div className="flex gap-2">
        <button
          onClick={cashOut}
          className="hud-btn flex items-center gap-1.5 rounded-(--hud-radius-sm) bg-white/10 px-4 py-2 text-sm font-bold ring-1 ring-white/20 transition hover:bg-white/20"
        >
          <LuLogOut className="h-4 w-4" /> Leave table
        </button>
        {wallet.balance >= BUY_IN && (
          <button
            onClick={rebuy}
            style={{
              background: 'linear-gradient(to bottom, var(--hud-accent), var(--hud-accent-2))',
              color: 'var(--hud-accent-ink)',
            }}
            className="hud-btn flex items-center gap-1.5 rounded-(--hud-radius-sm) px-4 py-2 text-sm font-bold shadow-lg transition hover:brightness-110"
          >
            Rebuy {formatUSD(BUY_IN)} <LuArrowRight className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  ) : (
    <div
      className="mt-1 flex gap-2"
      style={{ animation: 'popIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) 1.1s both' }}
    >
      <button
        onClick={cashOut}
        className="hud-btn flex items-center gap-1.5 rounded-(--hud-radius-sm) bg-white/10 px-4 py-2 text-sm font-bold ring-1 ring-white/20 transition hover:bg-white/20"
      >
        <LuLogOut className="h-4 w-4" /> Cash out {formatUSD(me.stack)}
      </button>
      <button
        onClick={nextHand}
        style={{
          background: 'linear-gradient(to bottom, var(--hud-accent), var(--hud-accent-2))',
          color: 'var(--hud-accent-ink)',
        }}
        className="hud-btn flex items-center gap-1.5 rounded-(--hud-radius-sm) px-4 py-2 text-sm font-bold shadow-lg transition hover:brightness-110"
      >
        Next hand <LuArrowRight className="h-4 w-4" />
      </button>
    </div>
  )

  return (
    <GameShell themeClass={shellClass} header={header}>
      <div className={`flex flex-1 flex-col gap-4 p-4 sm:p-6 ${done ? '' : 'pb-16 sm:pb-16'}`}>
        <HoldemTable
          hand={hand}
          back={back}
          humanSeat={HUMAN_SEAT}
          seatActions={seatActions}
          deltas={deltas}
          winners={winners}
          revealCards={revealCards}
          handNames={handNames}
          summary={done ? summarize(results, players, contested) : undefined}
          controls={controls}
          sheetOpen={isMyTurn}
        />
      </div>

      {isMyTurn ? (
        <div className="fixed inset-x-0 bottom-0 z-30 flex justify-center px-2 pb-2 sm:px-4 sm:pb-4">
          <ActionPanel
            key={`${hand.handNumber}-${street}-${hand.currentBet}`}
            holeCards={me.holeCards}
            board={communityCards}
            handName={handNameFor(me, communityCards)}
            stack={me.stack}
            pot={pot}
            toCall={getCallAmount(hand, HUMAN_SEAT)}
            tableBet={hand.currentBet}
            minRaise={getMinRaise(hand, HUMAN_SEAT)}
            maxRaise={me.stack + me.currentBet}
            facing={facing}
            onAction={onHumanAction}
            themeClass={shellClass}
          />
        </div>
      ) : !done ? (
        <div
          className="fixed inset-x-0 bottom-0 z-30 mx-auto flex w-full max-w-3xl items-center justify-between gap-3 rounded-t-(--hud-radius) border-t border-white/15 px-4 py-3 text-sm font-semibold shadow-2xl backdrop-blur"
          style={{ backgroundColor: 'color-mix(in srgb, var(--table-felt-2) 92%, black)' }}
        >
          <span className="truncate">
            {myState && <span className="opacity-60">{myState} · </span>}
            {waitingText}
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="hud-label text-xs font-normal opacity-60">Stack</span>
            <b className="tabular-nums">{formatUSD(me.stack)}</b>
            <RulesMenu themeClass={shellClass} />
          </span>
        </div>
      ) : null}
    </GameShell>
  )
}

// Soft ambient glows matching the home page; neutral tints so they sit well on
// any felt theme. Under the neo theme a faint blueprint grid + grain replace
// the casino mood lighting.
function AmbientGlow() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="absolute -top-40 left-1/2 h-[30rem] w-[50rem] -translate-x-1/2 rounded-full bg-white/[0.06] blur-3xl" />
      <div className="absolute -bottom-48 -right-32 h-[24rem] w-[34rem] rounded-full bg-amber-400/[0.06] blur-3xl [.theme-neo_&]:hidden" />
      <div
        className="neo-only absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            'linear-gradient(to right, #3a322a33 1px, transparent 1px), linear-gradient(to bottom, #3a322a33 1px, transparent 1px)',
          backgroundSize: '84px 84px',
        }}
      />
      <div className="neo-only neo-grain absolute inset-0" />
    </div>
  )
}
