'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useAdminSite } from './AdminWorkspace';
import { T } from './text';
import { Notice } from './ui';
import { useAdminData } from './useAdminData';

interface Charges {
    retry: number;
    manual: number;
    oldestAt: string | null;
    failures: { name: string; failed: number; total: number }[];
}

/** 只在有问题时出现：没结清的 AI 扣费，以及最近 24 小时失败的请求。 */
export function ChargesPanel() {
    const { fetch, copy } = useAdminSite();
    const { data, error, reload } = useAdminData<Charges>('/api/admin/charges');
    const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
    if (error) return <Notice tone="warn">{error}</Notice>;
    if (!data) return null;
    const settle = async () => {
        setState('busy');
        const ok = await fetch('/api/admin/ai/reconcile', { method: 'POST' }).then(r => r.ok, () => false);
        await reload();
        setState(ok ? 'idle' : 'failed');
    };
    const failures = data.failures.filter(f => f.failed > 0);
    return (
        <>
            {data.manual > 0 && <Notice tone="warn">{T.charges.manual(data.manual)}</Notice>}
            {data.retry > 0 && (
                <Notice tone="warn">
                    <p>{T.charges.stuck(data.retry, new Date(data.oldestAt!).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }))}</p>
                    <Button variant="outline" size="sm" className="mt-3" disabled={state === 'busy'} onClick={settle}>{state === 'busy' ? T.charges.settling : T.charges.settle}</Button>
                    {state === 'failed' && <p role="alert" className="mt-2">{copy.unavailable}</p>}
                </Notice>
            )}
            {failures.length > 0 && <p className="text-sm text-neutral-gray-dark">{T.charges.failures}{failures.map(f => T.charges.failure(T.useNames[f.name as keyof typeof T.useNames] ?? f.name, f.failed, f.total)).join('；')}</p>}
        </>
    );
}
