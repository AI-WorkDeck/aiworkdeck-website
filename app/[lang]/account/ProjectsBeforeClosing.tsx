// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Group = 'DELETE_WITH_ACCOUNT' | 'SHARED' | 'FIRM' | 'REVIEW';
export interface CloudProject {
    projectId: number;
    name: string;
    group: Group;
    ownerRevision: number;
    candidates: { userId: number; name: string }[];
    invitation: { id: number; name: string; state: string; expiresAt: string } | null;
}
const GROUPS: [Group, string][] = [['DELETE_WITH_ACCOUNT', 'Delete'], ['SHARED', 'Shared'], ['FIRM', 'Firm'], ['REVIEW', 'Review']];
const fill = (text: string, values: Record<string, string>) => Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), text);

async function ask(body: object, lang: string): Promise<{ items?: CloudProject[]; hasMore?: boolean; refused?: string }> {
    const res = await fetch('/api/auth/delete/projects', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Language': lang }, body: JSON.stringify(body),
    });
    const data = await res.json();
    if (res.status === 409) return { refused: data.message };
    if (!res.ok) throw new Error(data.error);
    return data;
}

/** All of them: a project the person never saw must not count as looked at. */
export async function readCloudProjects(lang: string): Promise<CloudProject[]> {
    const found = new Map<number, CloudProject>();
    for (let page = 0; ; page++) {
        const { items, hasMore } = await ask({ action: 'list', page }, lang);
        if (!items) throw new Error('no list');
        items.forEach(p => found.set(p.projectId, p));
        if (!hasMore) return [...found.values()];
    }
}

/** The done page's line about the cloud projects: only what is known to have happened. */
export function closedProjectsNote(projects: CloudProject[] | 'unavailable' | null, confirmed: number[], t: Record<string, string>): string[] {
    if (projects === 'unavailable') return [t.dangerProjectsKept];
    return confirmed.length > 0 ? [t.dangerProjectsAccepted] : [];
}

/**
 * What becomes of each cloud project when the account is closed, and what the person can still do about it: say that nobody
 * else took part, or ask a colleague to take over. projects: null while reading, 'unavailable' when they cannot be read.
 */
export function ProjectsBeforeClosing({ lang, t, projects, confirmed, onConfirm, onReload, onRetry, disabled }: {
    lang: string; t: Record<string, string>; projects: CloudProject[] | 'unavailable' | null; confirmed: number[];
    onConfirm: (ids: number[]) => void; onReload: () => Promise<void>; onRetry: () => void; disabled: boolean;
}) {
    const [chosen, setChosen] = useState<Record<number, string>>({});
    const [busy, setBusy] = useState(0);
    const [problem, setProblem] = useState<{ id: number; text: string } | null>(null);

    const act = async (id: number, body: object) => {
        setBusy(id);
        setProblem(null);
        try {
            const { refused } = await ask({ projectId: id, ...body }, lang);
            if (refused) setProblem({ id, text: refused });
            await onReload();
        } catch {
            setProblem({ id, text: t.dangerProjectsFailed });
        } finally {
            setBusy(0);
        }
    };

    if (projects === null) {
        return (
            <p className="mt-6 flex items-center gap-2 text-sm text-neutral-gray-medium" role="status">
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                {t.dangerProjectsLoading}
            </p>
        );
    }
    if (projects === 'unavailable') {
        return (
            <div className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[13px] leading-relaxed text-neutral-gray-dark" role="status">
                <p>{t.dangerProjectsUnavailable}</p>
                <button type="button" onClick={onRetry} disabled={disabled} className="mt-1.5 font-medium text-king-forest hover:underline">
                    {t.dangerProjectsRetry}
                </button>
            </div>
        );
    }
    if (projects.length === 0) return null;

    const invitationLine = ({ invitation }: CloudProject) => {
        if (!invitation) return '';
        const values = { name: invitation.name, date: new Date(invitation.expiresAt).toLocaleDateString(lang === 'zh-hant' ? 'zh-Hant' : lang) };
        if (invitation.state === 'PENDING') return fill(t.dangerInvitePending, values);
        if (invitation.state === 'DECLINED') return fill(t.dangerInviteDeclined, values);
        return invitation.state === 'EXPIRED' ? fill(t.dangerInviteExpired, values) : '';
    };

    return (
        <section className="mt-6 space-y-5">
            <div>
                <h3 className="text-sm font-bold text-neutral-dark-bg">{t.dangerProjectsTitle}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-neutral-gray-medium">{t.dangerProjectsLead}</p>
            </div>
            {GROUPS.map(([group, key]) => {
                const mine = projects.filter(p => p.group === group);
                return mine.length > 0 && (
                    <div key={group}>
                        <h4 className="text-[13px] font-bold text-neutral-dark-bg">{t[`dangerGroup${key}`]}</h4>
                        <p className="mt-1 text-[13px] leading-relaxed text-neutral-gray-medium">{t[`dangerGroup${key}Desc`]}</p>
                        <ul className="mt-2 divide-y divide-neutral-gray-light rounded-xl border border-neutral-gray-light">
                            {mine.map(p => (
                                <li key={p.projectId} className="p-3 text-[13px] text-neutral-gray-dark">
                                    <bdi className="block break-words font-medium text-neutral-dark-bg">{p.name}</bdi>
                                    {group === 'DELETE_WITH_ACCOUNT' && (
                                        <label className="mt-1.5 flex items-start gap-2">
                                            <input
                                                type="checkbox"
                                                className="mt-0.5"
                                                checked={confirmed.includes(p.projectId)}
                                                disabled={disabled}
                                                onChange={e => onConfirm(e.target.checked ? [...confirmed, p.projectId] : confirmed.filter(id => id !== p.projectId))}
                                            />
                                            <span>{t.dangerConfirmAlone}</span>
                                        </label>
                                    )}
                                    {invitationLine(p) && <p className="mt-1.5">{invitationLine(p)}</p>}
                                    {p.invitation?.state === 'PENDING' ? (
                                        <Button
                                            variant="outline" size="sm" className="mt-2" disabled={disabled || busy > 0}
                                            onClick={() => act(p.projectId, { action: 'cancel', invitationId: p.invitation!.id })}
                                        >
                                            {t.dangerInviteCancel}
                                        </Button>
                                    ) : p.candidates.length > 0 && (
                                        <div className="mt-2 flex flex-wrap gap-2">
                                            <select
                                                aria-label={fill(t.dangerInviteChooseFor, { project: p.name })}
                                                value={chosen[p.projectId] ?? ''}
                                                disabled={disabled || busy > 0}
                                                onChange={e => setChosen({ ...chosen, [p.projectId]: e.target.value })}
                                                className="min-w-0 max-w-full rounded-lg border border-neutral-gray-light bg-white px-2 py-1.5"
                                            >
                                                <option value="">{t.dangerInviteChoose}</option>
                                                {p.candidates.map(c => <option key={c.userId} value={c.userId}>{c.name}</option>)}
                                            </select>
                                            <Button
                                                variant="outline" size="sm" disabled={disabled || busy > 0 || !chosen[p.projectId]}
                                                onClick={() => act(p.projectId, { action: 'invite', targetUserId: Number(chosen[p.projectId]), ownerRevision: p.ownerRevision })}
                                            >
                                                {t.dangerInvite}
                                            </Button>
                                        </div>
                                    )}
                                    {problem?.id === p.projectId && <p className="mt-1.5 text-red-600" role="alert">{problem.text}</p>}
                                </li>
                            ))}
                        </ul>
                    </div>
                );
            })}
        </section>
    );
}
