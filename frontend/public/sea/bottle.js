/* A message in a bottle, for people who stay. After a minute on the page (time spent with
   it in view) a bottle floats in; clicking it opens a note, and sending the note sets the
   bottle drifting off. The sea draws the bottle itself (sea.js).

   The note is posted to the site's backend, which emails it on (backend/src/apis/bottle.py).
   The page says where that is, in the note's data-api.

   For trying it out: ?bottle brings it in straight away. */
(() => {
    const params = new URLSearchParams(location.search);
    const button = document.querySelector(".bottle");
    const note = document.querySelector(".note");
    const words = note.querySelector("textarea");
    const trap = note.querySelector(".web");
    const status = note.querySelector(".status");
    const send = note.querySelector('[type="submit"]');
    const thanks = document.querySelector(".thanks");
    if (!window.SEA?.bottle) return; // no sea, no bottle

    const STAY = 60; // seconds
    const API = note.dataset.api;
    const remember = {
        get: (key) => {
            try {
                return sessionStorage.getItem(key);
            } catch {
                return null;
            }
        },
        set: (key, value) => {
            try {
                sessionStorage.setItem(key, value);
            } catch {}
        },
    };
    let following = 0;

    // the button rides over the bottle wherever the sea has put it
    function follow() {
        const at = window.SEA.bottle.where();
        const there = at.state === "here" || at.state === "arriving";
        button.hidden = !there;
        if (there) {
            const left = `${Math.round(at.x)}px`, top = `${Math.round(at.y)}px`;
            if (button.style.left !== left) button.style.left = left;
            if (button.style.top !== top) button.style.top = top;
        }
        if (at.state !== "gone") following = requestAnimationFrame(follow);
    }

    function arrive() {
        if (remember.get("bottle") === "sent") return;
        window.SEA.bottle.arrive();
        cancelAnimationFrame(following);
        follow();
    }

    // a section and the note can be open at once, so the note keeps out of the section's way
    const reading = () => document.querySelector(".item.open .sheet")?.getBoundingClientRect() ?? null;
    const covers = (box, left, top) =>
        box !== null && left < box.right + 12 && left + note.offsetWidth > box.left && top < box.bottom + 12 && top + note.offsetHeight > box.top;

    function place() {
        const at = window.SEA.bottle.where();
        const wide = note.offsetWidth, tall = note.offsetHeight;
        // past the headers and the column their text opens in
        const clear = document.querySelector(".heads").getBoundingClientRect().right + 16;
        let left = at.x - wide - 90, top = at.y - 50; // beside the bottle
        if (left < clear) {
            // no room beside it: put it underneath
            left = Math.min(innerWidth - wide - 16, Math.max(clear, at.x - wide / 2));
            top = at.y + 48;
        }
        top = Math.max(70, Math.min(innerHeight - tall - 16, top));
        const box = reading();
        if (covers(box, left, top)) top = box.top - tall - 12 >= 16 ? box.top - tall - 12 : Math.min(innerHeight - tall - 8, box.bottom + 12);
        note.style.left = `${left}px`;
        note.style.top = `${top}px`;
    }
    // move only if something now sits under the note
    function makeRoom() {
        if (!note.classList.contains("open")) return;
        const here = note.getBoundingClientRect();
        if (covers(reading(), here.left, here.top)) place();
    }

    function open() {
        place();
        note.classList.add("open");
        setTimeout(() => words.focus({ preventScroll: true }), 130);
    }
    const shut = () => {
        note.classList.remove("open");
        status.textContent = "";
        words.blur();
    };

    /** Posts the note. Returns "" when it has gone, or a short line saying why not. */
    async function post(message) {
        try {
            const reply = await fetch(`${API}/bottle`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ message, website: trap.value }),
                signal: AbortSignal.timeout(15000),
            });
            if (reply.ok) return "";
            return reply.status === 429 ? "that's a lot of bottles. try again later." : "it didn't send. try again in a bit.";
        } catch {
            return "it didn't send. try again in a bit.";
        }
    }

    button.addEventListener("click", open);
    for (const head of document.querySelectorAll(".head")) head.addEventListener("click", makeRoom); // runs after ui.js has opened it
    addEventListener("resize", () => note.classList.contains("open") && place());
    for (const [type, on] of [["pointerenter", true], ["pointerleave", false], ["focus", true], ["blur", false]]) button.addEventListener(type, () => window.SEA.bottle.hover(on));
    note.querySelector(".shut").addEventListener("click", shut);
    note.addEventListener("keydown", (e) => {
        e.stopPropagation(); // typing is for the note, not the page
        if (e.key === "Escape") shut();
    });
    note.addEventListener("click", (e) => e.stopPropagation()); // a click in the note keeps the headers as they are
    note.addEventListener("submit", async (e) => {
        e.preventDefault();
        const message = words.value.trim();
        if (!message) return words.focus();
        send.disabled = true;
        status.textContent = "sending…";
        const trouble = await post(message);
        send.disabled = false;
        if (trouble) {
            status.textContent = trouble; // the words stay put, to try again
            return;
        }
        const at = window.SEA.bottle.where();
        shut();
        remember.set("bottle", "sent");
        window.SEA.bottle.leave();
        words.value = "";
        thanks.textContent = "off it goes. thanks for stopping by.";
        thanks.style.left = `${Math.max(280, Math.min(innerWidth - 320, at.x - 150))}px`;
        thanks.style.top = `${at.y + 40}px`;
        setTimeout(() => thanks.classList.add("on"), 400);
        setTimeout(() => thanks.classList.remove("on"), 4200);
    });

    /* ------------------------------------------------------------ waiting a minute */
    if (params.has("bottle")) {
        setTimeout(arrive, 600);
        return;
    }
    let stayed = Number(remember.get("stayed")) || 0; // a reload does not start again
    const clock = setInterval(() => {
        if (document.visibilityState !== "visible") return; // a tab left in the background does not count
        stayed += 1;
        remember.set("stayed", stayed);
        // after a reload the minute is already up: let the opener finish first
        if (stayed >= STAY && !document.documentElement.classList.contains("intro")) {
            clearInterval(clock);
            arrive();
        }
    }, 1000);
})();
