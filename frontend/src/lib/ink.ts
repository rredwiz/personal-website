/**
 * The shape behind a hover card: a patch of ink with no straight sides, thinning out
 * to nothing in dithered squares, the way the water clears round the words. Its edge
 * moves a little, like the water's.
 */

/** One square of the dither, in css pixels. */
export const PIXEL = 2;

/** How far the ink reaches past the box it is for, in css pixels. */
export type Reach = { side: number; top: number; bottom: number };

export type Shape = {
    radius: number; // how round the corners are
    inner: number; // how far inside the box the thinning starts
    wobble: number; // how far the edge wanders
};

// 8 x 8 ordered dithering
const BAYER = [
    0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36,
    14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41,
    51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55,
    23, 61, 29, 53, 21,
];
const TURNS = 256; // steps round the edge the wobble is worked out for

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (from: number, to: number, v: number) => {
    const k = clamp((v - from) / (to - from));
    return k * k * (3 - 2 * k);
};

/**
 * A patch for a box of this size. What does not change (how far each square is from
 * the box) is worked out once; `paint` then only has to move the edge.
 */
export function inkPatch(
    width: number,
    height: number,
    reach: Reach,
    shape: Shape,
) {
    const cols = Math.ceil((width + reach.side * 2) / PIXEL);
    const rows = Math.ceil((height + reach.top + reach.bottom) / PIXEL);
    const radius = Math.min(shape.radius, width / 2, height / 2);
    const away = new Float32Array(cols * rows); // distance outside the box
    const turn = new Uint8Array(cols * rows); // which way from the middle
    const out = new Float32Array(cols * rows); // where the ink gives out
    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const at = row * cols + col;
            const x = (col + 0.5) * PIXEL - reach.side - width / 2;
            const y = (row + 0.5) * PIXEL - reach.top - height / 2;
            const dx = Math.abs(x) - width / 2 + radius;
            const dy = Math.abs(y) - height / 2 + radius;
            away[at] =
                Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
                Math.min(Math.max(dx, dy), 0) -
                radius;
            const angle = Math.atan2(y * width, x * height) / (Math.PI * 2);
            turn[at] = Math.floor((angle + 1) * TURNS) % TURNS;
            // top and bottom may reach different distances; blend between them
            const down = clamp(y / height + 0.5);
            const end = reach.top + (reach.bottom - reach.top) * down;
            const sideways = clamp(
                dx / (Math.max(dx, 0) + Math.max(dy, 0) || 1),
            );
            out[at] = end + (reach.side - end) * sideways;
        }
    }
    const wander = new Float32Array(TURNS);

    return {
        cols,
        rows,
        /** Fills `data` (cols x rows, RGBA) with the patch as it is at `time` seconds. */
        paint(data: Uint8ClampedArray, shade: number, time: number) {
            for (let i = 0; i < TURNS; i++) {
                const a = (i / TURNS) * Math.PI * 2;
                wander[i] =
                    shape.wobble *
                    (0.5 * Math.sin(a * 3 + time * 0.9) +
                        0.32 * Math.sin(a * 5 - time * 1.4 + 1.7) +
                        0.18 * Math.sin(a * 9 + time * 0.7 + 4));
            }
            for (let row = 0; row < rows; row++) {
                for (let col = 0; col < cols; col++) {
                    const at = row * cols + col;
                    const edge = away[at] + wander[turn[at]];
                    const solid = 1 - smooth(-shape.inner, out[at], edge);
                    const on =
                        solid > (BAYER[(row & 7) * 8 + (col & 7)] + 0.5) / 64;
                    data[at * 4] = data[at * 4 + 1] = data[at * 4 + 2] = shade;
                    data[at * 4 + 3] = on ? 255 : 0;
                }
            }
        },
    };
}
