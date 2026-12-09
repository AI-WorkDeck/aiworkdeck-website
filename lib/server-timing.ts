/**
 * Server-Timing for slow-path diagnosis (dev-board#2138). Phase durations only: no user data.
 * `lag` = how long a setImmediate queued at request start waited, i.e. event-loop blocking during the request.
 */
export function createServerTiming() {
    const t0 = performance.now();
    let last = t0;
    let lag = -1;
    const parts: string[] = [];
    setImmediate(() => { lag = performance.now() - t0; });
    return {
        mark(name: string) {
            const now = performance.now();
            parts.push(`${name};dur=${(now - last).toFixed(1)}`);
            last = now;
        },
        header(): string {
            const total = performance.now() - t0;
            return [...parts, ...(lag >= 0 ? [`lag;dur=${lag.toFixed(1)}`] : []), `total;dur=${total.toFixed(1)}`].join(', ');
        },
    };
}
export type ServerTiming = ReturnType<typeof createServerTiming>;
