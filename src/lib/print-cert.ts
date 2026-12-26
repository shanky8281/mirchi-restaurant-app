import "server-only";
import { createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import forge from "node-forge";
import { BRAND } from "./brand";
import { q } from "./pos";
import { callSister, sisterReady } from "./sister";

/*
 * QZ Tray (the program on the computer with the receipt printer, the same one Justo uses) prints without asking only when
 * each request is signed with a certificate that computer trusts. It has room for one own certificate, and both restaurants
 * may print on the same computer, so they share it: Casa Ají's app makes it and Mirchi's app asks for a copy.
 * The private key stays in the database: it never goes to the browser or into the repository.
 */
type PrintCert = { cert: string; key: string };

const SETTING = "print_cert";
const MAKER = "casaji";
let cached: PrintCert | null = null;

async function stored(): Promise<PrintCert | null> {
  const [r] = await q<{ v: string }>("SELECT v FROM settings WHERE k=?", [SETTING]);
  return r ? JSON.parse(r.v) as PrintCert : null;
}

function makeCert(): PrintCert {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs1", format: "pem" } });
  const key = forge.pki.privateKeyFromPem(privateKey) as forge.pki.rsa.PrivateKey;
  const c = forge.pki.createCertificate();
  c.publicKey = forge.pki.setRsaPublicKey(key.n, key.e);
  c.serialNumber = `01${randomBytes(8).toString("hex")}`;
  c.validity.notBefore = new Date(Date.now() - 86_400_000);
  c.validity.notAfter = new Date(Date.now() + 20 * 365 * 86_400_000);
  const name = [{ name: "commonName", value: "Casa Aji y Mirchi" }, { name: "organizationName", value: "Casa Aji y Mirchi" }];
  c.setSubject(name);
  c.setIssuer(name);
  c.setExtensions([{ name: "basicConstraints", cA: true, critical: true }, { name: "keyUsage", digitalSignature: true, keyCertSign: true, critical: true }]);
  c.sign(key, forge.md.sha256.create());
  return { cert: forge.pki.certificateToPem(c), key: privateKey };
}

async function printCert(): Promise<PrintCert> {
  if (cached ??= await stored()) return cached;
  const made = BRAND.key === MAKER || !sisterReady() ? makeCert() : await callSister<PrintCert>({ op: "printcert" });
  if (!made.cert || !made.key) throw new Error("No se pudo crear el certificado de impresión.");
  // Two requests at once: the first one saved wins
  await q("INSERT IGNORE INTO settings (k, v) VALUES (?, ?)", [SETTING, JSON.stringify(made)]);
  return cached = (await stored())!;
}

export const printCertForSister = printCert;
export const publicPrintCert = async () => (await printCert()).cert;
/** Signs one QZ Tray request (qz-tray sends its SHA-256 as hex). */
export const signPrint = async (hash: string) => createSign("RSA-SHA512").update(hash).sign((await printCert()).key, "base64");
