import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";
import { BACKEND_URL } from "@/lib/config";
import { SEA_SCRIPTS } from "@/lib/sea";

const getMonkeytypeData = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async () => {
    const actual =
        await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
    return {
        ...actual,
        getMonkeytypeData,
        fetchRecentTrack: () => new Promise(() => {}),
    };
});
vi.mock("@/components/SeaScripts", () => ({ default: () => null }));

const publicFile = (path: string) => join(process.cwd(), "public", path);
/** Runs one of the page's own scripts against what is on screen, as a browser would. */
const run = (name: string) =>
    new Function(readFileSync(publicFile(`sea/${name}.js`), "utf8"))();

describe("the page", () => {
    beforeEach(() => {
        getMonkeytypeData.mockResolvedValue({
            averagewpm: 113.5,
            bestwpm: 161.69,
        });
    });

    it("has the five sections, each with a button that controls it", async () => {
        const { container } = render(await Home());
        const heads = Array.from(
            container.querySelectorAll<HTMLButtonElement>(".head"),
        );
        expect(heads.map((head) => head.textContent)).toEqual([
            "Andrew's site",
            "About me",
            "Projects",
            "Setup",
            "Cool stuff",
        ]);
        for (const head of heads) {
            const id = head.getAttribute("aria-controls")!;
            expect(container.querySelector(`#${id}`)).not.toBeNull();
        }
    });

    it("opens links elsewhere in a new tab, safely", async () => {
        const { container } = render(await Home());
        const links = container.querySelectorAll(".heads a");
        expect(links.length).toBeGreaterThan(5);
        for (const link of links) {
            expect(link).toHaveAttribute("target", "_blank");
            expect(link.getAttribute("rel")).toContain("noopener");
        }
        expect(
            screen.getByRole("link", { name: "Resume", hidden: true }),
        ).toHaveAttribute("href", "/Andrew-Dutka-Resume.pdf");
        expect(existsSync(publicFile("Andrew-Dutka-Resume.pdf"))).toBe(true);
    });

    it("shows the Monkeytype best, or says it is unavailable", async () => {
        const first = render(await Home());
        expect(first.container.querySelector(".best")).toHaveTextContent(
            "161.69",
        );
        first.unmount();

        getMonkeytypeData.mockResolvedValue(null);
        const { container } = render(await Home());
        expect(container.querySelector(".best")).toBeNull();
        expect(container.querySelector(".typing")).toHaveTextContent(
            "unavailable",
        );
    });

    it("tells the bottle where the backend is", async () => {
        const { container } = render(await Home());
        expect(container.querySelector(".note")).toHaveAttribute(
            "data-api",
            BACKEND_URL,
        );
    });

    it("has every script it asks for", () => {
        for (const script of SEA_SCRIPTS)
            expect(existsSync(publicFile(script))).toBe(true);
    });

    it("works with its own scripts: sections open and close, and the race starts", async () => {
        const { container } = render(await Home());
        run("ui");
        run("race");
        const head = (name: string) =>
            screen.getByRole("button", { name, hidden: true });
        const cool = container.querySelector('.item[data-id="cool"]')!;

        fireEvent.click(head("Cool stuff"));
        expect(cool).toHaveClass("open");
        expect(head("Cool stuff")).toHaveAttribute("aria-expanded", "true");

        fireEvent.click(head("Race me"));
        const race = container.querySelector<HTMLElement>(".race")!;
        expect(race.hidden).toBe(false);
        fireEvent.input(race.querySelector("input")!, {
            target: { value: "the" },
        });
        expect(race.querySelectorAll(".line .hit")).toHaveLength(3);
        expect(race.querySelector(".score")).toHaveTextContent("me 161.69 wpm");

        fireEvent.keyDown(document, { key: "Escape" });
        expect(cool).not.toHaveClass("open");
    });
});
