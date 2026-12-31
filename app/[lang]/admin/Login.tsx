'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SERVICE_UNAVAILABLE } from '@/lib/api-result';
import { T } from './text';

export function Login({ offline, tooMany, onDone }: { offline: boolean; tooMany: string; onDone: () => void }) {
    const [token, setToken] = useState('');
    const [error, setError] = useState(offline ? T.login.offline : '');
    const [busy, setBusy] = useState(false);
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
            const res = await window.fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
            if (res.ok) return onDone();
            const body = await res.json().catch(() => ({ error: SERVICE_UNAVAILABLE }));
            setError(body.error === SERVICE_UNAVAILABLE ? T.login.offline : res.status === 503 ? T.login.off : res.status === 429 ? tooMany : T.login.wrong);
        } catch {
            setError(T.login.offline);
        } finally {
            setBusy(false);
        }
    };
    return (
        <form onSubmit={submit} className="mx-auto flex max-w-xs flex-col gap-4 pt-16">
            <h1 className="text-2xl font-semibold text-ink">{T.login.title}</h1>
            <Input type="password" value={token} onChange={e => setToken(e.target.value)} aria-label={T.login.token} placeholder={T.login.token} autoComplete="current-password" autoFocus className="bg-white" />
            {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
            <Button type="submit" disabled={busy || !token.trim()}>{T.login.submit}</Button>
        </form>
    );
}
