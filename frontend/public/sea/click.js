/* The click sound: the "chime" cue from Cuelume (https://github.com/danielwh2/cuelume),
   the two note "da-ding" that directoryyy.com plays on its category list: a high C, the G
   above it a moment later, and a soft echo. The browser makes it on the spot, so there is
   no sound file to load. Same settings and volume as there.

   It is written out here rather than installed, since this one sound is all that is used.

   Cuelume is MIT licensed. Copyright (c) 2026 Daniel Belyi

   Permission is hereby granted, free of charge, to any person obtaining a copy of this
   software and associated documentation files (the "Software"), to deal in the Software
   without restriction, including without limitation the rights to use, copy, modify,
   merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
   permit persons to whom the Software is furnished to do so, subject to the following
   conditions:

   The above copyright notice and this permission notice shall be included in all copies
   or substantial portions of the Software.

   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
   INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
   PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
   HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
   CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE
   OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */
(() => {
    const NOTES = [
        { frequency: 1046.5, offset: 0, attack: 0.006, decay: 0.22, peak: 0.09 },
        { frequency: 1568, offset: 0.09, attack: 0.006, decay: 0.26, peak: 0.08 },
    ];
    const ECHO = { delay: 0.12, feedback: 0.25, wet: 0.18, lowpass: 4000 };
    const VOLUME = 0.5 * 0.4;
    // how long until the last echo has died away
    const TAIL = NOTES[1].offset + NOTES[1].attack + NOTES[1].decay + 0.05 + ECHO.delay * (1 + Math.ceil(Math.log(0.001) / Math.log(ECHO.feedback))) + 0.05;
    let context = null;
    let output = null;

    function setUp(Context) {
        context = new Context();
        // the same output stage the library uses
        const boost = context.createGain();
        boost.gain.value = 4;
        const limit = context.createDynamicsCompressor();
        limit.threshold.value = -8;
        limit.knee.value = 6;
        limit.ratio.value = 12;
        limit.attack.value = 0.002;
        limit.release.value = 0.08;
        boost.connect(limit).connect(context.destination);
        output = boost;
    }

    /** Puts one chime into any audio context, starting at `at` seconds. */
    function chime(audio, into, at) {
        const volume = audio.createGain();
        volume.gain.value = VOLUME;
        volume.connect(into);

        const echo = audio.createDelay(1);
        echo.delayTime.value = ECHO.delay;
        const soften = audio.createBiquadFilter();
        soften.type = "lowpass";
        soften.frequency.value = ECHO.lowpass;
        const again = audio.createGain();
        again.gain.value = ECHO.feedback;
        const wet = audio.createGain();
        wet.gain.value = ECHO.wet;
        volume.connect(echo);
        echo.connect(soften);
        soften.connect(again);
        again.connect(echo);
        soften.connect(wet);
        wet.connect(into);

        for (const note of NOTES) {
            const start = at + note.offset;
            const tone = audio.createOscillator();
            tone.type = "sine";
            tone.frequency.setValueAtTime(note.frequency, start);
            const shape = audio.createGain();
            shape.gain.setValueAtTime(0.0001, start);
            shape.gain.exponentialRampToValueAtTime(note.peak, start + note.attack);
            shape.gain.exponentialRampToValueAtTime(0.0001, start + note.attack + note.decay);
            tone.connect(shape).connect(volume);
            tone.start(start);
            tone.stop(start + note.attack + note.decay + 0.05);
        }

        // let go of the parts once the sound is over
        if (!(audio instanceof (window.OfflineAudioContext || Function)))
            setTimeout(() => [volume, echo, soften, again, wet].forEach((part) => part.disconnect()), TAIL * 1000);
    }

    function play() {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (!Context) return;
        if (!context) setUp(Context);
        const ring = () => chime(context, output, context.currentTime);
        // browsers only allow sound after the visitor has done something; this is a click
        if (context.state === "running") ring();
        else context.resume().then(ring, () => {});
    }

    // Starting the audio takes long enough to be felt, so it is done as a button goes
    // down, before the click has set anything moving.
    document.addEventListener("pointerdown", (e) => {
        const Context = window.AudioContext || window.webkitAudioContext;
        if (Context && !context && e.pointerType === "mouse" && e.target.closest?.("button, a[href]")) setUp(Context);
    }, { capture: true });
    document.addEventListener("click", (e) => {
        if (e.target.closest?.("button, a[href]")) play();
    }, { capture: true });

    window.CLICK = { play, chime };
})();
