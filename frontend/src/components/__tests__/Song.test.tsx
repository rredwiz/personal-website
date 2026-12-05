import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Song, { mix, POLL_INTERVAL_MS } from "@/components/Song";
import type { RecentTrack } from "@/types";

const fetchRecentTrack = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", async () => {
    const actual =
        await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
    return { ...actual, fetchRecentTrack };
});

const TRACK: RecentTrack = {
    songname: "Eyes Wide Shut",
    artist: "Fineart",
    currentlylistening: false,
    url: "https://open.spotify.com/track/abc",
};

describe("Song", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it("shows what was last played, linked to Spotify", async () => {
        fetchRecentTrack.mockResolvedValue(TRACK);
        const { container } = render(<Song />);
        expect(screen.getByRole("status")).toHaveTextContent("loading");

        await act(async () => {});

        expect(
            screen.getByText("Recently Listened to on Spotify"),
        ).toBeInTheDocument();
        expect(
            screen.getByRole("link", { name: "Eyes Wide Shut" }),
        ).toHaveAttribute("href", TRACK.url);
        expect(screen.getByText("Fineart")).toBeInTheDocument();
        expect(container.querySelector(".song")).not.toHaveClass("playing");
    });

    it("says so, and moves the mixer, while something is playing", async () => {
        fetchRecentTrack.mockResolvedValue({
            ...TRACK,
            currentlylistening: true,
        });
        const { container } = render(<Song />);
        await act(async () => {});

        expect(
            screen.getByText("Currently Listening to on Spotify"),
        ).toBeInTheDocument();
        expect(container.querySelector(".song")).toHaveClass("playing");
        const bars = container.querySelectorAll<HTMLElement>(".mixer i");
        expect(bars).toHaveLength(5);
        for (const bar of bars) expect(bar.style.height).toMatch(/px$/);
    });

    it("says unavailable when there is nothing to show", async () => {
        fetchRecentTrack.mockRejectedValue(new Error("down"));
        render(<Song />);
        await act(async () => {});
        expect(screen.getByRole("status")).toHaveTextContent("unavailable");
    });

    it("keeps the last song up if a later request fails", async () => {
        fetchRecentTrack.mockResolvedValueOnce(TRACK);
        fetchRecentTrack.mockRejectedValue(new Error("down"));
        render(<Song />);
        await act(async () => {});
        await act(async () => {
            vi.advanceTimersByTime(POLL_INTERVAL_MS);
        });
        expect(fetchRecentTrack).toHaveBeenCalledTimes(2);
        expect(
            screen.getByRole("link", { name: "Eyes Wide Shut" }),
        ).toBeInTheDocument();
    });
});

describe("mix", () => {
    it("keeps every bar between one and five lamps", () => {
        let levels = [1, 1, 1, 1, 1];
        for (let t = 0; t < 20; t += 0.11) {
            levels = mix(levels, t);
            for (const level of levels) {
                expect(level).toBeGreaterThanOrEqual(1);
                expect(level).toBeLessThanOrEqual(5);
            }
        }
    });
});
