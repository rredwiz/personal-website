/* The water itself.

   Swell and ripples: an ocean spectrum (the method used for film seas, after Tessendorf).
   Thousands of waves with their own heights, directions and speeds are added up every
   frame with a fast Fourier transform on the graphics card, at two sizes: long swell and
   fine chop. Each size comes out as a tile of heights, sideways displacement (which makes
   crests sharp) and slopes, and remembers where crests have broken into foam.

   Disturbances: a second, small simulation of the surface carries the rings and the wake
   left by anything moving through it, and the foam they churn up. It is laid out in the
   water's own frame, so it drifts past with the water without ever being blurred by it.

   Lengths are in the sea's own units: one unit is about 4.5 cm, so he is about 5 m long. */
(() => {
    const SeaParts = (window.SeaParts ||= {});
    const GRAVITY = 218; // 9.8 m/s2 in sea units
    const TENSION = 0.8; // surface tension, which speeds the smallest ripples
    const LOOP = 600; // seconds before the sea repeats, which keeps the numbers small

    // the same sea every visit
    function random(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /** The starting spectrum of one size of wave, scaled so its slopes have the asked-for spread. */
    function spectrum(N, size, { from, to, wind, speed, slope, spread, seed }) {
        const next = random(seed);
        const gauss = () => Math.sqrt(-2 * Math.log(next() + 1e-9)) * Math.cos(2 * Math.PI * next());
        const h = new Float32Array(N * N * 2);
        const longest = (speed * speed) / GRAVITY;
        let total = 0;
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
                const nx = x < N / 2 ? x : x - N, ny = y < N / 2 ? y : y - N;
                const kx = (2 * Math.PI * nx) / size, ky = (2 * Math.PI * ny) / size;
                const k = Math.hypot(kx, ky);
                const a = gauss(), b = gauss();
                if (k === 0 || x === N / 2 || y === N / 2) continue;
                const length = (2 * Math.PI) / k;
                if (length > from || length <= to) continue;
                const along = (kx * wind[0] + ky * wind[1]) / k;
                let power = Math.exp(-1 / (k * longest) ** 2) / k ** 4;
                power *= spread + (1 - spread) * along * along;
                if (along < 0) power *= 0.18; // little runs against the wind
                const amplitude = Math.sqrt(power / 2);
                h[(y * N + x) * 2] = a * amplitude;
                h[(y * N + x) * 2 + 1] = b * amplitude;
                total += 2 * (a * a + b * b) * amplitude * amplitude * k * k;
            }
        }
        const scale = slope / Math.sqrt(total || 1);
        const out = new Float32Array(N * N * 4);
        for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
                const i = y * N + x, j = ((N - y) % N) * N + ((N - x) % N); // the wave going the other way
                out[i * 4] = h[i * 2] * scale;
                out[i * 4 + 1] = h[i * 2 + 1] * scale;
                out[i * 4 + 2] = h[j * 2] * scale;
                out[i * 4 + 3] = -h[j * 2 + 1] * scale;
            }
        }
        return out;
    }

    const HEAD = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;`;

    // where every wave has got to at time uTime, packed two real fields to a complex number
    const MOVE = (N, loop) => `${HEAD}
    uniform sampler2D uStartA, uStartB;
    uniform vec2 uSize;
    uniform float uTime;
    layout(location = 0) out vec4 a0;
    layout(location = 1) out vec4 a1;
    layout(location = 2) out vec4 b0;
    layout(location = 3) out vec4 b1;
    vec2 times(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
    vec2 pair(vec2 a, vec2 b) { return vec2(a.x - b.y, a.y + b.x); } // a + i b
    void moved(sampler2D start, float size, ivec2 p, out vec4 first, out vec4 second) {
        vec4 h0 = texelFetch(start, p, 0);
        vec2 n = vec2(p.x < ${N / 2} ? p.x : p.x - ${N}, p.y < ${N / 2} ? p.y : p.y - ${N});
        vec2 k = 6.2831853 / size * n;
        float len = length(k);
        vec2 dir = len > 0.0 ? k / len : vec2(0.0);
        float w = sqrt(${GRAVITY.toFixed(1)} * len + ${TENSION} * len * len * len);
        w = floor(w * ${(loop / (2 * Math.PI)).toFixed(5)} + 0.5) / ${(loop / (2 * Math.PI)).toFixed(5)};   // so the sea repeats exactly in time
        float angle = mod(w * uTime, 6.2831853);
        vec2 turn = vec2(cos(angle), sin(angle));
        vec2 h = times(h0.xy, turn) + times(h0.zw, vec2(turn.x, -turn.y));
        vec2 ih = vec2(-h.y, h.x);
        first = vec4(pair(ih * dir.x, ih * dir.y), pair(h, -h * k.x * dir.y));
        second = vec4(pair(ih * k.x, ih * k.y), pair(-h * k.x * dir.x, -h * k.y * dir.y));
    }
    void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        moved(uStartA, uSize.x, p, a0, a1);
        moved(uStartB, uSize.y, p, b0, b1);
    }`;

    // one step of the fast Fourier transform (Stockham), on all four textures at once
    const BUTTERFLY = (N) => `${HEAD}
    uniform sampler2D uA0, uA1, uB0, uB1;
    uniform int uStage, uDown;
    layout(location = 0) out vec4 a0;
    layout(location = 1) out vec4 a1;
    layout(location = 2) out vec4 b0;
    layout(location = 3) out vec4 b1;
    vec2 w;
    vec4 join(sampler2D s, ivec2 one, ivec2 two) {
        vec4 a = texelFetch(s, one, 0), b = texelFetch(s, two, 0);
        return a + vec4(w.x * b.x - w.y * b.y, w.x * b.y + w.y * b.x, w.x * b.z - w.y * b.w, w.x * b.w + w.y * b.z);
    }
    void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        int j = uDown == 0 ? p.x : p.y;
        int done = 1 << uStage;
        int r = j & (done * 2 - 1);
        int base = (j >> (uStage + 1)) * done + (j & (done - 1));
        float angle = 6.2831853 * float(r) / float(done * 2);
        w = vec2(cos(angle), sin(angle));
        ivec2 one = uDown == 0 ? ivec2(base, p.y) : ivec2(p.x, base);
        ivec2 two = uDown == 0 ? ivec2(base + ${N / 2}, p.y) : ivec2(p.x, base + ${N / 2});
        a0 = join(uA0, one, two);
        a1 = join(uA1, one, two);
        b0 = join(uB0, one, two);
        b1 = join(uB1, one, two);
    }`;

    // unpack into displacement and slopes, and let breaking crests leave foam behind
    const GATHER = `${HEAD}
    uniform sampler2D uA0, uA1, uB0, uB1, uWasA, uWasB;
    uniform float uChop, uFade;
    layout(location = 0) out vec4 moveA;   // sideways x, height, sideways z, foam
    layout(location = 1) out vec4 slopeA;  // slope x, slope z, stretch x, stretch z
    layout(location = 2) out vec4 moveB;
    layout(location = 3) out vec4 slopeB;
    void gather(sampler2D first, sampler2D second, sampler2D was, ivec2 p, out vec4 move, out vec4 slope) {
        vec4 a = texelFetch(first, p, 0), b = texelFetch(second, p, 0);
        float xx = uChop * b.z, zz = uChop * b.w, xz = uChop * a.w;
        float folding = (1.0 + xx) * (1.0 + zz) - xz * xz;
        float foam = max(texelFetch(was, p, 0).a * uFade, clamp((0.56 - folding) * 2.2, 0.0, 1.0));
        move = vec4(uChop * a.x, a.z, uChop * a.y, foam);
        slope = vec4(b.x, b.y, xx, zz);
    }
    void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        gather(uA0, uA1, uWasA, p, moveA, slopeA);
        gather(uB0, uB1, uWasB, p, moveB, slopeB);
    }`;

    // sizes: how far each tile of water goes before it repeats; loop: how soon it repeats in time
    SeaParts.ocean = (gl, kit, { N = 256, sizes: SIZES = [430, 103], loop = LOOP } = {}) => {
        const stages = Math.log2(N);
        const move = kit.program("waves move", SeaParts.COVER_VERTEX, MOVE(N, loop));
        const butterfly = kit.program("waves transform", SeaParts.COVER_VERTEX, BUTTERFLY(N));
        const gather = kit.program("waves gather", SeaParts.COVER_VERTEX, GATHER);

        const wind = [0.82, 0.57];
        const start = [
            spectrum(N, SIZES[0], { from: 260, to: 17, wind, speed: 58, slope: 0.105, spread: 0.12, seed: 71 }),
            spectrum(N, SIZES[1], { from: 17, to: (SIZES[1] / N) * 3.2, wind, speed: 40, slope: 0.125, spread: 0.35, seed: 5 }),
        ].map((data) => kit.texture(N, N, { format: "rgba32f", data }));

        const four = () => [0, 1, 2, 3].map(() => kit.texture(N, N, { format: "rgba32f" }));
        const work = [four(), four()].map((colors) => kit.target(colors));
        // two sets of results, swapped each frame, so foam can build on what was there before
        const results = [0, 1].map(() => {
            const colors = [0, 1, 2, 3].map(() => kit.texture(N, N, { format: "rgba16f", filter: "linear", wrap: "repeat", mips: true }));
            return kit.target(colors);
        });
        let latest = 0;
        let last = null;

        function update(time) {
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.BLEND);
            kit.into(work[0]);
            let at = kit.use(move, { uStartA: start[0], uStartB: start[1] });
            gl.uniform2f(at.uSize, SIZES[0], SIZES[1]);
            gl.uniform1f(at.uTime, ((time % loop) + loop) % loop);
            kit.cover();

            let from = 0;
            for (let pass = 0; pass < stages * 2; pass++) {
                const [a0, a1, b0, b1] = work[from].colors;
                kit.into(work[1 - from]);
                at = kit.use(butterfly, { uA0: a0, uA1: a1, uB0: b0, uB1: b1 });
                gl.uniform1i(at.uStage, pass % stages);
                gl.uniform1i(at.uDown, pass < stages ? 0 : 1);
                kit.cover();
                from = 1 - from;
            }

            const dt = last === null ? 0 : Math.min(0.25, Math.max(0, time - last));
            last = time;
            const was = results[latest];
            latest = 1 - latest;
            const [a0, a1, b0, b1] = work[from].colors;
            kit.into(results[latest]);
            at = kit.use(gather, { uA0: a0, uA1: a1, uB0: b0, uB1: b1, uWasA: was.colors[0], uWasB: was.colors[2] });
            gl.uniform1f(at.uChop, 0.92);
            gl.uniform1f(at.uFade, Math.exp(-dt * 0.55));
            kit.cover();
            gl.activeTexture(gl.TEXTURE0);
            for (const color of results[latest].colors) {
                gl.bindTexture(gl.TEXTURE_2D, color.t);
                gl.generateMipmap(gl.TEXTURE_2D);
            }
        }

        /* Where the water has moved to at one spot, so the bottle can ride it. The answer is
           fetched without making the page wait, so it is a frame or two old. */
        const mail = gl.createBuffer();
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, mail);
        gl.bufferData(gl.PIXEL_PACK_BUFFER, 32, gl.STREAM_READ);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        const answer = new Float32Array(8);
        let fence = null;
        const moved = [0, 0, 0];
        function probe(x, z) {
            if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) {
                gl.bindBuffer(gl.PIXEL_PACK_BUFFER, mail);
                gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, answer);
                gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
                gl.deleteSync(fence);
                fence = null;
                for (let i = 0; i < 3; i++) moved[i] = answer[i] + answer[4 + i];
            }
            if (!fence) {
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, results[latest].f);
                gl.bindBuffer(gl.PIXEL_PACK_BUFFER, mail);
                SIZES.forEach((size, i) => {
                    const px = Math.floor((((x / size) % 1) + 1) % 1 * N), py = Math.floor((((z / size) % 1) + 1) % 1 * N);
                    gl.readBuffer(i ? gl.COLOR_ATTACHMENT2 : gl.COLOR_ATTACHMENT0);
                    gl.readPixels(px, py, 1, 1, gl.RGBA, gl.FLOAT, i * 16);
                });
                gl.readBuffer(gl.COLOR_ATTACHMENT0);
                gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
                gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
                fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            }
            return moved; // [sideways x, up, sideways z]
        }

        return {
            sizes: SIZES,
            update,
            probe,
            /** [swell moves, swell slopes, chop moves, chop slopes] */
            textures: () => results[latest].colors,
        };
    };

    /* ============================================================ rings, wake and foam */
    const SOURCES = 8;
    const STEP = (period) => `${HEAD}
    uniform sampler2D uState;   // height, height a step ago, foam
    uniform vec4 uFrom[${SOURCES}];   // x, z of one end; radius; how hard it pushes
    uniform vec4 uTo[${SOURCES}];     // x, z of the other end; foam it churns; seed
    uniform int uCount;
    uniform float uSpeed;       // (wave speed x step / cell) squared
    uniform float uClock;
    out vec4 next;
    float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
    }
    vec2 wrapped(vec2 v) { return mod(v + ${(period / 2).toFixed(1)}, ${period.toFixed(1)}) - ${(period / 2).toFixed(1)}; }
    void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        ivec2 size = textureSize(uState, 0);
        ivec2 mask = size - 1;
        vec4 c = texelFetch(uState, p, 0);
        vec4 l = texelFetch(uState, (p + ivec2(-1, 0)) & mask, 0), r = texelFetch(uState, (p + ivec2(1, 0)) & mask, 0);
        vec4 d = texelFetch(uState, (p + ivec2(0, -1)) & mask, 0), u = texelFetch(uState, (p + ivec2(0, 1)) & mask, 0);
        float around = (l.r + r.r + d.r + u.r) * 0.25;
        float height = (2.0 * c.r - c.g + uSpeed * 4.0 * (around - c.r)) * 0.9935;
        float foam = mix(c.b, (l.b + r.b + d.b + u.b) * 0.25, 0.06) * 0.9958 - 0.0003;

        vec2 q = (vec2(p) + 0.5) / vec2(size) * ${period.toFixed(1)};
        for (int i = 0; i < uCount; i++) {
            vec2 a = wrapped(q - uFrom[i].xy);
            vec2 ab = wrapped(uTo[i].xy - uFrom[i].xy);
            float along = clamp(dot(a, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0);
            float near = 1.0 - smoothstep(0.0, uFrom[i].z, length(a - ab * along));
            if (near <= 0.0) continue;
            height += uFrom[i].w * near;
            float froth = hash(floor(q * 0.7) + floor(uClock * 9.0) * 17.3 + uTo[i].w);
            foam = max(foam, uTo[i].z * near * smoothstep(0.25, 0.9, froth));
        }
        next = vec4(clamp(height, -4.0, 4.0), c.r, clamp(foam, 0.0, 1.0), 1.0);
    }`;

    SeaParts.ripples = (gl, kit, { N = 512 } = {}) => {
        const PERIOD = 512;
        const RATE = 60; // steps a second, whatever the screen does
        const SPEED = 11; // units a second: slower than him, so he leaves a V behind
        const step = kit.program("ripples", SeaParts.COVER_VERTEX, STEP(PERIOD));
        const states = [0, 1].map(() => kit.target([kit.texture(N, N, { format: "rgba16f", filter: "linear", wrap: "repeat" })]));
        for (const state of states) {
            kit.into(state);
            gl.clearColor(0, 0, 0, 1);
            gl.clear(gl.COLOR_BUFFER_BIT);
        }
        let latest = 0;
        let done = null; // the last step taken, in steps
        const from = new Float32Array(SOURCES * 4), to = new Float32Array(SOURCES * 4);

        /** Takes the steps up to `time`. `sources(t)` lists what is pushing the water then. */
        function advance(time, sources) {
            const wanted = Math.floor(time * RATE);
            if (done === null || wanted - done > 12 || wanted < done) done = wanted - 1;
            gl.disable(gl.DEPTH_TEST);
            gl.disable(gl.BLEND);
            while (done < wanted) {
                done++;
                const list = sources(done / RATE).slice(0, SOURCES);
                list.forEach((s, i) => {
                    from.set([s.a[0], s.a[1], s.radius, s.push], i * 4);
                    to.set([(s.b ?? s.a)[0], (s.b ?? s.a)[1], s.foam ?? 0, i * 7.1], i * 4);
                });
                kit.into(states[1 - latest]);
                const at = kit.use(step, { uState: states[latest].colors[0] });
                gl.uniform4fv(at.uFrom, from);
                gl.uniform4fv(at.uTo, to);
                gl.uniform1i(at.uCount, list.length);
                gl.uniform1f(at.uSpeed, (SPEED / RATE / (PERIOD / N)) ** 2);
                gl.uniform1f(at.uClock, done / RATE);
                kit.cover();
                latest = 1 - latest;
            }
        }

        return { period: PERIOD, cell: PERIOD / N, advance, texture: () => states[latest].colors[0] };
    };
})();
