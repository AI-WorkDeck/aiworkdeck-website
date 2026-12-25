/**
 * Waits for a payment while its window is open. After `quickTries` checks (two seconds apart) nothing is confirmed yet:
 * `onUnconfirmed` runs once. That is not a failure, the code can still be paid. With `keepWatching` it goes on asking
 * every ten seconds, as long as WeChat accepts the code (two hours); then `onExpired` runs once.
 *
 * `check` returns true when it is done. The return value stops everything; call it when the window closes.
 */
export const QUICK_MS = 2_000, SLOW_MS = 10_000, CODE_LIFE_MS = 2 * 60 * 60_000;

export function watchPayment(
    check: () => Promise<boolean>,
    { quickTries, onUnconfirmed, keepWatching, onExpired }: { quickTries: number; onUnconfirmed: () => void; keepWatching: boolean; onExpired?: () => void }
): () => void {
    let stopped = false, tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const ask = async () => {
        // A lost connection is not a failed payment
        const done = await check().catch(() => false);
        if (stopped || done) return;
        if (++tries === quickTries) {
            onUnconfirmed();
            if (!keepWatching) return;
        }
        if (Date.now() - started >= CODE_LIFE_MS) { onExpired?.(); return; }
        timer = setTimeout(ask, tries < quickTries ? QUICK_MS : SLOW_MS);
    };
    void ask();
    return () => { stopped = true; clearTimeout(timer); };
}

/**
 * An order takes a moment to make, and the window may be closed meanwhile. `begin()` returns a question to ask when the
 * answer is there: is it still wanted? Not after `cancel()` (window closed), the next `begin()`, or while the component
 * is gone (`leave()`; `enter()` when it is there again, as React does twice in development).
 */
export function latestOnly() {
    let current = 0, here = true;
    return {
        begin: () => { const mine = ++current; return () => here && mine === current; },
        cancel: () => { current++; },
        enter: () => { here = true; },
        leave: () => { here = false; },
    };
}
