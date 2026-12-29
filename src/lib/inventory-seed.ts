/**
 * First ingredients and approximate recipes of the shared inventory (2026-12-23, estimated by Claude from the names and
 * descriptions of the menu that came from Justo; nobody weighed them). Put in the database once by seedInventory
 * (inventory.ts); from then on they are edited in Inventario → Recetas. Amounts are raw, as bought, for ONE unit sold.
 */

/** key | Spanish | English | unit (g, ml, un) */
const INGREDIENTS: Record<string, string> = {
  "Carnes y huevos": `
pollo|Pollo (filete/trutro sin hueso)|Chicken (boneless)|g
pollo_ala|Alitas de pollo|Chicken wings|g
cordero|Cordero (pulpa)|Lamb (boneless)|g
cordero_molido|Cordero molido|Minced lamb|g
vacuno|Vacuno (lomo)|Beef (sirloin)|g
huevo|Huevos|Eggs|un`,
  "Pescados y mariscos": `
salmon|Salmón|Salmon|g
pescado|Pescado blanco (reineta)|White fish|g
camaron|Camarones pelados|Peeled shrimp|g
calamar|Calamar|Squid|g
kanikama|Kanikama|Crab sticks|g
masago|Masago|Masago (fish roe)|g`,
  "Lácteos": `
paneer|Paneer|Paneer|g
queso|Queso mozzarella/mantecoso|Melting cheese|g
queso_fresco|Queso fresco|Fresh cheese|g
queso_crema|Queso crema|Cream cheese|g
crema|Crema de leche|Cream|ml
yogur|Yogur natural|Plain yoghurt|g
mantequilla|Mantequilla / ghee|Butter / ghee|g
leche|Leche|Milk|ml
helado|Helado|Ice cream|g`,
  "Verduras y frutas": `
cebolla|Cebolla|Onion|g
cebolla_morada|Cebolla morada|Red onion|g
cebollin|Cebollín|Spring onion|g
ciboulette|Ciboulette|Chives|g
tomate|Tomate|Tomato|g
papa|Papas|Potatoes|g
papa_frita|Papas fritas congeladas|Frozen fries|g
zanahoria|Zanahoria|Carrot|g
coliflor|Coliflor|Cauliflower|g
espinaca|Espinaca|Spinach|g
champinon|Champiñones|Mushrooms|g
berenjena|Berenjena|Aubergine|g
pimenton|Pimentón|Bell pepper|g
arveja|Arvejas|Peas|g
choclo|Choclo desgranado|Corn kernels|g
choclito|Choclo baby|Baby corn|g
repollo|Repollo|Cabbage|g
diente_dragon|Diente de dragón|Bean sprouts|g
lechuga|Lechuga|Lettuce|g
pepino|Pepino|Cucumber|g
palta|Palta|Avocado|g
palmito|Palmitos|Hearts of palm|g
alcachofa|Alcachofa (fondos)|Artichoke hearts|g
ajo|Ajo|Garlic|g
jengibre|Jengibre|Ginger|g
aji_verde|Ají verde|Green chilli|g
aji_amarillo|Pasta de ají amarillo|Yellow chilli paste|g
cilantro|Cilantro|Coriander|g
menta|Menta / hierbabuena|Mint|g
albahaca|Albahaca|Basil|g
curry_leaves|Hojas de curry|Curry leaves|g
limon|Limón|Lime|g
naranja|Naranjas|Oranges|g
pulpa_mango|Pulpa de mango|Mango pulp|g
pulpa_maracuya|Pulpa de maracuyá|Passion fruit pulp|g
pulpa_frambuesa|Pulpa de frambuesa|Raspberry pulp|g
pulpa_frutilla|Pulpa de frutilla|Strawberry pulp|g
pulpa_pina|Pulpa de piña|Pineapple pulp|g
pulpa_chirimoya|Pulpa de chirimoya|Custard apple pulp|g
arandano|Arándanos|Blueberries|g
cereza|Cerezas marrasquino|Maraschino cherries|g`,
  "Arroz, harinas y legumbres": `
arroz_basmati|Arroz basmati|Basmati rice|g
arroz_sushi|Arroz de sushi|Sushi rice|g
arroz_grano|Arroz (chaufa y dosa)|Rice (chaufa and dosa)|g
harina|Harina de trigo|Wheat flour|g
harina_garbanzo|Harina de garbanzo|Chickpea flour|g
maicena|Maicena|Corn starch|g
semola|Sémola (rava)|Semolina (rava)|g
panko|Panko|Panko|g
fideos|Fideos / tallarines|Noodles|g
urad|Lenteja urad dal|Urad dal|g
urad_negra|Lenteja negra (dal makhani)|Whole black urad|g
toor|Lenteja toor dal|Toor dal|g
chana|Lenteja chana dal|Chana dal|g
garbanzo|Garbanzos secos|Dried chickpeas|g
mani|Maní|Peanuts|g
castana|Castañas de cajú|Cashews|g
pasas|Pasas|Raisins|g
levadura|Levadura / polvos de hornear|Yeast / baking powder|g
pan|Pan de molde|Sliced bread|g`,
  "Aceites, salsas y especias": `
aceite|Aceite vegetal|Vegetable oil|ml
aceite_sesamo|Aceite de sésamo|Sesame oil|ml
especias|Especias indias (masalas)|Indian spices (masalas)|g
podi|Podi (polvo de especias)|Podi spice powder|g
sal|Sal|Salt|g
azucar|Azúcar|Sugar|g
soya|Salsa de soya|Soy sauce|ml
ketchup|Kétchup / salsa de ají|Ketchup / chilli sauce|g
mayonesa|Mayonesa|Mayonnaise|g
teriyaki|Salsa teriyaki|Teriyaki sauce|ml
vinagre|Vinagre|Vinegar|ml
vinagre_arroz|Vinagre de arroz|Rice vinegar|ml
leche_coco|Leche de coco|Coconut milk|ml
coco|Coco rallado|Grated coconut|g
tamarindo|Tamarindo|Tamarind|g
aceituna|Aceitunas|Olives|g
alcaparra|Alcaparras|Capers|g
sesamo|Sésamo|Sesame seeds|g
nori|Alga nori (hojas)|Nori sheets|un
wasabi|Wasabi|Wasabi|g
miel|Miel|Honey|g`,
  "Congelados y preparados": `
gyoza|Gyozas surtidas|Assorted gyozas|un
arrollado|Arrollados primavera|Spring rolls|un
gulab|Gulab jamun|Gulab jamun|un
kulfi|Kulfi|Kulfi|un`,
  "Café y té": `
cafe|Café|Coffee|g
te|Té negro|Black tea|g`,
  "Bebidas": `
coca|Coca Cola 350 ml|Coca Cola 350 ml|un
coca_zero|Coca Cola Zero 350 ml|Coca Cola Zero 350 ml|un
fanta|Fanta 350 ml|Fanta 350 ml|un
fanta_zero|Fanta Zero 350 ml|Fanta Zero 350 ml|un
sprite|Sprite 350 ml|Sprite 350 ml|un
sprite_zero|Sprite Zero 350 ml|Sprite Zero 350 ml|un
pepsi|Pepsi 330 ml|Pepsi 330 ml|un
pepsi_zero|Pepsi Zero 330 ml|Pepsi Zero 330 ml|un
crush|Crush 330 ml|Crush 330 ml|un
coca15|Coca Cola 1,5 L|Coca Cola 1.5 L|un
coca_zero15|Coca Cola Zero 1,5 L|Coca Cola Zero 1.5 L|un
fanta15|Fanta 1,5 L|Fanta 1.5 L|un
fanta_zero15|Fanta Zero 1,5 L|Fanta Zero 1.5 L|un
sprite15|Sprite 1,5 L|Sprite 1.5 L|un
sprite_zero15|Sprite Zero 1,5 L|Sprite Zero 1.5 L|un
ginger|Ginger Ale (lata)|Ginger ale (can)|un
tonica|Agua tónica (lata)|Tonic water (can)|un
agua|Agua sin gas|Still water|un
agua_gas|Agua con gas|Sparkling water|un
redbull|Red Bull|Red Bull|un
redbull_yellow|Red Bull Yellow|Red Bull Yellow|un
jugo_botella|Jugo embotellado|Bottled juice|un
soda|Agua soda|Soda water|ml
jugo_manzana|Jugo de manzana|Apple juice|ml
granadina|Granadina|Grenadine|ml`,
  "Cervezas": `
kunstmann|Kunstmann Torobayo (botella)|Kunstmann Torobayo (bottle)|un
kunstmann_sin|Kunstmann sin alcohol|Kunstmann alcohol-free|un
calafate|Austral Calafate|Austral Calafate|un
hoppy|Patagonia Hoppy Lager|Patagonia Hoppy Lager|un
heineken|Heineken (botella)|Heineken (bottle)|un
heineken_sin|Heineken sin alcohol|Heineken alcohol-free|un
corona|Corona (botella)|Corona (bottle)|un
corona_sin|Corona sin alcohol|Corona alcohol-free|un
budweiser|Budweiser (botella)|Budweiser (bottle)|un
stella|Stella Artois (botella)|Stella Artois (bottle)|un
schop|Schop Stella / Bud (barril)|Stella / Bud draft (keg)|ml
schop_kunst|Schop Kunstmann (barril)|Kunstmann draft (keg)|ml`,
  "Vinos": `
vino_tinto|Vino tinto por copa|Red wine by the glass|ml
vino_blanco|Vino blanco por copa|White wine by the glass|ml
espumante|Espumante por copa y cócteles|Sparkling wine for glasses and cocktails|ml
v_blend|Vino Reserva Red Blend|Reserva Red Blend wine|un
v_gr|Vino Gran Reserva Carmenere|Gran Reserva Carmenere wine|un
v_carmen|Carmen Gran Reserva Carmenere|Carmen Gran Reserva Carmenere|un
v_casillero|Casillero del Diablo|Casillero del Diablo|un
v_undurraga|Espumante Undurraga Brut|Undurraga Brut|un
v_vinamar|Espumante Viñamar Brut|Viñamar Brut|un
v_tarapaca|Tarapacá Gran Reserva Carmenere|Tarapacá Gran Reserva Carmenere|un
v_molina_b|Castillo de Molina Sauvignon Blanc|Castillo de Molina Sauvignon Blanc|un
v_molina_t|Castillo de Molina Carmenere|Castillo de Molina Carmenere|un
v_leyda_b|Leyda Reserva Chardonnay|Leyda Reserva Chardonnay|un
v_leyda_t|Leyda Reserva Carmenere|Leyda Reserva Carmenere|un
v_koyle|Koyle Gran Reserva Carmenere|Koyle Gran Reserva Carmenere|un
v_koyle_org|Koyle Orgánico Gran Reserva Carmenere|Koyle Organic Gran Reserva Carmenere|un
v_sb|Vino Blanco Reserva Sauvignon Blanc|Reserva Sauvignon Blanc|un
v_rengo|Misiones de Rengo 375 cc|Misiones de Rengo 375 cc|un`,
  "Licores": `
pisco35|Pisco 35°|Pisco 35°|ml
pisco40|Pisco 40°|Pisco 40°|ml
ron|Ron blanco (Bacardi)|White rum (Bacardi)|ml
ron_caldas|Ron Viejo de Caldas|Viejo de Caldas rum|ml
gin|Gin de la casa (Gordon's)|House gin (Gordon's)|ml
bombay|Bombay Sapphire|Bombay Sapphire|ml
beefeater|Beefeater|Beefeater|ml
tanqueray|Tanqueray|Tanqueray|ml
vodka|Vodka|Vodka|ml
tequila|Tequila blanco|White tequila|ml
red_label|Johnnie Walker Red Label|Johnnie Walker Red Label|ml
black_label|Johnnie Walker Black Label|Johnnie Walker Black Label|ml
jack|Jack Daniel's|Jack Daniel's|ml
chivas|Chivas Regal|Chivas Regal|ml
glenfiddich|Glenfiddich 12|Glenfiddich 12|ml
ramazzotti|Ramazzotti|Ramazzotti|ml
aperol|Aperol|Aperol|ml
campari|Campari|Campari|ml
vermut|Vermut rosso|Vermouth rosso|ml
triple_sec|Triple sec|Triple sec|ml
curacao|Curaçao azul|Blue curaçao|ml
kahlua|Kahlúa|Kahlúa|ml
baileys|Baileys|Baileys|ml
amaretto|Amaretto|Amaretto|ml
crema_menta|Crema de menta|Crème de menthe|ml
licor_choco|Licor de chocolate|Chocolate liqueur|ml
licor_manzana|Licor de manzana|Apple liqueur|ml
licor_cereza|Licor de cereza|Cherry liqueur|ml
cassis|Crema de cassis|Crème de cassis|ml`,
};

/** Parts shared by many recipes. "@name" adds a part, "@name*2" twice. */
const PARTS: Record<string, string> = {
  gravy: "cebolla 100, tomate 90, ajo 5, jengibre 5, aceite 20, especias 6, sal 3, cilantro 4",
  cremoso: "@gravy, crema 40, mantequilla 15, castana 10",
  korma: "@gravy, crema 50, castana 25, yogur 30",
  palak: "@gravy, espinaca 150, crema 25",
  sur: "@gravy, leche_coco 80, tamarindo 5, curry_leaves 1",
  vindaloo: "@gravy, vinagre 15, papa 50",
  arroz: "arroz_basmati 90, sal 1, aceite 3",
  naan: "harina 90, yogur 10, levadura 1, aceite 5, azucar 2, sal 1, mantequilla 5",
  combo: "@arroz, @naan",
  ensalada: "lechuga 40, tomate 40, pepino 40, cebolla_morada 15, limon 15",
  chutney: "coco 25, chana 5, aji_verde 2, aceite 2, curry_leaves 1",
  sambar: "toor 25, zanahoria 15, cebolla 15, tomate 15, tamarindo 3, especias 3, aceite 3",
  sc: "@sambar, @chutney",
  dosa: "arroz_grano 75, urad 25, aceite 8, sal 1",
  rava: "semola 50, arroz_grano 40, harina 10, aceite 10, especias 1, sal 1",
  papamasala: "papa 120, cebolla 40, aceite 8, especias 3, cilantro 2, sal 1",
  vada1: "urad 35, cebolla 5, aceite 12, especias 1, sal 1",
  marinado: "yogur 30, ajo 4, jengibre 4, especias 5, limon 10, aceite 8, sal 2",
  frito65: "maicena 20, harina 10, ajo 5, jengibre 4, especias 5, yogur 15, aceite 35, curry_leaves 1, sal 2",
  indochino: "cebolla 40, pimenton 40, soya 15, ketchup 20, maicena 15, harina 10, ajo 6, jengibre 4, aceite 30",
  bajji: "harina_garbanzo 50, aceite 30, especias 3, sal 2",
  masa_samosa: "harina 50, aceite 25, sal 1",
  biryani: "arroz_basmati 130, cebolla 80, tomate 40, yogur 50, mantequilla 15, aceite 15, ajo 5, jengibre 5, especias 8, menta 3, cilantro 4, sal 3",
  pulao: "arroz_basmati 130, cebolla 50, yogur 20, mantequilla 12, aceite 10, ajo 4, jengibre 4, especias 5, sal 3",
  chaufa: "arroz_grano 120, huevo 1, cebollin 20, pimenton 30, zanahoria 30, soya 20, aceite 20, aceite_sesamo 3, jengibre 4, ajo 4",
  wok: "fideos 120, repollo 40, zanahoria 30, pimenton 30, cebollin 15, soya 20, aceite 20, aceite_sesamo 3, ajo 4",
  gohan: "arroz_sushi 120, vinagre_arroz 10, azucar 4, sesamo 3, soya 15",
  gohan_m: "arroz_sushi 95, vinagre_arroz 8, azucar 3, sesamo 3, soya 15",
  gohan_xl: "arroz_sushi 155, vinagre_arroz 13, azucar 5, sesamo 4, soya 20",
  roll: "arroz_sushi 75, vinagre_arroz 7, azucar 3, nori 1, queso_crema 30, cebollin 8, soya 15, wasabi 2, jengibre 5",
  env_palta: "palta 90", env_sesamo: "sesamo 8", env_panko: "panko 30, harina 15, aceite 25", env_queso: "queso_crema 60", env_salmon: "salmon 60", env_cibulette: "ciboulette 8, sesamo 4",
  rc: "@roll, camaron 60", rs: "@roll, salmon 60", rp: "@roll, pollo 70", rk: "@roll, kanikama 50",
  handroll: "arroz_sushi 45, vinagre_arroz 4, azucar 2, nori 1, queso_crema 25, palta 25, cebollin 4, soya 10",
  tempura: "harina 40, maicena 10, huevo 0.5, aceite 40",
  acevichada: "mayonesa 25, aji_amarillo 5, limon 10",
  ceviche: "limon 120, cebolla_morada 40, cilantro 5, aji_verde 3, jengibre 4, ajo 3, choclo 30, pimenton 20, pepino 20, sal 3",
  sour: "limon 75, azucar 20, huevo 0.3",
  mojito: "ron 60, menta 8, limon 60, azucar 15, soda 120",
};

/** Dishes, written "name = recipe". "-" = uses nothing from the stock. */
const DISHES = `
Curry de Pollo Tikka Masala = pollo 180, @cremoso, yogur 20, pimenton 20
Curry de Pollo Butter Masala = pollo 180, @cremoso, mantequilla 15
Curry de Pollo Korma = pollo 180, @korma
Curry de Palak Chicken = pollo 180, @palak
Curry de Madras Chicken = pollo 180, @sur
Curry de Vindaloo Pollo = pollo 180, @vindaloo
Curry de Huevo Masala = huevo 2, @gravy, crema 20
Curry de Lamb Dal Bukhara = cordero 150, @gravy, urad_negra 40, crema 30, mantequilla 15
Curry de Palak Gosht = cordero 180, @palak
Curry de Lamb Korma = cordero 180, @korma
Curry de Vindaloo Cordero = cordero 180, @vindaloo
Curry de Rogan Gosht = cordero 180, @gravy, yogur 40
Curry de Pescado Madras = pescado 180, @sur
Curry de Pescado Goan = pescado 180, @sur, vinagre 5
Curry de Pescado Kerala = pescado 180, @sur, leche_coco 40
Curry de Camerones Madras = camaron 150, @sur
Curry de Camerones Goan = camaron 150, @sur, vinagre 5
Curry de Camerones Kerala = camaron 150, @sur, leche_coco 40
Curry de Palak Mushroom = champinon 150, @palak
Curry de Jeera Aloo = papa 250, aceite 20, especias 6, cilantro 5, ajo 4, jengibre 4, sal 3
Curry de Dal Makhani = urad_negra 80, tomate 80, cebolla 50, crema 40, mantequilla 25, ajo 5, jengibre 5, especias 6, sal 3
Curry de Malai Methi Mutter = arveja 120, @korma
Curry de Paneer Butter Masala = paneer 130, @cremoso, mantequilla 15
Curry de Garbanzo = garbanzo 80, @gravy
Curry de Champiñón Tikka Masala = champinon 160, @cremoso
Curry de Paneer Tikka Masala = paneer 130, @cremoso, pimenton 20
Curry de Aloo Gobi Masala = papa 120, coliflor 130, @gravy
Curry de Palak Paneer = paneer 130, @palak
Curry de Khattey Baingan = berenjena 200, @gravy, tamarindo 8
Curry de Navratna Korma = papa 40, zanahoria 40, arveja 40, coliflor 40, paneer 30, pasas 10, @korma
Curry de Malai Kofta = paneer 70, papa 80, maicena 10, aceite 25, @korma
Curry de Kadai Paneer = paneer 130, pimenton 60, @gravy, crema 15
Curry de Dal Tadka = toor 80, cebolla 40, tomate 50, mantequilla 12, ajo 6, jengibre 4, especias 5, cilantro 4, sal 3
Combo - Pollo Tikka Masala = pollo 150, @cremoso, @combo
Combo - Pollo Butter Masala = pollo 150, @cremoso, mantequilla 10, @combo
Combo - Vindaloo Pollo = pollo 150, @vindaloo, @combo
Combo - Huevo Masala = huevo 2, @gravy, @combo
Combo - Curry de Cordero = cordero 150, @gravy, yogur 40, @combo
Combo - Curry de Pescado = pescado 150, @sur, @combo
Combo - Curry de Camerones = camaron 120, @sur, @combo
Combo - Dal Tadka = toor 70, cebolla 40, tomate 50, mantequilla 12, ajo 6, especias 5, sal 3, @combo
Combo - Dal Makhani = urad_negra 70, tomate 80, cebolla 50, crema 35, mantequilla 20, ajo 5, especias 6, sal 3, @combo
Combo - Garbanzo = garbanzo 70, @gravy, @combo
Combo - Palak Mushroom = champinon 130, @palak, @combo
Combo - Champiñón Tikka Masala = champinon 130, @cremoso, @combo
Combo - Paneer Tikka Masala = paneer 110, @cremoso, @combo
Promo Combo - Pollo Tikka Masala = pollo 130, @cremoso, @combo
Promo Combo - Pollo Butter Masala = pollo 130, @cremoso, mantequilla 10, @combo
Promo Combo - Huevo Masala = huevo 2, @gravy, @combo
Promo Combo - Paneer Tikka Masala = paneer 100, @cremoso, @combo
Promo Combo - Dal Tadka = toor 70, cebolla 40, tomate 50, mantequilla 12, ajo 6, especias 5, sal 3, @combo
Promo Combo - Dal Makhani = urad_negra 70, tomate 80, cebolla 50, crema 35, mantequilla 20, ajo 5, especias 6, sal 3, @combo
Promo Combo - Curry de Garbanzo = garbanzo 70, @gravy, @combo
Promo Combo - Curry - Cordero = cordero 130, @gravy, yogur 40, @combo
Promo Combo - Curry - Pescado = pescado 130, @sur, @combo
Promo Combo - Curry - Camerones = camaron 110, @sur, @combo
Bowl - Pollo Masala = pollo 130, @gravy, @arroz, @ensalada
Bowl - Pollo Tikka = pollo 130, @marinado, @arroz, @ensalada
Bowl - Huevo Masala = huevo 2, @gravy, @arroz, @ensalada
Bowl - Paneer Masala = paneer 90, @gravy, @arroz, @ensalada
Bowl - Champiñón Tikka = champinon 130, @marinado, @arroz, @ensalada
Bowl - Dal Makhani = urad_negra 60, tomate 60, cebolla 40, crema 30, mantequilla 15, especias 5, @arroz, @ensalada
Bowl - Dal Tadka = toor 60, tomate 40, cebolla 40, aceite 10, especias 5, @arroz, @ensalada
Pollo - Biryani = pollo 180, @biryani
Cordero - Biryani = cordero 170, @biryani
Camerones - Biryani = camaron 140, @biryani
Paneer - Biryani = paneer 120, @biryani
Champiñón - Biryani = champinon 150, @biryani
Veggie Biryani = zanahoria 40, arveja 40, papa 50, coliflor 40, @biryani
Pollo Pulao = pollo 170, @pulao
Cordero Pulao = cordero 160, @pulao
Pollo Biryani Combo = pollo 180, @biryani, yogur 60, cebolla 15, pollo 80, @frito65
Arroz Basmati - Simple = @arroz
Arroz Jeera = @arroz, mantequilla 5, especias 2
Arroz Limon = @arroz, limon 25, mani 8, especias 2, curry_leaves 1
Arroz Tomate = @arroz, tomate 60, cebolla 20, especias 3
Arroz Tamarindo = @arroz, tamarindo 10, mani 8, especias 3, aceite 5
Peas Pulao = @arroz, arveja 50, cebolla 20, mantequilla 6, especias 2
Veg Pulao = @arroz, arveja 25, zanahoria 25, cebolla 20, mantequilla 6, especias 2
Kashmirir Pulao = @arroz, pasas 12, castana 12, mantequilla 8, leche 20, especias 2
Curd rice = arroz_grano 80, yogur 120, leche 30, especias 1, jengibre 2, curry_leaves 1, sal 2
Naan Plain = @naan
Naan butter = @naan, mantequilla 10
Naan Ajo = @naan, ajo 8, cilantro 2
Naan Queso = @naan, queso 60
Naan Queso con Ajo = @naan, queso 60, ajo 8, cilantro 2
Dil Naan = @naan, mantequilla 5
Chilly Naan = @naan, aji_verde 5, especias 2
Onion Kulcha = @naan, cebolla 50, especias 2, cilantro 2
Parotta = harina 90, aceite 15, azucar 2, sal 1
Lachha paratha = harina 90, mantequilla 12, aceite 5, sal 1
Gobi 65 = coliflor 220, @frito65
Pollo 65 = pollo 200, @frito65
Pollo 65 -2x1 = pollo 400, @frito65*2
Paneer 65 = paneer 160, @frito65
Champiñón 65 = champinon 200, @frito65
Pollo Tikka = pollo 220, @marinado, cebolla_morada 20, limon 10
Paneer Tikka = paneer 160, pimenton 40, cebolla 30, @marinado
Pollo Malai Kebab = pollo 220, @marinado, crema 30, queso_crema 15, castana 8
Haryali Chicken = pollo 220, @marinado, menta 8, cilantro 12, espinaca 20
Cordero Sheek Kebab = cordero_molido 200, cebolla 30, ajo 5, jengibre 5, especias 6, cilantro 4, sal 3
Gilafi Sheekh Kebab = cordero_molido 200, pimenton 40, cebolla 30, ajo 5, jengibre 5, especias 6, sal 3
Gilafi Sheekh Kebab Combo = cordero_molido 200, pimenton 40, cebolla 30, ajo 5, jengibre 5, especias 6, sal 3, @combo
Tandoor Plater = pollo 250, cordero_molido 120, camaron 60, @marinado*2, cebolla_morada 30, limon 15
Fish Koliwada = pescado 200, harina_garbanzo 30, @frito65
Chettinadu Fish Fry = pescado 200, especias 8, ajo 5, limon 10, aceite 25, curry_leaves 1, sal 2
Samosa = papa 80, arveja 20, @masa_samosa, especias 3, @chutney
Samosa - Cebolla = cebolla 80, @masa_samosa, especias 3, @chutney
Pakoda - Mix Veg = papa 30, cebolla 40, coliflor 30, zanahoria 20, @bajji
Pakoda de Cebolla = cebolla 120, @bajji
Chilli Bajji = aji_verde 80, @bajji
Aloo Bonda = papa 150, @bajji
Medu Vada = @vada1*2, @chutney
Masala Vada = chana 70, cebolla 25, aceite 25, especias 2, curry_leaves 1, @chutney
Masala - Maní = mani 100, cebolla 25, tomate 25, limon 10, especias 2, cilantro 3
Entrada Veg Platter = papa 80, cebolla 60, coliflor 80, paneer 60, @bajji, @masa_samosa, @chutney
Papa Fritas = papa_frita 250, aceite 30, sal 2
Ensalada Veggie = @ensalada, zanahoria 30, palta 40
Salad = @ensalada
Green Salad = @ensalada
Sopa - Pollo = pollo 60, zanahoria 20, repollo 20, choclo 15, maicena 8, huevo 0.5, soya 5, ajo 3, jengibre 3
Sopa - Veg = zanahoria 30, repollo 30, choclo 20, arveja 15, maicena 8, soya 5, ajo 3, jengibre 3
Chilly Pollo = pollo 200, @indochino, aji_verde 5
Chilly Paneer = paneer 160, @indochino, aji_verde 5
Chilly Baby Corn = choclito 180, @indochino, aji_verde 5
Gobi Manchurian = coliflor 220, @indochino
Pollo Manchurian = pollo 200, @indochino
Pollo Lollipop = pollo_ala 300, @indochino
Plato - Pescado = pescado 120, camaron 80, calamar 80, ajo 10, aji_verde 5, harina 25, aceite 35, limon 15
Arroz chaufá vegetariano = @chaufa, arveja 25, choclo 25
Arroz chaufá Pollo = @chaufa, pollo 120
Arroz chaufa Camarones = @chaufa, camaron 100
Arroz chaufa Mixto = @chaufa, pollo 70, camaron 60
Fideos Vegetales = @wok, champinon 40, diente_dragon 30
Fideos con Pollo = @wok, pollo 120
Fideos con Camarones = @wok, camaron 100
Fideos Mixtos = @wok, pollo 70, camaron 60
Plain Dosa con Sambar and Chutney = @dosa, @sc
Masala Dosa con Sambar y Chutney = @dosa, @papamasala, @sc
Masala Dosa Combo (Dosa + Vadas) = @dosa, @papamasala, @vada1*2, @sc
Spicy Mysore Masala Dosa con Sambar y Chutney = @dosa, @papamasala, ajo 5, aji_verde 5, @sc
Spicy Mysore Masala Dosa Combo (Dosa + Vadas) = @dosa, @papamasala, ajo 5, aji_verde 5, @vada1*2, @sc
Paper Roast = @dosa, mantequilla 8, @sc
Paper Masala Dosa = @dosa, mantequilla 8, @papamasala, @sc
Podi Dosa = @dosa, podi 12, mantequilla 8, @sc
Podi Masala Dosa = @dosa, podi 12, mantequilla 8, @papamasala, @sc
Benne Dosa = @dosa, mantequilla 25, @papamasala, @sc
Cheese Dosa = @dosa, queso 70, @sc
Paneer Dosa = @dosa, paneer 80, cebolla 25, especias 3, @sc
Huevo Dosa = @dosa, huevo 2, cebolla 15, especias 1, @sc
Pollo Tikka Dosa = @dosa, pollo 110, cebolla 25, especias 4, @sc
Mutton Dosa = @dosa, cordero 110, cebolla 30, tomate 25, especias 4, @sc
Onion Dosa Vada Combo = @dosa, cebolla 60, @vada1*2, @sc
Rava Dosa = @rava, @sc
Onion Rava dosa = @rava, cebolla 50, @sc
Masala Rava Dosa = @rava, @papamasala, @sc
Uttapam = @dosa, cebolla 40, tomate 30, aji_verde 3, cilantro 2, @sc
Onion Uttappam = @dosa, cebolla 70, cilantro 2, @sc
Idli with Sambar and Chutney = arroz_grano 70, urad 25, sal 1, @sc
Idli Combo (Idlis + Vada) = arroz_grano 70, urad 25, sal 1, @vada1, @sc
Plain Medu Vada con Sambar y Chutney (2 Vadas) = @vada1*2, @sc
Sambar Medu Vada con Sambar y Chutney (2 Vadas) = @vada1*2, @sambar, @sc
Dahi Vada = @vada1*2, yogur 150, azucar 5, tamarindo 5, especias 1
Poori Masala (3 Qty) = harina 100, aceite 35, @papamasala
Mirchi-The Aroma Buffet = pollo 200, cordero 50, paneer 40, papa 100, arroz_basmati 90, @gravy, @naan, @ensalada, yogur 40, gulab 1, toor 30
Meena Birthday Spl Buffet = pollo 200, cordero 50, paneer 40, papa 100, arroz_basmati 90, @gravy, @naan, @ensalada, yogur 40, gulab 1, toor 30
Buffet Kids = pollo 100, papa 60, arroz_basmati 50, @naan, tomate 40, cebolla 40, aceite 10, especias 2, gulab 1
Menú para Niños = pollo 150, papa_frita 180, aceite 30, harina 15, sal 2
Gulab Jamun = gulab 2, azucar 25
Kulfi = kulfi 1
Halwa - Zanahoria = zanahoria 150, leche 100, azucar 30, mantequilla 15, castana 8, pasas 5
Mix Raita = yogur 150, pepino 30, tomate 20, cebolla 20, especias 1, cilantro 2
Onion Riata = yogur 150, cebolla 40, especias 1, cilantro 2
Sashimi de Salmon = salmon 150, soya 15, wasabi 3, jengibre 8
Ceviche = salmon 80, camaron 80, @ceviche
Ceviche Classic = pescado 170, @ceviche
Ceviche Salmon = salmon 170, @ceviche
Ceviche Mixto = salmon 90, camaron 80, @ceviche
Arrollado Primavera = arrollado 4, aceite 30, soya 15
Pollo Tempura = pollo 180, @tempura, @acevichada
Camarón Tempura = camaron 130, @tempura, @acevichada
Gyosas = gyoza 6, aceite 8, soya 15
Festival de gyosas = gyoza 15, aceite 20, soya 30
Lomo Saltado = vacuno 180, cebolla_morada 80, tomate 80, papa_frita 150, arroz_grano 80, soya 20, vinagre 8, aceite 40, cilantro 4, ajo 4
Tallarían lomo saltado = vacuno 160, fideos 130, cebolla_morada 80, tomate 80, soya 20, vinagre 8, aceite 25, cilantro 4, ajo 4
Tallarín Saltado = pollo 120, fideos 130, cebolla_morada 60, tomate 60, pimenton 30, soya 20, aceite 25, ajo 4
Ají de Gallina = pollo 160, aji_amarillo 35, leche 100, pan 40, cebolla 50, queso_fresco 15, papa 100, arroz_grano 80, huevo 0.5, aceituna 8, aceite 15, ajo 4
Causa Limeña = papa 220, aji_amarillo 20, pollo 80, mayonesa 40, palta 50, limon 25, huevo 0.5, aceituna 8, aceite 10
Papa a la Huancaina = papa 220, queso_fresco 60, aji_amarillo 25, leche 60, pan 15, aceite 20, huevo 0.5, aceituna 8, lechuga 15
Sushi - 10 Piezas = -
Sushi - 20 Piezas Opción 1 = @rc, @env_palta, @rp, @env_panko
Sushi - 20 Piezas Opción 2 = @rc, @env_palta, @rs, @env_sesamo
Sushi - 30 Piezas Opción1 = @rc, @env_palta, @rs, @env_sesamo, @rp, @env_panko
Sushi - 30 Piezas Opción 2 = @rc*2, @env_palta, @env_salmon, @rs, @env_panko
Sushi - 40 Piezas Opción 1 = @rp, @env_palta, @rp, @env_panko, @rs, @env_cibulette, @rc, @env_panko
Sushi - 40 Piezas Opción 2 = @rs*2, @env_palta, @env_salmon, @rc*2, @env_palta, @env_queso
Sushi - 50 Piezas = @rp*2, @env_panko, @env_sesamo, @rc*2, @env_palta, @env_queso, @rs, @env_panko
Sushi - 60 Piezas = @rc*2, @env_palta, @env_salmon, @rp*2, @env_queso, @env_panko, @rk, @env_panko, @rs, @env_sesamo
Sushi - 80 Piezas = @rc*3, @env_palta, @env_panko, @env_salmon, @rp*3, @env_queso, @env_panko*2, @rs, @env_sesamo, @rk, @env_panko
Sushi - 100 Piezas = @rc*3, @env_palta, @env_panko, @env_salmon, @rs*2, @env_salmon, @env_palta, @rk*2, @env_panko, @env_sesamo, @rp*3, @env_queso, @env_panko*2
Sushi - Acevichado 10 Pzs = @roll, camaron 60, @tempura, palta 60, @acevichada
Sushi - Hand Roll Pollo = @handroll, pollo 50
Sushi - Hand Roll Cameron = @handroll, camaron 45
Sushi - Hand Roll Salmon = @handroll, salmon 45
Sushi - Hand Roll Kanikama = @handroll, kanikama 40
Sushi - Hand Roll Champiñón = @handroll, champinon 40
Salsa Spicy = mayonesa 25, ketchup 10
Salsa Acevichada = @acevichada
Queso crema = queso_crema 30
Jenjebre = jengibre 15
Wasabi = wasabi 5
Gohan M Solo = @gohan_m
Gohan M + Bebida = @gohan_m
Gohan M + 5 Roll + Bebida = @gohan_m
Gohan L Solo = @gohan
Gohan L + Bebida = @gohan
Gohan L + 5 Roll + Bebida = @gohan
Gohan XL Solo = @gohan_xl
Gohan XL + Bebida = @gohan_xl
Gohan XL + 5 Roll + Bebida = @gohan_xl
Gohan Combo 1 - 2 Gohan M, 2 Bebidas = @gohan_m*2
Gohan Combo 2 - 2 Gohan L, 2 Bebidas = @gohan*2
Gohan Combo 3 - 3 Gohan L, 1 Bebida 1.5ltr = @gohan*3
Gohan L Promo 1 - 1 Gohan L,10 Pzs Roll, 1 Bebida = @gohan
Gohan M Promo 2 - 2 Gohan M, 10 Pzs Roll, 2 Bebidas 330ml = @gohan_m*2
Gohan L Promo 3 - 2 Gohan L, 10 Pzs Roll, 2 Bebidas 330ml = @gohan*2
Gohan L Promo 4 - 3 Gohan L, 15 Pzs Roll, 1 Bebida 1.5ltr = @gohan*3
Coca Cola Original 350ml = coca 1
Coca Cola Zero 350ml = coca_zero 1
Fanta Original 350ml = fanta 1
Fanta Zero 350ml = fanta_zero 1
Sprite Original 350ml = sprite 1
Sprite Zero 350ml = sprite_zero 1
Pepsi 330ml = pepsi 1
Pepsi Zero 330ml = pepsi_zero 1
Crush 330ml = crush 1
Coca Cola Original 1.5 Lts. = coca15 1
Coca Cola Zero 1.5 Lts. = coca_zero15 1
Fanta Original 1.5 Lts. = fanta15 1
Fanta Zero 1.5 Lts. = fanta_zero15 1
Sprite Original 1.5 Lts. = sprite15 1
Sprite Zero 1.5 Lts. = sprite_zero15 1
Schweppes Ginger Ale = ginger 1
Canadá Dry Ginger Ale = ginger 1
Agua Tonica Canadáy Dry = tonica 1
Agua sin Gas = agua 1
Agua con Gas = agua_gas 1
Red Bull = redbull 1
Red Bull Yellow = redbull_yellow 1
Coffee = cafe 10, leche 50, azucar 5
Filter Kaapi (Madras Filter Coffee) = cafe 15, leche 120, azucar 10
Masala Chai Latte (Té sabor India) = te 5, leche 150, azucar 10, jengibre 3, especias 1
Masala Chai Sin Leche (Té sabor India) = te 5, azucar 10, jengibre 3, especias 1
Mango Lassi = yogur 150, pulpa_mango 100, leche 50, azucar 15
Fruitilla Lassi = yogur 150, pulpa_frutilla 100, leche 50, azucar 15
Rose Lassi = yogur 200, leche 50, azucar 25
Salted Lassi = yogur 200, sal 2, especias 1
Limonada = limon 120, azucar 25, menta 3
Juegos Embotellado = jugo_botella 1
Jugo de Frambuesa = pulpa_frambuesa 120, azucar 15
Jugo de Mango = pulpa_mango 120, azucar 10
Jugo de Narajana = naranja 450
Jugo de Frutilla = pulpa_frutilla 120, azucar 15
Jugo de Piña = pulpa_pina 120, azucar 10
Jugo de Maracuya = pulpa_maracuya 80, azucar 25
Jugo de Chirimoya = pulpa_chirimoya 120, azucar 10
Kunstmann Torobayo = kunstmann 1
Kumnsmann Sin Alcohol = kunstmann_sin 1
Austral Calafate = calafate 1
Patagonia Hoppy Lager = hoppy 1
Heineken - Botella = heineken 1
Heineken Sin Alcohol = heineken_sin 1
Corona - Botella = corona 1
Corona sin Alcohol = corona_sin 1
Budweiser -Botella = budweiser 1
Stella Artois -Botella = stella 1
Schop Stella o Bud 500cc = schop 500
Schop Cerveza 2x1 = schop 1000
2x1 Schop Stella o Bud 500ml = schop 1000
Kunstmann Torobayo Schop 500ml = schop_kunst 500
Kunstmann Torobayo Schop 330ml = schop_kunst 330
2x1 Schop Kunstmann Torobayo 330ml = schop_kunst 660
2x1 Cerveza Botella 330ml = budweiser 2
Michelada = corona 1, limon 60, sal 3
Vino Reserva Red Blend = v_blend 1
Vino Gran Reserva Carmenere = v_gr 1
Carmen Gran Reserva Carmenere = v_carmen 1
Casillero del Diablo = v_casillero 1
Espumante Undurraga Brut = v_undurraga 1
Espumante Viñamar Brut 750cc = v_vinamar 1
Vino Tinto Tarapaca Gran Reserva Carmenere = v_tarapaca 1
Vino Blanco Castillo de Molina Gran Reserva Sauvignon Blanc Botella = v_molina_b 1
Vino Tinto Castillo Molina Gran Reserva Carmenere = v_molina_t 1
Vino Blanco Leyda Reserva Chardonnay Botella = v_leyda_b 1
Vino Tinto Leyda Reserva Carmenere = v_leyda_t 1
Vino Tinto Koyle Gran Reserva Carmenere = v_koyle 1
Vino Tinto Koyle Organico Gran Reserva Carmenere = v_koyle_org 1
Vino Blanco Reserva Sauvignon Blanc Botella = v_sb 1
Vino Misiones de Rengo 375cc = v_rengo 1
Copa de Vino Tinto = vino_tinto 150
Copa de Vino Blanco = vino_blanco 150
Copa de Espumante = espumante 150
Glenfiddich 12 - Large = glenfiddich 60
Glenfiddich 12 - Botella 750ml = glenfiddich 750
Johny Walker Red Label Large = red_label 60
Jack Daniel - Large = jack 60
Chivas Regal = chivas 60
Red Label Shot = red_label 45
Black Label Shot = black_label 45
Vodka Shot 90ml = vodka 90
Bacardi Rum = ron 60
Ron Viejo de Caldas = ron_caldas 60
Gin = -
Gin Tonic = tonica 1, limon 15
Tropical Gin = pulpa_maracuya 40, redbull_yellow 1
2x1 Gin Tonic = gin 120, tonica 2, limon 30
2x1 Gin Tropical = gin 120, pulpa_maracuya 80, redbull_yellow 2
Pisco Sour Tradicional = pisco35 75, @sour
Pisco Sour Catedral = pisco35 150, @sour*2
Pisco Sour Mango = pisco35 75, pulpa_mango 40, limon 50, azucar 15
Pisco Sour Miel y Jengibre = pisco35 75, limon 75, miel 20, jengibre 5
2x1 Pisco Sour = pisco35 150, @sour*2
Piscola 35° = pisco35 90, coca 1
Piscola 40° = pisco40 90, coca 1
Mojito = @mojito
2x1 Mojito = @mojito*2
Mojito Ramazzotti = ramazzotti 60, menta 8, limon 60, azucar 15, soda 120
Ramazzotti Spritz = ramazzotti 60, espumante 90, soda 30
2x1 Ramazzotti Spritz = ramazzotti 120, espumante 180, soda 60
Aperol Spritz = aperol 60, espumante 90, soda 30
Martini = gin 30, vermut 30, campari 30
Daiquiri = ron 60, limon 60, azucar 20, pulpa_frutilla 40
Tequila Margarita = tequila 60, triple_sec 30, limon 60, sal 2
Piña Colada = ron 60, pulpa_pina 90, leche_coco 60, azucar 10
Red Bull Rascal = gin 60, redbull 1
Love Failure Punch = pisco35 60, pulpa_frutilla 60, menta 5, limon 30
Sarakku Sundae = vodka 45, kahlua 30, crema 40, helado 60
Mint-u Mentos = crema_menta 30, amaretto 30, limon 40
Gethu Shots = red_label 30, licor_manzana 20, cassis 15
Choco Mama Special = baileys 45, licor_choco 30, kahlua 30, leche 60
Red Alert Romance = ron 60, pulpa_frutilla 60, licor_cereza 20
Madras Mojito = @mojito, corona 1
Local Don Mix = tequila 30, gin 30, pulpa_mango 40, pulpa_maracuya 30, limon 30, azucar 10, curacao 15
Kuthu Light Punch = vodka 30, gin 30, pulpa_pina 60, naranja 150, granadina 15
Sunrise Splash = pulpa_pina 50, naranja 200, pulpa_mango 50
Red Velvet Crush = arandano 50, pulpa_frutilla 60, limon 30, azucar 15
Apple Berry Burst = jugo_manzana 200, arandano 40
Virgin Piña Colada = pulpa_pina 100, leche_coco 80, azucar 10
Virgin Mojito Clásico = limon 60, menta 8, sprite_zero 1
Cherry Bomb Fizz = ginger 1, granadina 20, cereza 15
Sunset Kiss = naranja 200, pulpa_pina 60, granadina 15
Manga-Rita Virgin = pulpa_mango 80, limon 30, naranja 120, granadina 10
Delivery Charges = -
Descorche = -
Test Item 1 = -
Test Item 2 = -`;

/** Choices of a dish (Gohan ingredients, rolls, drinks included in a promo). Drinks sold on their own use their dish. */
const OPTIONS = `
Aceite de sésamo = aceite_sesamo 5
Albahaca = albahaca 5
Alcachofa = alcachofa 40
Alcaparra = alcaparra 10
Cebolla morada = cebolla_morada 25
Cebollín = cebollin 10
Champinones = champinon 35
Choclo = choclo 35
Ciboulette = ciboulette 5
Jengibre = jengibre 10
Kanikama = kanikama 40
Lechuga = lechuga 25
Mani = mani 15
Masago = masago 10
Nori = nori 0.5
Palmito = palmito 40
Palta = palta 60
Pepino = pepino 40
Pollo crispy = pollo 60, panko 15, harina 8, aceite 15
Pollo natural = pollo 60
Pollo teriyaki = pollo 60, teriyaki 15
Queso crema = queso_crema 30
Salmón = salmon 55
Salsa spicy = mayonesa 20, ketchup 8
Tomate = tomate 40
Wasabi = wasabi 4
Camarón = camaron 50
Tempura Camarón = camaron 50, harina 15, maicena 4, aceite 15
Camarón tempura = camaron 50, harina 15, maicena 4, aceite 15
10 Roll Tempura Cameron = @rc, @env_panko
10 Roll Tempura Pollo = @rp, @env_panko
10 Roll Tempura Salmon = @rs, @env_panko
10 Env. Palta = @rc, @env_palta
10 Env. Salmon = @rc, @env_salmon
5 Roll Tempura Cameron = @rc*0.5, @env_panko*0.5
5 Roll Tempura Pollo = @rp*0.5, @env_panko*0.5
5 Roll Tempura Salmon = @rs*0.5, @env_panko*0.5
Cerveza Schop 350ml = schop 350
Heineken = heineken 1
Stella Artois = stella 1
Budweiser = budweiser 1
Corona = corona 1
Canada Dry = ginger 1
Extra Sambar = @sambar
No = -
Naranja = naranja 150
Fruitilla = pulpa_frutilla 40
Mango = pulpa_mango 40
Bombay Sapphire 40° = bombay 60
Beefeater Gin Dry 40° = beefeater 60
Tanqueray Gin London Dry 47.3° = tanqueray 60
No Picante = -
Picante Full = -
Picante Medio = -
Picante Sauve = -`;

export type SeedIngredient = { key: string; name: string; nameEn: string; unit: string; category: string };
export type SeedRecipe = { kind: "dish" | "option"; name: string; lines: [ingredient: string, qty: number][] };

export function seedIngredients(): SeedIngredient[] {
  return Object.entries(INGREDIENTS).flatMap(([category, text]) => text.trim().split("\n").map((l) => {
    const [key, name, nameEn, unit] = l.split("|");
    return { key, name, nameEn, unit, category };
  }));
}

function expand(text: string, times: number, into: Map<string, number>, depth = 0) {
  if (text === "-") return into;
  if (depth > 5) throw new Error(`Receta circular: ${text}`);
  for (const piece of text.split(",").map((x) => x.trim())) {
    const part = /^@(\w+)(?:\*([\d.]+))?$/.exec(piece), line = /^(\w+) ([\d.]+)$/.exec(piece);
    if (part && PARTS[part[1]]) expand(PARTS[part[1]], times * Number(part[2] ?? 1), into, depth + 1);
    else if (line) into.set(line[1], (into.get(line[1]) ?? 0) + Number(line[2]) * times);
    else throw new Error(`Receta mal escrita: ${piece}`);
  }
  return into;
}

export function seedRecipes(): SeedRecipe[] {
  return ([["dish", DISHES], ["option", OPTIONS]] as const).flatMap(([kind, text]) => text.trim().split("\n").map((l) => {
    const at = l.indexOf(" = ");
    return { kind, name: l.slice(0, at), lines: [...expand(l.slice(at + 3), 1, new Map())].map(([k, n]): [string, number] => [k, Math.round(n * 100) / 100]) };
  }));
}
