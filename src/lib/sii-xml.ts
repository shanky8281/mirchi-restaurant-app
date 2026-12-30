import "server-only";
import crypto from "node:crypto";
import forge from "node-forge";

/**
 * XML pieces for SII electronic documents, written by hand so the text we sign is already in
 * canonical form (C14N): no whitespace between tags, no self-closing tags, escaped text.
 * The SII envelope (EnvioBOLETA) declares only the default namespace, so each signed element's
 * canonical form is the element itself plus xmlns="http://www.sii.cl/SiiDte".
 */
export const NS_DTE = "http://www.sii.cl/SiiDte";
const NS_DSIG = "http://www.w3.org/2000/09/xmldsig#";
const C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";

/** Text the SII accepts: ISO-8859-1 only (emojis and other characters are dropped), no control characters. */
export function latin1(s: string) {
  return s.normalize("NFC").replace(/[^\x20-\x7E\xA0-\xFF]/g, "").replace(/\s+/g, " ").trim();
}
export function esc(s: string | number) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
/** <tag>text</tag>, skipped when the value is empty. */
export function el(tag: string, value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return "";
  return `<${tag}>${esc(value)}</${tag}>`;
}
export const NS_XSI = "http://www.w3.org/2001/XMLSchema-instance";
/**
 * Canonical (inclusive C14N) start of an element: its in-scope namespace declarations come first,
 * default namespace before prefixed ones. Inside the SII envelope (which must declare xmlns:xsi for
 * its schemaLocation, or the SII answers "Invalid Schema Name") every element inherits xmlns:xsi.
 */
export function inNamespace(xml: string, ns = NS_DTE, xsi = false) {
  return xml.replace(/^<([A-Za-z]+)/, `<$1 xmlns="${ns}"${xsi ? ` xmlns:xsi="${NS_XSI}"` : ""}`);
}

/**
 * RSA-SHA1 signature (PKCS#1 v1.5), which the SII still requires.
 * Servers with a strict OpenSSL policy (e.g. AlmaLinux/CloudLinux 9) refuse SHA1 *signatures*
 * ("invalid digest"), so instead of crypto.createSign we hash with SHA1 (allowed) and apply the
 * RSA padding ourselves; pure-JS node-forge is the last fallback. All three give the same bytes.
 */
const SHA1_DIGEST_INFO = Buffer.from("3021300906052b0e03021a05000414", "hex");
export function signSha1(keyPem: string, data: Buffer): string {
  try {
    return crypto.createSign("RSA-SHA1").update(data).sign(keyPem, "base64");
  } catch { /* SHA1 signatures disabled by the server's OpenSSL policy */ }
  const hash = crypto.createHash("sha1").update(data).digest();
  try {
    return crypto.privateEncrypt({ key: keyPem, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.concat([SHA1_DIGEST_INFO, hash])).toString("base64");
  } catch { /* fall through */ }
  const md = forge.md.sha1.create();
  md.update(data.toString("binary"));
  return forge.util.encode64((forge.pki.privateKeyFromPem(keyPem) as forge.pki.rsa.PrivateKey).sign(md));
}

// ───────── Digital certificate (.pfx / .p12) ─────────
export type Cert = { keyPem: string; certB64: string; modulus: string; exponent: string; rut: string | null; name: string; validTo: Date };

const b64Int = (bi: forge.jsbn.BigInteger) => {
  let bytes = bi.toByteArray();
  while (bytes.length > 1 && bytes[0] === 0) bytes = bytes.slice(1);
  return Buffer.from(bytes.map((b) => b & 0xff)).toString("base64");
};

export function loadCert(pfxB64: string, password: string): Cert {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.decode64(pfxB64)), false, password);
  } catch {
    throw new Error("No se pudo abrir el certificado: revisa la contraseña o que sea un archivo .pfx/.p12.");
  }
  const keyBag = [
    ...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? []),
  ].find((b) => b.key);
  if (!keyBag?.key) throw new Error("El certificado no trae la clave privada.");
  const key = keyBag.key as forge.pki.rsa.PrivateKey;
  const certs = (p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? []).map((b) => b.cert).filter(Boolean) as forge.pki.Certificate[];
  const cert = certs.find((c) => (c.publicKey as forge.pki.rsa.PublicKey).n.equals(key.n)) ?? certs[0];
  if (!cert) throw new Error("El archivo no trae el certificado.");
  const der = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
  // Chilean certificates carry the holder's RUT (in the subject or an extension): take the first RUT-looking text
  const rutMatch = der.match(/(\d{7,8}-[\dkK])/);
  const cn = cert.subject.getField("CN")?.value as string | undefined;
  return {
    keyPem: forge.pki.privateKeyToPem(key),
    certB64: forge.util.encode64(der),
    modulus: b64Int(key.n),
    exponent: b64Int(key.e),
    rut: rutMatch ? rutMatch[1].toUpperCase() : null,
    name: cn ?? "",
    validTo: cert.validity.notAfter,
  };
}

/** XML-DSig signature (RSA-SHA1) of the element whose canonical form is `canonical`.
 *  uri "" + enveloped is used for the token request; "#ID" for documents and envelopes. */
/** One tag per line: the SII refuses XML with lines over 4090 characters. The TED (its DD is signed
 *  as one line) and SignedInfo (already signed) are kept as they are. Apply before signing. */
export function lines(xml: string) {
  return xml.split(/(<TED[\s>][\s\S]*?<\/TED>|<SignedInfo>[\s\S]*?<\/SignedInfo>)/)
    .map((part, i) => (i % 2 ? part : part.replace(/></g, ">\n<"))).join("");
}

export function signature(cert: Cert, canonical: string, uri: string, enveloped = false, xsi = false) {
  const digest = crypto.createHash("sha1").update(Buffer.from(canonical, "utf8")).digest("base64");
  const transform = enveloped ? "http://www.w3.org/2000/09/xmldsig#enveloped-signature" : C14N;
  const signedInfo = `<SignedInfo><CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod>`
    + `<SignatureMethod Algorithm="http://www.w3.org/2000/09/xmldsig#rsa-sha1"></SignatureMethod>`
    + `<Reference URI="${uri}"><Transforms><Transform Algorithm="${transform}"></Transform></Transforms>`
    + `<DigestMethod Algorithm="http://www.w3.org/2000/09/xmldsig#sha1"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const value = signSha1(cert.keyPem, Buffer.from(inNamespace(signedInfo, NS_DSIG, xsi), "utf8"));
  return lines(`<Signature xmlns="${NS_DSIG}">${signedInfo}<SignatureValue>${value}</SignatureValue>`
    + `<KeyInfo><KeyValue><RSAKeyValue><Modulus>${cert.modulus}</Modulus><Exponent>${cert.exponent}</Exponent></RSAKeyValue></KeyValue>`
    + `<X509Data><X509Certificate>${cert.certB64}</X509Certificate></X509Data></KeyInfo></Signature>`);
}

// ───────── Folios (CAF file from the SII) ─────────
export type Caf = { rut: string; razon: string; tipo: number; desde: number; hasta: number; fecha: string; cafXml: string; keyPem: string };

const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1] ?? null;
const decodeEntities = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** Reads the CAF XML downloaded from sii.cl (ISO-8859-1 text). */
export function parseCaf(xml: string): Caf {
  const caf = xml.match(/<CAF\s[^>]*>[\s\S]*?<\/CAF>/)?.[0];
  const sk = tag(xml, "RSASK");
  if (!caf || !sk) throw new Error("El archivo no parece un CAF del SII (falta <CAF> o <RSASK>).");
  // Canonical text: no whitespace between tags, entities written the C14N way
  const flat = caf.replace(/>\s+</g, "><").replace(/>([^<]*)</g, (_, t) => `>${esc(decodeEntities(t))}<`).trim();
  const num = (n: string) => Number(tag(flat, n));
  return {
    rut: (tag(flat, "RE") ?? "").toUpperCase(),
    razon: decodeEntities(tag(flat, "RS") ?? ""),
    tipo: num("TD"),
    desde: num("D"),
    hasta: num("H"),
    fecha: tag(flat, "FA") ?? "",
    cafXml: flat,
    keyPem: sk.trim(),
  };
}

// ───────── Timbre electrónico (TED) ─────────
export function ted(caf: Caf, d: { folio: number; fecha: string; receptor: string; razonReceptor: string; total: number; item1: string; ts: string }) {
  const dd = `<DD>${el("RE", caf.rut)}${el("TD", caf.tipo)}${el("F", d.folio)}${el("FE", d.fecha)}${el("RR", d.receptor)}`
    + `${el("RSR", latin1(d.razonReceptor).slice(0, 40))}${el("MNT", d.total)}${el("IT1", latin1(d.item1).slice(0, 40))}${caf.cafXml}${el("TSTED", d.ts)}</DD>`;
  const frmt = signSha1(caf.keyPem, Buffer.from(dd, "latin1"));
  return `<TED version="1.0">${dd}<FRMT algoritmo="SHA1withRSA">${frmt}</FRMT></TED>`;
}

/** Chile local time as the SII writes it: 2026-12-22T13:05:09 */
export function siiTimestamp(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

export const xmlTag = tag;
