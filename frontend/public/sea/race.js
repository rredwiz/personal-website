/* "Race me", beside the Monkeytype number under cool stuff: type one line against his best,
   and the shark swims as fast as you type. */
(() => {
    const LINE = "the shark keeps pace with whoever is typing";
    const item = document.querySelector('.item[data-id="cool"]');
    const go = item?.querySelector(".go");
    if (!go) return;
    const race = item.querySelector(".race");
    const input = race.querySelector("input");
    // while the light / dark wave moves there are two copies of the words, so find them all
    const all = (part) => document.querySelectorAll(`.item[data-id="cool"] ${part}`);
    // whatever the page says his best is, so there is one place to keep it up to date
    const best = () => parseFloat(item.querySelector(".best")?.textContent) || 0;
    // (nothing to beat when Monkeytype could not be reached)
    const against = () => (best() ? ` · me ${best()} wpm` : "");
    let began = null; // when the first key went down
    let done = false;
    let rest = 0; // a timer that lets him slow down once the typing stops

    // 1 is his usual pace; he goes up to four times that
    const swim = (wpm) => window.SEA?.tune && (window.SEA.tune.swim = 1 + Math.min(wpm, 180) / 60);
    const refit = () => dispatchEvent(new Event("resize")); // keeps the taller section on screen
    const say = (text) => {
        for (const score of all(".race .score")) score.textContent = text;
    };
    // words a minute the usual way: five correct characters make a word
    function speed(least) {
        const typed = input.value.toLowerCase();
        const right = [...LINE].filter((letter, i) => typed[i] === letter).length;
        return right / 5 / (Math.max(least, performance.now() - began) / 60000);
    }
    function draw() {
        const typed = input.value.toLowerCase();
        const letters = [...LINE]
            .map((c, i) => `<span class="${i < typed.length ? (typed[i] === c ? "hit" : "miss") : i === typed.length ? "next" : ""}">${c}</span>`)
            .join("");
        for (const line of all(".race .line")) line.innerHTML = letters;
    }
    function start() {
        clearTimeout(rest);
        swim(0);
        input.value = "";
        input.maxLength = LINE.length;
        input.readOnly = false;
        began = null;
        done = false;
        race.hidden = false;
        go.textContent = "Again";
        say(`you 0 wpm${against()}`);
        draw();
        input.focus({ preventScroll: true });
        refit();
    }
    function stop() {
        clearTimeout(rest);
        swim(0);
        race.hidden = true;
        input.value = "";
        go.textContent = "Race me";
    }
    function finish() {
        done = true;
        input.readOnly = true;
        const wpm = Math.round(speed(500));
        say(`you ${wpm} wpm${against()}.${best() && wpm > best() ? " you win." : ""}`);
        clearTimeout(rest);
        rest = setTimeout(() => swim(0), 900);
        refit();
    }

    go.addEventListener("click", start);
    input.addEventListener("input", () => {
        if (done) return;
        began ??= performance.now();
        const wpm = speed(1000);
        swim(wpm);
        clearTimeout(rest);
        rest = setTimeout(() => swim(0), 700);
        say(`you ${Math.round(wpm)} wpm${against()}`);
        draw();
        if (input.value.length >= LINE.length) finish();
    });
    // typed, not pasted
    for (const type of ["paste", "drop"]) input.addEventListener(type, (e) => e.preventDefault());
    input.addEventListener("keydown", (e) => e.key === "Enter" && start());
    // closing the section puts it all away
    new MutationObserver(() => {
        if (!item.classList.contains("open") && !race.hidden) stop();
    }).observe(item, { attributes: true, attributeFilter: ["class"] });
})();
