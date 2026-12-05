import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
    fetchRecentTrack,
    getMonkeytypeData,
    parseRecentTrack,
    parseTypingScore,
    songLink,
} from "@/lib/api";

function jsonResponse(
    body: unknown,
    init: { ok?: boolean; status?: number } = {},
) {
    const { ok = true, status = 200 } = init;
    return {
        ok,
        status,
        statusText: ok ? "OK" : "Bad Gateway",
        json: async () => body,
    } as unknown as Response;
}

describe("parseTypingScore", () => {
    it("accepts a well-formed payload", () => {
        expect(parseTypingScore({ averagewpm: 120.4, bestwpm: 151 })).toEqual({
            averagewpm: 120.4,
            bestwpm: 151,
        });
    });

    it.each([
        ["error payload", { error: "fask receieved None" }],
        ["nulls", { averagewpm: null, bestwpm: null }],
        ["strings", { averagewpm: "120", bestwpm: "151" }],
        ["NaN", { averagewpm: NaN, bestwpm: 1 }],
        ["array", []],
        ["null", null],
        ["undefined", undefined],
    ])("rejects %s", (_label, payload) => {
        expect(parseTypingScore(payload)).toBeNull();
    });
});

describe("getMonkeytypeData", () => {
    beforeEach(() => {
        vi.spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("returns the parsed stats and asks for hourly revalidation", async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue(jsonResponse({ averagewpm: 100, bestwpm: 140 }));
        vi.stubGlobal("fetch", fetchMock);

        await expect(getMonkeytypeData()).resolves.toEqual({
            averagewpm: 100,
            bestwpm: 140,
        });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/monkeytype$/);
        expect(init).toMatchObject({ next: { revalidate: 3600 } });
    });

    it("returns null (not NaN-producing zeros) when the backend answers with an error", async () => {
        vi.stubGlobal(
            "fetch",
            vi
                .fn()
                .mockResolvedValue(
                    jsonResponse({ error: "down" }, { ok: false, status: 502 }),
                ),
        );
        await expect(getMonkeytypeData()).resolves.toBeNull();
        expect(console.error).toHaveBeenCalled();
    });

    it("returns null when the payload has the wrong shape", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue(jsonResponse({ error: "x" })),
        );
        await expect(getMonkeytypeData()).resolves.toBeNull();
    });

    it("returns null when fetch itself throws", async () => {
        vi.stubGlobal(
            "fetch",
            vi.fn().mockRejectedValue(new TypeError("network down")),
        );
        await expect(getMonkeytypeData()).resolves.toBeNull();
    });
});

describe("parseRecentTrack", () => {
    it("keeps the fields the page needs", () => {
        expect(
            parseRecentTrack({
                songname: "Song",
                artist: "Artist",
                currentlylistening: true,
                url: "https://open.spotify.com/track/abc",
                extra: "ignored",
            }),
        ).toEqual({
            songname: "Song",
            artist: "Artist",
            currentlylistening: true,
            url: "https://open.spotify.com/track/abc",
        });
    });

    it("only calls it playing when the backend says true", () => {
        const track = { songname: "S", artist: "A" };
        expect(parseRecentTrack(track)?.currentlylistening).toBe(false);
        expect(
            parseRecentTrack({ ...track, currentlylistening: "False" })
                ?.currentlylistening,
        ).toBe(false);
    });

    it("rejects payloads without a song", () => {
        expect(parseRecentTrack({ error: "nope" })).toBeNull();
        expect(parseRecentTrack("string")).toBeNull();
        expect(parseRecentTrack(null)).toBeNull();
    });
});

describe("the album art", () => {
    const track = { songname: "S", artist: "A" };

    it("keeps a picture from Spotify", () => {
        const image = "https://i.scdn.co/image/abc";
        expect(parseRecentTrack({ ...track, image })?.image).toBe(image);
    });

    it.each(["https://example.com/a.jpg", "javascript:alert(1)", "", 4])(
        "drops %j",
        (image) => {
            expect(parseRecentTrack({ ...track, image })).not.toHaveProperty(
                "image",
            );
        },
    );
});

describe("songLink", () => {
    it("links straight to the song on Spotify", () => {
        expect(
            songLink({
                songname: "S",
                artist: "A",
                url: "https://open.spotify.com/track/abc",
            }),
        ).toBe("https://open.spotify.com/track/abc");
    });

    it.each([
        ["no address", undefined],
        ["another site", "https://example.com/track/abc"],
        ["a look-alike", "https://open.spotify.com.example.com/x"],
        ["a script", "javascript:alert(1)"],
    ])("searches Spotify instead when given %s", (_label, url) => {
        expect(
            songLink({ songname: "Eyes Wide Shut", artist: "Fineart", url }),
        ).toBe("https://open.spotify.com/search/Eyes%20Wide%20Shut%20Fineart");
    });
});

describe("fetchRecentTrack", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it("passes the abort signal through and skips the HTTP cache", async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValue(jsonResponse({ songname: "S", artist: "A" }));
        vi.stubGlobal("fetch", fetchMock);
        const controller = new AbortController();

        await expect(
            fetchRecentTrack(controller.signal),
        ).resolves.toMatchObject({ songname: "S" });

        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toMatch(/\/nowplaying$/);
        expect(init).toMatchObject({
            signal: controller.signal,
            cache: "no-store",
        });
    });

    it("throws on HTTP errors and malformed payloads", async () => {
        vi.stubGlobal(
            "fetch",
            vi
                .fn()
                .mockResolvedValue(
                    jsonResponse({ error: "x" }, { ok: false, status: 502 }),
                ),
        );
        await expect(fetchRecentTrack()).rejects.toThrow(/HTTP 502/);

        vi.stubGlobal(
            "fetch",
            vi.fn().mockResolvedValue(jsonResponse({ error: "x" })),
        );
        await expect(fetchRecentTrack()).rejects.toThrow(
            /unexpected response shape/,
        );
    });
});
