"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
    clearOfLines,
    readPeek,
    siteName,
    type Peek as Details,
} from "@/lib/peek";

/** Pointing for a moment brings the card up, so that passing over does not. */
export const SHOW_AFTER_MS = 120;
/** Long enough to get the pointer from the link onto the card. */
export const HIDE_AFTER_MS = 250;
// between the card and its link: less than there is between two lines of words
const GAP = 3;

type Card = Details & { href: string; link: HTMLElement };

const linkFrom = (target: EventTarget | null) =>
    target instanceof Element
        ? target.closest<HTMLAnchorElement>("a[data-peek]")
        : null;

/** Where each line of words in a section is. */
function linesIn(section: Element): DOMRect[] {
    const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const lines: DOMRect[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        range.selectNodeContents(node);
        lines.push(...Array.from(range.getClientRects?.() ?? []));
    }
    return lines;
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

    // Just above the link if there is room, else just below, and as wide as the
    // section's text. Its far edge never runs through a line of words.
    useLayoutEffect(() => {
        const element = box.current;
        if (!card || !element) return;
        const rects = card.link.getClientRects(); // a link can wrap onto two lines
        const first = rects[0] ?? card.link.getBoundingClientRect();
        const last = rects[rects.length - 1] ?? first;
        const section = card.link.closest(".sheet");
        const column = section?.getBoundingClientRect();
        // (the section's text sits 18px in; the card's own, 12px)
        element.style.width = column?.width ? `${column.width - 12}px` : "";
        element.style.minHeight = "";
        element.classList.remove("below");
        const height = element.offsetHeight;
        const lines = section ? linesIn(section) : [];
        let bottom = first.top - GAP;
        let top = clearOfLines(bottom - height, lines, -1);
        if (top < 12) {
            element.classList.add("below");
            top = last.bottom + GAP;
            bottom = clearOfLines(top + height, lines, 1);
        }
        const wanted = column?.width ? column.left + 6 : first.left;
        const left = Math.min(
            window.innerWidth - element.offsetWidth - 16,
            Math.max(16, wanted),
        );
        element.style.minHeight = `${bottom - top}px`;
        element.style.left = `${left}px`;
        element.style.top = `${top}px`;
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
