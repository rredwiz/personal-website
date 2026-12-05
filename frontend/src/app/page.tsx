import { preload } from "react-dom";
import SeaScripts from "@/components/SeaScripts";
import Peek from "@/components/Peek";
import Song from "@/components/Song";
import { getMonkeytypeData } from "@/lib/api";
import { BACKEND_URL } from "@/lib/config";
import { PEEKS, peekProps, type Peek as Details } from "@/lib/peek";
import { SEA_SCRIPTS } from "@/lib/sea";

const PROJECTS = [
    {
        name: "MC Instance Bot",
        about: "Enabled a Discord bot to create and manage Minecraft instances.",
        url: "https://github.com/rredwiz/alt-manager",
        peek: PEEKS.altManager,
    },
    {
        name: "Syllabuddy AI",
        about: "Implemented a syllabus decoder to parse important details.",
        url: "https://github.com/qZheng/syllabus-decoder",
        peek: PEEKS.syllabuddy,
    },
    {
        name: "Desktop Timer App",
        about: "An Electron desktop timer app made for myself and friends.",
        url: "https://github.com/rredwiz/timer-app",
        peek: PEEKS.timer,
    },
] as const;

/** A link that opens in a new tab, with a picture of where it goes (Peek). */
function Out({
    href,
    peek,
    children,
}: {
    href: string;
    peek: Details;
    children: React.ReactNode;
}) {
    return (
        <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            {...peekProps(peek)}
        >
            {children}
        </a>
    );
}

/** One header and the section it opens (public/sea/ui.js does the opening). */
function Section({
    id,
    title,
    main = false,
    children,
}: {
    id: string;
    title: string;
    main?: boolean;
    children: React.ReactNode;
}) {
    const Heading = main ? "h1" : "h2";
    return (
        <div className={main ? "item main" : "item"} data-id={id}>
            <Heading>
                <button
                    type="button"
                    className="head"
                    aria-expanded="false"
                    aria-controls={`p-${id}`}
                >
                    {title}
                </button>
            </Heading>
            <div className="panel" id={`p-${id}`}>
                <div className="sheet">{children}</div>
            </div>
        </div>
    );
}

// Everything here is written once, on the server. The scripts in public/sea then
// move things about (classes, positions, the race), so nothing on this page may be
// re-rendered by React apart from the inside of <Song>.
export default async function Home() {
    const typing = await getMonkeytypeData();
    for (const script of SEA_SCRIPTS) preload(script, { as: "script" });

    return (
        <>
            <canvas
                className="sea"
                role="img"
                aria-label="Pixel art: a shark's fin cutting across a wide sea, its shadow under the surface"
            />
            <button type="button" className="theme" />

            <nav className="heads" aria-label="Sections">
                <Section id="site" title="Andrew's site" main>
                    <p>
                        CS Student &amp; Developer
                        <br />
                        Nova Scotia, Canada
                    </p>
                    <p className="links">
                        <Out
                            href="https://github.com/rredwiz"
                            peek={PEEKS.github}
                        >
                            GitHub
                        </Out>
                        <Out
                            href="https://www.linkedin.com/in/andrew-dutka-65368135a/"
                            peek={PEEKS.linkedin}
                        >
                            LinkedIn
                        </Out>
                        <Out
                            href="/Andrew-Dutka-Resume.pdf"
                            peek={PEEKS.resume}
                        >
                            Resume
                        </Out>
                    </p>
                </Section>

                <Section id="about" title="About me">
                    <p>
                        I&apos;m a junior Computer Science student and software
                        developer. At the moment, I&apos;m interning at{" "}
                        <Out
                            href="https://www.purolator.com/en/digitallab"
                            peek={PEEKS.purolator}
                        >
                            Purolator Digital Lab
                        </Out>{" "}
                        and hobby building/scrolling ai twitter in my free time.
                    </p>
                    <ol className="history">
                        <li>
                            <div>
                                Started CS at{" "}
                                <Out
                                    href="https://www.dal.ca/faculty/computerscience.html"
                                    peek={PEEKS.dal}
                                >
                                    Dal
                                </Out>
                            </div>
                            <time dateTime="2024">2024</time>
                        </li>
                        <li>
                            <div>
                                Interned at{" "}
                                <Out
                                    href="https://www.purolator.com/en/digitallab"
                                    peek={PEEKS.purolator}
                                >
                                    Purolator
                                </Out>{" "}
                                (8 months)
                            </div>
                            <time dateTime="2026">2026</time>
                        </li>
                    </ol>
                </Section>

                <Section id="projects" title="Projects">
                    <ul>
                        {PROJECTS.map((project) => (
                            <li key={project.url}>
                                <Out href={project.url} peek={project.peek}>
                                    {project.name}
                                </Out>
                                <span>{project.about}</span>
                            </li>
                        ))}
                    </ul>
                </Section>

                <Section id="setup" title="Setup">
                    <dl className="rows">
                        <dt>Editor</dt>
                        <dd>Neovim where Claude isn&apos;t</dd>
                        <dt>os</dt>
                        <dd>nixos</dd>
                        <dt>Chair</dt>
                        <dd>Regrettable</dd>
                    </dl>
                </Section>

                <Section id="cool" title="Cool stuff">
                    <Song />
                    <div className="typing">
                        <p>
                            <span className="label">Monkeytype</span>
                            {typing ? (
                                <>
                                    <span className="best">
                                        {typing.bestwpm}
                                    </span>{" "}
                                    wpm <span className="soft">best</span>
                                </>
                            ) : (
                                <span className="soft">unavailable</span>
                            )}
                        </p>
                        <button type="button" className="word go">
                            Race me
                        </button>
                    </div>
                    <div className="race" hidden>
                        <p className="line" />
                        <input
                            type="text"
                            autoComplete="off"
                            autoCorrect="off"
                            autoCapitalize="off"
                            spellCheck={false}
                            aria-label="Type the line to race me"
                        />
                        <p className="score soft" role="status" />
                    </div>
                    <p>This site owner is extremely cool.</p>
                </Section>
            </nav>

            {/* only offered to someone who has stayed a while (public/sea/bottle.js) */}
            <button
                type="button"
                className="bottle"
                aria-label="A message in a bottle: leave a note"
                hidden
            />
            <form
                className="note"
                aria-label="Leave a message"
                autoComplete="off"
                data-api={BACKEND_URL}
            >
                <label htmlFor="words">Leave me a message</label>
                <textarea
                    id="words"
                    maxLength={280}
                    placeholder="Say hi"
                    required
                />
                {/* people never see this; a form-filling robot types into it */}
                <input
                    className="web"
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                />
                <div className="row">
                    <button type="submit">Put it in the bottle</button>
                    <button type="button" className="shut">
                        Not now
                    </button>
                </div>
                <p className="status" role="status" />
            </form>
            <p className="thanks" role="status" />

            <Peek />
            <SeaScripts />
        </>
    );
}
