"use client";
import { useCallback, useEffect, useState } from "react";
import { usePolling } from "@/hooks/usePolling";
import { fetchRecentTrack, songLink } from "@/lib/api";
import { peekProps } from "@/lib/peek";
import type { RecentTrack } from "@/types";

/** How often to ask the backend what is playing, while the tab is visible. */
export const POLL_INTERVAL_MS = 30_000;

const BARS = 5; // bars in the little mixer
const LAMPS = 5; // lamps in a bar, 2px each with 1px between
const BEAT_MS = 110;

/** The next picture of the mixer: bars jump up and fall back a lamp at a time. */
export function mix(levels: number[], seconds: number): number[] {
    return levels.map((level, i) => {
        // a few beats of different speeds make it look like music, not a pattern
        const kick =
            Math.max(0, Math.sin(seconds * 7.4)) ** 6 * (i < 2 ? 0.55 : 0.2);
        const wave =
            0.5 +
            0.3 * Math.sin(seconds * (5.1 + i * 1.7) + i * 2.1) +
            0.2 * Math.sin(seconds * (11.3 - i) + i);
        const goal = Math.max(
            1,
            Math.min(LAMPS, Math.round((wave * 0.8 + kick) * LAMPS)),
        );
        return goal > level ? goal : Math.max(goal, level - 1);
    });
}

/** Moves the mixer while something is playing. */
function useMixer(playing: boolean) {
    useEffect(() => {
        if (!playing) return;
        let levels: number[] = Array(BARS).fill(1);
        const draw = (seconds: number) => {
            levels = mix(levels, seconds);
            // every mixer on the page: while the light / dark wave is moving there
            // are two copies of the words (public/sea/turn.js)
            for (const mixer of document.querySelectorAll(".mixer")) {
                Array.from(mixer.children).forEach((bar, i) => {
                    (bar as HTMLElement).style.height =
                        `${levels[i] * 3 - 1}px`;
                });
            }
        };
        draw(1.3);
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
            return;
        const beat = window.setInterval(
            () => draw(performance.now() / 1000),
            BEAT_MS,
        );
        return () => window.clearInterval(beat);
    }, [playing]);
}

/** What was last played on Spotify, and whether it is playing right now. */
export default function Song() {
    const [track, setTrack] = useState<RecentTrack | null>(null);
    const [failed, setFailed] = useState(false);

    const refresh = useCallback(async (signal: AbortSignal) => {
        try {
            const next = await fetchRecentTrack(signal);
            if (!signal.aborted) setTrack(next);
        } catch (error) {
            if (signal.aborted) return;
            console.error("Could not load the song:", error);
            setFailed(true); // an earlier song, if there is one, stays up
        }
    }, []);
    usePolling(refresh, POLL_INTERVAL_MS);

    const playing = track?.currentlylistening ?? false;
    useMixer(playing);

    // a longer or shorter title can change the section's height: let it be re-placed
    useEffect(() => {
        if (track?.songname) window.dispatchEvent(new Event("resize"));
    }, [track?.songname]);

    return (
        <p className={playing ? "song playing" : "song"}>
            <span className="label">
                <span className="when">
                    {playing
                        ? "Currently Listening to on Spotify"
                        : "Recently Listened to on Spotify"}
                </span>
                <span className="mixer" aria-hidden="true">
                    {Array.from({ length: BARS }, (_, i) => (
                        <i key={i} />
                    ))}
                </span>
            </span>
            {track ? (
                <>
                    <a
                        className="title"
                        href={songLink(track)}
                        target="_blank"
                        rel="noopener noreferrer"
                        {...peekProps({
                            title: track.songname,
                            note: `by ${track.artist}`,
                            image: track.image,
                            square: true,
                        })}
                    >
                        {track.songname}
                    </a>{" "}
                    <span className="soft">
                        by <span className="artist">{track.artist}</span>
                    </span>
                </>
            ) : (
                <span className="soft" role="status">
                    {failed ? "unavailable" : "loading"}
                </span>
            )}
        </p>
    );
}
