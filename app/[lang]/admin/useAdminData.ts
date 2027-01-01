'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { loadFailure } from './adminApi';
import { useAdminSite } from './AdminWorkspace';

/** 取一份后台数据。登录过期时回到登录页；晚到的旧响应丢弃。 */
export function useAdminData<T>(path: string) {
    const { fetch, copy, needLogin } = useAdminSite();
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState('');
    const seq = useRef(0);
    const reload = useCallback(async () => {
        const mine = ++seq.current;
        setError('');
        try {
            const res = await fetch(path);
            if (mine !== seq.current) return;
            if (res.status === 401) return needLogin();
            if (!res.ok) {
                const message = await loadFailure(res, copy);
                if (mine === seq.current) setError(message);
                return;
            }
            const body = await res.json();
            if (mine === seq.current) setData(body);
        } catch {
            if (mine === seq.current) setError(copy.networkError);
        }
        // fetch 跟着站点走，换站时整棵子树会重新挂载
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [path]);
    useEffect(() => {
        reload();
    }, [reload]);
    return { data, error, reload };
}
