import { render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import SeaScripts from "@/components/SeaScripts";
import { SEA_SCRIPTS } from "@/lib/sea";

const added = () =>
    Array.from(
        document.querySelectorAll<HTMLScriptElement>("script[data-sea]"),
    );

describe("SeaScripts", () => {
    afterEach(() => {
        for (const script of added()) script.remove();
    });

    it("adds the scripts in their order, to run in that order", () => {
        render(<SeaScripts />);
        expect(added().map((s) => s.getAttribute("src"))).toEqual(SEA_SCRIPTS);
        expect(added().every((s) => s.async === false)).toBe(true);
    });

    it("never adds them twice", () => {
        const first = render(<SeaScripts />);
        first.unmount();
        render(<SeaScripts />);
        expect(added()).toHaveLength(SEA_SCRIPTS.length);
    });
});
