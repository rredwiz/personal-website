/* The open water and the shark, drawn live on the graphics card: the detailed version.

   Every frame:
     1. the waves move on (ocean.js), and anything cutting the surface leaves rings and froth;
     2. the sun looks at him, for shadows;
     3. he is drawn into a hidden picture at twice the visible detail: skin, facing, height;
        the bottle's glass, and what of him stands clear (for the reflection), likewise;
     4. the water is drawn as a real moving surface. Each pixel of it mirrors the sky, glints,
        bends what is seen below, shades him where he is under it and shows him where he is
        above it, and is dithered down to sixteen greys at art-pixel size;
     5. the picture is put on screen, in light, dark, or part way between.

   Everything around the sea behaves as before: it clears behind open text, round the light /
   dark button and behind the bottle's note; light and dark cross it as a wave; it opens with
   him surfacing; the bottle floats in for those who stay.

   ?fps shows the frame rate, ?t=12 freezes a moment, ?px=1 draws finer pixels,
   ?quality=low is what a phone gets, ?faceless is him without a face, ?budget is the light
   version people without hardware acceleration get. */
(() => {
    const SeaParts = window.SeaParts;
    const root = document.documentElement;
    const canvas = document.querySelector(".sea");
    const nav = document.querySelector(".heads");
    // Drawing without a graphics card (hardware acceleration off) would crawl, so that, like
    // a card too old or too slow, gets the light version instead (budget/budget.js).
    const asked = new URLSearchParams(location.search).has("budget");
    const gl = asked ? null : canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, powerPreference: "high-performance", failIfMajorPerformanceCaveat: true });
    const whole = SeaParts?.kit && SeaParts.ocean && SeaParts.models && SeaParts.shaders; // every part of the sea arrived
    const driver = gl && String(gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
    const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(driver || "");
    function lighter(why, from = canvas) {
        if (SeaParts?.budget) return SeaParts.budget({ why, canvas: from });
        root.classList.add("no-sea"); // not even that: plain paper
        root.classList.remove("intro");
    }
    if (!whole || !gl || software || !gl.getExtension("EXT_color_buffer_float")) {
        lighter(asked ? "asked" : !gl || software ? "no-acceleration" : "old-card");
        return;
    }

    const params = new URLSearchParams(location.search);
    const phone = matchMedia("(max-width: 760px)");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const frozen = params.has("t") ? Number(params.get("t")) : null;
    // ?faceless is the other version of him: the same shark with no face
    const faceless = params.has("faceless") || document.documentElement.dataset.shark === "faceless";
    const light = params.get("quality") === "low" || (params.get("quality") !== "high" && phone.matches);
    let eased = light; // true once a slow machine has been given less to do
    const LEN = SeaParts.LEN;
    const F = [-0.28735, 0.95783], SIDE = [0.95783, 0.28735];
    const FLOW = 17; // sea units of water going past him each second
    const TURN = Math.PI * 2;
    const toggle = document.querySelector(".theme");

    // ?bake makes the pictures the light version plays (budget/bake.js): a tile of water that
    // repeats both ways and loops in time, him alone through one stroke, and the bottle alone
    const BAKE = {
        water: { mode: 1, size: [1056, 576], target: [0, 0], loop: 2.4 }, // a margin to feather the join with
        him: { mode: 2, size: [360, 250], target: [180, 134], loop: 1.6 },
        deep: { mode: 4, size: [360, 250], target: [180, 134], loop: 1.6 },
        bottle: { mode: 3, size: [120, 80], target: [0, 0], loop: 1.6 },
    }[params.get("bake")];

    // swim: how fast he is going, 1 being usual (race.js turns it up)
    const tune = { pace: 1, swim: 1, amp: 1, levels: 15 };

    /* ============================================================ what the card holds */
    const kit = SeaParts.kit(gl);
    let card = null;

    function build() {
        const sources = SeaParts.shaders(SeaParts.face);
        const programs = {};
        for (const [name, [vertex, fragment]] of Object.entries(sources)) programs[name] = kit.program(name, vertex, fragment);

        const model = SeaParts.models();
        const him = gl.createVertexArray();
        gl.bindVertexArray(him);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, model.corners, gl.STATIC_DRAW);
        for (const [slot, offset] of [[0, 0], [1, 12], [2, 24]]) {
            gl.enableVertexAttribArray(slot);
            gl.vertexAttribPointer(slot, 3, gl.FLOAT, false, 36, offset);
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, model.index, gl.STATIC_DRAW);
        gl.bindVertexArray(null);

        const dropArray = gl.createVertexArray(), dropBuffer = gl.createBuffer();
        gl.bindVertexArray(dropArray);
        gl.bindBuffer(gl.ARRAY_BUFFER, dropBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, 700 * 16, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
        gl.bindVertexArray(null);

        // random values for grain and froth, the same every visit
        let seed = 9;
        const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 24;
        const noise = kit.texture(256, 256, { filter: "linear", wrap: "repeat", data: Uint8Array.from({ length: 256 * 256 * 4 }, random) });
        const grain = gl.createTexture();
        gl.activeTexture(gl.TEXTURE15); // kept bound here for the whole visit
        gl.bindTexture(gl.TEXTURE_3D, grain);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 64, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 64 * 64 * 64 }, random));
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]])
            gl.texParameteri(gl.TEXTURE_3D, key, value);
        gl.activeTexture(gl.TEXTURE0);

        const shadowSize = light ? 512 : 1024;
        card = {
            programs,
            model: { shark: model.shark, solid: model.solid, glass: model.glass },
            him,
            noise,
            dropArray,
            dropBuffer,
            ocean: SeaParts.ocean(gl, kit, { N: light ? 128 : 256, ...(BAKE ? { loop: BAKE.loop } : {}) }),
            ripples: SeaParts.ripples(gl, kit, { N: light ? 256 : 512 }),
            shadow: kit.target([], kit.texture(shadowSize, shadowSize, { format: "depth" })),
            grid: null,
            sized: null,
        };
    }

    // the water's own mesh: a corner every few art pixels
    function grid(width, height) {
        const step = eased ? 4 : 2.5;
        const across = Math.ceil((width + 56 * zoom) / step), down = Math.ceil((height + 88 * zoom) / step);
        const corners = new Float32Array((across + 1) * (down + 1) * 2);
        for (let y = 0, i = 0; y <= down; y++)
            for (let x = 0; x <= across; x++) {
                corners[i++] = x / across;
                corners[i++] = y / down;
            }
        const index = new Uint32Array(across * down * 6);
        for (let y = 0, i = 0; y < down; y++)
            for (let x = 0; x < across; x++) {
                const a = y * (across + 1) + x, b = a + 1, c = a + across + 1, d = c + 1;
                index.set([a, c, b, b, c, d], i);
                i += 6;
            }
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        const places = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, places);
        gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
        const order = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        return { array, count: index.length, buffers: [places, order] };
    }

    // everything whose size follows the window
    function resize() {
        if (card.sized) kit.drop(...Object.values(card.sized));
        if (card.grid) {
            card.grid.buffers.forEach((b) => gl.deleteBuffer(b));
            gl.deleteVertexArray(card.grid.array);
        }
        const { width, height } = art;
        const sharp = eased ? 1 : 2; // him, at this many times the art's detail
        const fine = (format) => kit.texture(width * sharp, height * sharp, { format });
        const paint = fine("rgba8"), shape = fine("rgba16f"), glass = fine("rgba16f");
        const mirror = kit.texture(width, height, { filter: "linear" });
        const scene = kit.texture(width, height);
        card.sharp = sharp;
        card.sized = {
            body: kit.target([paint, shape], "buffer"),
            pane: kit.target([glass], "buffer"),
            mirror: kit.target([mirror], "buffer"),
            scene: kit.target([scene], "buffer"),
            paint, shape, glass, image: mirror, picture: scene,
        };
        card.grid = grid(width, height);
    }

    /* ============================================================ where things go */
    let target = [0, 0];
    let fade = [0, 1, 0];
    let cell = 2; // css pixels per art pixel
    let zoom = 1; // finer pixels keep him the same size
    let scale = 2; // real screen pixels per art pixel
    const art = { width: 0, height: 0 };
    let full = [0, 0];

    function layout() {
        if (BAKE) {
            [art.width, art.height] = BAKE.size;
            target = BAKE.target;
            fade = [-1e5, 1, 0];
            if (BAKE.mode > 1) tune.amp = 0; // flat water: his own shape, undistorted
            if (!card.sized) resize();
            return;
        }
        const dpr = devicePixelRatio || 1;
        const small = phone.matches;
        // one art pixel is a whole number of screen pixels, about 2 css pixels (1 on a phone)
        const usual = Math.max(1, small ? Math.floor(1.25 * dpr) : Math.round(2 * dpr));
        const asked = Number(params.get("px")); // for comparing finer pixels
        scale = asked ? Math.max(1, Math.round(asked * dpr)) : usual;
        zoom = usual / scale;
        cell = scale / dpr;
        const vw = root.clientWidth, vh = innerHeight;
        full = [Math.round(vw * dpr), Math.round(vh * dpr)];
        const width = Math.ceil(full[0] / scale), height = Math.ceil(full[1] / scale);
        if (width !== art.width || height !== art.height || !card.sized) {
            art.width = width;
            art.height = height;
            resize();
        }
        const column = nav.querySelector(".item").getBoundingClientRect();
        const half = 150 * cell * zoom; // half his length on screen, css pixels
        if (small) {
            target = [(vw * 0.5) / cell, (vh * 0.76) / cell];
            fade = [(nav.getBoundingClientRect().bottom - 20) / cell, 130 / cell, 1];
        } else {
            const text = column.right + 320;
            const x = Math.min(Math.max(vw * 0.64, text + half), vw - half - 20);
            target = [x / cell, (vh * 0.54) / cell];
            fade = [(column.right + 16) / cell, 220 / cell, 0];
        }
    }

    /* ============================================================ clearings */
    // one each for the open section, the bottle's note and the thank-you after it
    const patches = [".item.open .sheet", ".note.open", ".thanks.on"].map((find) => ({ find, open: 0, box: [0, 0, 0, 0] }));
    let halo = 0;
    function wanted(find) {
        const sheet = phone.matches ? null : document.querySelector(find);
        if (!sheet) return null;
        const r = sheet.getBoundingClientRect();
        return [r.left + r.width / 2, r.top + r.height / 2, r.width / 2 + 4, r.height / 2 + 4];
    }
    function follow(dt) {
        for (const patch of patches) {
            const goal = wanted(patch.find);
            if (goal) {
                const k = patch.open < 0.05 || dt >= 1 ? 1 : 1 - Math.exp(-dt * 14);
                patch.box = patch.box.map((v, i) => v + (goal[i] - v) * k);
            }
            patch.open = Math.min(1, Math.max(0, patch.open + (goal ? dt : -dt) / 0.24));
        }
        const pointed = toggle.matches(":hover, :focus-visible") ? 1 : 0;
        halo = Math.min(1, Math.max(0, halo + (pointed ? dt : -dt) / 0.18));
    }

    /* ============================================================ the light / dark wave */
    const SECONDS = 1.6;
    const code = (theme) => (theme === "dark" ? 1 : 0);
    const wave = { from: code(root.dataset.theme), to: code(root.dataset.theme), at: 1, heading: 1 };
    if (params.has("wave")) Object.assign(wave, { to: 1 - wave.from, at: Number(params.get("wave")), heading: 0 });

    function change() {
        const next = code(root.dataset.theme);
        const moving = wave.at > 0 && wave.at < 1;
        if (moving && next === wave.from) wave.heading = -1;
        else if (moving && next === wave.to) wave.heading = 1;
        else {
            wave.from = wave.at <= 0 ? wave.from : wave.to;
            if (next === wave.from) return;
            Object.assign(wave, { to: next, at: 0, heading: 1 });
        }
        if (still) wave.at = wave.heading > 0 ? 1 : 0;
    }
    const travel = (dt) => (wave.at = Math.min(1, Math.max(0, wave.at + (wave.heading * dt) / SECONDS)));

    // tell the words and the fin where the wave's edge is, so each letter turns as it passes
    let announced = false;
    function announce(x, y, reach, band) {
        const moving = wave.heading > 0 ? wave.at < 1 : wave.heading < 0 ? wave.at > 0 : wave.at > 0 && wave.at < 1;
        if (!moving && !announced) return;
        announced = moving;
        const at = wave.at;
        const eased = at < 0.5 ? 4 * at * at * at : 1 - Math.pow(2 - 2 * at, 3) / 2;
        const r = Math.max(0, eased * (reach + band * 1.3) - band * 0.5);
        const dpr = devicePixelRatio || 1;
        document.dispatchEvent(new CustomEvent("wavestep", { detail: moving ? { from: wave.from, to: wave.to, x: x / dpr, y: y / dpr, r: r / dpr } : null }));
    }

    /* ============================================================ time */
    let time = frozen ?? 8; // the sea is already going when the page arrives
    const clock = () => time;
    let swimming = 1; // eases towards tune.swim
    let ahead_ = 0; // how much further he has swum than at his usual pace, in seconds of it
    const drift = (t) => (BAKE ? [0, 0] : [-0.28735 * FLOW * (t + ahead_), 0.95783 * FLOW * (t + ahead_)]);

    /* ============================================================ how he moves */
    function pose(t) {
        const phase = BAKE ? (t / BAKE.loop) * TURN : (t * 3) % TURN, beat = BAKE ? phase : ((t + ahead_) * 4.4) % TURN;
        return {
            beat,
            pose: [0.9 * Math.sin(phase), 2.6 * Math.sin(phase + 1.3), 0.48 * Math.cos(beat + 0.6)],
            roll: 0.13 * Math.sin(beat + 1.9),
        };
    }
    const spine = (s, beat) => Math.sin(s * 5.4 + beat) * LEN * 0.06 * Math.pow(Math.max(0, 1 - s), 1.7) + Math.sin(beat + 2.4) * LEN * 0.012 * s;
    /** Where a point along his middle is, in the water's own frame. */
    function onHim(s, t, p) {
        const along = s * LEN;
        const lateral = spine(s, p.beat) + Math.max(0, 0.14 * LEN - along) * p.pose[2];
        const ahead = along - 0.52 * LEN;
        const [dx, dz] = drift(t);
        return [F[0] * ahead + SIDE[0] * lateral + dx, F[1] * ahead + SIDE[1] * lateral + dz];
    }

    /* ============================================================ the bottle */
    // away -> arriving -> here -> leaving -> gone
    const bottle = { state: "away", since: 0, hover: 0, wanted: 0, moving: false, now: [0, 0], world: [0, 12, 0] };
    const home = () => (phone.matches ? [root.clientWidth * 0.68, innerHeight * 0.53] : [root.clientWidth * 0.8, innerHeight * 0.22]);
    const ease3 = (k) => 1 - Math.pow(1 - Math.max(0, Math.min(1, k)), 3);
    // the point of the still sea under a point of the screen
    function seaUnder(cssX, cssY) {
        const u = (cssX / cell - target[0]) / 2 / zoom, v = (cssY / cell - target[1]) / 2 / zoom;
        return [u / 2 + v - 4, -u / 2 + v - 4];
    }
    const showing = () => bottle.state === "arriving" || bottle.state === "here" || bottle.state === "leaving";

    function bottlePose(t) {
        const [homeX, homeY] = home();
        const age = t - bottle.since;
        let x = homeX + Math.sin(t * 0.5) * 9, y = homeY + Math.sin(t * 0.83) * 5;
        bottle.moving = false;
        if (bottle.state === "arriving") {
            const k = still ? 1 : ease3(age / 3.4);
            x += (1 - k) * (root.clientWidth - homeX + 190);
            y += (1 - k) * 34;
            bottle.moving = k < 0.96;
            if (age >= 3.4 || still) bottle.state = "here";
        } else if (bottle.state === "leaving") {
            const k = still ? 1 : Math.pow(Math.max(0, age) / 3.2, 2.2);
            x += k * (root.clientWidth - homeX + 240);
            y -= k * 70;
            bottle.moving = true;
            if (age >= 3.2 || still) bottle.state = "gone";
        }
        bottle.hover += (bottle.wanted - bottle.hover) * 0.08;

        // it rides whatever the water under it is doing
        const [wx, wz] = seaUnder(x, y);
        const [dx, dz] = drift(t);
        const moved = card.ocean.probe(wx + dx, wz + dz);
        const rise = moved[1] * tune.amp * 0.8;
        bottle.world = [wx, 12.2 + rise + Math.sin(t * 3.7) * 0.15, wz];
        bottle.now = [x, y - rise * cell * zoom];

        const lift = 0.36 + 0.09 * Math.sin(t * 1.6) + bottle.hover * 0.16;
        const length = Math.hypot(0.66, lift, -0.63);
        const axis = [0.66 / length, lift / length, -0.63 / length];
        let up = [-axis[0] * axis[1], 1 - axis[1] * axis[1], -axis[2] * axis[1]];
        const upLength = Math.hypot(...up);
        up = up.map((v) => v / upLength);
        const side = [axis[1] * up[2] - axis[2] * up[1], axis[2] * up[0] - axis[0] * up[2], axis[0] * up[1] - axis[1] * up[0]];
        const roll = 0.22 * Math.sin(t * 1.7) + bottle.hover * 0.45 * Math.sin(t * 7);
        const c = Math.cos(roll), s = Math.sin(roll);
        return { at: bottle.world, turn: [...axis, ...up.map((v, i) => v * c + side[i] * s), ...up.map((v, i) => -v * s + side[i] * c)] };
    }

    // the bottle's own small roll, for baking: it comes round exactly once a loop
    function bakedBottle(t) {
        const k = (t / BAKE.loop) * TURN;
        const lift = 0.36 + 0.07 * Math.sin(k + 1), roll = 0.2 * Math.sin(k);
        const length = Math.hypot(0.66, lift, -0.63);
        const axis = [0.66 / length, lift / length, -0.63 / length];
        let up = [-axis[0] * axis[1], 1 - axis[1] * axis[1], -axis[2] * axis[1]];
        const upLength = Math.hypot(...up);
        up = up.map((v) => v / upLength);
        const side = [axis[1] * up[2] - axis[2] * up[1], axis[2] * up[0] - axis[0] * up[2], axis[0] * up[1] - axis[1] * up[0]];
        const c = Math.cos(roll), s = Math.sin(roll);
        // placed so that it lands in the middle of its picture
        return { at: [33.2, 12.2, 3.2], turn: [...axis, ...up.map((v, i) => v * c + side[i] * s), ...up.map((v, i) => -v * s + side[i] * c)] };
    }

    /* ============================================================ what disturbs the water */
    let splashes = []; // one-off drops: { at, radius, push, foam }
    function disturbances(t) {
        const p = pose(t);
        const list = splashes.splice(0, 2);
        if (opening.lift > -9) {
            list.push(
                { a: onHim(0.66, t, p), b: onHim(0.52, t, p), radius: 2.7, push: -0.06, foam: 0.5 }, // the back fin cutting
                { a: onHim(0.58, t, p), b: onHim(0.38, t, p), radius: 3.2, push: -0.016, foam: 0.16 }, // his back breaking through
                { a: onHim(0.085, t, p), b: onHim(0.02, t, p), radius: 3.0, push: 0.13 * Math.sin(p.beat), foam: 0.64 }, // the tail's stroke
                { a: onHim(0.255, t, p), b: onHim(0.215, t, p), radius: 1.7, push: -0.022, foam: 0.2 },
                { a: onHim(0.88, t, p), radius: 4.5, push: 0.016 }, // the bow wave over his head
            );
        }
        if (showing()) {
            const [dx, dz] = drift(t);
            const at = [bottle.world[0] + dx, bottle.world[2] + dz];
            list.push({ a: at, radius: 3.2, push: bottle.moving ? -0.07 : 0.022 * Math.sin(t * 2.4), foam: bottle.moving ? 0.2 : 0 });
        }
        return list;
    }

    /* ============================================================ spray */
    const DROPS = 700;
    const drops = []; // { x, y, z, vx, vy, vz, age, life, size }
    const dropData = new Float32Array(DROPS * 4);
    let owed = 0;
    // thrown up from one spot of the water, mostly the way the water is already going
    function throwUp(x, z, count, up, out, life) {
        for (let i = 0; i < count && drops.length < DROPS; i++) {
            const a = Math.random() * TURN, r = Math.random() * out;
            drops.push({
                x: x + (Math.random() - 0.5) * 2.2, y: 10.2 + Math.random(), z: z + (Math.random() - 0.5) * 2.2,
                vx: Math.cos(a) * r + 6, vy: up * (0.35 + Math.random() * 0.75), vz: Math.sin(a) * r - 14,
                age: 0, life: life * (0.5 + Math.random() * 0.7), size: Math.random() > 0.84 ? 2 : 1,
            });
        }
    }
    function spray(t, dt) {
        if (opening.lift > -4 && dt > 0) {
            const p = pose(t), [dx, dz] = drift(t);
            owed += dt * swimming;
            while (owed > 1 / 60) {
                owed -= 1 / 60;
                const [fx, fz] = onHim(0.655, t, p); // where the back fin cuts the water
                throwUp(fx - dx, fz - dz, Math.random() > 0.45 ? 1 : 0, 19, 9, 0.42);
                if (Math.abs(Math.cos(p.beat)) > 0.82) { // the tail at the quickest part of its stroke
                    const [tx, tz] = onHim(0.06, t, p);
                    throwUp(tx - dx, tz - dz, Math.random() > 0.5 ? 1 : 0, 17, 11, 0.4);
                }
            }
        }
        for (let i = drops.length - 1; i >= 0; i--) {
            const d = drops[i];
            d.age += dt;
            d.vy -= 105 * dt;
            d.x += d.vx * dt;
            d.y += d.vy * dt;
            d.z += d.vz * dt;
            if (d.age > d.life || d.y < 8.5) drops.splice(i, 1);
        }
    }

    /* ============================================================ the opening */
    const OPENING = 3.9;
    const items = [...nav.querySelectorAll(".item")];
    const opening = { on: root.classList.contains("intro"), reveal: 1, lift: 0, pitch: 0, broke: false };
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const span = (t, a, b) => clamp01((t - a) / (b - a));
    function endOpening() {
        if (!opening.on) return;
        Object.assign(opening, { on: false, reveal: 1, lift: 0, pitch: 0 });
        for (const item of items) item.style.opacity = item.style.transform = item.style.pointerEvents = "";
        root.classList.remove("intro");
    }
    let seenAt = null;
    let wordsShown = false; // true if the headers could not wait for the sea
    function showWords() {
        wordsShown = true;
        for (const item of items) item.style.opacity = item.style.transform = item.style.pointerEvents = "";
        root.classList.remove("intro");
    }
    function open_(t) {
        if (!opening.on) return;
        if (t >= OPENING) return endOpening();
        opening.reveal = t >= 2.3 ? 1 : (1 - Math.pow(1 - span(t, 0.25, 2.3), 3)) * 0.999;
        const rise = span(t, 1.5, 3.4);
        opening.lift = -26 * (1 - (1 + 2.2 * Math.pow(rise - 1, 3) + 1.2 * Math.pow(rise - 1, 2)));
        opening.pitch = 0.22 * Math.sin(Math.PI * span(t, 1.5, 3.5));
        if (!opening.broke && opening.lift > -9) {
            // the splash where he breaks the surface
            opening.broke = true;
            const p = pose(clock());
            splashes.push(...[0.78, 0.55, 0.3].map((s) => ({ a: onHim(s, clock(), p), radius: 7, push: 0.9, foam: 0.8 })));
            const [dx, dz] = drift(clock());
            for (const s of [0.86, 0.74, 0.62, 0.5, 0.38]) {
                const [x, z] = onHim(s, clock(), p);
                throwUp(x - dx, z - dz, 55, 46, 26, 0.85);
            }
        }
        if (!wordsShown) items.forEach((item, i) => {
            const k = 1 - Math.pow(1 - span(t, 2.7 + i * 0.22, 3.2 + i * 0.22), 3);
            item.style.opacity = String(k);
            item.style.transform = `translateY(${(1 - k) * 8}px)`;
            item.style.pointerEvents = k > 0.6 ? "auto" : "";
        });
    }
    for (const type of ["pointerdown", "keydown", "wheel", "touchstart"]) addEventListener(type, () => endOpening(), { capture: true, passive: true });

    /* ============================================================ drawing */
    function moveHim(made, t, p, extra) {
        const at = made.at;
        gl.uniform1f(at.uBeat, p.beat);
        gl.uniform3f(at.uPose, ...p.pose);
        gl.uniform2f(at.uRoll, Math.cos(p.roll), Math.sin(p.roll));
        gl.uniform1f(at.uLift, opening.lift);
        gl.uniform1f(at.uPitch, opening.pitch);
        if (extra) {
            gl.uniform3f(at.uBottleAt, ...extra.at);
            gl.uniformMatrix3fv(at.uBottleTurn, false, extra.turn);
        }
    }
    const piece = (range) => gl.drawElements(gl.TRIANGLES, range.count, gl.UNSIGNED_INT, range.start * 4);

    let wavesAt = -1e9;
    function draw() {
        const t = clock();
        const { programs, model, sized, ocean, ripples, shadow } = card;
        const p = pose(t);
        const at = [Math.round(target[0]), Math.round(target[1])];
        const bottleNow = BAKE?.mode === 3 ? bakedBottle(t) : showing() ? bottlePose(t) : null;
        const him = BAKE && BAKE.mode !== 2 && BAKE.mode !== 4 ? { start: 0, count: 0 } : model.shark;

        // 1. the water moves on
        if (Math.abs(t - wavesAt) >= (eased ? 1 / 45 : 1 / 130)) {
            ocean.update(t);
            wavesAt = t;
        }
        if (!BAKE) ripples.advance(t, disturbances);

        gl.bindVertexArray(card.him);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);

        // 2. what the sun sees
        kit.into(shadow);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        kit.use(programs.sun);
        moveHim(programs.sun, t, p, bottleNow);
        piece(him);
        if (bottleNow) piece(model.solid);

        // 3. him, for the water to look at
        const view = (made) => {
            gl.uniform2f(made.at.uRes, art.width, art.height);
            gl.uniform2f(made.at.uTarget, ...at);
            gl.uniform1f(made.at.uZoom ?? null, zoom);
        };
        kit.into(sized.body);
        gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
        gl.clearBufferfv(gl.COLOR, 1, [0, 1, 0, -1000]);
        gl.clearBufferfv(gl.DEPTH, 0, [1]);
        kit.use(programs.him);
        gl.uniform1i(programs.him.at.uGrain ?? null, 15);
        moveHim(programs.him, t, p, bottleNow);
        view(programs.him);
        gl.uniform1f(programs.him.at.uFaceless ?? null, faceless ? 1 : 0);
        gl.uniform1f(programs.him.at.uMirrored, 0);
        piece(him);
        if (bottleNow) piece(model.solid);

        kit.into(sized.pane);
        gl.clearBufferfv(gl.COLOR, 0, [0, 1, 0, -1000]);
        gl.clearBufferfv(gl.DEPTH, 0, [1]);
        if (bottleNow) {
            kit.use(programs.glass);
            moveHim(programs.glass, t, p, bottleNow);
            view(programs.glass);
            gl.uniform1f(programs.glass.at.uMirrored, 0);
            piece(model.glass);
        }

        kit.into(sized.mirror);
        gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
        gl.clearBufferfv(gl.DEPTH, 0, [1]);
        kit.use(programs.mirror);
        moveHim(programs.mirror, t, p, bottleNow);
        view(programs.mirror);
        gl.uniform1f(programs.mirror.at.uMirrored, 1);
        piece(him);
        if (bottleNow) piece(model.solid);

        // 4. the sea, with him in it
        const [moveA, slopeA, moveB, slopeB] = ocean.textures();
        kit.into(sized.scene);
        gl.clearColor(0.8, 0.07, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const water = programs.water;
        const u = kit.use(water, {
            uMoveA: moveA, uSlopeA: slopeA, uMoveB: moveB, uSlopeB: slopeB, uSim: ripples.texture(),
            uPaint: sized.paint, uShape: sized.shape, uGlass: sized.glass, uShadow: shadow.depth, uMirror: sized.image, uNoise: card.noise,
        });
        view(water);
        gl.uniform2f(u.uSizes, ...ocean.sizes);
        gl.uniform2f(u.uDrift, ...drift(t));
        gl.uniform1f(u.uPeriod, ripples.period);
        gl.uniform1f(u.uTexel, ripples.cell / ripples.period);
        gl.uniform1f(u.uAmp, tune.amp);
        gl.uniform1f(u.uClock, BAKE ? 10 + (BAKE.mode > 1 ? 1.3 * Math.sin((t / BAKE.loop) * TURN) : 0) : t % 600);
        gl.uniform1f(u.uBake, BAKE?.mode ?? 0);
        gl.uniform1f(u.uLevels, tune.levels);
        gl.uniform1f(u.uSharp, card.sharp);
        gl.uniform3f(u.uFade, ...fade);
        gl.uniform4fv(u.uCard, patches.flatMap((patch) => patch.box.map((v) => v / cell)));
        gl.uniform3f(u.uOpen, ...patches.map((patch) => patch.open));
        const knob = toggle.getBoundingClientRect();
        if (BAKE) gl.uniform3f(u.uButton, -1e5, -1e5, 0);
        else gl.uniform3f(u.uButton, (knob.left + knob.width / 2) / cell, (knob.top + knob.height / 2) / cell, (toggle.offsetWidth / 2 + 8 * halo) / cell);
        gl.bindVertexArray(card.grid.array);
        gl.drawElements(gl.TRIANGLES, card.grid.count, gl.UNSIGNED_INT, 0);

        if (drops.length) {
            drops.forEach((d, i) => dropData.set([d.x, d.y, d.z, d.size], i * 4));
            kit.use(programs.spray);
            view(programs.spray);
            gl.bindVertexArray(card.dropArray);
            gl.bindBuffer(gl.ARRAY_BUFFER, card.dropBuffer);
            gl.bufferSubData(gl.ARRAY_BUFFER, 0, dropData, 0, drops.length * 4);
            gl.drawArrays(gl.POINTS, 0, drops.length);
        }

        if (BAKE) return;
        // 5. on to the screen: pixel for pixel while the wave is moving, art size otherwise
        const crisp = (wave.at > 0 && wave.at < 1) || opening.reveal < 1;
        const [wide, tall] = crisp ? full : [art.width, art.height];
        const css = crisp ? 1 / (devicePixelRatio || 1) : cell;
        if (canvas.width !== wide || canvas.height !== tall) {
            canvas.width = wide;
            canvas.height = tall;
        }
        canvas.style.width = `${wide * css}px`;
        canvas.style.height = `${tall * css}px`;
        const dpr = devicePixelRatio || 1;
        const from = [(knob.left + knob.width / 2) * dpr, (knob.top + knob.height / 2) * dpr];
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        const s = kit.use(programs.screen, { uScene: sized.picture });
        gl.uniform2f(s.uRes, canvas.width, canvas.height);
        gl.uniform1f(s.uScale, crisp ? scale : 1);
        gl.uniform1i(s.uFrom, wave.from);
        gl.uniform1i(s.uTo, wave.to);
        gl.uniform1f(s.uWave, wave.at);
        gl.uniform2f(s.uOrigin, ...from);
        const across = crisp ? [canvas.width, canvas.height] : full;
        const reach = Math.hypot(Math.max(from[0], across[0] - from[0]), Math.max(from[1], across[1] - from[1]));
        gl.uniform1f(s.uReach, reach);
        gl.uniform1f(s.uBand, 260 * dpr);
        announce(from[0], from[1], reach, 260 * dpr);
        gl.uniform1f(s.uReveal, opening.reveal);
        const unit = crisp ? 1 / dpr : cell;
        gl.uniform2f(s.uHim, (at[0] * cell) / unit, ((at[1] + 12 * zoom) * cell) / unit);
        kit.cover();
    }

    /* ============================================================ the loop */
    const meter = params.has("fps") ? document.body.appendChild(Object.assign(document.createElement("div"), { className: "fps", textContent: "… fps" })) : null;
    const running = !still && frozen === null && !BAKE;
    let before = null;
    let counted = 0, since = 0;

    // If frames keep arriving late, ask less of the card: him at art detail, a coarser mesh,
    // the waves moved less often. Judged over a few seconds with the page in view.
    let slow = 0, judged = 0;
    let handedOver = false;
    function judge(gap) {
        if (document.visibilityState !== "visible" || gap > 0.25 || opening.on) return;
        judged++;
        if (gap > 1 / 42 && document.hasFocus()) slow++;
        if (judged < 180) return;
        if (slow > judged * 0.6) {
            if (eased) {
                handedOver = true; // still not keeping up
                lighter("slow", canvas);
            } else {
                eased = true;
                resize();
            }
        }
        slow = judged = 0;
    }

    // No more than 120 pictures a second, however fast the screen, and 60 while the window
    // is in the background of what they are doing: the sea should not hog the graphics card.
    function tick(now) {
        if (handedOver) return;
        requestAnimationFrame(tick);
        const most = document.hasFocus() ? 120 : 60;
        if (before !== null && now - before < 1000 / most - 2) return;
        if (before !== null) judge((now - before) / 1000);
        const dt = before === null ? 0 : Math.min(0.1, Math.max(0, (now - before) / 1000));
        before = now;
        time += dt * tune.pace;
        swimming += (tune.swim - swimming) * (1 - Math.exp(-dt * 3));
        ahead_ += dt * tune.pace * (swimming - 1);
        if (opening.on && document.visibilityState === "visible") {
            seenAt ??= now;
            open_((now - seenAt) / 1000);
        }
        follow(dt);
        if (wave.heading) travel(dt);
        spray(time, dt * tune.pace);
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

    // when nothing is moving, draw again only when something changes
    function once() {
        follow(1);
        if (wave.heading) travel(1);
        draw();
    }

    // one picture of the loop, top row first, as text: red day, green night, blue how solid
    function bakeFrame(i, n) {
        time = (i / n) * BAKE.loop;
        wavesAt = -1e9;
        draw();
        const [w, h] = BAKE.size;
        const pixels = new Uint8Array(w * h * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, card.sized.scene.f);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let text = "";
        for (let y = h - 1; y >= 0; y--) {
            const row = pixels.subarray(y * w * 4, (y + 1) * w * 4);
            for (let at = 0; at < row.length; at += 0x8000) text += String.fromCharCode.apply(null, row.subarray(at, at + 0x8000));
        }
        return btoa(text);
    }

    // run the water for a while before showing it, so the wake is already there
    function warm(seconds) {
        const end = time;
        for (let t = end - seconds; t <= end; t += 0.1) {
            card.ripples.advance(t, disturbances);
            card.ocean.update(t);
        }
        wavesAt = -1e9;
    }

    let ready = false;
    function start() {
        ready = true;
        layout();
        if (BAKE) {
            endOpening();
            for (let t = -BAKE.loop; t < 0; t += 0.1) card.ocean.update(t); // let the foam settle in
            window.bakeFrame = bakeFrame;
            return;
        }
        if (!running) endOpening();
        if (opening.on) open_(0);
        warm(opening.on ? 1.5 : 7);
        follow(1);
        draw();
        const refresh = () => {
            layout();
            if (running) draw();
            else once();
        };
        addEventListener("resize", refresh);
        new ResizeObserver(refresh).observe(nav);
        document.fonts?.ready.then(refresh);
        if (!running) {
            const redraw = new MutationObserver(once);
            for (const part of [nav, document.querySelector(".note"), document.querySelector(".thanks")]) redraw.observe(part, { subtree: true, attributes: true, attributeFilter: ["class"] });
        }
        if (running) requestAnimationFrame(tick);
    }

    document.addEventListener("lookchange", () => {
        change();
        if (!ready || handedOver) return;
        if (running) draw();
        else once();
    });
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => location.reload());

    const starting = performance.now();
    let startup = 0;
    build();
    const go = () => {
        start();
        startup = performance.now() - starting;
    };
    if (params.has("sync")) {
        kit.finish();
        go();
    } else {
        const patience = setTimeout(() => !ready && showWords(), 700);
        kit.ready().then(() => {
            clearTimeout(patience);
            go();
        }).catch((error) => {
            console.error(error);
            root.classList.add("no-sea");
            endOpening();
        });
    }

    window.SEA = {
        get startup() {
            return startup;
        },
        tune,
        // a drop into the water under a point of the screen
        splash(cssX, cssY, strength = 0.6) {
            const [x, z] = seaUnder(cssX, cssY);
            const [dx, dz] = drift(clock());
            splashes.push({ a: [x + dx, z + dz], radius: 4.5, push: strength, foam: strength * 0.6 });
            throwUp(x, z, Math.round(30 * strength), 34 * strength, 18, 0.7);
        },
        get eased() {
            return eased;
        },
        bottle: {
            arrive() {
                if (bottle.state !== "away") return;
                Object.assign(bottle, { state: "arriving", since: clock() });
                if (!running && ready) once();
            },
            leave() {
                if (bottle.state !== "here" && bottle.state !== "arriving") return;
                Object.assign(bottle, { state: "leaving", since: clock(), wanted: 0 });
                if (!running && ready) once();
            },
            hover(on) {
                bottle.wanted = on ? 1 : 0;
            },
            where: () => ({ state: bottle.state, x: bottle.now[0], y: bottle.now[1] - 8 }),
        },
        // for checking: what a frame costs, waiting for the card to finish each one
        cost(n = 60) {
            const pixel = new Uint8Array(4);
            follow(1);
            const began = performance.now();
            for (let i = 0; i < n; i++) {
                time += 1 / 120;
                draw();
                gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            }
            return (performance.now() - began) / n;
        },
    };
})();
