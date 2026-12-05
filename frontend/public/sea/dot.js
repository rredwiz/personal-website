/* The fin beside the open header, and the water line that waits wherever you point.

   Pointing at a header runs a little water line out beside it, level with the middle of the
   word. Clicking sends the fin there: it goes under where it was, a run of bubbles crosses
   under the words, and the new line settles lower to make room as the fin comes up with a
   splash. Closing the open section sinks it, and the line goes back up. */
(() => {
    const root = document.documentElement;
    const heads = document.querySelector(".heads");
    const canvas = document.body.appendChild(document.createElement("canvas"));
    canvas.className = "dot";
    canvas.setAttribute("aria-hidden", "true");
    const ctx = canvas.getContext("2d");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const points = matchMedia("(hover: hover)"); // a finger has no "pointing at"

    const PAD = 60; // the canvas reaches past the headers so splashes are not cut off
    const PX = 2; // one art pixel, in css pixels
    const MOVE = 0.56; // seconds from one header to the next
    const FIN = ["......#", ".....##", "....###", "...####", "..#####", ".######", "#######"];
    const INK = ["#000", "#fff"];
    // where the water line sits, measured down from the middle of the word
    const ALONE = -1; // by itself: level with the middle
    const UNDER_FIN = 6; // with the fin standing on it: lower, so the two together are level
    let width = 0, height = 0;

    function size() {
        const dpr = devicePixelRatio || 1;
        width = heads.offsetWidth + PAD * 2;
        height = heads.offsetHeight + PAD * 2;
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    /* ------------------------------------------------------------ small tools */
    const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
    const lerp = (a, b, k) => a + (b - a) * k;
    const mix = (a, b, k) => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });
    const inOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    const back = (k) => 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2); // overshoots, then settles
    const snap = (v) => Math.round(v / PX) * PX;
    const pixel = (x, y, n = 1) => ctx.fillRect(snap(x - (n * PX) / 2), snap(y - (n * PX) / 2), n * PX, n * PX);
    const bezier = (a, b, c, d, k) => {
        const u = 1 - k;
        return { x: u * u * u * a.x + 3 * u * u * k * b.x + 3 * u * k * k * c.x + k * k * k * d.x, y: u * u * u * a.y + 3 * u * u * k * b.y + 3 * u * k * k * c.y + k * k * k * d.y };
    };
    const random = (seed) => {
        const s = Math.sin(seed * 91.345) * 47453.5453;
        return s - Math.floor(s);
    };

    /** Where the fin belongs for a header: just after its words. */
    function anchor(item) {
        const range = document.createRange();
        range.selectNodeContents(item.querySelector(".head"));
        const words = range.getBoundingClientRect();
        const box = canvas.getBoundingClientRect();
        return { x: words.right - box.left + 12, y: words.top + words.height / 2 - box.top };
    }
    /** Where on a header's row the fin and its line go. */
    const spot = (header) => {
        const at = anchor(header);
        return { x: at.x + 3, y: at.y };
    };

    /* ------------------------------------------------------------ the drawing */
    // the water line at height `line`, run out from the left as `shown` goes from 0 to 1
    function water(x, line, shown, now) {
        for (let i = -3; i <= 9; i++) {
            if ((i + 4) / 13 > shown) break;
            const lift = Math.round(Math.sin(now / 200 + i * 1.1) * 0.6) * PX;
            if ((i + 20) % 4 !== 3) ctx.fillRect(snap(x - 7) + i * PX, line + lift, PX, PX);
        }
    }
    // the fin standing on `line`; `sunk` pushes it down, and what is below the line is hidden
    function fin(x, line, sunk, now) {
        const bob = sunk ? 0 : Math.round(Math.sin(now / 260)) * PX;
        FIN.forEach((row, j) => {
            [...row].forEach((c, i) => {
                const py = line - (FIN.length - j) * PX + sunk + bob;
                if (c === "#" && py < line) ctx.fillRect(snap(x - 7) + i * PX, py, PX, PX);
            });
        });
    }
    function splash(p, since, count, power, seed) {
        if (still || since < 0 || since > 0.5) return;
        const before = ctx.globalAlpha;
        for (let i = 0; i < count; i++) {
            const angle = -Math.PI / 2 + (random(seed + i) - 0.5) * 2.4;
            const speed = power * (0.5 + random(seed + i * 7));
            ctx.globalAlpha = clamp((0.5 - since) / 0.2);
            pixel(p.x + Math.cos(angle) * speed * since, p.y + Math.sin(angle) * speed * since + 240 * since * since);
        }
        ctx.globalAlpha = before;
    }

    /* ------------------------------------------------------------ keeping time */
    let item = null; // the open header
    let on = null; // the header the fin is on or heading to (kept while it sinks)
    let left = null; // the header it can be seen leaving, if it was up when it set off
    let from = null; // where the swim under the words begins
    let started = -1e9, born = -1e9, died = -1e9, last = 0;
    const lines = new Map(); // header -> its water line: { shown, alpha, level }
    let wave = null; // where the light / dark wave is, while there is one
    document.addEventListener("wavestep", (e) => (wave = e.detail));

    const progress = (now) => (still ? 1 : clamp((now - started) / 1000 / MOVE));
    /** The height of a header's water line: level 0 is by itself, 1 is under the fin. */
    const surface = (header) => snap(anchor(header).y + lerp(ALONE, UNDER_FIN, inOut(lines.get(header)?.level ?? 1)));

    function pointedAt() {
        const focused = document.activeElement;
        if (focused?.matches?.(".head:focus-visible")) return focused.closest(".item");
        return points.matches && !root.classList.contains("intro") ? heads.querySelector(".item:hover") : null;
    }

    // a header was opened, another one was, or the open one was closed
    function change(open, now) {
        const up = item !== null && progress(now) > 0.82; // can the fin be seen?
        if (open) {
            if (item) {
                // set off from wherever it has got to
                left = up ? on : null;
                from = progress(now) < 1 && from ? mix(from, spot(on), inOut(progress(now))) : spot(on);
                started = still ? -1e9 : now;
            } else {
                left = from = null;
                started = -1e9;
                born = now;
            }
            on = open;
        } else if (up) died = now;
        else on = null; // closed before it came up: nothing to sink
        item = open;
    }

    // each water line: where it should be, and how it gets there
    function update(now, dt) {
        const under = pointedAt();
        const toward = (value, goal, seconds) => (still ? goal : value + clamp(goal - value, -dt / seconds, dt / seconds));
        for (const header of new Set([...lines.keys(), item, under])) {
            if (!header) continue;
            let alpha = 0, level = 0;
            if (header === item) {
                // it settles as the fin gets there
                alpha = 1;
                level = progress(now) > 0.55 ? 1 : 0;
            } else if ((item && header === left && progress(now) < 0.2) || (!item && header === on && now - died < 120)) {
                alpha = 1; // stays a moment for the fin to go into
                level = 1;
            } else if (header === under) alpha = 0.75;

            let line = lines.get(header);
            if (!line) {
                if (!alpha) continue;
                lines.set(header, (line = { shown: 0, alpha, level: 0 }));
            }
            line.shown = still ? 1 : Math.min(1, line.shown + dt / 0.2);
            if (alpha) {
                line.alpha = alpha;
                line.level = toward(line.level, level, 0.18);
            } else {
                line.alpha = toward(line.alpha, 0, 0.16); // fades where it is
                if (line.alpha <= 0) lines.delete(header);
            }
        }
    }

    let blank = false; // true while there is nothing on the canvas
    function frame(ms) {
        requestAnimationFrame(frame);
        const now = ms ?? performance.now();
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        const box = heads.getBoundingClientRect();
        canvas.style.left = `${box.left - PAD}px`;
        canvas.style.top = `${box.top - PAD}px`;

        const open = heads.querySelector(".item.open");
        if (open !== item) change(open, now);
        update(now, dt);
        if (blank && !on && !lines.size) return;
        blank = !on && !lines.size;

        const paint = (ink) => {
            ctx.fillStyle = ink;
            for (const [header, line] of lines) {
                ctx.globalAlpha = line.alpha;
                water(spot(header).x, surface(header), line.shown, now);
            }
            ctx.globalAlpha = 1;
            if (!on) return;
            const to = spot(on);
            if (!item) {
                // closed: it sinks away
                const gone = (now - died) / 200;
                if (gone < 1) fin(to.x, surface(on), snap(clamp(gone) * 14), now);
                splash({ x: to.x, y: to.y + 4 }, (now - died) / 1000, 7, 55, 31);
                return;
            }
            const k = progress(now);
            if (k < 1) return swim(to, k, now);
            // arrived (or first called up out of its line): it rises and splashes
            const risen = still ? 1 : back(clamp((now - born - 60) / 220));
            fin(to.x, surface(on), snap((1 - risen) * 14), now);
            const since = started > 0 ? (now - started) / 1000 - MOVE : (now - born) / 1000 - 0.18;
            splash({ x: to.x, y: to.y + 4 }, since, 9, 70, 3);
        };

        ctx.clearRect(0, 0, width, height);
        if (wave) {
            // the fin turns with the wave too: new colour inside it, old colour outside
            const at = canvas.getBoundingClientRect();
            const x = wave.x - at.left, y = wave.y - at.top;
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, width, height);
            ctx.arc(x, y, wave.r, 0, Math.PI * 2);
            ctx.clip("evenodd");
            paint(INK[wave.from]);
            ctx.restore();
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, y, wave.r, 0, Math.PI * 2);
            ctx.clip();
            paint(INK[wave.to]);
            ctx.restore();
        } else paint(getComputedStyle(root).getPropertyValue("--ink").trim() || INK[0]);

        if (!item && on && now - died > 520) on = null;
    }

    /** The swim from one header to another; `k` is how far along, 0..1. */
    function swim(to, k, now) {
        if (k < 0.2 && left) fin(spot(left).x, surface(left), snap(clamp(k / 0.18) * 16), now); // going under
        splash({ x: from.x, y: from.y + 4 }, k * MOVE, 6, 50, 11);
        if (k > 0.82) fin(to.x, surface(on), snap((1 - back(clamp((k - 0.82) / 0.18))) * 14), now); // coming up
        // bubbles running under the words
        const a = { x: from.x, y: from.y + UNDER_FIN }, d = { x: to.x, y: to.y + UNDER_FIN };
        const b = { x: a.x + 40, y: a.y }, c = { x: d.x + 40, y: d.y };
        for (let i = 0; i < 12; i++) {
            const along = (k - 0.1) / 0.75 - i * 0.045;
            if (along <= 0 || along >= 1) continue;
            const p = bezier(a, b, c, d, inOut(along));
            ctx.globalAlpha = 1 - i / 14;
            pixel(p.x + Math.sin(i * 2.3 + k * 20) * 2.5, p.y + Math.cos(i * 1.7 + k * 17) * 2.5, i < 2 ? 3 : i < 6 ? 2 : 1);
        }
        ctx.globalAlpha = 1;
    }

    new ResizeObserver(size).observe(heads);
    addEventListener("resize", size);
    size();
    requestAnimationFrame(frame);
})();
