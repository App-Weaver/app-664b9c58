export type Rules = {
  decks: 1 | 6 | 8;
  /** Percent of the shoe dealt before the cut card, 65-85. */
  penetration: number;
  h17: boolean;
  das: boolean;
  surrender: boolean;
  resplitAces: boolean;
  payout: "3:2" | "6:5";
};

export const DEFAULT_RULES: Rules = {
  decks: 6,
  penetration: 75,
  h17: false,
  das: true,
  surrender: true,
  resplitAces: false,
  payout: "3:2",
};

export const DAILY_RULES: Rules = { ...DEFAULT_RULES };
export const START_BANKROLL = 500;
export const MAX_BET = 500;

export function sanitizeRules(input: unknown): Rules {
  const r = (input && typeof input === "object" ? input : {}) as Partial<Rules>;
  const pen = Math.round(Number(r.penetration));
  return {
    decks: r.decks === 1 || r.decks === 8 ? r.decks : 6,
    penetration: Number.isFinite(pen) ? Math.min(85, Math.max(65, pen)) : 75,
    h17: r.h17 === true,
    das: r.das !== false,
    surrender: r.surrender !== false,
    resplitAces: r.resplitAces === true,
    payout: r.payout === "6:5" ? "6:5" : "3:2",
  };
}

export function ruleBadges(r: Rules): { label: string; help: string }[] {
  return [
    { label: r.decks === 1 ? "1 deck" : `${r.decks} decks`, help: "Shuffled once, then dealt in order to the cut card." },
    { label: `${r.penetration}% dealt`, help: "How deep the cut card sits. Deeper shoes make the count worth more." },
    {
      label: r.payout,
      help: r.payout === "3:2" ? "A natural pays 1.5 units per unit bet." : "A natural pays 1.2 units, which costs you about 1.4% overall.",
    },
    {
      label: r.h17 ? "H17" : "S17",
      help: r.h17 ? "Dealer hits soft 17. Costs you about 0.2%." : "Dealer stands on every 17.",
    },
    { label: r.das ? "DAS" : "No DAS", help: r.das ? "You can double after a split." : "No doubling after a split." },
    {
      label: r.surrender ? "LS" : "No LS",
      help: r.surrender ? "Late surrender: give up half your bet after the dealer checks for blackjack." : "Surrender is not offered.",
    },
    {
      label: r.resplitAces ? "RSA" : "No RSA",
      help: r.resplitAces ? "Aces can be split again, up to 4 hands." : "Aces can be split once.",
    },
  ];
}
