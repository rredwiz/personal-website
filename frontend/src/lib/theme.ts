/**
 * Runs before anything paints (an inline script in the page's head): light unless they
 * chose otherwise, and the opening plays (the headers wait, out of sight, for it) unless
 * they prefer less motion. The light / dark button saves its choice under the same key
 * (public/sea/ui.js).
 */
export const BEFORE_PAINT = `(() => {
    let saved = null;
    try { saved = localStorage.getItem("theme"); } catch {}
    const query = new URLSearchParams(location.search);
    document.documentElement.dataset.theme = (query.get("theme") || saved) === "dark" ? "dark" : "light";
    const skip = matchMedia("(prefers-reduced-motion: reduce)").matches || query.get("intro") === "0" || query.has("t") || query.has("wave") || query.has("open");
    if (!skip) {
        document.documentElement.classList.add("intro");
        // if anything goes wrong, never leave the page without its words
        setTimeout(() => document.documentElement.classList.remove("intro"), 7000);
    }
})();`;
