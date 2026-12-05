export type JustoRow = Record<string, unknown>;
export const JUSTO_COLLECTIONS: string[];
export function parseJsonl(text: string): JustoRow[];
export function importJusto(db: unknown, loadRows: (collection: string) => Promise<JustoRow[]> | JustoRow[], log?: (msg: string) => void): Promise<void>;
