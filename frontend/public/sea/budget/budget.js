/* The light version of the sea, for browsers drawing without the graphics card (hardware
   acceleration off, or none to be had).

   Nothing is simulated here. The detailed sea was run once and filmed in three short
   loops: a tile of water that repeats both ways, him through one stroke of his tail, and
   the bottle rolling. Each frame this only stacks those pictures on an ordinary canvas at
   art size, slides the water past him, adds a little spray and cuts the clearings, which
   costs the processor very little.

   The loops are baked from the detailed renderer (?bake=water|him|bottle on the page).
   ?budget shows this version anywhere; ?fps shows the frame rate. */
(() => {
    const SeaParts = (window.SeaParts ||= {});
    const here = document.currentScript.src.replace(/[^/]*$/, ""); // where the pictures are

    const SETS = {
        water: { size: [960, 480], frames: 36, columns: 6, seconds: 2.4, opaque: true },
        // him, in two layers: what stands clear of the water, and what is under it. Only the
        // part of each picture he is ever in is kept.
        him: { size: [360, 250], frames: 56, columns: 8, seconds: 1.6, keep: [68, 58, 268, 124], at: [180, 134] },
        deep: { size: [360, 250], frames: 56, columns: 8, seconds: 1.6, keep: [44, 94, 282, 150], at: [180, 134] },
        bottle: { size: [120, 80], frames: 24, columns: 6, seconds: 1.6, keep: [24, 22, 72, 40], at: [60, 43] },
    };
    const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
    const threshold = (x, y) => (BAYER[(y & 7) * 8 + (x & 7)] + 0.5) / 64;

    SeaParts.budget = ({ why = "asked", canvas } = {}) => {
        const root = document.documentElement;
        const nav = document.querySelector(".heads");
        const toggle = document.querySelector(".theme");
        const params = new URLSearchParams(location.search);
        const phone = matchMedia("(max-width: 760px)");
        const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

        // a fresh canvas: the old one may already belong to the graphics card
        const sea = canvas.cloneNode(false);
        canvas.replaceWith(sea);
        const g = sea.getContext("2d", { alpha: false });
        g.imageSmoothingEnabled = false;
        root.classList.add("budget-sea");
        root.classList.remove("intro");
        for (const item of nav.querySelectorAll(".item")) item.style.opacity = item.style.transform = item.style.pointerEvents = "";

        /* ============================================================ the pictures */
        const films = {}; // theme -> { water: [], him: [], bottle: [] }
        const loading = {};
        // down to sixteen greys by ordered dithering, as the detailed sea does on the card
        function dither(image) {
            const d = image.data, w = image.width, h = image.height;
            for (let y = 0; y < h; y++)
                for (let x = 0, i = y * w * 4; x < w; x++, i += 4) {
                    const level = (d[i] / 255) * 15;
                    let step = level | 0;
                    if (level - step > threshold(x, y)) step++;
                    d[i] = d[i + 1] = d[i + 2] = step * 17;
                }
            return image;
        }
        async function cut(theme, name) {
            const set = SETS[name];
            const reply = await fetch(`${here}${name}-${theme}.webp`);
            if (!reply.ok) throw new Error(`${name}-${theme}.webp: ${reply.status}`);
            const sheet = await createImageBitmap(await reply.blob());
            const [w, h] = set.size;
            const [kx, ky, kw, kh] = set.keep ?? [0, 0, w, h];
            const work = new OffscreenCanvas(kw, kh);
            // saying a picture has no see-through parts lets it be copied far faster
            const c = work.getContext("2d", { willReadFrequently: true, alpha: !set.opaque });
            const frames = films[theme][name];
            for (let f = 0; f < set.frames; f++) {
                c.clearRect(0, 0, kw, kh);
                c.drawImage(sheet, (f % set.columns) * w + kx, Math.floor(f / set.columns) * h + ky, kw, kh, 0, 0, kw, kh);
                c.putImageData(dither(c.getImageData(0, 0, kw, kh)), 0, 0);
                frames[f] = work.transferToImageBitmap();
                if (f % 3 === 2) await new Promise((r) => setTimeout(r)); // let the page breathe
                if (f === 0) redraw();
            }
            sheet.close();
        }
        function load(theme) {
            films[theme] ||= { water: [], him: [], deep: [], bottle: [] };
            loading[theme] ||= Promise.all(Object.keys(SETS).map((name) => cut(theme, name))).catch((error) => {
                console.error(error);
                root.classList.add("no-sea"); // the pictures did not arrive: plain paper
            });
            return loading[theme];
        }
        // the newest frame that has been prepared, so nothing waits for the whole set
        const ready = (frames, i) => frames[i] ?? frames[0];

        /* ============================================================ where things go */
        let cell = 2;
        let art = [0, 0];
        let target = [0, 0];
        let fade = [0, 1, false];
        const stamps = new Map(); // cut-outs of paper, made once per size and theme

        function layout() {
            const dpr = devicePixelRatio || 1;
            const small = phone.matches;
            const scale = Math.max(1, small ? Math.floor(1.25 * dpr) : Math.round(2 * dpr));
            cell = scale / dpr;
            const vw = root.clientWidth, vh = innerHeight;
            art = [Math.ceil((vw * dpr) / scale), Math.ceil((vh * dpr) / scale)];
            if (sea.width !== art[0] || sea.height !== art[1]) {
                [sea.width, sea.height] = art;
                g.imageSmoothingEnabled = false;
            }
            sea.style.width = `${art[0] * cell}px`;
            sea.style.height = `${art[1] * cell}px`;
            const column = nav.querySelector(".item").getBoundingClientRect();
            if (small) {
                target = [(vw * 0.5) / cell, (vh * 0.76) / cell];
                fade = [(nav.getBoundingClientRect().bottom - 20) / cell, 130 / cell, true];
            } else {
                const half = 150 * cell;
                const x = Math.min(Math.max(vw * 0.64, column.right + 320 + half), vw - half - 20);
                target = [x / cell, (vh * 0.54) / cell];
                fade = [(column.right + 16) / cell, 220 / cell, false];
            }
            stamps.clear();
        }

        // paper where `covered(x, y)` beats the dither, clear elsewhere
        function stamp(key, w, h, theme, covered) {
            let made = stamps.get(key);
            if (made) return made;
            const work = new OffscreenCanvas(Math.max(1, w), Math.max(1, h));
            const c = work.getContext("2d");
            const image = c.createImageData(work.width, work.height);
            const paper = theme === "dark" ? 0 : 255;
            for (let y = 0; y < work.height; y++)
                for (let x = 0; x < work.width; x++) {
                    if (covered(x, y) <= threshold(x, y)) continue;
                    const i = (y * work.width + x) * 4;
                    image.data[i] = image.data[i + 1] = image.data[i + 2] = paper;
                    image.data[i + 3] = 255;
                }
            c.putImageData(image, 0, 0);
            made = work.transferToImageBitmap();
            stamps.set(key, made);
            if (stamps.size > 40) stamps.delete(stamps.keys().next().value);
            return made;
        }
        const smooth = (a, b, v) => {
            const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
            return k * k * (3 - 2 * k);
        };

        function edges(theme) {
            const [start, width, down] = fade;
            const from = Math.max(0, Math.floor(start)), deep = Math.ceil(width) + 1;
            if (down) g.drawImage(stamp(`fade ${theme}`, art[0], deep, theme, (x, y) => 1 - (y + from - start) / width), 0, from);
            else g.drawImage(stamp(`fade ${theme}`, deep, art[1], theme, (x) => 1 - (x + from - start) / width), from, 0);
            const knob = toggle.getBoundingClientRect();
            const radius = (toggle.offsetWidth / 2) / cell + (8 * halo) / cell, reach = Math.ceil(radius + 24);
            const key = `button ${theme} ${Math.round(radius)}`;
            g.drawImage(stamp(key, reach * 2, reach * 2, theme, (x, y) => 1 - smooth(-1, 22, Math.hypot(x + 0.5 - reach, y + 0.5 - reach) - radius)),
                Math.round((knob.left + knob.width / 2) / cell - reach), Math.round((knob.top + knob.height / 2) / cell - reach));
        }

        /* ============================================================ clearings behind text */
        const patches = [".item.open .sheet", ".note.open", ".thanks.on", ".accel"].map((find) => ({ find, open: 0, box: [0, 0, 0, 0] }));
        let halo = 0;
        function follow(dt) {
            for (const patch of patches) {
                const found = phone.matches ? null : document.querySelector(patch.find);
                if (found) {
                    const r = found.getBoundingClientRect();
                    patch.box = [r.left / cell - 2, r.top / cell - 2, r.width / cell + 4, r.height / cell + 4].map(Math.round);
                }
                patch.open = Math.min(1, Math.max(0, patch.open + (found ? dt : -dt) / 0.24));
            }
            const pointed = toggle.matches(":hover, :focus-visible") ? 1 : 0;
            halo = Math.min(1, Math.max(0, halo + (pointed ? dt : -dt) / 0.18));
        }
        function clearings(theme) {
            for (const patch of patches) {
                if (patch.open <= 0.001 || !patch.box[2]) continue;
                const [x, y, w, h] = patch.box, pad = 40, corner = 34;
                const made = stamp(`card ${theme} ${w} ${h}`, w + pad * 2, h + pad * 2, theme, (px, py) => {
                    const dx = Math.abs(px + 0.5 - pad - w / 2) - w / 2 + corner, dy = Math.abs(py + 0.5 - pad - h / 2) - h / 2 + corner;
                    const edge = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - corner;
                    return 1 - smooth(-3, 36, edge);
                });
                g.globalAlpha = patch.open;
                g.drawImage(made, x - pad, y - pad);
                g.globalAlpha = 1;
            }
        }

        /* ============================================================ spray and wake */
        const drops = []; // { x, y, vx, vy, age, life, size, falls }
        let owed = 0;
        function throwDrops(x, y, count, up, spread, falls, life) {
            for (let i = 0; i < count && drops.length < 260; i++)
                drops.push({
                    x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 3,
                    vx: 30 + (Math.random() - 0.5) * spread, vy: falls ? -up * (0.35 + Math.random() * 0.75) : -9 + (Math.random() - 0.5) * 7,
                    age: 0, life: life * (0.5 + Math.random() * 0.8), size: Math.random() > 0.82 ? 2 : 1, falls,
                });
        }
        function spray(dt) {
            owed += dt;
            const [tx, ty] = [Math.round(target[0]), Math.round(target[1])];
            while (owed > 1 / 60) {
                owed -= 1 / 60;
                if (Math.random() > 0.5) throwDrops(tx - 38, ty + 17, 1, 38, 26, true, 0.42); // where the back fin cuts
                if (Math.random() > 0.6) throwDrops(tx + 126, ty - 26, 1, 34, 30, true, 0.4); // the tail
                if (Math.random() > 0.35) throwDrops(tx - 14, ty + 14, 1, 0, 14, false, 1.7); // froth left behind
                if (Math.random() > 0.55) throwDrops(tx + 128, ty - 24, 1, 0, 14, false, 1.5);
            }
            for (let i = drops.length - 1; i >= 0; i--) {
                const d = drops[i];
                d.age += dt;
                if (d.falls) d.vy += 170 * dt;
                d.x += d.vx * dt;
                d.y += d.vy * dt;
                if (d.age > d.life) drops.splice(i, 1);
            }
        }
        function drawDrops(theme) {
            g.fillStyle = theme === "dark" ? "#aaa" : "#fff";
            for (const d of drops) {
                g.globalAlpha = d.falls ? 1 : Math.max(0, 0.8 * (1 - d.age / d.life));
                g.fillRect(d.x | 0, d.y | 0, d.falls ? d.size : d.size + 1, d.falls ? d.size : 1);
            }
            g.globalAlpha = 1;
        }

        /* ============================================================ the bottle */
        const bottle = { state: "away", since: 0, hover: 0, wanted: 0, now: [0, 0] };
        const home = () => (phone.matches ? [root.clientWidth * 0.68, innerHeight * 0.53] : [root.clientWidth * 0.8, innerHeight * 0.22]);
        function bottleAt(t) {
            const [homeX, homeY] = home();
            const age = t - bottle.since;
            let x = homeX + Math.sin(t * 0.5) * 9, y = homeY + Math.sin(t * 0.83) * 5 + Math.sin(t * 2.2) * 2;
            if (bottle.state === "arriving") {
                const k = still ? 1 : 1 - Math.pow(1 - Math.max(0, Math.min(1, age / 3.4)), 3);
                x += (1 - k) * (root.clientWidth - homeX + 190);
                y += (1 - k) * 34;
                if (age >= 3.4 || still) bottle.state = "here";
            } else if (bottle.state === "leaving") {
                const k = still ? 1 : Math.pow(Math.max(0, age) / 3.2, 2.2);
                x += k * (root.clientWidth - homeX + 240);
                y -= k * 70;
                if (age >= 3.2 || still) bottle.state = "gone";
            }
            bottle.hover += (bottle.wanted - bottle.hover) * 0.08;
            bottle.now = [x, y - bottle.hover * 4];
        }
        const bottleShowing = () => bottle.state === "arriving" || bottle.state === "here" || bottle.state === "leaving";

        /* ============================================================ drawing */
        let time = 0;
        let swum = 0, swimming = 1; // like time, but faster while he is (tune.swim)
        /* The water is put together at most 60 times a second, on a canvas of its own for each
           theme, and copied from there. Copying one finished picture is the cheapest thing a
           processor can be asked to draw, so the frames in between cost very little. */
        const pools = {}; // theme -> { canvas, c, made }
        function water(theme) {
            const film = films[theme];
            let pool = pools[theme];
            if (!pool || pool.canvas.width !== art[0] || pool.canvas.height !== art[1]) {
                const canvas = new OffscreenCanvas(art[0], art[1]);
                pool = pools[theme] = { canvas, c: canvas.getContext("2d", { alpha: false }), made: "" };
            }
            const tick = Math.floor(time * 60), gone = Math.floor(swum * 60) / 60;
            const key = `${tick} ${gone} ${film.water.length}`;
            if (key === pool.made) return pool.canvas;
            pool.made = key;
            // it slides past him a whole art pixel at a time, at an even pace, and its shape
            // changes as one picture fades into the next
            const t = tick / 60;
            const [W, H] = SETS.water.size;
            const ox = Math.floor(gone * 30) % W, oy = (H - (Math.floor(gone * 7.5) % H)) % H;
            const at = (t / SETS.water.seconds) * SETS.water.frames;
            const one = Math.floor(at) % SETS.water.frames, mix = at - Math.floor(at);
            const lay = (image) => {
                for (let y = oy - H; y < art[1]; y += H)
                    for (let x = ox - W; x < art[0]; x += W) if (x + W > 0 && y + H > 0) pool.c.drawImage(image, x, y);
            };
            lay(ready(film.water, one));
            pool.c.globalAlpha = mix;
            lay(ready(film.water, (one + 1) % SETS.water.frames));
            pool.c.globalAlpha = 1;
            return pool.canvas;
        }

        function picture(theme, plain = false) {
            const film = films[theme];
            // only where there will be water: the rest is plain paper
            const [fadeAt, , down] = fade;
            const left = down ? 0 : Math.max(0, Math.floor(fadeAt)), top = down ? Math.max(0, Math.floor(fadeAt)) : 0;
            g.fillStyle = theme === "dark" ? "#000" : "#fff";
            if (left) g.fillRect(0, 0, left, art[1]);
            if (top) g.fillRect(0, 0, art[0], top);
            if (!film?.water[0]) {
                g.fillRect(left, top, art[0] - left, art[1] - top);
                return;
            }
            const sea_ = water(theme);
            const copy = (x, y, w, h) => {
                const x0 = Math.max(left, x), y0 = Math.max(top, y);
                const wide = Math.min(art[0], x + w) - x0, tall = Math.min(art[1], y + h) - y0;
                if (wide > 0 && tall > 0) g.drawImage(sea_, x0, y0, wide, tall, x0, y0, wide, tall);
            };
            copy(left, top, art[0], art[1]);

            // a picture of him, or of the bottle: which frame, and where its corner goes
            const frame = (name, x, y) => {
                const set = SETS[name];
                const clock = name === "bottle" ? time : swum;
                const image = film[name][0] && ready(film[name], Math.floor((clock / set.seconds) * set.frames) % set.frames);
                return image && { image, x: Math.round(x - set.at[0] + set.keep[0]), y: Math.round(y - set.at[1] + set.keep[1]) };
            };

            // what of him is under the water, wavering as light bends through the ripples
            const sunk = frame("deep", target[0], target[1]);
            if (sunk) {
                const { image, x, y } = sunk;
                if (plain) g.drawImage(image, x, y);
                else {
                    for (let row = 0; row < image.height; row += 3) {
                        const sway = Math.round(Math.sin(row * 0.17 + time * 3.4) * 1.1 + Math.sin(row * 0.063 - time * 2.1) * 0.9);
                        const tall = Math.min(3, image.height - row);
                        g.drawImage(image, 0, row, image.width, tall, x + sway, y + row, image.width, tall);
                    }
                    // and the surface passes over him: the same water again, faintly, which
                    // changes nothing but where he is
                    g.globalAlpha = 0.24;
                    copy(x - 3, y, image.width + 6, image.height);
                    g.globalAlpha = 1;
                }
            }
            const over = frame("him", target[0], target[1]);
            if (over) g.drawImage(over.image, over.x, over.y);
            drawDrops(theme);
            if (bottleShowing()) {
                const there = frame("bottle", bottle.now[0] / cell, bottle.now[1] / cell);
                if (there) g.drawImage(there.image, there.x, there.y);
            }
        }

        // the water thins out where the headers are, and round the light / dark button
        /* ------------------------------------------------------------ light and dark */
        const SECONDS = 1.6;
        let shown = root.dataset.theme === "dark" ? "dark" : "light";
        let wave = null; // { to, at }
        let announced = false;
        let lastReach = 0;
        // does the wave's edge pass over any words between these two sizes?
        function crosses(cx, cy, from, to) {
            return [".heads:not(.copy)", ".note.open:not(.copy)", ".thanks.on", ".accel:not(.copy)"].some((find) => {
                const box = document.querySelector(find)?.getBoundingClientRect();
                if (!box) return false;
                const near = Math.hypot(Math.max(box.left - cx, 0, cx - box.right), Math.max(box.top - cy, 0, cy - box.bottom));
                const far = Math.hypot(Math.max(Math.abs(cx - box.left), Math.abs(cx - box.right)), Math.max(Math.abs(cy - box.top), Math.abs(cy - box.bottom)));
                return Math.max(from, to) >= near - 40 && Math.min(from, to) <= far + 40;
            });
        }
        function draw() {
            if (bottleShowing()) bottleAt(time);
            const knob = toggle.getBoundingClientRect();
            const cx = knob.left + knob.width / 2, cy = knob.top + knob.height / 2;
            picture(shown, Boolean(wave));
            edges(shown);
            clearings(shown);
            let detail = null;
            if (wave) {
                const k = wave.at;
                const eased = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(2 - 2 * k, 3) / 2;
                const r = eased * Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy)) * 1.02;
                g.save();
                g.beginPath();
                g.arc(cx / cell, cy / cell, r / cell, 0, Math.PI * 2);
                g.clip();
                picture(wave.to, true);
                edges(wave.to);
                clearings(wave.to);
                g.restore();
                const code = (theme) => (theme === "dark" ? 1 : 0);
                detail = { from: code(shown), to: code(wave.to), x: cx, y: cy, r };
            }
            /* turn.js cuts the words along the wave's edge, which is slow to draw without a
               graphics card. So it is only told while the edge has something to cross: at the
               start (the button's own icon), over words, and when the wave is done. */
            if (detail ? !announced || detail.r < 80 || crosses(cx, cy, lastReach, detail.r) : announced) {
                announced = Boolean(detail);
                document.dispatchEvent(new CustomEvent("wavestep", { detail }));
            }
            lastReach = detail ? detail.r : 0;
        }

        /* ============================================================ the loop */
        const meter = params.has("fps") ? document.body.appendChild(Object.assign(document.createElement("div"), { className: "fps", textContent: "… fps" })) : null;
        let before = null, counted = 0, since = 0;
        function advance(dt) {
            time += dt;
            swimming += ((window.SEA?.tune.swim ?? 1) - swimming) * (1 - Math.exp(-dt * 3));
            swum += dt * swimming;
            follow(dt || 1);
            if (wave) {
                // wait for the other theme's pictures before the wave sets off
                if (films[wave.to]?.water[0] && films[wave.to]?.him[0]) wave.at += dt ? dt / SECONDS : 1;
                if (wave.at >= 1) {
                    shown = wave.to;
                    wave = null;
                }
            }
        }
        function tick(now) {
            requestAnimationFrame(tick);
            if (before !== null && !document.hasFocus() && now - before < 1000 / 60 - 2) return; // easier on them in the background
            const dt = before === null ? 0 : Math.min(0.1, (now - before) / 1000);
            before = now;
            advance(dt);
            spray(dt * swimming);
            draw();
            if (meter) {
                counted++;
                if (now - since >= 500) {
                    meter.textContent = `${Math.round((counted * 1000) / (now - since))} fps`;
                    counted = 0;
                    since = now;
                }
            }
        }
        const running = !still;
        let watch = null; // for a still picture: draws again when the words change
        function redraw() {
            if (!running) {
                advance(0);
                draw();
                // drawing can tell turn.js where the wave is, and that changes classes on
                // the words. Those are no reason to draw again: it would never stop.
                watch?.takeRecords();
            }
        }

        document.addEventListener("lookchange", () => {
            const next = root.dataset.theme === "dark" ? "dark" : "light";
            load(next);
            if (next === shown) wave = null;
            else wave = { to: next, at: 0 };
            redraw();
        });
        // fetch the other theme as soon as they look like changing
        for (const type of ["pointerenter", "focus"]) toggle.addEventListener(type, () => load(shown === "dark" ? "light" : "dark"), { once: true });
        addEventListener("resize", () => {
            layout();
            redraw();
        });
        new ResizeObserver(() => {
            layout();
            redraw();
        }).observe(nav);
        if (!running) {
            watch = new MutationObserver(redraw);
            for (const part of [nav, document.querySelector(".note"), document.querySelector(".thanks")]) watch.observe(part, { subtree: true, attributes: true, attributeFilter: ["class"] });
        }

        const began = performance.now();
        let startup = 0;
        layout();
        load(shown).then(() => (startup = performance.now() - began));
        if (running) requestAnimationFrame(tick);

        window.SEA = {
            budget: why,
            get startup() {
                return startup;
            },
            tune: { pace: 1, swim: 1, amp: 1 },
            splash(cssX, cssY, strength = 0.6) {
                throwDrops(cssX / cell, cssY / cell, Math.round(24 * strength), 70 * strength, 60, true, 0.7);
            },
            bottle: {
                arrive() {
                    if (bottle.state !== "away") return;
                    Object.assign(bottle, { state: "arriving", since: time });
                    redraw();
                },
                leave() {
                    if (bottle.state !== "here" && bottle.state !== "arriving") return;
                    Object.assign(bottle, { state: "leaving", since: time, wanted: 0 });
                    redraw();
                },
                hover(on) {
                    bottle.wanted = on ? 1 : 0;
                },
                where: () => ({ state: bottle.state, x: bottle.now[0], y: bottle.now[1] - 8 }),
            },
        };

        if (why === "no-acceleration" || why === "asked") offer();
    };

    /* ============================================================ saying why */
    // One quiet line, bottom left. "hide" puts it away for the rest of the visit.
    function offer() {
        if (matchMedia("(max-width: 760px), (hover: none)").matches) return;
        try {
            if (sessionStorage.getItem("acceleration-note-hidden")) return;
        } catch {}
        const note = document.createElement("p");
        note.className = "accel";
        note.innerHTML = `hardware accel is off btw, so it's just a partial render <button type="button">hide</button>`;
        note.addEventListener("click", (e) => e.stopPropagation()); // leaves the open section be
        const refit = () => dispatchEvent(new Event("resize")); // open sections keep clear of it
        note.querySelector("button").addEventListener("click", () => {
            note.remove();
            try {
                sessionStorage.setItem("acceleration-note-hidden", "yes");
            } catch {}
            refit();
        });
        document.body.appendChild(note);
        refit();
    }

    const style = document.createElement("style");
    style.textContent = `
      .accel { position: fixed; left: clamp(28px, 6vw, 88px); bottom: 22px; z-index: 3; font-size: 12px; line-height: 1.7; color: var(--soft); }
      .accel button { margin-left: 8px; padding: 0; font: inherit; color: var(--ink); background: none; border: 0; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
    `;
    document.head.appendChild(style);
})();
