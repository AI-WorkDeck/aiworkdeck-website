/**
 * Runs `send` at most once per key and window. Calls that come while it runs, or later in the window, get the answer
 * of that one run; a run that failed does not use up the window. In memory only: a restart clears it.
 */
export function onePerWindow(windowMs: number) {
    const recent = new Map<string, { at: number; sent: Promise<boolean> }>();
    return async (key: string, send: () => Promise<boolean>): Promise<boolean> => {
        const last = recent.get(key);
        if (last && Date.now() - last.at < windowMs) return last.sent;
        const run = { at: Date.now(), sent: send().catch(() => false) };
        recent.set(key, run);
        const ok = await run.sent;
        if (!ok && recent.get(key) === run) recent.delete(key);
        return ok;
    };
}
