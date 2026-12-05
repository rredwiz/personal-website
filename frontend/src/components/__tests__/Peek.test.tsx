import { existsSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Peek, { HIDE_AFTER_MS, SHOW_AFTER_MS } from "@/components/Peek";
import { PEEKS, peekProps, picture, clearOfLines, siteName } from "@/lib/peek";

function Page() {
    return (
        <>
            <a
                href="https://www.dal.ca/faculty/computerscience.html"
                {...peekProps(PEEKS.dal)}
            >
                Dal
            </a>
            <a href="https://example.com/">plain</a>
            <Peek />
        </>
    );
}

// jsdom has no PointerEvent, so the kind of pointer has to be put on by hand
function pointer(type: string, target: Element, kind = "mouse", to?: Element) {
    const event = new MouseEvent(type, {
        bubbles: true,
        relatedTarget: to ?? null,
    });
    Object.defineProperty(event, "pointerType", { value: kind });
    act(() => {
        target.dispatchEvent(event);
    });
}
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const card = () => document.querySelector<HTMLAnchorElement>("a.peek");

describe("Peek", () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    const dal = () => document.querySelector("a[data-peek]")!;

    it("shows where a link goes after pointing at it for a moment", () => {
        render(<Page />);
        pointer("pointerover", dal());
        expect(card()).toBeNull();
        wait(SHOW_AFTER_MS);

        expect(card()).toHaveAttribute(
            "href",
            "https://www.dal.ca/faculty/computerscience.html",
        );
        expect(card()).toHaveTextContent("Faculty of Computer Science");
        expect(card()).toHaveTextContent("dal.ca");
        expect(card()!.querySelector("img")).toHaveAttribute(
            "src",
            "/previews/dal.webp",
        );
        expect(card()).toHaveAttribute("target", "_blank");
        expect(card()!.getAttribute("rel")).toContain("noopener");
        // the link itself serves keyboards and screen readers
        expect(card()).toHaveAttribute("aria-hidden", "true");
        expect(card()).toHaveAttribute("tabindex", "-1");
    });

    it("stays while the pointer goes onto it, and leaves after", () => {
        render(<Page />);
        pointer("pointerover", dal());
        wait(SHOW_AFTER_MS);

        pointer("pointerout", dal(), "mouse", card()!);
        pointer("pointerover", card()!);
        wait(HIDE_AFTER_MS * 2);
        expect(card()).not.toBeNull();

        pointer("pointerout", card()!, "mouse", document.body);
        wait(HIDE_AFTER_MS);
        expect(card()).toBeNull();
    });

    it("does not appear when the pointer only passes over", () => {
        render(<Page />);
        pointer("pointerover", dal());
        pointer("pointerout", dal(), "mouse", document.body);
        wait(SHOW_AFTER_MS + HIDE_AFTER_MS);
        expect(card()).toBeNull();
    });

    it("leaves taps alone, and links that ask for nothing", () => {
        render(<Page />);
        pointer("pointerover", dal(), "touch");
        pointer("pointerover", document.querySelectorAll("a")[1]);
        wait(SHOW_AFTER_MS * 2);
        expect(card()).toBeNull();
    });

    it("survives focus moving from its link onto it, so it can be clicked", () => {
        render(<Page />);
        pointer("pointerover", dal());
        wait(SHOW_AFTER_MS);

        fireEvent.focusOut(dal(), { relatedTarget: card() });
        expect(card()).not.toBeNull();
        fireEvent.focusOut(dal(), { relatedTarget: document.body });
        expect(card()).toBeNull();
    });

    it("goes away on Escape", () => {
        render(<Page />);
        pointer("pointerover", dal());
        wait(SHOW_AFTER_MS);
        fireEvent.keyDown(document, { key: "Escape" });
        expect(card()).toBeNull();
    });
});

describe("previews", () => {
    it("finds the pictures that are there", () => {
        for (const peek of [PEEKS.dal, PEEKS.github, PEEKS.timer]) {
            expect(existsSync(join(process.cwd(), "public", peek.image!))).toBe(
                true,
            );
        }
    });

    it("takes a picture of your own, whatever its type, over the built one", () => {
        const files = ["dal.webp", "Dal.PNG", "purolator.jpg"];
        expect(picture("dal", files)).toBe("/previews/Dal.PNG");
        expect(picture("purolator", files)).toBe("/previews/purolator.jpg");
        expect(picture("linkedin", files)).toBeUndefined();
    });

    it("names the site a link leads to", () => {
        expect(siteName("https://www.dal.ca/faculty")).toBe("dal.ca");
        expect(siteName("https://open.spotify.com/track/1")).toBe(
            "open.spotify.com",
        );
        expect(siteName("not a link")).toBe("");
    });

    it("never ends a card part way through a line of words", () => {
        const lines = [
            { top: 100, bottom: 117 },
            { top: 124, bottom: 141 },
        ];
        // up: from the middle of the second line to just above it
        expect(clearOfLines(130, lines, -1)).toBe(121);
        // down: past the end of the line it would have cut
        expect(clearOfLines(110, lines, 1)).toBe(120);
        // between two lines is already fine
        expect(clearOfLines(120, lines, -1)).toBe(120);
        expect(clearOfLines(50, [], 1)).toBe(50);
    });
});
