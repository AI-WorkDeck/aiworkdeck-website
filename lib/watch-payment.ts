/**
 * Waits for a payment while its window is open. After `quickTries` checks (two seconds apart) nothing is confirmed yet:
 * `onUnconfirmed` runs once. That is not a failure, the code can still be paid. With `keepWatching` it goes on asking
 * every ten seconds. WeChat accepts the code for two hours; after that the first answer "not paid" makes it expired.
 * Without an answer (no network, server down) it goes on asking: the person may have paid long ago.
 *
 * `check` returns true when it is paid and throws when there is no answer. `onPaid` runs only while the window is open.
 * The return value stops everything; call it when the window closes.
 */
export const QUICK_MS = 2_000, SLOW_MS = 10_000, CODE_LIFE_MS = 2 * 60 * 60_000;

export function watchPayment(
    check: () => Promise<boolean>,
    { quickTries, onPaid, onUnconfirmed, keepWatching, onExpired }: {
        quickTries: number; onPaid: () => void; onUnconfirmed: () => void; keepWatching: boolean; onExpired?: () => void;
    }
): () => void {
    let stopped = false, tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const ask = async () => {
        // A lost connection is not a failed payment
        const paid = await check().catch(() => null);
        if (stopped) return;
        if (paid) { onPaid(); return; }
        if (++tries === quickTries) {
            onUnconfirmed();
            if (!keepWatching) return;
        }
        if (paid === false && Date.now() - started >= CODE_LIFE_MS) { onExpired?.(); return; }
        timer = setTimeout(ask, tries < quickTries ? QUICK_MS : SLOW_MS);
    };
    void ask();
    return () => { stopped = true; clearTimeout(timer); };
}

export interface PaymentState { status?: string; kind?: string }
/** Asks our server for an order. Throws when the answer says nothing about the payment: server down, signed out, needs a person. */
export async function askPayment(orderNo: string): Promise<PaymentState> {
    const res = await fetch(`/api/payment/query?outTradeNo=${encodeURIComponent(orderNo)}`);
    if (!res.ok) throw new Error('no answer');
    return (await res.json()).order ?? {};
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
