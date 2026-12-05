/* The headers and the light / dark button.
   Pointing at a header only shows its water line (dot.js). Clicking it opens its section
   and the fin swims over. Clicking it again, clicking elsewhere or pressing Escape closes
   it. (The click sound is the same for every button: click.js.) */
(() => {
    const root = document.documentElement;
    const items = [...document.querySelectorAll(".item")];
    const phone = matchMedia("(max-width: 760px)");
    const params = new URLSearchParams(location.search);

    /* ------------------------------------------------------------ the headers */
    let open = null;

    function show() {
        for (const item of items) {
            const mine = item.dataset.id === open;
            item.classList.toggle("open", mine);
            item.querySelector(".head").setAttribute("aria-expanded", String(mine));
        }
        document.body.classList.toggle("reading", open !== null);
        settle();
    }

    // text near the bottom of the window sits a little higher, just enough to stay in view.
    // (hidden panels too: they would otherwise give the page a scrollbar)
    function settle() {
        // and above the note about hardware acceleration, where there is one
        const note = document.querySelector(".accel:not(.copy)");
        const floor = note ? note.getBoundingClientRect().top - 8 : innerHeight - 20;
        for (const item of items) {
            const panel = item.querySelector(".panel");
            panel.style.top = "";
            if (phone.matches) continue;
            const bottom = item.getBoundingClientRect().top + panel.offsetTop + panel.offsetHeight;
            const spill = bottom - floor;
            // (but never so high that it starts above the window)
            if (spill > 0) panel.style.top = `${Math.max(12 - item.getBoundingClientRect().top, panel.offsetTop - Math.ceil(spill))}px`;
        }
    }

    /** Opens a section, or none. */
    function go(id) {
        if (id === open) return;
        open = id;
        show();
    }

    for (const item of items) {
        const id = item.dataset.id;
        item.querySelector(".head").addEventListener("click", () => go(open === id ? null : id));
    }
    document.addEventListener("click", (e) => {
        if (e.target.closest?.(".item, .theme, .bottle, .note, .peek")) return;
        go(null);
    });
    document.addEventListener("keydown", (e) => {
        if (e.key !== "Escape") return;
        document.activeElement?.blur();
        go(null);
    });

    /* ------------------------------------------------------------ the light / dark button */
    const toggle = document.querySelector(".theme");
    const icon = (name, paths) => `<svg class="${name}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
    // by day it shows the moon (press for night), by night the sun; the page picks which
    toggle.innerHTML =
        icon("moon", '<path d="M20.2 14.8A8.8 8.8 0 0 1 9.2 3.8a8.8 8.8 0 1 0 11 11Z"/>') +
        icon("sun", '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/>');

    function label() {
        toggle.setAttribute("aria-label", root.dataset.theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    }
    toggle.addEventListener("click", () => {
        root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
        try {
            localStorage.setItem("theme", root.dataset.theme);
        } catch {}
        label();
        document.dispatchEvent(new Event("lookchange"));
    });

    addEventListener("resize", show);
    document.fonts?.ready.then(settle);

    label();
    // ?open=projects starts with a section open (the old /projects address lands here)
    open = items.some((i) => i.dataset.id === params.get("open")) ? params.get("open") : null;
    show();
})();
