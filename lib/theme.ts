export const KEY = "theme";

/* Dark or light: the visitor's choice, else dark in the evening, else what their system says. It runs in the browser
   because the hours are the visitor's clock, inline before the first paint so the page never flashes light then dark.
   Written out as text for that, so it uses nothing from outside itself. */
export function applyTheme() {
  try {
    let t = localStorage.getItem("theme");
    if (t !== "dark" && t !== "light") {
      const h = new Date().getHours();
      t = h >= 19 || h < 7 ? "dark" : null;
    }
    if (t) document.documentElement.dataset.theme = t;
  } catch {}
}
