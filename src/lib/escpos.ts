/*
 * Turns the ticket on screen into a picture for receipt printers (ESC/POS), dot by dot: the paper looks the same as from the
 * print window, without depending on the browser's print settings or the printer driver's paper size.
 */

/** 72 mm at 8 dots per mm: the printable width of 80 mm paper. */
const DOTS = 576;
/** Rows per block: small printers can't hold a long picture in memory. */
const BAND = 240;

async function dataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** The page's styles as text, with only the fonts in use and those inside the text: a picture can't load files. */
async function styles(): Promise<string> {
  const used = new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/["']/g, "")));
  const parts: string[] = [];
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      let css = rule.cssText;
      if (rule instanceof CSSFontFaceRule) {
        if (!used.has(rule.style.getPropertyValue("font-family").replace(/["']/g, ""))) continue;
        for (const [whole, , url] of css.matchAll(/url\((["']?)(.*?)\1\)/g)) css = css.replace(whole, `url("${await dataUrl(new URL(url, sheet.href ?? location.href).href)}")`);
      }
      parts.push(css);
    }
  }
  return parts.join("\n");
}

async function draw(el: HTMLElement): Promise<ImageData> {
  const box = el.getBoundingClientRect(), scale = DOTS / box.width, height = Math.ceil(box.height * scale);
  // The parent carries the letter type and size
  const copy = el.parentElement!.cloneNode(false) as HTMLElement;
  const ticket = el.cloneNode(true) as HTMLElement;
  copy.append(ticket);
  ticket.style.width = `${box.width}px`;
  ticket.style.margin = "0";
  await Promise.all([...ticket.querySelectorAll("img")].map(async (i) => { i.src = await dataUrl(i.src); i.removeAttribute("srcset"); }));
  const style = document.createElement("style");
  style.textContent = await styles();
  copy.prepend(style);
  const html = new XMLSerializer().serializeToString(copy);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${DOTS}" height="${height}" viewBox="0 0 ${box.width} ${height / scale}"><foreignObject width="100%" height="100%">${html}</foreignObject></svg>`)}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = DOTS;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, DOTS, height);
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, DOTS, height);
}

/** The element as a finished print job in base64: start, picture, feed and cut. */
export async function escposImage(el: HTMLElement): Promise<string> {
  const { data, height } = await draw(el);
  const row = DOTS / 8, bits = new Uint8Array(row * height);
  let last = -1; // last row with ink
  for (let y = 0; y < height; y++) for (let x = 0; x < DOTS; x++) {
    const i = (y * DOTS + x) * 4;
    if (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11 < 150) { bits[y * row + (x >> 3)] |= 0x80 >> (x & 7); last = y; }
  }
  if (last < 0) throw new Error("blank ticket");
  const out: number[] = [0x1b, 0x40]; // ESC @: start clean
  for (let y = 0; y <= last; y += BAND) {
    const n = Math.min(BAND, last + 1 - y);
    out.push(0x1d, 0x76, 0x30, 0, row, 0, n & 255, n >> 8); // GS v 0: picture, n rows
    for (const b of bits.subarray(y * row, (y + n) * row)) out.push(b);
  }
  out.push(0x1b, 0x64, 2, 0x1d, 0x56, 66, 0); // ESC d: 2 blank lines. GS V 66: feed to the blade and cut
  let text = "";
  for (let i = 0; i < out.length; i += 8192) text += String.fromCharCode(...out.slice(i, i + 8192));
  return btoa(text);
}
