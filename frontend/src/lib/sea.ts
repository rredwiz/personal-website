/**
 * The sea behind the page and everything that moves with it: plain scripts in
 * public/sea, which share what they need through `window.SeaParts` and `window.SEA`.
 * The order matters.
 */
export const SEA_SCRIPTS = [
    "click", // the sound a button makes
    "ui", // the headers and the light / dark button
    "race", // "race me"
    "turn", // words changing as the light / dark wave passes
    "core", // graphics card helpers
    "ocean", // waves and ripples
    "models", // the shark and the bottle
    "shade", // shaders
    "budget/budget", // the light version, for no graphics card
    "sea", // puts the sea on the page
    "dot", // the fin beside the open header
    "bottle", // a note for those who stay
].map((name) => `/sea/${name}.js`);
