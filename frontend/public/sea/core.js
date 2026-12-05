/* Small WebGL 2 helpers shared by the parts of the sea. */
(() => {
    const SeaParts = (window.SeaParts ||= {});

    SeaParts.kit = (gl) => {
        const parallel = gl.getExtension("KHR_parallel_shader_compile");
        const programs = [];

        function program(label, vertex, fragment) {
            const p = gl.createProgram();
            const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
                const shader = gl.createShader(type);
                gl.shaderSource(shader, source);
                gl.compileShader(shader);
                gl.attachShader(p, shader);
                return shader;
            });
            gl.linkProgram(p);
            const made = { p, shaders, label, at: {} };
            programs.push(made);
            return made;
        }

        function finish() {
            for (const made of programs) {
                if (!gl.getProgramParameter(made.p, gl.LINK_STATUS) && !gl.isContextLost()) {
                    const why = [gl.getProgramInfoLog(made.p), ...made.shaders.map((s) => gl.getShaderInfoLog(s))].join("\n");
                    throw new Error(`sea program "${made.label}" failed:\n${why}`);
                }
                const count = gl.getProgramParameter(made.p, gl.ACTIVE_UNIFORMS) || 0;
                for (let i = 0; i < count; i++) {
                    const { name } = gl.getActiveUniform(made.p, i);
                    made.at[name.replace(/\[0\]$/, "")] = gl.getUniformLocation(made.p, name);
                }
            }
        }

        /** Resolves when every program has compiled, without holding the page up meanwhile. */
        function ready() {
            return new Promise((resolve, reject) => {
                const check = () => {
                    if (parallel && !gl.isContextLost() && programs.some((m) => !gl.getProgramParameter(m.p, parallel.COMPLETION_STATUS_KHR)))
                        return void setTimeout(check, 12);
                    try {
                        finish();
                        resolve();
                    } catch (error) {
                        reject(error);
                    }
                };
                check();
            });
        }

        const FORMATS = {
            rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE],
            rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT],
            rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT],
            depth: [gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT],
        };

        function texture(width, height, { format = "rgba8", filter = "nearest", wrap = "clamp", mips = false, data = null } = {}) {
            const [inside, layout, type] = FORMATS[format];
            const t = gl.createTexture();
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, t);
            gl.texImage2D(gl.TEXTURE_2D, 0, inside, width, height, 0, layout, type, data);
            const smooth = filter === "linear";
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : smooth ? gl.LINEAR : gl.NEAREST);
            const edge = wrap === "repeat" ? gl.REPEAT : gl.CLAMP_TO_EDGE;
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
            if (mips) gl.generateMipmap(gl.TEXTURE_2D);
            return { t, width, height };
        }

        /** A framebuffer drawing into these textures (and keeping depth, if asked). */
        function target(colors, depth = null) {
            const f = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, f);
            colors.forEach((c, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, c.t, 0));
            let buffer = null;
            if (depth === "buffer") {
                buffer = gl.createRenderbuffer();
                gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
                gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, colors[0].width, colors[0].height);
                gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, buffer);
            } else if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.t, 0);
            gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
            const size = colors[0] ?? depth;
            return { f, colors, depth, buffer, width: size.width, height: size.height };
        }

        function drop(...things) {
            for (const thing of things) {
                if (!thing) continue;
                if (thing.f) {
                    gl.deleteFramebuffer(thing.f);
                    if (thing.buffer) gl.deleteRenderbuffer(thing.buffer);
                } else gl.deleteTexture(thing.t);
            }
        }

        /** Selects a program and its textures (name -> texture), one texture unit each. */
        function use(made, textures = {}) {
            gl.useProgram(made.p);
            let unit = 0;
            for (const [name, value] of Object.entries(textures)) {
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, value.t);
                gl.uniform1i(made.at[name] ?? null, unit);
                unit++;
            }
            return made.at;
        }

        function into(frame) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, frame?.f ?? null);
            if (frame) gl.viewport(0, 0, frame.width, frame.height);
        }

        const nothing = gl.createVertexArray();
        /** One triangle over the whole target. */
        function cover() {
            gl.bindVertexArray(nothing);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        return { program, ready, finish, texture, target, drop, use, into, cover };
    };

    SeaParts.COVER_VERTEX = `#version 300 es
    void main() {
        gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
    }`;
})();
