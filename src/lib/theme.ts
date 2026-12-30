// Dark or white mode. Dark until the person chooses white with the sun button (components/Theme). Colours: app/globals.css
export const THEME_KEY = "theme";
/** Colour of the phone's status bar in each mode. */
export const THEME_BAR = { dark: "#000000", light: "#ffffff" } as const;

/** Runs before the page is drawn, so a person in white mode never sees a black flash. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="light"){document.documentElement.dataset.theme="light";var m=document.querySelector('meta[name="theme-color"]');if(m)m.content="${THEME_BAR.light}"}}catch(e){}`;
