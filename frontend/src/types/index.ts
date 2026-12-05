export type TypingScore = {
    averagewpm: number;
    bestwpm: number;
};

export type RecentTrack = {
    songname: string;
    artist: string;
    /** `true` when it is playing right now. */
    currentlylistening: boolean;
    /** The song's page on Spotify, when the backend has it. See `songLink`. */
    url?: string;
    /** The album's art, from Spotify's own picture server. */
    image?: string;
};
