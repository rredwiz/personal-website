/* Words turning with the light / dark wave.

   Dark words on paper look a little lighter than pale words on black, so switching them
   all at once is visible. Instead, while the wave moves there are two copies of each
   piece of text, each drawn exactly as its theme looks at rest: the new one shows only
   inside the wave, the old one only outside it. So every letter, and every part of a
   letter, changes at the moment the edge passes over it, and not before. */
(() => {
    const NAMES = ["as-light", "as-dark"];
    const INK = ["#000", "#fff"];
    const button = document.querySelector(".theme");
    let copies = null; // [{ element, copy }]

    // the wave's edge as seen from one box: what is inside it, and everything else
    const inside = (wave, box) => `circle(${wave.r}px at ${wave.x - box.left}px ${wave.y - box.top}px)`;
    function outside(wave, box) {
        const x = wave.x - box.left, y = wave.y - box.top, r = Math.max(0.01, wave.r);
        return `path(evenodd, "M -6000 -6000 H 9000 V 9000 H -6000 Z M ${x - r} ${y} a ${r} ${r} 0 1 0 ${2 * r} 0 a ${r} ${r} 0 1 0 ${-2 * r} 0 Z")`;
    }

    // The light / dark button carries both its faces, one over the other. They are cut the
    // same way without copying the button, so it can still be pressed while the wave moves.
    function faces(wave) {
        const both = [button.querySelector(".moon"), button.querySelector(".sun")];
        for (const face of both) face.removeAttribute("style");
        if (!wave) return;
        for (const [theme, cut] of [[wave.from, outside], [wave.to, inside]]) {
            const face = both[theme];
            face.style.display = "block";
            face.style.color = INK[theme];
            face.style.clipPath = cut(wave, face.getBoundingClientRect());
        }
    }

    const wanted = () => [".heads", ".note.open", ".thanks.on", ".accel"].map((find) => document.querySelector(find)).filter(Boolean);

    function start(wave) {
        copies = wanted().map((element) => {
            const copy = element.cloneNode(true);
            copy.classList.add("copy", NAMES[wave.from]);
            copy.setAttribute("aria-hidden", "true");
            copy.inert = true;
            for (const part of copy.querySelectorAll("[id]")) part.removeAttribute("id");
            element.after(copy);
            element.classList.add(NAMES[wave.to]);
            return { element, copy };
        });
    }

    // anything that changes while the wave is moving has to change in both
    function match(element, copy, wave) {
        copy.className = [...element.classList].filter((c) => !NAMES.includes(c)).join(" ") + ` copy ${NAMES[wave.from]}`;
        const items = element.querySelectorAll(".item");
        copy.querySelectorAll(".item").forEach((item, i) => {
            item.className = items[i].className;
            item.querySelector(".panel").style.top = items[i].querySelector(".panel").style.top;
        });
        const words = element.querySelector("textarea");
        if (words) copy.querySelector("textarea").value = words.value;
        const box = element.getBoundingClientRect();
        Object.assign(copy.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
        return box;
    }

    function step(wave) {
        for (const { element, copy } of copies) {
            element.classList.remove(NAMES[wave.from]);
            element.classList.add(NAMES[wave.to]);
            const box = match(element, copy, wave);
            element.style.clipPath = inside(wave, box);
            copy.style.clipPath = outside(wave, copy.getBoundingClientRect());
        }
    }

    function end() {
        for (const { element, copy } of copies) {
            copy.remove();
            element.style.clipPath = "";
            element.classList.remove(...NAMES);
        }
        copies = null;
    }

    document.addEventListener("wavestep", (e) => {
        const wave = e.detail;
        faces(wave);
        if (!wave) {
            if (copies) end();
            return;
        }
        if (!copies) start(wave);
        step(wave);
    });
})();
