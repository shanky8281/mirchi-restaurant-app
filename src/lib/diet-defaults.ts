/**
 * First diet tags for the dishes imported from Justo (2026-12-20, Shanky asked Claude to tag them).
 * Based on each dish's recipe and description. Gluten: only dishes with no wheat (naan, flour batter,
 * semolina, soy sauce) are "sin_gluten"; combos come with naan, so they are never gluten-free.
 * Egg dishes are not tagged vegetarian. Applied once, only to dishes that have no tags yet; Shanky reviews in Menú.
 */
const V = "vegano,sin_gluten";        // vegan and gluten-free
const VO = "vegano";                   // vegan, has wheat
const VG = "vegetariano,sin_gluten";   // vegetarian (dairy) and gluten-free
const VE = "vegetariano";              // vegetarian, has wheat or may have it

export const DIET_DEFAULTS: Record<string, string> = {
  // Lentils, chickpeas, vegetables (no dairy)
  "bowl - dal tadka": V, "curry de dal tadka": V, "curry de garbanzo": V, "curry de jeera aloo": V, "curry de khattey baingan": V,
  "combo - dal tadka": VO, "combo - garbanzo": VO, "promo combo - dal tadka": VO, "promo combo - curry de garbanzo": VO,
  // South Indian (rice and lentil batter)
  "masala vada": V, "medu vada": V, "plain medu vada con sambar y chutney (2 vadas)": V, "sambar medu vada con sambar y chutney (2 vadas)": V,
  "idli with sambar and chutney": V, "idli combo (idlis + vada)": V,
  "plain dosa con sambar and chutney": VG, "masala dosa con sambar y chutney": VG, "masala dosa combo (dosa + vadas)": VG,
  "spicy mysore masala dosa con sambar y chutney": VG, "spicy mysore masala dosa combo (dosa + vadas)": VG,
  "paper masala dosa": VG, "paper roast": VG, "podi dosa": VG, "podi masala dosa": VG, "onion dosa vada combo": VG,
  "benne dosa": VG, "cheese dosa": VG, "paneer dosa": VG, "onion uttappam": VG,
  "rava dosa": VE, "masala rava dosa": VE, "onion rava dosa": VE, "poori masala (3 qty)": VE,
  // Gram-flour fritters and snacks
  "aloo bonda": V, "pakoda de cebolla": V, "pakoda - mix veg": V, "chilli bajji": V, "masala - mani": V,
  "samosa": VO, "samosa - cebolla": VO, "entrada veg platter": VE,
  "gobi 65": VE, "champinon 65": VE, "paneer 65": VE, "gobi manchurian": VE, "chilly paneer": VE, "chilly baby corn": VE,
  "arrollado primavera": VE, "sopa - veg": VE, "fideos vegetales": VE, "arroz chaufa vegetariano": VE,
  // Rice
  "arroz basmati - simple": V, "arroz jeera": V, "arroz limon": V, "arroz tamarindo": V, "arroz tomate": V,
  "peas pulao": VG, "kashmirir pulao": VG, "curd rice": VG, "paneer - biryani": VG, "paneer biryani": VG, "champinon - biryani": VG,
  // Vegetarian curries (cream, butter, paneer)
  "curry de dal makhani": VG, "bowl - dal makhani": VG, "curry de aloo gobi masala": VG, "curry de malai methi mutter": VG,
  "curry de navratna korma": VG, "curry de palak mushroom": VG, "curry de palak paneer": VG, "curry de kadai paneer": VG,
  "curry de paneer butter masala": VG, "curry de paneer tikka masala": VG, "curry de champinon tikka masala": VG,
  "curry de malai kofta": VE, "paneer tikka": VG, "bowl - paneer masala": VG, "bowl - champinon tikka": VG,
  "combo - dal makhani": VE, "combo - palak mushroom": VE, "combo - paneer tikka masala": VE, "combo - champinon tikka masala": VE,
  "promo combo - dal makhani": VE, "promo combo - paneer tikka masala": VE,
  // Breads
  "naan plain": VE, "naan ajo": VE, "naan queso": VE, "naan queso con ajo": VE, "naan butter": VE, "dil naan": VE, "chilly naan": VE,
  "lachha paratha": VE, "parotta": VE, "onion kulcha": VE,
  // Sides, salads, desserts, lassi
  "papa fritas": V, "ensalada veggie": V, "green salad": V, "salad": V,
  "mix raita": VG, "onion riata": VG, "dahi vada": VG, "papa a la huancaina": VE,
  "gulab jamun": VE, "kulfi": VG, "halwa - zanahoria": VG,
  "mango lassi": VG, "fruitilla lassi": VG, "rose lassi": VG, "salted lassi": VG,
};

export const dietKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
