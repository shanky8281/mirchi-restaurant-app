import mysql from "mysql2/promise";

let pool: mysql.Pool | null = null;

/** Returns a MySQL connection pool, or null when the app is not connected to a database yet. */
export function getDb(): mysql.Pool | null {
  if (!process.env.DATABASE_URL) return null;
  pool ??= mysql.createPool({ uri: process.env.DATABASE_URL, connectionLimit: 5, charset: "utf8mb4" });
  return pool;
}

export const clp = (n: number) =>
  new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(n);
