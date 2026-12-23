// Shows an item's choices grouped and tidy: "Gohan 1: Palta, Salmón" instead of one line per choice.

/** "Selectione Gohan 1 Incr" → "Gohan 1", "Seleccione su opción Camarones Gohan 2" → "Camarones Gohan 2". */
export function cleanGroupName(name: string) {
  const n = name
    .replace(/^\s*(selecc?ione|selectione|elige|escoge)\s+(su\s+opci[oó]n\s+)?/i, "")
    .replace(/\s+incr\.?\s*$/i, "")
    .trim();
  return n || name;
}

/** "Palta 2nd Gohan" → "Palta" (Justo repeated the group in each choice name). */
export function cleanOptionName(name: string) {
  return name.replace(/\s+\d+\s*(st|nd|rd|th)\s+gohan\s*$/i, "").trim() || name;
}

export type ModLine = { name: string; quantity: number; group?: string | null; sort?: number | null };
export type ModGroup = { label: string | null; items: string[] };

export function groupModifiers(mods: ModLine[]): ModGroup[] {
  const groups = new Map<string, { label: string | null; sort: number; first: number; items: string[] }>();
  mods.forEach((m, i) => {
    const label = m.group ? cleanGroupName(m.group) : null;
    const key = label ?? "";
    if (!groups.has(key)) groups.set(key, { label, sort: m.sort ?? 999, first: i, items: [] });
    groups.get(key)!.items.push(`${m.quantity > 1 ? `${m.quantity}× ` : ""}${cleanOptionName(m.name)}`);
  });
  return [...groups.values()].sort((a, b) => a.sort - b.sort || a.first - b.first).map(({ label, items }) => ({ label, items }));
}

/** One line for small spaces: "Gohan 1: Palta, Salmón · Bebida: Coca Cola". */
export const modifiersText = (mods: ModLine[]) =>
  groupModifiers(mods).map((g) => (g.label ? `${g.label}: ` : "") + g.items.join(", ")).join(" · ");

/** Packs modifiers into one SQL string (GROUP_CONCAT) and back. */
export const MOD_CONCAT_SQL = `GROUP_CONCAT(CONCAT(COALESCE(m.group_name, mg.name, ''), '§', COALESCE(m.group_sort, 999), '§', m.quantity, '§', m.name) ORDER BY COALESCE(m.group_sort, 999), m.name SEPARATOR '||')`;
/** The same with the menu's English names where it has them. */
export const MOD_CONCAT_EN_SQL = MOD_CONCAT_SQL.replace("m.group_name, mg.name", "NULLIF(mg.name_en, ''), m.group_name, mg.name").replace("'§', m.name)", "'§', COALESCE(NULLIF(mo.name_en, ''), m.name))");
export const MOD_JOIN_SQL = `LEFT JOIN modifier_options mo ON mo.id = m.option_id LEFT JOIN modifier_groups mg ON mg.id = mo.group_id`;
export function parseMods(s: string | null): ModLine[] {
  return (s ?? "").split("||").filter(Boolean).map((x) => {
    const [group, sort, quantity, ...name] = x.split("§");
    return { group: group || null, sort: Number(sort), quantity: Number(quantity) || 1, name: name.join("§") };
  });
}
