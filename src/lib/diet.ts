/** Diet tags a dish can carry, shown as small icons on the web menu. Stored in products.diet as a comma list. */
export const DIETS = [
  { key: "vegano", label: "Vegano" },
  { key: "vegetariano", label: "Vegetariano" },
  { key: "sin_gluten", label: "Sin gluten" },
] as const;
export type Diet = (typeof DIETS)[number]["key"];

const KEYS = new Set<string>(DIETS.map((d) => d.key));
export const parseDiet = (s: string | null | undefined): Diet[] =>
  (s ?? "").split(",").map((x) => x.trim()).filter((x): x is Diet => KEYS.has(x));
export const dietText = (d: string[]) => DIETS.filter((x) => d.includes(x.key)).map((x) => x.key).join(",") || null;
