/* The shark and the bottle, as triangles.

   He is built as a great white: a lofted body, thicker at the shoulders and pinched to a
   keeled tail stalk, and fins that are real aerofoil-shaped surfaces (thick at the front,
   knife-thin behind) with the shapes a great white has. Markings are not modelled; they
   are painted per pixel from where on him each point is (see shade.js).

   Every vertex is: place (along, up, side), facing, and (material, u, v).
   Materials: 0 body, 1 back fin, 2 tail, 3 side fins, 4 small fins,
              10 glass, 11 cork, 12 paper, 13 twine. */
(() => {
    const SeaParts = (window.SeaParts ||= {});
    const LEN = 110.4; // snout to tail, in sea units

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (v) => {
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        return [v[0] / l, v[1] / l, v[2] / l];
    };
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

    // a smooth curve through points (Catmull-Rom), at 0..1 of its way
    function through(points, t) {
        const n = points.length - 1;
        const i = Math.min(n - 1, Math.floor(clamp(t, 0, 1) * n));
        const f = clamp(t, 0, 1) * n - i;
        const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n, i + 2)];
        return p1.map((_, k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f * f * f));
    }

    function mesh() {
        const corners = [], index = [];
        const add = (p, n, m, u, v) => {
            corners.push(p[0], p[1], p[2], n[0], n[1], n[2], m, u, v);
            return corners.length / 9 - 1;
        };
        /** A sheet over a grid: place(u, v) for u, v in 0..1. `out` says which way is outwards. */
        function sheet(across, down, place, { m, info = (u, v) => [u, v], out = null, flip = false } = {}) {
            const base = corners.length / 9;
            const e = 0.0015;
            for (let j = 0; j <= down; j++) {
                for (let i = 0; i <= across; i++) {
                    const u = i / across, v = j / down;
                    // facing from the slopes of the surface, taken a hair inside its edges
                    const uu = clamp(u, e * 3, 1 - e * 3), vv = clamp(v, e * 3, 1 - e * 3);
                    const du = sub(place(uu + e, vv), place(uu - e, vv));
                    const dv = sub(place(uu, vv + e), place(uu, vv - e));
                    let n = unit(cross(du, dv));
                    const p = place(u, v);
                    if (out && dot(n, out(u, v, p)) < 0) n = [-n[0], -n[1], -n[2]];
                    if (flip) n = [-n[0], -n[1], -n[2]];
                    add(p, n, m, ...info(u, v));
                }
            }
            for (let j = 0; j < down; j++)
                for (let i = 0; i < across; i++) {
                    const a = base + j * (across + 1) + i, b = a + 1, c = a + across + 1, d = c + 1;
                    index.push(a, b, d, a, d, c);
                }
        }
        return { corners, index, sheet, add };
    }

    /* ============================================================ the shark */
    // along the body (0 tail .. 1 snout): reach up, down and sideways, in body lengths
    const BODY = [
        [0.11, 0.017, 0.015, 0.02], [0.15, 0.02, 0.018, 0.027], [0.2, 0.027, 0.025, 0.028], [0.27, 0.042, 0.037, 0.037],
        [0.35, 0.062, 0.055, 0.054], [0.45, 0.087, 0.079, 0.076], [0.55, 0.103, 0.097, 0.091], [0.65, 0.108, 0.105, 0.098],
        [0.73, 0.101, 0.104, 0.096], [0.8, 0.087, 0.096, 0.089], [0.87, 0.069, 0.078, 0.077], [0.93, 0.049, 0.052, 0.058],
        [0.97, 0.031, 0.029, 0.037], [0.99, 0.019, 0.015, 0.022], [1.0, 0.003, 0.002, 0.003],
    ];
    function girth(s) {
        let i = 0;
        while (i < BODY.length - 2 && s > BODY[i + 1][0]) i++;
        const p0 = BODY[Math.max(0, i - 1)], p1 = BODY[i], p2 = BODY[i + 1], p3 = BODY[Math.min(BODY.length - 1, i + 2)];
        const f = clamp((s - p1[0]) / (p2[0] - p1[0]), 0, 1);
        return [1, 2, 3].map((k) => {
            const m1 = ((p2[k] - p0[k]) / (p2[0] - p0[0])) * (p2[0] - p1[0]);
            const m2 = ((p3[k] - p1[k]) / (p3[0] - p1[0])) * (p2[0] - p1[0]);
            const f2 = f * f, f3 = f2 * f;
            return Math.max(0.001, (2 * f3 - 3 * f2 + 1) * p1[k] + (f3 - 2 * f2 + f) * m1 + (-2 * f3 + 3 * f2) * p2[k] + (f3 - f2) * m2) * LEN;
        });
    }
    const raise = (s) => 0.011 * LEN * Math.pow(clamp((s - 0.84) / 0.16, 0, 1), 1.6); // the snout lifts a little
    /** A point of his skin: s along him, angle round him (a quarter turn is the top). */
    function skin(s, angle) {
        const [top, bottom, wide] = girth(s);
        const c = Math.cos(angle), k = Math.sin(angle);
        const bulge = (v) => Math.sign(v) * Math.pow(Math.abs(v), 2 / 2.18); // a touch squarer than round
        return [s * LEN, bulge(k) * (k > 0 ? top : bottom) + raise(s), bulge(c) * wide];
    }

    // fins: the front edge and the back edge, each from root to tip, as (along, height) in body lengths
    const FINS = {
        back: {
            front: [[0.672, 0.088], [0.634, 0.145], [0.586, 0.212], [0.53, 0.27], [0.478, 0.31], [0.447, 0.323]],
            rear: [[0.512, 0.082], [0.508, 0.122], [0.511, 0.17], [0.501, 0.232], [0.476, 0.288], [0.447, 0.323]],
        },
        flick: { // the small free tip behind the back fin
            front: [[0.532, 0.094], [0.505, 0.099], [0.476, 0.092]],
            rear: [[0.52, 0.075], [0.498, 0.083], [0.476, 0.092]],
        },
        second: {
            front: [[0.286, 0.032], [0.266, 0.058], [0.241, 0.076], [0.214, 0.082]],
            rear: [[0.234, 0.028], [0.227, 0.048], [0.222, 0.066], [0.214, 0.082]],
        },
        anal: {
            front: [[0.262, -0.028], [0.24, -0.051], [0.214, -0.066], [0.188, -0.071]],
            rear: [[0.214, -0.024], [0.205, -0.045], [0.199, -0.061], [0.188, -0.071]],
        },
        upper: {
            front: [[0.136, 0.012], [0.102, 0.068], [0.062, 0.136], [0.024, 0.198], [-0.013, 0.238]],
            rear: [[0.07, -0.004], [0.057, 0.052], [0.037, 0.115], [0.014, 0.178], [-0.013, 0.238]],
        },
        lower: {
            front: [[0.14, -0.012], [0.11, -0.056], [0.075, -0.112], [0.04, -0.168]],
            rear: [[0.07, 0.004], [0.057, -0.048], [0.05, -0.104], [0.04, -0.168]],
        },
        // side fins and rear belly fins: (along, reach out), laid flat and then angled down
        side: {
            front: [[0.73, 0], [0.708, 0.05], [0.668, 0.112], [0.608, 0.178], [0.524, 0.232]],
            rear: [[0.612, 0], [0.598, 0.046], [0.589, 0.098], [0.567, 0.164], [0.524, 0.232]],
        },
        hip: {
            front: [[0.4, 0], [0.378, 0.028], [0.35, 0.052], [0.318, 0.064]],
            rear: [[0.332, 0], [0.33, 0.026], [0.326, 0.048], [0.318, 0.064]],
        },
    };
    // the aerofoil: 0 at the front edge, full a third of the way back, thin behind
    const foil = (u) => Math.max(0, 5 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4)) * 0.5;

    function fin(model, outline, thick, m, place) {
        // a point of the fin: u from front edge to back, t from root to tip, face +1, -1 or 0 (middle)
        const point = (u, t, face) => {
            const a = through(outline.front, t), b = through(outline.rear, t);
            const uu = u * 0.65 + u * u * (0.4 + 0.6 * u) * 0.35; // more corners near the front edge
            const x = (a[0] + (b[0] - a[0]) * uu) * LEN, y = (a[1] + (b[1] - a[1]) * uu) * LEN;
            return place(x, y, face * (foil(uu) * thick * LEN * (1 - 0.78 * t) + 0.05));
        };
        for (const face of [1, -1]) {
            model.sheet(18, 30, (u, t) => point(u, t, face), {
                m,
                out: (u, t) => {
                    const uu = clamp(u, 0.03, 0.97), tt = clamp(t, 0.03, 0.97);
                    return sub(point(uu, tt, face), point(uu, tt, 0));
                },
            });
        }
    }

    function shark() {
        const model = mesh();
        // the body, rings closer together at the head where the detail is
        const along = (u) => 0.11 + 0.89 * (u * 0.82 + 0.18 * (1 - (1 - u) * (1 - u)));
        const place = (u, v) => skin(along(u), -Math.PI / 2 + v * Math.PI * 2);
        model.sheet(230, 112, place, {
            m: 0,
            info: (u, v) => [along(u), -Math.PI / 2 + v * Math.PI * 2],
            out: (u, v, p) => [u > 0.985 ? 1 : 0, p[1] - raise(along(u)), p[2]],
        });

        const upright = (x, y, off) => [x, y, off];
        fin(model, FINS.back, 0.024, 1, upright);
        fin(model, FINS.flick, 0.006, 1, upright);
        fin(model, FINS.second, 0.009, 4, upright);
        fin(model, FINS.anal, 0.008, 4, upright);
        fin(model, FINS.upper, 0.021, 2, upright);
        fin(model, FINS.lower, 0.02, 2, upright);
        // paired fins reach out and down from low on his sides
        for (const side of [1, -1]) {
            const pair = (root, drop, spread, tilt) => (x, reach, off) => [
                x,
                root - Math.max(reach, -4) * Math.sin(drop) + off * Math.cos(drop) + (x - tilt) * 0.045,
                side * (spread + reach * Math.cos(drop) + off * Math.sin(drop)),
            ];
            fin(model, FINS.side, 0.017, 3, pair(-0.05 * LEN, 0.46, 0.07 * LEN, 0.68 * LEN));
            fin(model, FINS.hip, 0.008, 4, pair(-0.045 * LEN, 0.62, 0.042 * LEN, 0.36 * LEN));
        }
        return model;
    }

    /* ============================================================ the bottle */
    const MIDDLE = 14.5;
    /** A shape turned on a lathe, from [how far along, radius] pairs. */
    function turned(model, rim, m, around, inwards = false) {
        const n = rim.length - 1;
        const place = (u, v) => {
            const [x, r] = through(rim, u);
            const q = v * Math.PI * 2;
            return [x - MIDDLE, Math.max(0, r) * Math.cos(q), Math.max(0, r) * Math.sin(q)];
        };
        model.sheet(n * 3, around, place, {
            m,
            info: (u, v) => [through(rim, u)[0], v],
            out: (u, v) => {
                const a = through(rim, clamp(u - 0.01, 0, 1)), b = through(rim, clamp(u + 0.01, 0, 1));
                const q = v * Math.PI * 2, na = -(b[1] - a[1]), nr = b[0] - a[0];
                return [na, nr * Math.cos(q), nr * Math.sin(q)];
            },
            flip: inwards,
        });
    }
    /** A cord of the given thickness along a path (a function of 0..1). */
    function cord(model, path, thick, m, pieces) {
        const place = (u, v) => {
            const p = path(u);
            const ahead = unit(sub(path(Math.min(1, u + 0.004)), path(Math.max(0, u - 0.004))));
            const one = unit(cross(ahead, Math.abs(ahead[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
            const two = cross(ahead, one);
            const q = v * Math.PI * 2;
            const taper = typeof thick === "function" ? thick(u) : thick;
            return p.map((value, k) => value + (one[k] * Math.cos(q) + two[k] * Math.sin(q)) * taper);
        };
        model.sheet(pieces, 8, place, {
            m,
            info: (u, v) => [u * 40, v],
            out: (u, v, p) => sub(p, path(u)),
        });
    }

    function bottle() {
        const solid = mesh();
        // the letter, rolled up: a real spiral of paper, seen at both ends
        const roll = (x) => (u, v) => {
            const turn = u * Math.PI * 2 * 3.1;
            const r = 0.7 + (u * 2.15);
            return [3.5 + v * 12 - MIDDLE + x * 0, r * Math.cos(turn), r * Math.sin(turn)];
        };
        solid.sheet(220, 10, roll(0), { m: 12, info: (u, v) => [u, v] });
        // a thread tied round the roll
        cord(solid, (u) => [9.5 - MIDDLE + Math.sin(u * Math.PI * 2) * 0.25, 2.95 * Math.cos(u * Math.PI * 2), 2.95 * Math.sin(u * Math.PI * 2)], 0.2, 13, 60);
        // the cork, pushed part way in
        turned(solid, [[23.6, 0], [23.6, 1.55], [24.2, 1.72], [26.6, 1.86], [28.8, 2.04], [29.35, 1.92], [29.6, 1.5], [29.62, 0.7], [29.62, 0]], 11, 48);
        // twine wound four times round the neck, knotted, with two frayed ends
        cord(solid, (u) => {
            const q = u * Math.PI * 2 * 4.1;
            return [20.5 - MIDDLE + u * 2.5, 2.42 * Math.cos(q), 2.42 * Math.sin(q)];
        }, 0.27, 13, 260);
        const knot = [21.9 - MIDDLE, 2.7, 0.2];
        cord(solid, (u) => {
            const q = u * Math.PI * 4;
            return [knot[0] + Math.sin(q) * 0.5, knot[1] + Math.sin(q * 1.5) * 0.35, knot[2] + Math.cos(q) * 0.5];
        }, 0.32, 13, 50);
        for (const [side, reach] of [[1, 6.4], [-1, 5.6]]) {
            const path = [knot, [knot[0] + 0.3, 3.7, side * 1.0], [knot[0] - 1.0, 3.6, side * 2.6], [knot[0] - 2.8, 3.6, side * 4.1], [knot[0] - 4.8, 2.4, side * 5.3], [knot[0] - 5.8, 0.6, side * reach]];
            cord(solid, (u) => through(path, u), 0.23, 13, 40);
            const end = path[path.length - 1];
            for (const [dx, dy, dz] of [[-1.1, -0.5, 0.5], [-0.9, -1.1, -0.1], [-1.2, 0.1, -0.4]])
                cord(solid, (u) => [end[0] + dx * u, end[1] + dy * u, end[2] + dz * side * u], (u) => 0.12 * (1 - u * 0.7), 13, 6);
        }

        // the glass: heavy foot, straight sides, shoulder, neck and a rolled lip, with its inner wall
        const glass = mesh();
        const outer = [[0, 0], [0.1, 2.4], [0.4, 4.1], [1.1, 5.05], [2.2, 5.32], [5, 5.22], [9, 5.08], [13, 5.22], [15.4, 5.3], [16.6, 5.05], [17.8, 4.35], [18.8, 3.45], [19.8, 2.65], [21, 2.2], [23, 2.12], [24.4, 2.2], [24.75, 2.72], [25.4, 2.88], [26.15, 2.74], [26.35, 2.2], [26.1, 1.9]];
        turned(glass, outer, 10, 64);
        turned(glass, [[1.3, 0], [1.35, 3.8], [2.3, 4.78], [5, 4.72], [9, 4.58], [13, 4.72], [15.4, 4.8], [16.5, 4.55], [17.6, 3.9], [18.7, 2.95], [19.8, 2.1], [21, 1.72], [23, 1.66], [26.1, 1.9]], 10, 48, true);
        return { solid, glass };
    }

    /** All the triangles in one list, and where each thing starts and ends in it. */
    SeaParts.models = () => {
        const parts = [shark(), ...Object.values(bottle())];
        const corners = new Float32Array(parts.reduce((sum, p) => sum + p.corners.length, 0));
        const index = new Uint32Array(parts.reduce((sum, p) => sum + p.index.length, 0));
        const ranges = [];
        let corner = 0, at = 0;
        for (const part of parts) {
            corners.set(part.corners, corner * 9);
            for (let i = 0; i < part.index.length; i++) index[at + i] = part.index[i] + corner;
            ranges.push({ start: at, count: part.index.length });
            corner += part.corners.length / 9;
            at += part.index.length;
        }
        const [him, solid, glass] = ranges;
        return { corners, index, shark: him, solid, glass };
    };
    SeaParts.LEN = LEN;
    // where his eyes and nostrils are, for painting them
    SeaParts.face = {
        eye: [skin(0.912, 0.27), skin(0.912, Math.PI - 0.27)],
        nose: [skin(0.969, -0.1), skin(0.969, Math.PI + 0.1)],
    };
})();
