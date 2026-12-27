'use client';

import { useState } from 'react';
import { Star, Trash2, Inbox } from 'lucide-react';
import { useAdminSite } from '../AdminWorkspace';
import { EmptyState, Panel, SectionHeader, TableShell, Thead, TD, TD_NUM, TH, TH_RIGHT, TR } from '../ui';
import { useAdminData } from '../useAdminData';
import { LoadState } from '../LoadState';

interface Overview {
    skills: any[];
}

export function SkillsSection() {
    const { fetch } = useAdminSite();
    const { data, error, reload: load } = useAdminData<Overview>('/api/admin/overview');
    const [busy, setBusy] = useState('');

    const toggleFeatured = async (id: string, featured: boolean) => {
        setBusy(id);
        await fetch(`/api/admin/skills/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ featured }),
        });
        await load();
        setBusy('');
    };

    const removeSkill = async (id: string, name: string) => {
        if (!window.confirm(`确认从广场下架「${name}」(${id})？已安装的桌面端不受影响。`)) return;
        setBusy(id);
        await fetch(`/api/admin/skills/${id}`, { method: 'DELETE' });
        await load();
        setBusy('');
    };

    if (!data) return <LoadState error={error} onRetry={load} />;

    return (
        <>
            <SectionHeader
                title="Skill 管理"
                description={`共 ${data.skills.length} 个，累计安装 ${data.skills.reduce((n, s) => n + s.downloads, 0)} 次。精选会进广场首屏推荐位；下架只从广场移除，已安装的桌面端不受影响。`}
            />
            <Panel padded={false}>
                {data.skills.length === 0 ? (
                    <EmptyState icon={Inbox} title="还没有 Skill" hint="等待社区提交，或从策展账号导入精选条目。" />
                ) : (
                    <TableShell>
                        <Thead>
                            <tr>
                                <th className={TH}>Skill</th>
                                <th className={TH}>作者</th>
                                <th className={TH}>分类</th>
                                <th className={TH_RIGHT}>安装</th>
                                <th className={TH}>来源</th>
                                <th className={TH_RIGHT}>操作</th>
                            </tr>
                        </Thead>
                        <tbody>
                            {data.skills.map(s => (
                                <tr key={s.id} className={TR}>
                                    <td className={TD}>
                                        <span className="font-medium text-neutral-dark-bg">{s.name}</span>
                                        <span className="block font-mono text-[11px] text-neutral-gray-medium mt-0.5">
                                            {s.id}
                                        </span>
                                    </td>
                                    <td className={TD}>{s.author?.displayName || '—'}</td>
                                    <td className={TD}>{s.category || '—'}</td>
                                    <td className={TD_NUM}>{s.downloads}</td>
                                    <td className={TD}>
                                        {s.origin ? (
                                            <a
                                                href={s.origin.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-xs text-king-forest underline-offset-2 hover:underline"
                                            >
                                                {s.origin.author}
                                            </a>
                                        ) : (
                                            <span className="text-xs text-neutral-gray-medium">原创</span>
                                        )}
                                    </td>
                                    <td className={`${TD} text-right`}>
                                        <div className="flex items-center justify-end gap-1">
                                            <button
                                                onClick={() => toggleFeatured(s.id, !s.featured)}
                                                disabled={busy === s.id}
                                                title={s.featured ? '取消精选' : '设为精选'}
                                                className={`p-1.5 rounded-md transition-colors disabled:opacity-40 ${
                                                    s.featured
                                                        ? 'text-king-forest hover:bg-king-forest-lightest'
                                                        : 'text-neutral-gray-medium hover:text-king-forest hover:bg-king-forest-lightest'
                                                }`}
                                            >
                                                <Star
                                                    className={`w-4 h-4 ${s.featured ? 'fill-current' : ''}`}
                                                    strokeWidth={1.75}
                                                />
                                            </button>
                                            <button
                                                onClick={() => removeSkill(s.id, s.name)}
                                                disabled={busy === s.id}
                                                title="下架"
                                                className="p-1.5 rounded-md text-neutral-gray-medium transition-colors hover:text-red-600 hover:bg-red-50 disabled:opacity-40"
                                            >
                                                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </TableShell>
                )}
            </Panel>
        </>
    );
}
