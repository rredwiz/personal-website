"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { inkPatch, PIXEL, type Reach } from "@/lib/ink";
import { readPeek, siteName, type Peek as Details } from "@/lib/peek";

/** Pointing for a moment brings the card up, so that passing over does not. */
export const SHOW_AFTER_MS = 120;
/** Long enough to get the pointer from the link onto the card. */
export const HIDE_AFTER_MS = 250;
// how far the ink spreads past the card; least towards the link, which must stay clear
const SPREAD = 30;
const NEAR = 12;
const GAP = 2; // between where the ink ends and the link
const FRAME_MS = 80; // the edge moves slowly; no need to draw it more often

type Card = Details & { href: string; link: HTMLElement };

const linkFrom = (target: EventTarget | null) =>
    target instanceof Element
        ? target.closest<HTMLAnchorElement>("a[data-peek]")
        : null;

/** Paints the card's ink on its canvas and keeps its edge moving. Returns how to stop. */
function ink(canvas: HTMLCanvasElement, card: HTMLElement, reach: Reach) {
    const pen = canvas.getContext("2d");
    if (!pen) return () => {};
    const { offsetWidth: width, offsetHeight: height } = card;
    const patch = inkPatch(width, height, reach, {
        radius: 36,
        inner: 1,
        wobble: 5,
    });
    canvas.width = patch.cols;
    canvas.height = patch.rows;
    Object.assign(canvas.style, {
        left: `${-reach.side}px`,
        top: `${-reach.top}px`,
        width: `${patch.cols * PIXEL}px`,
        height: `${patch.rows * PIXEL}px`,
    });
    const picture = pen.createImageData(patch.cols, patch.rows);
    // black ink on the light page, white on the dark one
    const shade = document.documentElement.dataset.theme === "dark" ? 255 : 0;
    const draw = () => {
        patch.paint(picture.data, shade, performance.now() / 1000);
        pen.putImageData(picture, 0, 0);
    };
    draw();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
        return () => {};
    const beat = window.setInterval(draw, FRAME_MS);
    return () => window.clearInterval(beat);
}

function focusedByKeyboard(element: Element): boolean {
    try {
        return element.matches(":focus-visible");
    } catch {
        return true; // a browser that cannot say
    }
}

/**
 * A little card above whichever link is pointed at (or reached with the keyboard):
 * a picture of where it goes, and it can be clicked to go there. Links ask for one
 * with `peekProps` (lib/peek.ts). Fingers have no pointing, so a tap just follows
 * the link.
 */
export default function Peek() {
    const [card, setCard] = useState<Card | null>(null);
    const box = useRef<HTMLAnchorElement>(null);
    const backing = useRef<HTMLCanvasElement>(null);
    const timer = useRef(0);

    useEffect(() => {
        const later = (ms: number, next: () => void) => {
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(next, ms);
        };
        const open = (link: HTMLAnchorElement, after: number) => {
            later(after, () => {
                const details = readPeek(link);
                if (details) setCard({ ...details, href: link.href, link });
            });
        };
        const close = () => {
            window.clearTimeout(timer.current);
            setCard(null);
        };
        const inCard = (target: EventTarget | null) =>
            target instanceof Node && Boolean(box.current?.contains(target));

        const over = (event: PointerEvent) => {
            if (event.pointerType === "touch") return;
            const link = linkFrom(event.target);
            if (link) open(link, SHOW_AFTER_MS);
            else if (inCard(event.target)) window.clearTimeout(timer.current);
        };
        const out = (event: PointerEvent) => {
            const link = linkFrom(event.target);
            if (!link && !inCard(event.target)) return;
            const to = event.relatedTarget;
            if (inCard(to) || (to instanceof Node && link?.contains(to)))
                return;
            later(HIDE_AFTER_MS, () => setCard(null));
        };
        const focus = (event: FocusEvent) => {
            const link = linkFrom(event.target);
            if (link && focusedByKeyboard(link)) open(link, 0);
        };
        const blur = (event: FocusEvent) => {
            // pressing on the card takes focus off the link: it has to survive that
            if (linkFrom(event.target) && !inCard(event.relatedTarget)) close();
        };
        const press = (event: Event) => {
            if (!inCard(event.target)) close();
        };
        const key = (event: KeyboardEvent) => {
            if (event.key === "Escape") close();
        };

        document.addEventListener("pointerover", over);
        document.addEventListener("pointerout", out);
        document.addEventListener("focusin", focus);
        document.addEventListener("focusout", blur);
        document.addEventListener("pointerdown", press);
        document.addEventListener("keydown", key);
        window.addEventListener("resize", close);
        window.addEventListener("scroll", close, { passive: true });
        return () => {
            window.clearTimeout(timer.current);
            document.removeEventListener("pointerover", over);
            document.removeEventListener("pointerout", out);
            document.removeEventListener("focusin", focus);
            document.removeEventListener("focusout", blur);
            document.removeEventListener("pointerdown", press);
            document.removeEventListener("keydown", key);
            window.removeEventListener("resize", close);
            window.removeEventListener("scroll", close);
        };
    }, []);

    // Just above the link if there is room, else just below. While it is up the
    // section's other words step back, so the loose edge of the ink muddies none.
    useLayoutEffect(() => {
        const element = box.current;
        const canvas = backing.current;
        if (!card || !element || !canvas) return;
        const rects = card.link.getClientRects(); // a link can wrap onto two lines
        const first = rects[0] ?? card.link.getBoundingClientRect();
        const last = rects[rects.length - 1] ?? first;
        const section = card.link.closest(".sheet");
        const column = section?.getBoundingClientRect();
        // (the card keeps its words 18px in, as the section does: so they line up)
        element.style.width = column?.width ? `${column.width}px` : "";
        // the side with room for it; in a short window the picture gives some up
        const picture = element.querySelector("img");
        if (picture) picture.style.maxHeight = "";
        const above = first.top - NEAR - GAP;
        const under = window.innerHeight - last.bottom - NEAR - GAP;
        const below = element.offsetHeight > above && under > above;
        const spare = (below ? under : above) - element.offsetHeight;
        if (picture && spare < 0)
            picture.style.maxHeight = `${Math.max(48, picture.offsetHeight + spare)}px`;
        const top = below
            ? last.bottom + NEAR + GAP
            : above - element.offsetHeight;
        const wanted = column?.width ? column.left : first.left;
        const left = Math.min(
            window.innerWidth - element.offsetWidth - SPREAD,
            Math.max(SPREAD, wanted),
        );
        element.style.left = `${left}px`;
        element.style.top = `${top}px`;

        const still = ink(canvas, element, {
            side: SPREAD,
            top: below ? NEAR : SPREAD,
            bottom: below ? SPREAD : NEAR,
        });
        section?.classList.add("peeking");
        card.link.classList.add("peeked");
        return () => {
            still();
            section?.classList.remove("peeking");
            card.link.classList.remove("peeked");
        };
    }, [card]);

    if (!card) return null;
    return (
        // the link itself is what keyboards and screen readers use; this is a picture of it
        <a
            ref={box}
            className={card.square ? "peek square" : "peek"}
            href={card.href}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={-1}
            aria-hidden="true"
        >
            <canvas ref={backing} />
            {card.image && (
                // a plain <img>: album art comes from Spotify, and these are tiny
                // eslint-disable-next-line @next/next/no-img-element
                <img key={card.image} src={card.image} alt="" />
            )}
            <span className="peek-title">{card.title}</span>
            {card.note && <span className="peek-note">{card.note}</span>}
            <span className="peek-site">{siteName(card.href)} ↗</span>
        </a>
    );
}
