'use client';

import { Button } from '@/components/ui/button';
import { useAdminSite } from './AdminWorkspace';
import { Notice, Skeleton } from './ui';

/** 还没有数据时：在读就给骨架，读失败就说原因并给重试。 */
export function LoadState({ error, onRetry }: { error: string; onRetry?: () => void }) {
    const { copy } = useAdminSite();
    if (error) {
        return (
            <Notice tone="warn">
                <p>{error}</p>
                {onRetry && <Button onClick={onRetry} variant="outline" className="mt-3">{copy.retry}</Button>}
            </Notice>
        );
    }
    return (
        <div className="flex flex-col gap-4" aria-busy="true">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-64 w-full" />
        </div>
    );
}
