/**
 * Waits for a payment while its window is open. After `quickTries` checks (two seconds apart) nothing is confirmed yet:
 * `onUnconfirmed` runs once. That is not a failure, the code can still be paid. With `keepWatching` it goes on asking
 * every ten seconds, as long as WeChat accepts the code (two hours).
 *
 * `check` returns true when it is done. The return value stops everything; call it when the window closes.
 */
export const QUICK_MS = 2_000, SLOW_MS = 10_000, CODE_LIFE_MS = 2 * 60 * 60_000;

export function watchPayment(
    check: () => Promise<boolean>,
    { quickTries, onUnconfirmed, keepWatching }: { quickTries: number; onUnconfirmed: () => void; keepWatching: boolean }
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
        if (Date.now() - started < CODE_LIFE_MS) timer = setTimeout(ask, tries < quickTries ? QUICK_MS : SLOW_MS);
    };
    void ask();
    return () => { stopped = true; clearTimeout(timer); };
}
