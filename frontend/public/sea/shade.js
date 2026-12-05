/* The programs that draw him, the bottle and the water.

   One view for everything, the 2:1 isometric of before: a point (x, y, z) lands on the
   art pixel  target + (2(x - z), x + z - 2y + 28),  and of two points on the same pixel
   the higher one is nearer. So "is this bit of him above or below the water here?" is a
   single comparison of heights. */
(() => {
    const SeaParts = (window.SeaParts ||= {});
    const LEN = SeaParts.LEN;

    // the sun: behind and to the left, so the water in front of it glitters
    const SUN = [-0.4207, 0.7413, -0.5233];
    const unit = (v) => v.map((c) => c / Math.hypot(...v));
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const SX = unit(cross([0, 1, 0], SUN));
    const SY = cross(SUN, SX);
    SeaParts.SHADOW_REACH = 105; // half the width of the patch the sun's picture covers

    const v3 = (a) => `vec3(${a.map((n) => n.toFixed(5)).join(", ")})`;

    const HEAD = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    const float LEN = ${LEN.toFixed(2)};
    const float LEVEL = 10.0;    // height of the sea
    const float DEPTH = 0.4;     // height of his middle
    const vec2 F = vec2(-0.28735, 0.95783);    // the way he is heading (x, z)
    const vec2 SIDE = vec2(0.95783, 0.28735);  // and across him
    const vec3 EYE = vec3(0.57735);            // from the sea towards us
    const vec3 LAMP = vec3(0.5578, 0.6593, 0.5043);   // fills his near side
    const vec3 SUN = ${v3(SUN)};
    const vec3 SUN_X = ${v3(SX)};
    const vec3 SUN_Y = ${v3(SY)};
    const vec3 SUN_AT = vec3(0.0, 5.0, 0.0);
    const float REACH = ${SeaParts.SHADOW_REACH.toFixed(1)};
    `;

    // moves one corner to where it is this instant
    const SWIM = `
    layout(location = 0) in vec3 aPlace;   // along, up, side, in his own frame
    layout(location = 1) in vec3 aFacing;
    layout(location = 2) in vec3 aInfo;    // material, and where on it
    uniform float uBeat, uLift, uPitch;
    uniform vec3 uPose;   // bob, pitch, tail flick
    uniform vec2 uRoll;   // cos, sin
    uniform vec3 uBottleAt;
    uniform mat3 uBottleTurn;
    float spine(float s, float beat) {
        return sin(s * 5.4 + beat) * LEN * 0.06 * pow(max(0.0, 1.0 - s), 1.7) + sin(beat + 2.4) * LEN * 0.012 * s;
    }
    vec3 swim(out vec3 normal) {
        if (aInfo.x > 9.5) { // the bottle just floats
            normal = uBottleTurn * aFacing;
            return uBottleAt + uBottleTurn * (aPlace * 0.76);
        }
        float along = aPlace.x, s = clamp(along / LEN, 0.0, 1.0);
        float across = aPlace.z + max(0.0, 0.14 * LEN - along) * uPose.z;   // the tail fin flicks
        float high = aPlace.y;
        if (aInfo.x > 2.5 && aInfo.x < 3.5) high += sin(uBeat + 0.9) * 0.07 * max(abs(aPlace.z) - 8.0, 0.0); // side fins row
        vec2 rolled = vec2(uRoll.x * high + uRoll.y * across, -uRoll.y * high + uRoll.x * across);
        float lateral = rolled.y + spine(s, uBeat);
        float up = rolled.x + DEPTH + uPose.x + (along / LEN - 0.5) * uPose.y;
        float ahead = along - 0.52 * LEN;
        vec2 n = vec2(uRoll.x * aFacing.y + uRoll.y * aFacing.z, -uRoll.y * aFacing.y + uRoll.x * aFacing.z);
        float slope = (spine(min(1.0, s + 0.01), uBeat) - spine(max(0.0, s - 0.01), uBeat)) / (0.02 * LEN) - (along < 0.14 * LEN ? uPose.z : 0.0);
        float bend = atan(slope);
        float na = aFacing.x * cos(bend) - n.y * sin(bend);
        float nw = aFacing.x * sin(bend) + n.y * cos(bend);
        float cp = cos(uPitch), sp = sin(uPitch);
        float tipped = cp * ahead - sp * (up - DEPTH);
        float raised = sp * ahead + cp * (up - DEPTH) + DEPTH + uLift;
        float na2 = cp * na - sp * n.x;
        normal = vec3(F.x * na2 + SIDE.x * nw, sp * na + cp * n.x, F.y * na2 + SIDE.y * nw);
        return vec3(F.x * tipped + SIDE.x * lateral, raised, F.y * tipped + SIDE.y * lateral);
    }
    `;

    const VIEW = `
    uniform vec2 uRes, uTarget;   // art pixels
    uniform float uZoom;          // art pixels per unit, relative to the usual
    vec4 seen(vec3 w) {
        vec2 s = uTarget + vec2(2.0 * (w.x - w.z), w.x + w.z - 2.0 * w.y + 28.0) * uZoom;
        return vec4(s.x / uRes.x * 2.0 - 1.0, 1.0 - s.y / uRes.y * 2.0, -(w.x + w.y + w.z) / 900.0, 1.0);
    }
    `;

    const HIM_VERTEX = `${HEAD}${SWIM}${VIEW}
    uniform float uMirrored;
    out vec3 vNormal, vLocal, vInfo, vFacing;
    out float vHeight;
    void main() {
        vec3 n;
        vec3 w = swim(n);
        vHeight = w.y;
        if (uMirrored > 0.5) w.y = 2.0 * LEVEL - w.y;
        vNormal = n;
        vLocal = aPlace;
        vInfo = aInfo;
        vFacing = aFacing;
        gl_Position = seen(w);
    }`;

    /* ------------------------------------------------------------ markings */
    const PAINT = (eyes) => `
    in vec3 vNormal, vLocal, vInfo, vFacing;
    in float vHeight;
    uniform float uFaceless;   // 1: no eyes, mouth, teeth or nostrils
    const vec3 EYE_AT[2] = vec3[2](${eyes.eye.map(v3).join(", ")});
    const vec3 NOSE_AT[2] = vec3[2](${eyes.nose.map(v3).join(", ")});
    uniform highp sampler3D uGrain;   // 64 x 64 x 64 random values
    float noise3(vec3 p) {
        vec3 i = floor(p), f = p - i;
        f = f * f * (3.0 - 2.0 * f);
        return textureLod(uGrain, (i + f + 0.5) / 64.0, 0.0).r;
    }
    float stroke(float d, float width) { return 1.0 - smoothstep(width * 0.45, width, abs(d)); }
    float scar(vec2 p, vec2 a, vec2 b, float width) {
        vec2 pa = p - a, ba = b - a;
        float k = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        return stroke(length(pa - ba * k), width * (0.4 + 0.6 * sin(3.14159 * k)));
    }
    float body(vec3 q, float s, float angle) {
        float h = sin(angle);   // -1 belly .. 1 back
        // dark above, white below, with the ragged edge between that every great white has
        float edge = -0.17 + (noise3(q * 0.15) - 0.5) * 0.52 + (noise3(q * 0.52) - 0.5) * 0.2
                   + smoothstep(0.78, 0.92, s) * 0.2 - smoothstep(0.3, 0.14, s) * 0.14 + sin(s * 31.0) * 0.04;
        float belly = 1.0 - smoothstep(edge - 0.045, edge + 0.045, h);
        float back = 0.31 + (noise3(q * 0.21) - 0.5) * 0.15 + (noise3(q * 1.6) - 0.5) * 0.06 - smoothstep(0.55, 1.0, h) * 0.07
                   + smoothstep(0.35, -0.1, h) * 0.07;
        float tone = mix(back, 0.9 + (noise3(q * 0.9) - 0.5) * 0.08, belly);
        tone += stroke(h - 0.08 - sin(s * 7.0) * 0.02, 0.035) * 0.07 * (1.0 - belly) * step(0.2, s) * step(s, 0.79);   // lateral line
        for (int i = 0; i < 5; i++) {   // gill slits
            float at = 0.766 - float(i) * 0.021 + 0.017 * h * h - 0.007 * h;
            float within = smoothstep(-0.6, -0.44, h) * (1.0 - smoothstep(0.3, 0.48, h));
            float d = (s - at) * LEN;
            tone *= 1.0 - stroke(d, 0.6) * within * 0.82;
            tone += stroke(d + 0.78, 0.55) * within * 0.11;   // the flap behind catches the light
        }
        if (uFaceless < 0.5 && s > 0.834 && s < 0.946) {   // the mouth, and a row of teeth along it
            float lip = mix(-0.34, -0.96, smoothstep(0.845, 0.942, s));
            float d = h - lip;
            tone = mix(tone, 0.05, stroke(d, 0.09) * smoothstep(0.834, 0.852, s));
            float tooth = abs(fract(s * LEN / 1.3) - 0.5) * 2.0;
            if (d > 0.04 && d < 0.04 + 0.15 * (1.0 - tooth) && s < 0.926) tone = 0.96;
        }
        for (int i = 0; i < 2; i++) {
            if (uFaceless > 0.5) break;
            float e = distance(q, EYE_AT[i]);
            if (e < 2.1) {
                tone = mix(tone, 0.46, stroke(e - 1.7, 0.5));
                if (e < 1.45) tone = 0.015;
                if (distance(q, EYE_AT[i] + vec3(0.45, 0.55, i == 0 ? 0.3 : -0.3)) < 0.55) tone = 0.95;
            }
            float nose = distance(q * vec3(1.0, 1.7, 1.0), NOSE_AT[i] * vec3(1.0, 1.7, 1.0));
            tone = mix(tone, 0.08, 1.0 - smoothstep(0.5, 0.9, nose));
        }
        // the black spot behind the side fin, and old scars
        tone = mix(tone, 0.07, 1.0 - smoothstep(1.3, 2.3, length(vec2((s - 0.625) * LEN, (h + 0.36) * 9.0))));
        vec2 map = vec2(s * LEN, angle * 9.0);
        float marks = scar(map, vec2(71.0, 5.5), vec2(78.0, 9.5), 0.34) + scar(map, vec2(72.5, 4.6), vec2(78.5, 8.0), 0.26)
                    + scar(map, vec2(47.0, 12.5), vec2(52.0, 8.0), 0.3) + scar(map, vec2(87.0, 2.5), vec2(92.0, 3.6), 0.28)
                    + scar(map, vec2(33.0, 7.0), vec2(36.5, 10.5), 0.26);
        tone = mix(tone, 0.55, clamp(marks, 0.0, 1.0) * (1.0 - belly) * 0.8);
        return tone;
    }
    float fin(int m, vec3 q, float u, float t) {
        float tone = 0.31 + (noise3(q * 0.28) - 0.5) * 0.13 + (noise3(q * 1.8) - 0.5) * 0.06;
        tone += (noise3(vec3(u * 3.0, t * 30.0, 4.0)) - 0.5) * 0.07;   // faint rays
        tone += (1.0 - smoothstep(0.0, 0.5, t)) * 0.07 + (noise3(q * 0.11) - 0.5) * 0.13 * (1.0 - t);
        tone *= 1.0 - smoothstep(0.7, 1.0, t) * 0.46;                   // darker tips
        tone += smoothstep(0.86, 1.0, u) * 0.15;                        // the thin back edge lets light through
        tone += (1.0 - smoothstep(0.0, 0.09, u)) * 0.12;                // the worn front edge
        if (m == 3 && vFacing.y < -0.15) {                              // side fins: white beneath, black tipped
            tone = mix(0.86, 0.07, smoothstep(0.7, 0.78, t + (noise3(q * 0.5) - 0.5) * 0.14));
        }
        return tone;
    }
    float markings(out float gloss) {
        int m = int(vInfo.x + 0.5);
        float u = vInfo.y, v = vInfo.z;
        gloss = 0.55;
        if (m == 0) return clamp(body(vLocal, u, v), 0.015, 0.97);
        if (m < 10) {
            if (m == 1) {   // nicks out of the back edge of the back fin
                float nick = max(0.0, 1.0 - abs(v - 0.63) / 0.04) * 0.17 + max(0.0, 1.0 - abs(v - 0.8) / 0.028) * 0.12
                           + max(0.0, 1.0 - abs(v - 0.4) / 0.02) * 0.07;
                if (u > 1.0 - nick) discard;
            }
            return clamp(fin(m, vLocal, u, v), 0.015, 0.97);
        }
        gloss = 0.15;
        if (m == 11) {   // cork
            float tone = 0.52 + (noise3(vLocal * 3.1) - 0.5) * 0.24 - step(0.67, noise3(vLocal * 2.3 + 11.0)) * 0.18;
            return tone - stroke(vLocal.x - 10.2, 0.18) * 0.2;
        }
        if (m == 12) {   // the letter: lines of handwriting on the outer turn
            float tone = 0.93 + (noise3(vLocal * 2.0) - 0.5) * 0.05;
            float row = u * 30.0;
            float inked = step(0.4, noise3(vec3(v * 44.0, floor(row) * 3.7, 0.0))) * step(0.1, v) * step(v, 0.9 - noise3(vec3(floor(row), 7.0, 3.0)) * 0.3);
            if (fract(row) < 0.34 && u > 0.5 && u < 0.97) tone = mix(tone, 0.26, inked);
            if (v < 0.03 || v > 0.97 || u > 0.985) tone = 0.55;
            return tone;
        }
        return 0.4 + step(0.5, fract(u * 1.4 + v * 3.0)) * 0.3;   // twine, twisted
    }
    `;

    const HIM_FRAGMENT = (eyes) => `${HEAD}${PAINT(eyes)}
    layout(location = 0) out vec4 oPaint;   // how dark his skin is, how glossy, material, covered
    layout(location = 1) out vec4 oShape;   // facing, height
    void main() {
        float gloss;
        float tone = markings(gloss);
        vec3 n = normalize(vNormal);
        if (dot(n, EYE) < -0.1) n = -n;
        // fine grain in the skin, enough to break up the shine
        if (vInfo.x < 9.5) {
            n = normalize(n + (vec3(noise3(vLocal * 1.3), noise3(vLocal * 1.3 + 7.0), noise3(vLocal * 1.3 + 13.0)) - 0.5) * 0.12);
            if (vInfo.x > 0.5) n = normalize(n + (vec3(noise3(vLocal * 0.17 + 3.0), noise3(vLocal * 0.17 + 9.0), noise3(vLocal * 0.17 + 21.0)) - 0.5) * 0.55);
        }
        oPaint = vec4(tone, gloss, vInfo.x / 32.0, 1.0);
        oShape = vec4(n, vHeight);
    }`;

    // what stands above the water, upside down, for its reflection. It is rippled and
    // faint, so it goes without markings.
    const MIRROR_FRAGMENT = `${HEAD}
    in vec3 vNormal, vInfo;
    in float vHeight;
    out vec4 colour;
    void main() {
        if (vHeight < LEVEL - 0.3) discard;
        vec3 n = normalize(vNormal);
        if (dot(n, EYE) < -0.1) n = -n;
        float tone = vInfo.x > 10.5 ? 0.55 : 0.31;
        float day = tone * (0.3 + 0.2 * n.y + 0.55 * max(dot(n, LAMP), 0.0)) + 0.05;
        float night = tone * 0.1 + pow(1.0 - abs(dot(n, EYE)), 3.0) * 0.12;
        colour = vec4(day, night, 0.0, 1.0);
    }`;

    const GLASS_FRAGMENT = `${HEAD}
    in vec3 vNormal;
    in float vHeight;
    out vec4 glass;   // facing, height
    void main() {
        vec3 n = normalize(vNormal);
        if (dot(n, EYE) < 0.0) n = -n;
        glass = vec4(n, vHeight);
    }`;

    // what the sun can see, for shadows
    const SUN_VERTEX = `${HEAD}${SWIM}
    void main() {
        vec3 normal;
        vec3 d = swim(normal) - SUN_AT;
        gl_Position = vec4(dot(d, SUN_X) / REACH, dot(d, SUN_Y) / REACH, -dot(d, SUN) / 400.0, 1.0);
    }`;
    const SUN_FRAGMENT = `#version 300 es
    precision highp float;
    void main() {}`;

    /* ============================================================ the water */
    const WATER_VERTEX = `${HEAD}${VIEW}
    layout(location = 0) in vec2 aGrid;
    uniform vec2 uSizes, uDrift;
    uniform float uPeriod, uAmp;
    uniform sampler2D uMoveA, uMoveB, uSim;
    out vec3 vWorld;
    out vec2 vFlat;   // where in the water this is, before the waves pushed it about
    void main() {
        vec2 s = mix(vec2(-28.0, -44.0) * uZoom, uRes + vec2(28.0, 44.0) * uZoom, aGrid);
        float across = (s.x - uTarget.x) * 0.5 / uZoom;                // x - z
        float down = (s.y - uTarget.y) / uZoom - 28.0 + 2.0 * LEVEL;   // x + z
        vec2 level = vec2(down + across, down - across) * 0.5;
        vec2 q = level + uDrift;
        vec4 a = textureLod(uMoveA, q / uSizes.x, 0.0);
        vec4 b = textureLod(uMoveB, q / uSizes.y, 1.0);
        float ripple = textureLod(uSim, q / uPeriod, 0.0).r;
        vWorld = vec3(level.x, LEVEL, level.y) + vec3(a.x + b.x, a.y + b.y + ripple * 0.5, a.z + b.z) * uAmp;
        vFlat = q;
        gl_Position = seen(vWorld);
    }`;

    const DITHER = `
    float bayer2(vec2 a) {
        a = floor(a);
        return fract(a.x * 0.5 + a.y * a.y * 0.75);
    }
    float bayer8(vec2 a) {
        return bayer2(0.25 * a) * 0.0625 + bayer2(0.5 * a) * 0.25 + bayer2(a);
    }
    `;
    const COMMON = `
    float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
    }
    float noise(vec2 p) {
        vec2 i = floor(p), f = p - i;
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
    }
    ${DITHER}
    `;

    const WATER_FRAGMENT = `${HEAD}${DITHER}
    uniform sampler2D uNoise;   // 256 x 256 random values, two to a pixel
    float noise(vec2 p) {
        vec2 i = floor(p), f = p - i;
        f = f * f * (3.0 - 2.0 * f);
        return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r;
    }
    uniform vec2 uRes, uTarget;
    uniform vec3 uFade;     // where the water begins: start, width, 0 = left to right, 1 = top down
    uniform vec4 uCard[3];  // the open section, the open note and the thank-you: centre and half size, art pixels
    uniform vec3 uOpen;     // 0..1 each
    uniform vec3 uButton;   // the light / dark button: centre and radius, art pixels
    uniform vec2 uSizes;
    uniform float uPeriod, uTexel, uClock, uSharp, uZoom;
    uniform float uBake;    // 0 live; 1 a plain tile of water; 2 him above the water; 3 the bottle; 4 him below
    uniform sampler2D uMoveA, uSlopeA, uMoveB, uSlopeB, uSim;
    uniform sampler2D uPaint, uShape, uGlass, uShadow, uMirror;
    in vec3 vWorld;
    in vec2 vFlat;
    out vec4 colour;   // grey by day, grey by night, plain paper

    // 1 where the sun reaches p
    float sunlit(vec3 p) {
        vec3 d = p - SUN_AT;
        vec2 uv = vec2(dot(d, SUN_X), dot(d, SUN_Y)) / REACH * 0.5 + 0.5;
        if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return 1.0;
        float z = -dot(d, SUN) / 400.0 * 0.5 + 0.5 - 0.0018;
        vec2 t = 1.0 / vec2(textureSize(uShadow, 0));
        return 0.25 * (step(z, texture(uShadow, uv + t * vec2(-0.7, -0.3)).r) + step(z, texture(uShadow, uv + t * vec2(0.3, -0.7)).r)
                     + step(z, texture(uShadow, uv + t * vec2(0.7, 0.3)).r) + step(z, texture(uShadow, uv + t * vec2(-0.3, 0.7)).r));
    }

    // the sky the water mirrors: (by day, by night)
    vec2 sky(vec3 d) {
        float up = clamp(d.y, 0.0, 1.0);
        vec2 c = d.xz / (d.y + 0.22) * 1.9 + uClock * vec2(0.011, 0.007);
        float cloud = noise(c) * 0.57 + noise(c * 2.3 + 17.0) * 0.29 + noise(c * 5.1 + 3.0) * 0.14;
        float day = mix(1.06, 0.34, smoothstep(0.05, 0.95, up));
        day = mix(day, 1.08, smoothstep(0.5, 0.78, cloud) * 0.75);
        float night = mix(0.16, 0.004, smoothstep(0.0, 0.8, up)) + smoothstep(0.52, 0.82, cloud) * 0.075;
        float sun = max(dot(d, SUN), 0.0);
        day += pow(sun, 16.0) * 0.22;
        night += pow(sun, 28.0) * 0.12;
        return vec2(day, night);
    }

    // one sample of him (or the cork and paper) at an art pixel position, y downwards
    bool him(vec2 p, out vec4 paint, out vec4 shape) {
        vec2 at = vec2(p.x, uRes.y - p.y) * uSharp;
        ivec2 size = textureSize(uPaint, 0);
        if (at.x < 0.0 || at.y < 0.0 || at.x >= float(size.x) || at.y >= float(size.y)) return false;
        paint = texelFetch(uPaint, ivec2(at), 0);
        if (paint.a < 0.5) return false;
        shape = texelFetch(uShape, ivec2(at), 0);
        return true;
    }
    // where in the world a sample of him is
    vec3 worldAt(vec2 p, float y) {
        float across = (p.x - uTarget.x) * 0.5 / uZoom, down = (p.y - uTarget.y) / uZoom - 28.0 + 2.0 * y;
        return vec3((down + across) * 0.5, y, (down - across) * 0.5);
    }

    // his skin out in the air: lit by sun and sky, wet and shining
    vec2 dry(vec4 paint, vec4 shape, vec3 p) {
        vec3 n = normalize(shape.xyz);
        float skin = paint.r, gloss = paint.g;
        float lit = sunlit(p + n * 0.9);
        float sun = max(dot(n, SUN), 0.0) * lit, fill = max(dot(n, LAMP), 0.0);
        float ambient = 0.5 + 0.5 * n.y;
        float facing = max(dot(n, EYE), 0.0);
        vec3 r = reflect(-EYE, n);
        r.y = abs(r.y);
        vec2 mirror = sky(r);
        float edge = 0.035 + 0.9 * pow(1.0 - facing, 3.5);
        float shine = pow(max(dot(r, SUN), 0.0), 30.0) * lit + 0.6 * pow(max(dot(reflect(-LAMP, n), EYE), 0.0), 26.0);
        float day = skin * (0.14 + 0.34 * ambient + 0.74 * fill * mix(0.55, 1.0, lit) + 0.45 * sun) + mirror.x * edge * 0.5 * gloss + shine * gloss * 0.6;
        // by night the moon behind him picks out his edges and the wet on his back
        float rim = pow(1.0 - facing, 2.0) * (0.35 + 0.65 * max(dot(n, SUN), 0.0));
        float night = skin * (0.12 + 0.16 * ambient + 0.24 * fill + 0.55 * sun) + mirror.y * edge * gloss
                    + shine * gloss * 0.6 + rim * 0.55 * gloss;
        return vec2(day, night);
    }
    // and seen through the water: soft light, rippling caustics, fading with depth
    vec2 wet(vec4 paint, vec4 shape, vec3 p, float depth, float caustic) {
        vec3 n = normalize(shape.xyz);
        float up = max(n.y, 0.0);
        float lit = sunlit(p + n * 0.9);
        float light = 0.34 + 0.4 * max(dot(n, LAMP), 0.0) + 0.28 * max(dot(n, SUN), 0.0) * lit + 0.16 * up;
        float ripple = mix(1.0, caustic, up * lit);
        float day = paint.r * light * 0.86 * ripple + 0.04;
        float night = paint.r * (0.24 + 0.3 * up + 0.16 * max(dot(n, SUN), 0.0)) * ripple * ripple + 0.02;
        return vec2(day, night);
    }

    // froth: bright walls between bubbles of two sizes
    float cells(vec2 p) {
        vec2 i = floor(p), f = p - i;
        float one = 8.0, two = 8.0;
        for (int y = -1; y <= 1; y++)
            for (int x = -1; x <= 1; x++) {
                vec2 g = vec2(float(x), float(y));
                vec2 r = g + texelFetch(uNoise, ivec2(i + g) & 255, 0).rg - f;
                float d = dot(r, r);
                if (d < one) { two = one; one = d; }
                else if (d < two) two = d;
            }
        return sqrt(two) - sqrt(one);
    }

    uniform float uLevels;   // greys, less one: 15 on the site
    float grade(float v, float threshold) {
        float level = clamp(v, 0.0, 1.0) * uLevels;
        float step_ = floor(level);
        if (level - step_ > threshold) step_ += 1.0;
        return step_ / uLevels;
    }

    void main() {
        vec2 px = vec2(floor(gl_FragCoord.x), floor(uRes.y - gl_FragCoord.y));
        vec2 mid = px + 0.5;
        float threshold = bayer8(px) + 0.5 / 64.0;
        const vec4 PAPER = vec4(1.0, 0.0, 1.0, 1.0);

        // the water thins out, pixel by pixel, where the headers are
        if (((uFade.z < 0.5 ? px.x : px.y) - uFade.x) / uFade.y <= threshold) { colour = PAPER; return; }
        // round the light / dark button it dissolves the same way
        if (1.0 - smoothstep(-1.0, 22.0, length(mid - uButton.xy) - uButton.z) > threshold) { colour = PAPER; return; }
        // behind open text, the bottle's note and its thank-you, a soft rounded clearing
        for (int i = 0; i < 3; i++) {
            if (uOpen[i] <= 0.001) continue;
            const float CORNER = 34.0, FEATHER = 36.0;
            vec2 d = abs(mid - uCard[i].xy) - uCard[i].zw + CORNER;
            float edge = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - CORNER;
            if ((1.0 - smoothstep(-3.0, FEATHER, edge)) * uOpen[i] > threshold) { colour = PAPER; return; }
        }

        /* the surface: slopes of swell, chop and whatever has disturbed it */
        vec2 qa = vFlat / uSizes.x, qb = vFlat / uSizes.y, qs = vFlat / uPeriod;
        vec4 sa = texture(uSlopeA, qa), sb = texture(uSlopeB, qb);
        float gust = noise(vFlat / 74.0) * 0.7 + noise(vFlat / 29.0 + 11.0) * 0.3;
        if (uBake > 0.5) gust = 0.4 + 0.28 * gust;   // an even breeze: gusts would repeat in the light version's tile
        vec2 slope = sa.xy / max(1.0 + sa.zw, 0.45) * (0.85 + 0.3 * gust) + sb.xy / max(1.0 + sb.zw, 0.45) * (0.3 + 1.4 * gust * gust);
        vec4 sim = texture(uSim, qs);
        vec2 grad = vec2(texture(uSim, qs + vec2(uTexel, 0.0)).r - texture(uSim, qs - vec2(uTexel, 0.0)).r,
                         texture(uSim, qs + vec2(0.0, uTexel)).r - texture(uSim, qs - vec2(0.0, uTexel)).r);
        slope += grad * (0.85 / (2.0 * uPeriod * uTexel));
        if (uBake > 1.5) slope = vec2(0.0);
        vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));

        // a touch of perspective for the light alone, so sky and glitter change across the sea
        vec2 off = uBake > 0.5 ? vec2(0.06, 0.03) : (mid - uTarget) / uRes.y;
        vec3 v = normalize(EYE - (vec3(0.7071, 0.0, -0.7071) * off.x + vec3(0.7071, 0.0, 0.7071) * off.y) * 0.4);
        float nv = max(dot(n, v), 0.02);
        float fresnel = clamp(0.07 + 1.9 * pow(1.0 - nv, 2.7), 0.0, 1.0);
        vec3 r = reflect(-v, n);
        r.y = max(r.y, 0.02);
        r = normalize(r);
        float lit = sunlit(vWorld);

        /* what is seen down through the water */
        float crest = clamp((vWorld.y - LEVEL) * 0.2, -0.45, 0.7);
        float lean = dot(n.xz, SUN.xz);
        vec2 deep = vec2(0.69 + lean * 0.5 + crest * 0.11, 0.019 + max(lean, 0.0) * 0.09 + max(crest, 0.0) * 0.02);
        float patchy = uBake > 1.5 ? 0.5 : noise(vFlat / 61.0) * 0.65 + noise(vFlat / 23.0 + 5.0) * 0.35;
        deep *= vec2(0.9 + patchy * 0.2, 0.7 + patchy * 0.6);

        vec3 t = refract(-EYE, n, 0.7502);
        vec3 bend = t / max(-t.y, 0.35) + 1.0;
        vec2 shift = (vec2(2.0 * (bend.x - bend.z), bend.x + bend.z) - vec2(0.0, 0.42)) * uZoom;

        vec4 paint, shape;
        float depth = 6.0;
        if (him(mid + shift * depth, paint, shape) && shape.w < vWorld.y) depth = clamp(vWorld.y - shape.w, 0.0, 36.0);
        vec2 look = mid + shift * depth;
        float shade = min(sunlit(vWorld + t * 7.0), sunlit(vWorld + t * 17.0));
        deep *= mix(vec2(0.78, 0.55), vec2(1.0), shade);   // his shadow in the water under him

        vec4 paints = vec4(0.0), shapes = vec4(0.0);
        float below = 0.0, cover = 0.0;   // cover: how much of him shows, when he is drawn alone
        vec2 alone = vec2(0.0);
        for (int i = 0; i < 4; i++) {
            vec2 jitter = vec2(float(i & 1), float(i >> 1)) * 0.5 - 0.25;
            if (!him(look + jitter, paint, shape) || shape.w >= vWorld.y - 0.05) continue;
            paints += paint;
            shapes += shape;
            below += 1.0;
        }
        if (below > 0.0) {
            paints /= below;
            shapes /= below;
            float far = max(vWorld.y - shapes.w, 0.0);
            // light bent by the waves above: bright where they focus it
            vec2 qe = (vFlat + SUN.xz / SUN.y * far * 0.75) / uSizes.y;
            float e = 1.6;
            float curve = textureLod(uSlopeB, qe + vec2(e / uSizes.y, 0.0), 1.0).x - textureLod(uSlopeB, qe - vec2(e / uSizes.y, 0.0), 1.0).x
                        + textureLod(uSlopeB, qe + vec2(0.0, e / uSizes.y), 1.0).y - textureLod(uSlopeB, qe - vec2(0.0, e / uSizes.y), 1.0).y;
            float caustic = clamp(0.62 / max(0.28, 0.82 + curve / (2.0 * e) * (3.0 + far * 0.55)), 0.62, 1.9);
            vec2 skin = wet(paints, shapes, worldAt(look, shapes.w), far, caustic);
            deep = mix(deep, mix(deep * vec2(0.9, 1.0), skin, exp(-far * 0.036)), below / 4.0);
            alone = skin;
            cover = exp(-far * 0.036) * 0.9 * below / 4.0;
        }
        vec2 under = alone;
        float underCover = cover;
        if (uBake == 2.0) { alone = vec2(0.0); cover = 0.0; }

        /* the surface itself */
        vec2 mirror = sky(r);
        vec2 water = mix(deep, mirror, fresnel);
        vec4 reflected = texture(uMirror, (vec2(px.x, uRes.y - 1.0 - px.y) + 0.5 + n.xz * vec2(22.0, -15.0)) / uRes);
        water = mix(water, reflected.rg, reflected.a * clamp(fresnel * 1.4 + 0.2, 0.0, 0.7));
        water *= mix(vec2(0.86, 0.7), vec2(1.0), lit);
        float glint = max(dot(r, SUN), 0.0);
        water += vec2(pow(glint, 620.0) * 1.9 + pow(glint, 70.0) * 0.05, pow(glint, 720.0) * 0.82 + pow(glint, 70.0) * 0.09) * lit;

        /* him, where he stands above it */
        float count = 0.0, lap = 0.0;
        paints = vec4(0.0);
        shapes = vec4(0.0);
        for (int i = 0; i < 4; i++) {
            vec2 jitter = vec2(float(i & 1), float(i >> 1)) * 0.5 - 0.25;
            if (!him(mid + jitter, paint, shape)) continue;
            float over = shape.w - vWorld.y;
            lap = max(lap, 1.0 - smoothstep(0.1, 1.5, abs(over)));
            if (over <= 0.0) continue;
            paints += paint;
            shapes += shape;
            count += 1.0;
        }
        vec2 col = water;
        if (count > 0.0) {
            shapes /= count;
            alone = dry(paints / count, shapes, worldAt(mid, shapes.w));
            col = mix(water, alone, count / 4.0);
            cover = max(cover, count / 4.0);
            if (count > 2.5) {   // a fine line round what stands clear, as pixel art does
                for (int i = 0; i < 4; i++) {
                    vec2 step_ = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
                    if (!him(mid + step_, paint, shape) || shape.w < vWorld.y - 0.3) {
                        col = vec2(col.x * 0.55, max(col.y, 0.34));
                        alone = col;
                        break;
                    }
                }
            }
        }

        /* foam: broken crests, wake, and the froth where he cuts the surface */
        float foam = uBake > 1.5 ? 0.0 : max(max(texture(uMoveA, qa).a * 0.62, texture(uMoveB, qb).a * 0.2), sim.b);
        // look a little way round for him too, so froth gathers just outside his outline
        for (int i = 0; i < 4; i++) {
            vec2 step_ = i == 0 ? vec2(3.0, 0.0) : i == 1 ? vec2(-3.0, 0.0) : i == 2 ? vec2(0.0, 2.5) : vec2(0.0, -2.5);
            if (him(mid + step_, paint, shape)) lap = max(lap, (1.0 - smoothstep(0.2, 2.2, abs(shape.w - vWorld.y))) * 0.55);
        }
        foam = max(foam, lap * (0.55 + 0.45 * noise(vFlat * 0.45 + uClock * 2.0)));
        if (foam > 0.025 && uBake != 1.0 && uBake < 2.5) {
            vec2 torn = vFlat + (vec2(noise(vFlat * 0.8), noise(vFlat * 0.8 + 31.0)) - 0.5) * 2.2 + (uBake > 1.5 ? vec2(uClock * 2.6, uClock * 1.1) : vec2(0.0));
            float froth = (1.0 - smoothstep(0.02, 0.5, cells(torn * 0.86))) * 0.3 + noise(torn * 0.34) * 0.38 + noise(torn * 1.7) * 0.32;
            float on = smoothstep(1.0 - foam * 0.92, 1.16 - foam * 0.92, froth);
            vec2 white = vec2(1.02, 0.5) * (0.84 + 0.16 * lit) - (1.0 - froth) * vec2(0.14, 0.12);
            col = mix(col, white, on * (count > 2.5 ? 0.45 : 0.94));
            alone = mix(alone, white, on * (count > 2.5 ? 0.45 : 1.0));
            cover = max(cover, on * 0.94);
        }

        /* the bottle's glass */
        vec2 spot = vec2(px.x, uRes.y - 1.0 - px.y);
        ivec2 cell = ivec2((spot + 0.5) * uSharp);
        vec4 glass = texelFetch(uGlass, cell, 0);
        if (glass.w > -500.0) {
            vec3 gn = normalize(glass.xyz);
            float facing = clamp(abs(dot(gn, EYE)), 0.0, 1.0);
            vec2 bent = mid + vec2(gn.x - gn.z, (gn.x + gn.z) * 0.5 - gn.y + 0.6) * 2.2;
            vec2 inside = col;
            if (him(bent, paint, shape) && paint.b > 10.5 / 32.0) inside = dry(paint, shape, worldAt(bent, shape.w));
            inside = inside * (0.86 - 0.46 * pow(1.0 - facing, 2.0)) + vec2(0.035, 0.035);
            vec3 gr = reflect(-EYE, gn);
            inside = mix(inside, sky(gr), clamp(0.04 + 0.85 * pow(1.0 - facing, 3.0), 0.0, 1.0));
            float spark = pow(max(dot(gr, SUN), 0.0), 40.0) + pow(max(dot(gr, LAMP), 0.0), 90.0)
                        + smoothstep(0.982, 0.996, dot(gn, normalize(vec3(0.12, 0.86, 0.5))));
            inside += vec2(1.0, 0.75) * min(spark, 1.0);
            float streak = smoothstep(0.9, 0.97, dot(gn, normalize(vec3(-0.1, 0.9, 0.42))));
            inside = mix(inside, vec2(1.0, 0.62), streak * 0.55);
            if (glass.w < vWorld.y) inside = mix(inside, deep, 0.38);        // the part under water
            col = inside;
            // a fine line round it
            for (int i = 0; i < 4; i++) {
                ivec2 step_ = i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1);
                if (texelFetch(uGlass, cell + step_ * int(uSharp), 0).w < -500.0) {
                    col = glass.w < vWorld.y ? col * 0.82 : vec2(col.x * 0.56, max(col.y, 0.44));
                    break;
                }
            }
            if (abs(glass.w - vWorld.y) < 0.55 && noise(vFlat * 1.1) > 0.4) col = vec2(1.0, 0.55);   // lapping
        }

        if (uBake > 1.5) {   // him, or the bottle, with nothing round them
            if (uBake > 3.5) { alone = under; cover = underCover; }
            else if (glass.w > -500.0) { alone = col; cover = 0.9; }
            col = alone;
        }
        // the day sea is kept high and bright, so the page stays light
        float day = clamp((col.x - 0.55) * 1.16 + 0.625, 0.0, 1.0);
        float night = clamp(col.y * 1.04, 0.0, 1.0);
        // baked pictures keep their smooth greys; the light version dithers them as it loads
        if (uBake > 0.5) { colour = vec4(day, night, uBake > 1.5 ? cover : 0.0, 1.0); return; }
        colour = vec4(grade(day, threshold), grade(night, threshold), 0.0, 1.0);
    }`;

    /* ============================================================ spray thrown into the air */
    const SPRAY_VERTEX = `${HEAD}${VIEW}
    layout(location = 0) in vec4 aDrop;   // where, and how big
    void main() {
        gl_Position = seen(aDrop.xyz);
        gl_PointSize = aDrop.w;
    }`;
    const SPRAY_FRAGMENT = `#version 300 es
    precision highp float;
    out vec4 colour;
    void main() {
        colour = vec4(1.0, 0.62, 0.0, 1.0);
    }`;

    /* ============================================================ on to the screen */
    const SCREEN_FRAGMENT = `#version 300 es
    precision highp float;
    precision highp int;
    uniform sampler2D uScene;  // the sea at art size: day, night, plain paper
    uniform vec2 uRes;         // the screen, in real pixels
    uniform float uScale;      // real pixels per art pixel
    uniform int uFrom, uTo;    // 0 light, 1 dark
    uniform float uWave;       // 0..1, how far the change has travelled
    uniform vec2 uOrigin;      // the button, in real pixels
    uniform float uReach;      // from the button to the farthest corner
    uniform float uBand;       // how deep the pixel front is
    uniform float uReveal;     // 0..1 while the page is opening
    uniform vec2 uHim;         // where he is, in the pixels being drawn
    out vec4 colour;
    ${COMMON}
    void main() {
        vec2 px = vec2(floor(gl_FragCoord.x), floor(uRes.y - gl_FragCoord.y));
        ivec2 art = ivec2(px / uScale);
        vec4 scene = texelFetch(uScene, ivec2(art.x, textureSize(uScene, 0).y - 1 - art.y), 0);

        int theme = uWave >= 1.0 ? uTo : uFrom;
        float spark = -1.0;
        if (uWave > 0.0 && uWave < 1.0) {
            float eased = uWave < 0.5 ? 4.0 * uWave * uWave * uWave : 1.0 - pow(2.0 - 2.0 * uWave, 3.0) / 2.0;
            float radius = eased * (uReach + uBand * 1.3);
            float away = length(px + 0.5 - uOrigin);
            if (scene.b > 0.5) {
                if (away < radius - uBand * 0.5) theme = uTo;
            } else {
                float lip = (noise(px / (uBand * 0.22)) - 0.5) * uBand * 0.45;
                float into = (radius - away - lip) / uBand;
                float threshold = bayer8(px) + 0.5 / 64.0;
                if (into > threshold) theme = uTo;
                else if (into > -0.12 && hash(px) > 0.93) spark = uTo == 1 ? 0.0 : 1.0;
            }
        }
        float grey = spark >= 0.0 ? spark : (theme == 1 ? scene.g : scene.r);
        if (uReveal < 1.0) {
            float far = length((px - uHim) * vec2(1.0, 1.7));
            float into = (uReveal * uRes.x * 1.5 - far) / (uRes.x * 0.2);
            if (into <= bayer8(px) + 0.5 / 64.0) grey = theme == 1 ? 0.0 : 1.0;
        }
        colour = vec4(vec3(grey), 1.0);
    }`;

    SeaParts.shaders = (eyes) => ({
        him: [HIM_VERTEX, HIM_FRAGMENT(eyes)],
        mirror: [HIM_VERTEX, MIRROR_FRAGMENT],
        glass: [HIM_VERTEX, GLASS_FRAGMENT],
        sun: [SUN_VERTEX, SUN_FRAGMENT],
        water: [WATER_VERTEX, WATER_FRAGMENT],
        spray: [SPRAY_VERTEX, SPRAY_FRAGMENT],
        screen: [SeaParts.COVER_VERTEX, SCREEN_FRAGMENT],
    });
})();
