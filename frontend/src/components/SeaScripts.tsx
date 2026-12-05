"use client";
import { useEffect } from "react";
import { SEA_SCRIPTS } from "@/lib/sea";

/**
 * Starts the scripts once the page is on screen and React has finished with it, so they
 * are free to change it. Once per visit, however often this is mounted.
 */
export default function SeaScripts() {
    useEffect(() => {
        if (document.querySelector("script[data-sea]")) return;
        for (const src of SEA_SCRIPTS) {
            const script = document.createElement("script");
            script.src = src;
            script.async = false; // they arrive together and run in this order
            script.dataset.sea = "";
            document.body.appendChild(script);
        }
    }, []);
    return null;
}
