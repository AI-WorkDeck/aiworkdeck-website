'use client';

import { FileWarning } from 'lucide-react';
import { useAdminSite } from '../AdminWorkspace';
import { EmptyState, Panel, SectionHeader, StatusDot } from '../ui';
import { useAdminData } from '../useAdminData';
import { LoadState } from '../LoadState';

interface Overview {
    failedSubmissions: any[];
}

export function FailedSection() {
    const { data, error, reload: load } = useAdminData<Overview>('/api/admin/overview');

    if (!data) return <LoadState error={error} onRetry={load} />;

    return (
        <>
            <SectionHeader
                title="流失提交"
                description="校验失败、没能进广场的提交原文。每一条背后都是一个愿意贡献但被挡在门外的作者，值得逐条回捞。"
            />
            {data.failedSubmissions.length === 0 ? (
                <Panel padded={false}>
                    <EmptyState icon={FileWarning} title="没有校验失败的提交记录" hint="提交表单当前没有把任何人挡在门外。" />
                </Panel>
            ) : (
                data.failedSubmissions.map((f, i) => (
                    <Panel key={i}>
                        <div className="flex items-center gap-3 text-xs text-neutral-gray-medium mb-3 flex-wrap">
                            <span>{new Date(f.at).toLocaleString('zh-CN')}</span>
                            <span className="w-px h-3 bg-neutral-gray-light" />
                            <StatusDot tone="danger">{f.error}</StatusDot>
                            <span className="w-px h-3 bg-neutral-gray-light" />
                            <span className="font-mono">userId: {f.userId}</span>
                        </div>
                        <pre className="text-xs text-neutral-gray-dark bg-neutral-gray-pale rounded-lg p-4 whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
                            {JSON.stringify(f.input, null, 2)}
                        </pre>
                    </Panel>
                ))
            )}
        </>
    );
}
