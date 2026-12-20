import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { TbHelp } from "react-icons/tb";
import { BB_AMOUNT, SB_AMOUNT } from "../../../game/pokerEngine";
import { formatUSD } from "../../../wallet";

// Distance (px) below the trigger, and the min gap kept to the viewport edges.
const GAP = 8;
const MARGIN = 8;

const RANKINGS = [
	"Royal Flush",
	"Straight Flush",
	"Four of a Kind",
	"Full House",
	"Flush",
	"Straight",
	"Three of a Kind",
	"Two Pair",
	"Pair",
	"High Card",
];

// Quick-reference popover for Texas Hold'em. Same portal + clamped fixed
// positioning as the Blackjack / Lucky 9 RulesMenu, so it floats above the
// table and the action sheet instead of being trapped in their stacking context.
export default function RulesMenu({ themeClass }: { themeClass?: string }) {
	const [open, setOpen] = useState(false);
	const [pos, setPos] = useState({ top: 0, left: 0 });
	const buttonRef = useRef<HTMLButtonElement>(null);
	const menuRef = useRef<HTMLDivElement>(null);

	// Anchor the panel to the button's bottom-right, clamped inside the viewport.
	useLayoutEffect(() => {
		if (!open) return;
		function place() {
			const btn = buttonRef.current;
			const panel = menuRef.current;
			if (!btn || !panel) return;
			const rect = btn.getBoundingClientRect();
			const w = panel.offsetWidth;
			const h = panel.offsetHeight;
			const left = Math.min(
				Math.max(MARGIN, rect.right - w),
				window.innerWidth - w - MARGIN,
			);
			const top =
				rect.bottom + GAP + h > window.innerHeight - MARGIN
					? Math.max(MARGIN, window.innerHeight - MARGIN - h)
					: rect.bottom + GAP;
			setPos({ top, left });
		}
		place();
		window.addEventListener("resize", place);
		window.addEventListener("scroll", place, true);
		return () => {
			window.removeEventListener("resize", place);
			window.removeEventListener("scroll", place, true);
		};
	}, [open]);

	useEffect(() => {
		if (!open) return;
		function onPointerDown(e: PointerEvent) {
			const target = e.target as Node;
			if (
				buttonRef.current?.contains(target) ||
				menuRef.current?.contains(target)
			)
				return;
			setOpen(false);
		}
		function onKeyDown(e: KeyboardEvent) {
			if (e.key === "Escape") setOpen(false);
		}
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("pointerdown", onPointerDown);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open]);

	const rules: [string, string][] = [
		[
			"Goal",
			"Win the pot: make the best five-card hand from your two hole cards plus the five shared cards, or be the last player left.",
		],
		[
			"Blinds",
			`The two seats left of the dealer button post ${formatUSD(SB_AMOUNT)} / ${formatUSD(BB_AMOUNT)}. The button moves one seat each hand.`,
		],
		[
			"Streets",
			"Pre-flop, then the flop (3 cards), turn (1) and river (1) — with a betting round after each.",
		],
		[
			"Actions",
			"Fold, check when nothing is owed, call to match, bet or raise (at least one big blind more), or go all in.",
		],
		[
			"Side pots",
			"An all-in player can only win what they matched from each opponent; the rest is contested separately.",
		],
	];

	return (
		<>
			<button
				ref={buttonRef}
				onClick={() => setOpen((v) => !v)}
				aria-haspopup="true"
				aria-expanded={open}
				title="How to play"
				className={`flex items-center rounded-lg p-2 text-xs font-medium ring-1 ring-white/10 transition ${
					open ? "bg-black/40" : "bg-black/25 hover:bg-black/35"
				}`}
			>
				<TbHelp className="h-4 w-4" />
			</button>
			{createPortal(
				<AnimatePresence>
					{open && (
						<motion.div
							ref={menuRef}
							initial={{ opacity: 0, y: -8 }}
							animate={{ opacity: 1, y: 0 }}
							exit={{ opacity: 0, y: -8 }}
							transition={{ duration: 0.15, ease: "easeOut" }}
							className={`fixed z-999 max-h-[80dvh] overflow-y-auto rounded-xl border p-4 shadow-xl backdrop-blur ${themeClass ?? ""}`}
							style={{
								top: pos.top,
								left: pos.left,
								width: "min(22rem, calc(100vw - 16px))",
								backgroundColor:
									"color-mix(in srgb, var(--table-felt-2) 92%, black)",
								borderColor:
									"color-mix(in srgb, var(--ui-text) 18%, transparent)",
								color: "var(--ui-text)",
							}}
						>
							<h3 className="font-display text-lg font-semibold tracking-tight">
								How Hold'em works
							</h3>
							<dl className="mt-3 space-y-2.5">
								{rules.map(([term, text]) => (
									<div key={term}>
										<dt
											className="hud-label text-xs font-bold uppercase tracking-wide"
											style={{
												color: "color-mix(in srgb, var(--hud-accent) 75%, white)",
											}}
										>
											{term}
										</dt>
										<dd className="text-sm opacity-80">
											{text}
										</dd>
									</div>
								))}
							</dl>
							<h4
								className="hud-label mt-4 text-xs font-bold uppercase tracking-wide"
								style={{
									color: "color-mix(in srgb, var(--hud-accent) 75%, white)",
								}}
							>
								Hand rankings
							</h4>
							<ol className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
								{RANKINGS.map((name, i) => (
									<li key={name} className="flex gap-1.5">
										<span className="w-4 text-right tabular-nums opacity-50">
											{i + 1}
										</span>
										<span className="opacity-85">
											{name}
										</span>
									</li>
								))}
							</ol>
						</motion.div>
					)}
				</AnimatePresence>,
				document.body,
			)}
		</>
	);
}
