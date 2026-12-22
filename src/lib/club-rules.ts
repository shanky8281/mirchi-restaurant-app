// The customers' club, one for both restaurants. Names and rules shared by the server and the browser.

/** Everything with the club's name in it reads it from here. */
export const CLUB = { name: "Club Pica", point: "pica", points: "picas" };

/** The restaurant whose database keeps the members and their points. The other app asks this one (src/lib/club.ts). */
export const CLUB_HOME = "casaji";

export const LEVELS = [
  { key: "suave", label: "Suave" },
  { key: "medio", label: "Medio" },
  { key: "picante", label: "Picante" },
] as const;
export type Level = (typeof LEVELS)[number]["key"];

/** A prize: costs points and takes `value` pesos off the bill. */
export type Reward = { id: string; name: string; points: number; value: number };

export type ClubConfig = {
  /** The club is offered on the websites. */
  on: boolean;
  /** Points for every $1.000 spent. */
  rate: number;
  /** Points collected in total (spent ones count too) to reach each level. */
  medio: number; picante: number;
  /** Double points in the birthday month: from which level (null = never). */
  birthday: Level | null;
  /** Welcome present for new members: one item free, up to `value` pesos. */
  gift: { on: boolean; name: string; value: number };
  rewards: Reward[];
};

export const DEFAULT_CLUB: ClubConfig = {
  on: true, rate: 5, medio: 1001, picante: 3501, birthday: "picante",
  gift: { on: false, name: "Postre de bienvenida", value: 4000 }, rewards: [],
};

export const levelOf = (earned: number, c: Pick<ClubConfig, "medio" | "picante">): Level => (earned >= c.picante ? "picante" : earned >= c.medio ? "medio" : "suave");
export const levelLabel = (l: Level) => LEVELS.find((x) => x.key === l)!.label;
const rank = (l: Level) => LEVELS.findIndex((x) => x.key === l);

export const doublesNow = (level: Level, birth: string | null, month: number, c: Pick<ClubConfig, "birthday">) =>
  !!c.birthday && !!birth && Number(birth.slice(0, 2)) === month && rank(level) >= rank(c.birthday);

export const num = (n: number) => Math.round(n).toLocaleString("es-CL");
export const pts = (n: number) => `${num(n)} ${Math.abs(Math.round(n)) === 1 ? CLUB.point : CLUB.points}`;

export type ClubMove = { id: string; kind: "earn" | "redeem" | "refund" | "adjust"; brand: string; points: number; amount: number; note: string | null; at: string };
export type ClubMember = {
  id: string; code: string; name: string; phone: string; email: string | null; /** MM-DD */ birth: string | null;
  points: number; earned: number; level: Level; gift: boolean; since: string;
};
/** Where a member buys: only one restaurant, or both. Members who have not bought yet count where they joined. */
export type Division = "casaji" | "mirchi" | "both";
export type ClubRow = ClubMember & { division: Division; spent: Record<string, number>; marketing: boolean; lastAt: string | null };
