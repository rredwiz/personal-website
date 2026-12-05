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
 * The soft pixel edge around the card, in place of a border: a 9-slice picture
 * (16px edges) that thins out to nothing, dithered in 2px squares.
 */
export function pixelEdge(color: string): string {
    const size = 48; // 16px edge, 16px repeating middle, 16px edge
    const edge = 16;
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    let squares = "";
    for (let y = 0; y < size; y += 2) {
        for (let x = 0; x < size; x += 2) {
            const outX = Math.max(edge - (x + 1), x + 1 - (size - edge), 0);
            const outY = Math.max(edge - (y + 1), y + 1 - (size - edge), 0);
            const out = Math.hypot(outX, outY);
            if (out === 0) continue; // the card's own background is there
            const threshold =
                (bayer[((y / 2) % 4) * 4 + ((x / 2) % 4)] + 0.5) / 16;
            if (1 - out / edge > threshold) squares += `M${x} ${y}h2v2h-2z`;
        }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" shape-rendering="crispEdges"><path fill="${color}" d="${squares}"/></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
