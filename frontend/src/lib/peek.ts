/** What the little card over a link shows (components/Peek.tsx). */
export type Peek = {
    title: string;
    note?: string;
    /** A picture of where the link goes. */
    image?: string;
    /** Album art and the like; everything else is shown 16:9. */
    square?: boolean;
};

/** The data attributes a link carries so that the card can be made from it. */
export function peekProps({ title, note, image, square }: Peek) {
    return {
        "data-peek": title,
        "data-peek-note": note,
        "data-peek-image": image,
        "data-peek-shape": square ? "square" : undefined,
    };
}

export function readPeek(link: HTMLElement): Peek | null {
    const { peek, peekNote, peekImage, peekShape } = link.dataset;
    if (!peek) return null;
    return {
        title: peek,
        note: peekNote,
        image: peekImage,
        square: peekShape === "square",
    };
}

// next.config.ts lists public/previews when the site is built
const FILES = (process.env.PREVIEW_FILES ?? "").split("/");

/**
 * The picture for a card, by name. To use your own, put `<name>.png` (or .jpg,
 * .jpeg, .gif, .webp) in public/previews: no code to change.
 */
export function picture(name: string, files = FILES): string | undefined {
    for (const type of ["png", "jpg", "jpeg", "gif", "webp"]) {
        const file = files.find(
            (found) => found.toLowerCase() === `${name}.${type}`,
        );
        if (file) return `/previews/${file}`;
    }
}

export const PEEKS = {
    github: { title: "rredwiz", note: "my code", image: picture("github") },
    linkedin: {
        title: "Andrew Dutka",
        note: "linkedin profile",
        image: picture("linkedin"),
    },
    resume: { title: "Resume", note: "pdf", image: picture("resume") },
    dal: {
        title: "Faculty of Computer Science",
        note: "Dalhousie University",
        image: picture("dal"),
    },
    purolator: {
        title: "Purolator Digital Lab",
        image: picture("purolator"),
    },
    altManager: {
        title: "MC Instance Bot",
        image: picture("mc-instance-bot"),
    },
    syllabuddy: { title: "Syllabuddy AI", image: picture("syllabuddy") },
    timer: { title: "Desktop Timer App", image: picture("timer-app") },
} satisfies Record<string, Peek>;

/** Where a link leads, as a visitor would name it. */
export function siteName(href: string): string {
    try {
        return new URL(href).host.replace(/^www\./, "");
    } catch {
        return "";
    }
}

/**
 * Moves an edge of the card further out (-1 is up, 1 is down) until it no longer runs
 * through a line of words: every line is then covered whole or left alone.
 */
export function clearOfLines(
    edge: number,
    lines: { top: number; bottom: number }[],
    way: -1 | 1,
): number {
    let at = edge;
    for (;;) {
        const cut = lines.find((line) => line.top < at && line.bottom > at);
        if (!cut) return at;
        at = way < 0 ? cut.top - 3 : cut.bottom + 3;
    }
}
