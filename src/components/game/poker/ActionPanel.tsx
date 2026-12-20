import { useState } from "react";
import { motion } from "framer-motion";
import { LuX, LuCheck, LuArrowUp, LuFlame } from "react-icons/lu";
import Card from "../../Card";
import { formatUSD } from "../../../wallet";
import type { Card as CardModel } from "../../../game/types";
import type { CSSVars } from "../../../styleVars";
import { Board } from "./HoldemTable";
import RulesMenu from "./RulesMenu";

export type HumanActionType = "fold" | "check" | "call" | "raise" | "allIn";

interface ActionPanelProps {
	holeCards: CardModel[];
	board: CardModel[];
	// Name of your best hand so far, e.g. "Two Pair".
	handName?: string;
	stack: number;
	pot: number;
	// Chips owed to stay in (0 = you can check).
	toCall: number;
	// The table's current bet this street (0 = nobody has bet yet).
	tableBet: number;
	// Raise-to bounds: the smallest legal raise and everything you have.
	minRaise: number;
	maxRaise: number;
	// What the last aggressor did, for the status line ("Viper raised to $200").
	facing?: string;
	onAction: (type: HumanActionType, amount?: number) => void;
	themeClass?: string;
}

const round5 = (n: number) => Math.round(n / 5) * 5;

// Bottom-sheet action panel for your turn — same sheet styling as the
// Blackjack action panel and the Pusoy Trese arrange sheet. Shows your hole
// cards big with the board alongside, a raise sizer, and fold / check-call /
// bet-raise buttons.
export default function ActionPanel({
	holeCards,
	board,
	handName,
	stack,
	pot,
	toCall,
	tableBet,
	minRaise,
	maxRaise,
	facing,
	onAction,
	themeClass,
}: ActionPanelProps) {
	const canCheck = toCall === 0;
	// Calling everything you have is an all-in call.
	const callIsAllIn = !canCheck && toCall >= stack;
	// You can raise when you have chips beyond the call and the raise would
	// actually put more in than the current bet.
	const canRaise = stack > toCall && maxRaise > tableBet;
	const [amount, setAmount] = useState(() => Math.min(minRaise, maxRaise));

	const clamp = (n: number) =>
		Math.min(maxRaise, Math.max(Math.min(minRaise, maxRaise), n));
	const presets: [string, number][] = [
		["Min", minRaise],
		["½ Pot", tableBet + round5((pot + toCall) / 2)],
		["Pot", tableBet + round5(pot + toCall)],
		["All in", maxRaise],
	];

	const allInRaise = amount >= maxRaise;
	// Verb on top, amount underneath, so the button fits a phone-width third.
	const raiseVerb = allInRaise ? "All in" : tableBet === 0 ? "Bet" : "Raise";
	const raiseAmount = allInRaise
		? formatUSD(maxRaise)
		: tableBet === 0
			? formatUSD(amount)
			: `to ${formatUSD(amount)}`;

	const status = canCheck
		? {
				text: `${facing ? `${facing} — n` : "N"}othing to call — check or ${
					tableBet > 0 ? "raise" : "bet"
				}.`,
				tone: "bg-white/15",
				style: undefined,
			}
		: {
				text: `${facing ? `${facing} — ` : ""}${formatUSD(toCall)} to call${
					callIsAllIn ? " (all in)" : ""
				}.`,
				tone: "",
				style: {
					background:
						"color-mix(in srgb, var(--hud-accent) 22%, transparent)",
					boxShadow:
						"inset 0 0 0 1px color-mix(in srgb, var(--hud-accent) 45%, transparent)",
				},
			};

	return (
		<div
			className="flex max-h-[70dvh] w-full max-w-xl flex-col overflow-hidden rounded-(--hud-radius) border border-white/15 shadow-2xl backdrop-blur"
			style={{
				backgroundColor:
					"color-mix(in srgb, var(--table-felt-2) 92%, black)",
			}}
		>
			<div className="flex flex-col gap-2 border-b border-white/10 p-4">
				<div className="flex items-center justify-between gap-2">
					<span className="font-display text-lg font-semibold tracking-tight opacity-90 [.theme-neo_&]:text-sm [.theme-neo_&]:uppercase">
						Your turn
						<span className="hud-label ml-2 text-xs font-normal opacity-60">
							stack {formatUSD(stack)} · pot {formatUSD(pot)}
						</span>
					</span>
					<div className="flex items-center gap-1.5">
						{handName && (
							<span
								className="whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs font-extrabold text-slate-800 shadow-md ring-1 ring-black/10"
								title="Your best hand so far"
							>
								{handName}
							</span>
						)}
						<RulesMenu themeClass={themeClass} />
					</div>
				</div>
				<div
					className={`rounded-(--hud-radius-sm) px-4 py-2.5 text-sm font-medium backdrop-blur ${status.tone}`}
					style={status.style}
				>
					{status.text}
				</div>
			</div>

			<div className="flex flex-col gap-3 overflow-y-auto p-4">
				{/* Hole cards, big, with the board beside them */}
				<div className="flex items-center justify-center gap-3 sm:gap-5">
					<div
						className="flex gap-1.5"
						style={
							{ "--card-w": "clamp(2.9rem, 13vw, 4.2rem)" } as CSSVars
						}
					>
						{holeCards.map((c, j) => (
							<motion.div
								key={c.id}
								initial={{ opacity: 0, y: -16, scale: 0.7 }}
								animate={{ opacity: 1, y: 0, scale: 1 }}
								transition={{
									delay: j * 0.08,
									type: "spring",
									stiffness: 260,
									damping: 20,
								}}
							>
								<Card
									rank={c.rank}
									suit={c.suit}
									className="shadow-lg"
								/>
							</motion.div>
						))}
					</div>
					<div className="h-12 w-px bg-white/15" />
					<div
						style={
							{ "--card-w": "clamp(1.7rem, 7vw, 2.5rem)" } as CSSVars
						}
					>
						<Board cards={board} />
					</div>
				</div>

				{/* Raise sizer */}
				{canRaise && (
					<div className="flex flex-col gap-2 rounded-(--hud-radius-sm) bg-black/20 p-3 ring-1 ring-white/10">
						<div className="flex items-center gap-3">
							<span className="hud-label w-24 shrink-0 text-sm font-bold tabular-nums">
								{formatUSD(amount)}
							</span>
							<input
								type="range"
								min={Math.min(minRaise, maxRaise)}
								max={maxRaise}
								step={1}
								value={amount}
								onChange={(e) => {
									const v = Number(e.target.value);
									setAmount(v >= maxRaise ? maxRaise : clamp(round5(v)));
								}}
								className="h-1.5 flex-1 cursor-pointer"
								style={{ accentColor: "var(--hud-accent)" }}
								aria-label="Raise amount"
							/>
						</div>
						<div className="grid grid-cols-4 gap-1.5">
							{presets.map(([label, v]) => {
								const target = clamp(v);
								return (
									<button
										key={label}
										onClick={() => setAmount(target)}
										className={`rounded-(--hud-radius-sm) px-2 py-1 text-xs font-semibold ring-1 transition ${
											amount === target
												? "bg-white/20 ring-white/40"
												: "bg-white/5 ring-white/15 hover:bg-white/10"
										}`}
									>
										{label}
									</button>
								);
							})}
						</div>
					</div>
				)}
			</div>

			<div className="grid grid-cols-3 gap-2 border-t border-white/10 px-4 pt-3 pb-4 sm:gap-3">
				<button
					onClick={() => onAction("fold")}
					className="hud-btn flex items-center justify-center gap-1.5 rounded-(--hud-radius-sm) bg-black/30 px-3 py-2.5 text-sm font-bold ring-1 ring-white/15 transition hover:bg-black/45"
				>
					<LuX className="h-4 w-4" />
					Fold
				</button>
				<button
					onClick={() =>
						onAction(canCheck ? "check" : callIsAllIn ? "allIn" : "call")
					}
					className="hud-btn flex items-center justify-center gap-1.5 rounded-(--hud-radius-sm) bg-white/10 px-3 py-2.5 text-sm font-bold ring-1 ring-white/20 transition hover:bg-white/20"
				>
					<LuCheck className="h-4 w-4" />
					{canCheck
						? "Check"
						: callIsAllIn
							? `All in ${formatUSD(stack)}`
							: `Call ${formatUSD(toCall)}`}
				</button>
				<button
					onClick={() =>
						allInRaise ? onAction("allIn") : onAction("raise", amount)
					}
					disabled={!canRaise}
					className="hud-btn flex items-center justify-center gap-1.5 rounded-(--hud-radius-sm) px-3 py-2.5 text-sm font-bold shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100"
					style={{
						background:
							"linear-gradient(to bottom, var(--hud-accent), var(--hud-accent-2))",
						color: "var(--hud-accent-ink)",
					}}
				>
					{allInRaise ? (
						<LuFlame className="h-4 w-4 shrink-0" />
					) : (
						<LuArrowUp className="h-4 w-4 shrink-0" />
					)}
					<span className="flex min-w-0 flex-col items-start leading-tight">
						<span>{raiseVerb}</span>
						{canRaise && (
							<span className="truncate text-[10px] font-semibold tracking-normal opacity-80 normal-case">
								{raiseAmount}
							</span>
						)}
					</span>
				</button>
			</div>
		</div>
	);
}
