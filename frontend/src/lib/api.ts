import type { RecentTrack, TypingScore } from "@/types";
import { backendUrl } from "./config";

/** How long the server-rendered Monkeytype numbers may be reused (ISR), in seconds. */
export const MONKEYTYPE_REVALIDATE_SECONDS = 3600;

function isFiniteNumber(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A non-2xx answer from the backend; `status` lets callers react to specific codes. */
export class HttpError extends Error {
    constructor(
        readonly status: number,
        statusText = "",
    ) {
        super(`HTTP ${status}${statusText ? ` ${statusText}` : ""}`);
        this.name = "HttpError";
    }
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
    const response = await fetch(backendUrl(path), init);
    if (!response.ok) {
        throw new HttpError(response.status, response.statusText);
    }
    return response.json();
}

// ---------------------------------------------------------------------------
// Monkeytype
// ---------------------------------------------------------------------------

/** Validate a `/monkeytype` payload; anything malformed becomes `null` instead of `NaN` in the UI. */
export function parseTypingScore(data: unknown): TypingScore | null {
    if (!isRecord(data)) return null;
    const { averagewpm, bestwpm } = data;
    if (!isFiniteNumber(averagewpm) || !isFiniteNumber(bestwpm)) return null;
    return { averagewpm, bestwpm };
}

/** Server-side fetch of the typing stats, cached for an hour. Returns `null` when unavailable. */
export async function getMonkeytypeData(): Promise<TypingScore | null> {
    try {
        const data = await requestJson("/monkeytype", {
            next: { revalidate: MONKEYTYPE_REVALIDATE_SECONDS },
        });
        const parsed = parseTypingScore(data);
        if (!parsed) throw new Error("unexpected response shape");
        return parsed;
    } catch (error) {
        console.error("Could not load Monkeytype stats:", error);
        return null;
    }
}

// ---------------------------------------------------------------------------
// Now playing (Spotify)
// ---------------------------------------------------------------------------

export function parseRecentTrack(data: unknown): RecentTrack | null {
    if (!isRecord(data)) return null;
    const { songname, artist, currentlylistening, url, image } = data;
    if (typeof songname !== "string" || typeof artist !== "string") return null;
    return {
        songname,
        artist,
        currentlylistening: currentlylistening === true,
        ...(typeof url === "string" && url ? { url } : {}),
        // only ever a picture from Spotify, whatever the reply says
        ...(typeof image === "string" && image.startsWith("https://i.scdn.co/")
            ? { image }
            : {}),
    };
}

/**
 * Where the song's name should link: the song itself, or a Spotify search for it
 * when the backend has no address of Spotify's own (and never anywhere else,
 * whatever it says).
 */
export function songLink(
    track: Pick<RecentTrack, "songname" | "artist" | "url">,
): string {
    if (track.url?.startsWith("https://open.spotify.com/")) return track.url;
    const query = `${track.songname} ${track.artist}`.trim();
    return `https://open.spotify.com/search/${encodeURIComponent(query)}`;
}

/** Client-side fetch of the current / most recent track. Throws on failure so the caller can decide what to show. */
export async function fetchRecentTrack(
    signal?: AbortSignal,
): Promise<RecentTrack> {
    const data = await requestJson("/nowplaying", {
        signal,
        cache: "no-store",
    });
    const parsed = parseRecentTrack(data);
    if (!parsed) throw new Error("unexpected response shape");
    return parsed;
}
