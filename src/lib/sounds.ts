/** Notification sounds: 10 built in (made by the browser, no files) + sounds the restaurant uploads. */
type Note = { f: number; t: number; d: number; type?: OscillatorType; g?: number; to?: number };
const seq = (fs: number[], step: number, d: number, type: OscillatorType = "sine", g = 0.3): Note[] => fs.map((f, i) => ({ f, t: i * step, d, type, g }));

export const BUILTIN_SOUNDS: { key: string; name: string; notes: Note[] }[] = [
  { key: "campana", name: "Campana", notes: [{ f: 1320, t: 0, d: 1.2, g: 0.35 }, { f: 2640, t: 0, d: 0.6, g: 0.12 }, { f: 1320, t: 0.45, d: 1.2, g: 0.3 }] },
  { key: "dingdong", name: "Ding-dong", notes: [{ f: 659, t: 0, d: 0.6, g: 0.4 }, { f: 523, t: 0.45, d: 0.9, g: 0.4 }] },
  { key: "triple", name: "Triple bip", notes: seq([880, 880, 880], 0.25, 0.18, "square", 0.15) },
  { key: "xilofono", name: "Xilófono", notes: seq([523, 659, 784, 1047], 0.12, 0.35, "triangle", 0.4) },
  { key: "alarma", name: "Alarma", notes: seq([880, 660, 880, 660, 880, 660], 0.22, 0.2, "sawtooth", 0.12) },
  { key: "pop", name: "Pop", notes: [{ f: 400, to: 900, t: 0, d: 0.09, g: 0.4 }, { f: 400, to: 900, t: 0.18, d: 0.09, g: 0.4 }] },
  { key: "arpa", name: "Arpa", notes: seq([392, 494, 587, 698, 784, 988, 1175, 1397], 0.07, 0.5, "sine", 0.25) },
  { key: "silbato", name: "Silbato", notes: seq([1900, 2150, 1900, 2150, 1900, 2150], 0.08, 0.09, "sine", 0.2) },
  { key: "caja", name: "Caja registradora", notes: [{ f: 2093, t: 0, d: 0.08, type: "square", g: 0.12 }, { f: 2637, t: 0.09, d: 0.5, type: "square", g: 0.1 }, { f: 4186, t: 0.09, d: 0.4, g: 0.15 }] },
  { key: "timbre", name: "Timbre digital", notes: seq([784, 988, 1175, 988, 1175], 0.16, 0.3, "triangle", 0.35) },
];

/** Moments that can make a sound. */
export const SOUND_EVENTS: { key: string; name: string; text: string; def: string }[] = [
  { key: "nuevo", name: "Pedido nuevo (web, teléfono…)", text: "Llega un pedido que no es de Uber Eats, Rappi ni PedidosYa.", def: "campana" },
  { key: "nuevo_ubereats", name: "Pedido nuevo · Uber Eats", text: "Llega un pedido de Uber Eats.", def: "timbre" },
  { key: "nuevo_rappi", name: "Pedido nuevo · Rappi", text: "Llega un pedido de Rappi.", def: "arpa" },
  { key: "nuevo_pedidosya", name: "Pedido nuevo · PedidosYa", text: "Llega un pedido de PedidosYa.", def: "silbato" },
  { key: "chat", name: "Cliente en el chat", text: "Un cliente del chatbot pide hablar con una persona.", def: "dingdong" },
  { key: "reserva", name: "Reserva nueva", text: "Un cliente reserva una mesa por la web.", def: "arpa" },
  { key: "cocina", name: "Nuevo en cocina", text: "Una mesa o pedido envía platos a cocina.", def: "xilofono" },
  { key: "aceptado", name: "Pedido aceptado", text: "Un pedido pasa a En preparación.", def: "pop" },
  { key: "listo", name: "Listo", text: "Cocina marca platos o pedidos como listos.", def: "dingdong" },
  { key: "entregado", name: "Entregado", text: "Un pedido sale / se entrega.", def: "caja" },
  { key: "cancelado", name: "Cancelado o anulado", text: "Un pedido se cancela o una cuenta se anula.", def: "alarma" },
  { key: "cerrada", name: "Cuenta cerrada", text: "Se cierra una cuenta pagada.", def: "none" },
];

let ctx: AudioContext | null = null;
export function audioContext() {
  if (typeof window === "undefined") return null;
  ctx ??= new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** The uploaded sound playing now. They can be long (a song), so there is never more than one. */
let clip: { key: string; audio: HTMLAudioElement } | null = null;
export const clipPlaying = () => !!clip;
export function stopClip() {
  clip?.audio.pause();
  clip = null;
}

/** Plays a sound: a built-in key, "custom:<id>" (uploaded file) or "none". */
export function playSound(key: string | undefined, volume = 1) {
  if (!key || key === "none") return;
  if (key.startsWith("custom:")) {
    if (clip?.key === key) return; // let it finish: the next check after that plays it again
    stopClip();
    const audio = new Audio(`/img/${key.slice(7)}`);
    const done = () => { if (clip?.audio === audio) clip = null; };
    clip = { key, audio };
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.addEventListener("ended", done);
    audio.addEventListener("error", done);
    void audio.play().catch(done);
    return;
  }
  const s = BUILTIN_SOUNDS.find((b) => b.key === key);
  const c = audioContext();
  if (!s || !c) return;
  const now = c.currentTime + 0.02;
  for (const n of s.notes) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = n.type ?? "sine";
    o.frequency.setValueAtTime(n.f, now + n.t);
    if (n.to) o.frequency.exponentialRampToValueAtTime(n.to, now + n.t + n.d);
    const peak = (n.g ?? 0.3) * volume;
    g.gain.setValueAtTime(0.0001, now + n.t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), now + n.t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);
    o.connect(g); g.connect(c.destination);
    o.start(now + n.t); o.stop(now + n.t + n.d + 0.05);
  }
}
