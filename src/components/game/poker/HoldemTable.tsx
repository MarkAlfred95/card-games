import type { ReactNode } from "react";
import { motion } from "framer-motion";
import type { Card as CardModel } from "../../../game/types";
import type { HandState, SeatIndex } from "../../../game/pokerTypes";
import type { BackKey } from "../../../cardbacks";
import type { CSSVars } from "../../../styleVars";
import { formatUSD } from "../../../wallet";
import CardSmall from "../../CardSmall";
import Seat from "./Seat";

const STREET_LABEL: Record<HandState["street"], string> = {
	preflop: "Pre-flop",
	flop: "Flop",
	turn: "Turn",
	river: "River",
};

// Seat slots around the oval, clockwise from the human at the bottom.
const SLOTS: Record<number, string> = {
	1: "left-0 top-[60%] -translate-y-1/2 sm:left-[4%]",
	2: "top-[3%] left-[24%] -translate-x-1/2",
	3: "top-[3%] left-[76%] -translate-x-1/2",
	4: "right-0 top-[60%] -translate-y-1/2 sm:right-[4%]",
};

// The five board slots. Empty slots show a faint outline so the board's
// shape reads before the flop; dealt cards pop in as they arrive.
export function Board({ cards }: { cards: CardModel[] }) {
	return (
		<div className="flex items-center gap-1 sm:gap-1.5">
			{[0, 1, 2, 3, 4].map((i) => {
				const c = cards[i];
				if (!c)
					return (
						<div
							key={`slot-${i}`}
							className="aspect-[5/7] rounded-[var(--radius-card)] border border-dashed border-white/15 bg-black/15"
							style={{ width: "var(--card-w)" }}
						/>
					);
				return (
					<motion.div
						key={c.id}
						initial={{ opacity: 0, y: -14, rotateY: 90 }}
						animate={{ opacity: 1, y: 0, rotateY: 0 }}
						transition={{
							delay: (i < 3 ? i : 0) * 0.08,
							duration: 0.35,
							ease: "easeOut",
						}}
					>
						<CardSmall
							rank={c.rank}
							suit={c.suit}
							className="shadow-md"
						/>
					</motion.div>
				);
			})}
		</div>
	);
}

interface HoldemTableProps {
	hand: HandState;
	back: BackKey;
	humanSeat: SeatIndex;
	// What each seat last did this street, by seat index.
	seatActions: (string | undefined)[];
	// After the hand: each seat's money swing, the winners, and (at a real
	// showdown) every live seat's best hand name.
	deltas?: number[];
	winners?: SeatIndex[];
	// Turn the bots' live hands face up — at showdown, or as soon as an all-in
	// leaves nobody able to bet.
	revealCards?: boolean;
	handNames?: (string | undefined)[];
	// Result summary lines, e.g. "Viper wins $450 · Two Pair".
	summary?: string[];
	// Center controls (Next hand / Cash out) shown with the result.
	controls?: ReactNode;
	// Lift your seat clear of the bottom sheet while one is open.
	sheetOpen?: boolean;
}

// Same oval felt as the other games' tables, seated for five: you at the
// bottom, four bots around the rim, the board and pot in the middle.
export default function HoldemTable({
	hand,
	back,
	humanSeat,
	seatActions,
	deltas,
	winners = [],
	revealCards = false,
	handNames,
	summary,
	controls,
	sheetOpen = false,
}: HoldemTableProps) {
	const { players, communityCards, pots, street, phase, actingIndex } =
		hand;
	// Pot shows what's been gathered from earlier streets plus live bets.
	const pot = pots.reduce((s, p) => s + p.amount, 0);
	const done = phase === "result";
	const human = players[humanSeat];

	const seatFor = (s: SeatIndex) => (
		<Seat
			player={players[s]}
			isYou={s === humanSeat}
			back={back}
			acting={phase === "betting" && actingIndex === s}
			reveal={revealCards && players[s].status !== "folded"}
			winner={done && winners.includes(s)}
			delta={done ? deltas?.[s] : undefined}
			handName={handNames?.[s]}
			actionLabel={seatActions[s]}
			betAbove={s === humanSeat}
		/>
	);

	return (
		<div className="relative my-1 mx-auto w-full max-w-5xl flex-1 min-h-[60vh]">
			{/* Felt oval with a dark wooden rim. */}
			<div
				className="game-table absolute -inset-x-14 inset-y-0 sm:inset-x-0 rounded-[50%] border-[6px] border-black/40 shadow-[inset_0_0_70px_rgba(0,0,0,0.5)] ring-1 ring-white/10"
				style={{
					background:
						"radial-gradient(ellipse at 50% 38%, var(--table-felt), var(--table-felt-2))",
				}}
			/>

			{/* Center: street, board, pot — and the result once it's in. */}
			<div className="absolute left-1/2 top-[44%] z-20 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2 text-center">
				<div className="hud-label whitespace-nowrap text-xs opacity-70">
					Hand #{hand.handNumber}
					{phase !== "idle" && !done && ` · ${STREET_LABEL[street]}`}
				</div>
				<div
					style={
						{
							"--card-w": "clamp(2rem, 7vw, 3.4rem)",
						} as CSSVars
					}
				>
					<Board cards={communityCards} />
				</div>
				{pot > 0 && !done && (
					<div className="flex items-baseline gap-1.5">
						<span className="hud-label text-[10px] uppercase opacity-60">
							Pot
						</span>
						<motion.span
							key={pot}
							initial={{ scale: 1.2, opacity: 0.4 }}
							animate={{ scale: 1, opacity: 1 }}
							className="text-xl font-bold tabular-nums [.theme-neo_&]:font-display [.theme-neo_&]:text-lg"
						>
							{formatUSD(pot)}
						</motion.span>
					</div>
				)}
				{done && summary && (
					<div className="flex flex-col items-center gap-0.5">
						{summary.map((line, i) => (
							<div
								key={i}
								style={{
									animation: `popIn 0.3s cubic-bezier(0.34, 1.56, 0.64, 1) ${0.6 + i * 0.15}s both`,
								}}
								className={`text-sm font-semibold ${i > 0 ? "opacity-75" : ""}`}
							>
								{line}
							</div>
						))}
					</div>
				)}
				{done && controls}
			</div>

			{/* Bots around the rim */}
			{players
				.filter((p) => p.seatIndex !== humanSeat)
				.map((p) => (
					<div
						key={p.seatIndex}
						className={`absolute z-10 ${SLOTS[p.seatIndex]}`}
					>
						{seatFor(p.seatIndex)}
					</div>
				))}

			{/* Your seat at the bottom, lifted clear of an open bottom sheet. */}
			<div
				className={`absolute left-1/2 z-10 -translate-x-1/2 transition-[bottom] duration-300 ${
					sheetOpen ? "bottom-[9%]" : "bottom-[2%]"
				}`}
			>
				{seatFor(human.seatIndex)}
			</div>
		</div>
	);
}
