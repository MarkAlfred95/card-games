import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import type { Card as CardModel } from "../../../game/types";
import type { PokerPlayer } from "../../../game/pokerTypes";
import type { BackKey } from "../../../cardbacks";
import type { CSSVars } from "../../../styleVars";
import { formatUSD, formatDelta } from "../../../wallet";
import CardSmall from "../../CardSmall";

// A single card that flips over to reveal itself (same approach as the Lucky 9
// and Blackjack seats): it turns edge-on, swaps back→face at the midpoint,
// then opens back out. Used for the bots' hole cards at showdown.
function FlipCard({
	card,
	back,
	delay,
}: {
	card: CardModel;
	back: BackKey;
	delay: number;
}) {
	const [up, setUp] = useState(false);
	useEffect(() => {
		const t = setTimeout(() => setUp(true), delay * 1000 + 200);
		return () => clearTimeout(t);
	}, [delay]);

	return (
		<motion.div
			style={{ width: "var(--card-w)" }}
			initial={{ scaleX: 1 }}
			animate={{ scaleX: [1, 0, 0, 1] }}
			transition={{
				delay,
				duration: 0.5,
				times: [0, 0.45, 0.55, 1],
				ease: "easeInOut",
			}}
		>
			{up ? (
				<CardSmall rank={card.rank} suit={card.suit} />
			) : (
				<CardSmall faceDown back={back} />
			)}
		</motion.div>
	);
}

// The chips a seat has put in on the current street.
export function BetChip({ amount }: { amount: number }) {
	return (
		<motion.span
			key={amount}
			initial={{ scale: 0.6, opacity: 0 }}
			animate={{ scale: 1, opacity: 1 }}
			className="flex items-center gap-1 rounded-full bg-black/55 py-0.5 pr-2 pl-1 text-[11px] font-bold tabular-nums shadow-md ring-1 ring-white/15"
		>
			<span
				className="h-3 w-3 rounded-full"
				style={{
					background: "var(--hud-accent)",
					boxShadow:
						"inset 0 0 0 2px color-mix(in srgb, white 55%, transparent)",
				}}
			/>
			{formatUSD(amount)}
		</motion.span>
	);
}

function PosBadge({ label, accent }: { label: string; accent?: boolean }) {
	return (
		<span
			className="grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-black leading-none"
			style={
				accent
					? {
							background: "var(--hud-accent)",
							color: "var(--hud-accent-ink)",
						}
					: {
							background:
								"color-mix(in srgb, var(--ui-text) 22%, transparent)",
						}
			}
			title={
				label === "D"
					? "Dealer button"
					: label === "SB"
						? "Small blind"
						: "Big blind"
			}
		>
			{label}
		</span>
	);
}

// One player around the Hold'em table: a two-card fan over a nameplate, in
// the same plaque style as the other games' seats. Bots' cards stay face down
// until a showdown flips them; the acting seat gets an accent ring; on the
// result the plaque shows the hand's money swing.
export default function Seat({
	player,
	isYou,
	back,
	acting = false,
	reveal = false,
	winner = false,
	delta,
	handName,
	actionLabel,
	betAbove = false,
}: {
	player: PokerPlayer;
	isYou: boolean;
	back: BackKey;
	acting?: boolean;
	// Showdown: flip this bot's hole cards face up.
	reveal?: boolean;
	winner?: boolean;
	// Money won or lost this hand, shown once the hand is over.
	delta?: number;
	// Best hand name at showdown, e.g. "Two Pair".
	handName?: string;
	// What the seat last did this street, e.g. "Call" / "Raise to $200".
	actionLabel?: string;
	// Put the bet chip above the cards (for the bottom seat, toward the pot).
	betAbove?: boolean;
}) {
	const folded = player.status === "folded";
	const allIn = player.status === "allIn";
	const out = player.status === "sitting-out";
	const cards = player.holeCards;
	const faceUp = isYou;
	const bet = player.currentBet;
	const result = delta !== undefined;

	const chip = bet > 0 && !result && (
		<div className="flex h-5 justify-center">
			<BetChip amount={bet} />
		</div>
	);

	const status = out
		? "sitting out"
		: allIn && !result
			? "all in"
			: folded
				? "folded"
				: actionLabel;

	return (
		<div
			className="flex flex-col items-center gap-1.5 transition-opacity duration-300"
			style={{ opacity: folded || out ? 0.45 : 1 }}
		>
			{betAbove && chip}
			<div
				className="relative flex h-[calc(var(--card-w)*1.4+4px)] justify-center"
				style={
					{
						"--card-w": isYou
							? "clamp(2.4rem, 7vw, 3.2rem)"
							: "clamp(1.9rem, 5.5vw, 2.6rem)",
					} as CSSVars
				}
			>
				{cards.map((c, j) => {
					const rotate = j === 0 ? -6 : 6;
					const marginLeft =
						j === 0 ? 0 : "calc(var(--card-w) * -0.3)";
					if (reveal && !faceUp) {
						return (
							<div
								key={c.id}
								style={{
									marginLeft,
									rotate: `${rotate}deg`,
									perspective: "800px",
								}}
							>
								<FlipCard card={c} back={back} delay={j * 0.12} />
							</div>
						);
					}
					return (
						<motion.div
							key={c.id}
							initial={{ opacity: 0, y: -26, scale: 0.5, rotate: 0 }}
							animate={{ opacity: 1, y: 0, scale: 1, rotate }}
							transition={{
								delay: player.seatIndex * 0.05 + j * 0.25,
								type: "spring",
								stiffness: 260,
								damping: 20,
							}}
							style={{ marginLeft }}
						>
							{faceUp ? (
								<CardSmall
									rank={c.rank}
									suit={c.suit}
									style={{ width: "var(--card-w)" }}
								/>
							) : (
								<CardSmall faceDown back={back} />
							)}
						</motion.div>
					);
				})}
			</div>
			<div
				className={`relative min-w-24 rounded-(--hud-radius-sm) px-3 py-1.5 text-center backdrop-blur transition-shadow ${
					isYou ? "" : "bg-black/40 shadow-lg ring-1 ring-white/15"
				}`}
				style={{
					...(isYou
						? {
								backgroundColor:
									"color-mix(in srgb, var(--seat-you) 25%, transparent)",
								boxShadow:
									"0 10px 15px -3px rgb(0 0 0 / 0.3), 0 0 0 1px color-mix(in srgb, var(--seat-you) 55%, transparent)",
							}
						: {}),
					...(acting || winner
						? {
								boxShadow:
									"0 0 0 2px var(--hud-accent), 0 0 18px color-mix(in srgb, var(--hud-accent) 45%, transparent)",
							}
						: {}),
				}}
			>
				<div className="flex items-center justify-center gap-1 text-sm font-semibold leading-tight">
					<span className="max-w-20 truncate">
						{isYou ? "You" : player.name}
					</span>
					{player.isDealer && <PosBadge label="D" accent />}
					{player.isSB && <PosBadge label="SB" />}
					{player.isBB && <PosBadge label="BB" />}
					{winner && (
						<span
							className="rounded px-1 text-[9px] font-bold uppercase tracking-wide"
							style={{
								background:
									"color-mix(in srgb, var(--hud-accent) 90%, transparent)",
								color: "var(--hud-accent-ink)",
							}}
						>
							Win
						</span>
					)}
				</div>
				<div className="tabular-nums text-xs opacity-90">
					{formatUSD(player.stack)}
				</div>
				{result ? (
					<div
						className={`text-[11px] font-bold tabular-nums ${delta === 0 ? "opacity-60" : ""}`}
						style={
							delta !== 0
								? {
										color: `color-mix(in srgb, ${
											delta > 0
												? "var(--hud-positive)"
												: "var(--hud-negative)"
										} 65%, white)`,
									}
								: undefined
						}
					>
						{handName && !folded ? `${handName} · ` : ""}
						{formatDelta(delta)}
					</div>
				) : acting ? (
					<div className="flex h-[15px] items-center justify-center gap-0.5">
						{[0, 1, 2].map((i) => (
							<motion.span
								key={i}
								className="block h-1 w-1 rounded-full"
								style={{ background: "var(--hud-accent)" }}
								animate={{ opacity: [0.3, 1, 0.3], y: [0, -2, 0] }}
								transition={{
									duration: 0.7,
									delay: i * 0.15,
									repeat: Infinity,
								}}
							/>
						))}
					</div>
				) : (
					<div className="hud-label h-[15px] text-[10px] leading-[15px] opacity-60">
						{status ?? "\u00a0"}
					</div>
				)}
			</div>
			{!betAbove && chip}
		</div>
	);
}
