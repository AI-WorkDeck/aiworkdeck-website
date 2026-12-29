/**
 * Where to go after signing in: the address the link asked for if it stays on this site, otherwise `fallback`.
 * Both the input and the result are checked.
 */
export function returnPath(next: unknown, origin: string, fallback: string): string {
    if (typeof next !== 'string' || !next.startsWith('/') || /[\\\x00-\x20]/.test(next)) return fallback;
    try {
        const url = new URL(next, origin);
        const path = url.pathname + url.search + url.hash;
        return url.origin === origin && !path.startsWith('//') && new URL(path, origin).origin === origin ? path : fallback;
    } catch {
        return fallback;
    }
}
