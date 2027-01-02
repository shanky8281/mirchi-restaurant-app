/** Spice levels of the paper menu: "Escala Terremotos Chilenos". The dishes' options carry these names. */
export const PICANTE_SCALE = "Escala “Terremotos Chilenos”";
export const PICANTE = [
  { name: "Tierra Firme", hint: "Sin picante" },
  { name: "Temblorcito", hint: "Picante suave" },
  { name: "Sismo", hint: "Picante medio" },
  { name: "Terremoto", hint: "Bien picante" },
];

/** 0 to 3 for an option such as "2 - Sismo", or -1 for any other option. */
export const picanteLevel = (option: string) => {
  const n = option.replace(/^\s*\d\s*[-–—.]?\s*/, "").trim().toLowerCase();
  return PICANTE.findIndex((p) => p.name.toLowerCase() === n);
};

/** The level with its meaning, "2 - Sismo (Picante medio)", where only text is shown (Uber Eats, chatbot). */
export const picanteText = (option: string) => {
  const l = picanteLevel(option);
  return l < 0 ? option : `${option} (${PICANTE[l].hint})`;
};

/** Level of the old names imported from Justo: "No Picante", "Picante Sauve", "Picante Medio", "Picante Full". */
export function oldPicanteLevel(option: string) {
  const n = option.toLowerCase().trim();
  if (/^(no|sin)\b/.test(n)) return 0;
  if (/suave|sauve|\bpoco\b/.test(n)) return 1;
  if (/medio/.test(n)) return 2;
  return /full|muy|^picante$/.test(n) ? 3 : -1;
}
