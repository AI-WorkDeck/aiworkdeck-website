'use client';

// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

import { Fragment, useCallback, useEffect, useState } from 'react';
import { Inbox, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { REQUEST_STATUSES, type OwnRequest, type RequestKind, type RequestStatus } from '@/lib/account-request-policy';
import { SITE_ID, siteConfigOf } from '@/lib/site-config';
import { callJson, transportMessage } from './adminApi';
import { useAdminSite } from './AdminWorkspace';
import { EmptyState, Field, MetricTile, Notice, Panel, StatusDot, TableShell, TableSkeleton, TD, TH, Thead, TR, type Tone } from './ui';

/**
 * 用户在账户页或「无法登录」页提交的请求。列表只有编号、类型、时间、状态、账户编号、注册日期和已同意的条款版本；
 * 说明要点开才取，打开和修改都会留记录。只能看本站的：不经另一站中转（lib/admin-relay.ts 没有这条路径）。
 */
interface ListRow extends OwnRequest { userId: string | null; account: 'open' | 'closed' | 'none'; registeredAt: string | null; termsVersion: string | null }
interface List { enabled: boolean; counts: Record<RequestStatus, number>; requests: ListRow[] }
interface Detail extends ListRow {
    email: string | null; emailVerified: 0 | 1; details: string | null; note: string | null; doneAt: string | null; sameEmailAccount: { userId: string; registeredAt: string; termsVersion: string | null } | null;
    log: { at: string; action: string; from?: RequestStatus; to?: RequestStatus; noteChanged?: boolean }[];
}

const KIND: Record<RequestKind, string> = { refund: '退款', export: '导出数据', other: '其他个人信息请求' };
const STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
    received: { label: '已收到', tone: 'warn' }, processing: { label: '处理中', tone: 'ok' }, done: { label: '已办结', tone: 'muted' },
};
const NO_ACCOUNT = '未关联账户', CLOSED = '账户已注销', CLOSED_ID = 'closed';

export function AccountRequests() {
    const { site, fetch, copy, locale } = useAdminSite();
    const here = site === SITE_ID;
    const [list, setList] = useState<List | null>(null);
    const [error, setError] = useState('');
    const [openId, setOpenId] = useState('');
    const [detail, setDetail] = useState<Detail | null>(null);
    const [status, setStatus] = useState<RequestStatus>('received');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState(false);
    const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { dateStyle: 'medium' });
    const time = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });

    const load = useCallback(async () => {
        if (!here) return;
        const r = await callJson<List>(fetch, '/api/admin/account-requests');
        if (r.ok) { setList(r.data); setError(''); }
        else setError(transportMessage(r, copy) ?? '列表读不到，请重新登录后再试');
    }, [here, fetch, copy]);
    useEffect(() => { void load(); }, [load]);

    function show(d: Detail) { setDetail(d); setStatus(d.status); setNote(d.note ?? ''); }
    async function toggle(id: string) {
        setDetail(null); setSaved(false); setError('');
        if (openId === id) { setOpenId(''); return; }
        setOpenId(id); setBusy(true);
        const r = await callJson<Detail>(fetch, `/api/admin/account-requests/${id}`);
        setBusy(false);
        if (r.ok) show(r.data);
        else { setOpenId(''); setError(transportMessage(r, copy) ?? '这条请求打不开，请刷新后再试'); }
    }
    async function save() {
        if (!detail) return;
        setBusy(true); setSaved(false); setError('');
        const r = await callJson<Detail>(fetch, `/api/admin/account-requests/${detail.id}`, { method: 'PATCH', body: { status, note } });
        setBusy(false);
        if (!r.ok) { setError(transportMessage(r, copy) ?? (r.error === 'note_too_long' ? '备注太长' : '没有保存，请重试')); return; }
        show(r.data); setSaved(true);
        await load();
    }

    if (!here) return <Notice>这里只能看本站的请求。请到 {siteConfigOf(site).host} 的后台登录后查看。</Notice>;
    return (
        <div className="flex flex-col gap-6">
            {list && !list.enabled && <Notice>本站没有开放提交入口。已有的请求仍可查看和处理。</Notice>}
            {error && <Notice tone="danger">{error}</Notice>}
            {list && <div className="grid grid-cols-3 gap-4">
                {REQUEST_STATUSES.map(s => <MetricTile key={s} label={STATUS[s].label} value={list.counts[s]} />)}
            </div>}
            <Panel padded={false} title="请求列表" description="最多显示最近 500 条。点一行才显示说明，打开会留记录。"
                actions={<Button variant="outline" size="sm" className="gap-1.5" onClick={() => void load()}><RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />刷新</Button>}>
                {!list ? (error ? null : <TableSkeleton cols={7} />) : list.requests.length === 0 ? <EmptyState icon={Inbox} title="还没有请求" /> : (
                    <TableShell>
                        <Thead><tr>{['编号', '类型', '提交时间', '状态', '账户编号', '注册日期', '已同意的条款版本'].map(h => <th key={h} className={TH}>{h}</th>)}</tr></Thead>
                        <tbody>
                            {list.requests.map(r => (
                                <Fragment key={r.id}>
                                    <tr className={TR}>
                                        <td className={TD}>
                                            <button type="button" aria-expanded={openId === r.id} disabled={busy} onClick={() => void toggle(r.id)}
                                                className="whitespace-nowrap font-mono text-king-forest underline underline-offset-4">{r.id}</button>
                                        </td>
                                        <td className={`${TD} whitespace-nowrap`}>{KIND[r.kind]}</td>
                                        <td className={`${TD} whitespace-nowrap`}>{time(r.createdAt)}</td>
                                        <td className={`${TD} whitespace-nowrap`}><StatusDot tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusDot></td>
                                        <td className={`${TD} font-mono text-xs`}>{r.account === 'none' ? NO_ACCOUNT : r.userId === CLOSED_ID ? CLOSED : r.userId}</td>
                                        <td className={`${TD} whitespace-nowrap`}>{r.registeredAt ? day(r.registeredAt) : r.account === 'none' ? NO_ACCOUNT : CLOSED}</td>
                                        <td className={`${TD} whitespace-nowrap`}>{r.account === 'open' ? r.termsVersion ?? '无' : r.account === 'none' ? NO_ACCOUNT : CLOSED}</td>
                                    </tr>
                                    {openId === r.id && (
                                        <tr><td colSpan={7} className="border-t border-neutral-gray-light/70 bg-neutral-gray-pale/50 px-5 py-5">
                                            {!detail ? <TableSkeleton rows={2} cols={2} /> : (
                                                <div className="sticky start-5 flex w-[calc(100vw-5rem)] max-w-3xl flex-col gap-5 text-sm text-neutral-gray-dark">
                                                    {detail.account === 'closed' && <Notice>账户已注销。{detail.status === 'done' ? '只保留编号、类型、日期和状态，再写备注也不会保存。' : '办结时会清掉账户编号、邮箱、说明和备注，要用的内容请先处理完。'}</Notice>}
                                                    {detail.email && <p>{detail.emailVerified ? '验证过的邮箱' : '账户上的邮箱（没有验证过，回复前先核对是不是本人）'}：<span className="font-mono">{detail.email}</span></p>}
                                                    {detail.sameEmailAccount && <p>有一个账户用这个邮箱注册，但没验证过：<span className="font-mono text-xs">{detail.sameEmailAccount.userId}</span>
                                                        <br />注册日期 {day(detail.sameEmailAccount.registeredAt)}，已同意的条款版本：{detail.sameEmailAccount.termsVersion ?? '无'}</p>}
                                                    <Field label="说明"><p className="whitespace-pre-wrap break-words">{detail.details ?? '没有填写'}</p></Field>
                                                    <Field label="状态">
                                                        <select value={status} onChange={e => setStatus(e.target.value as RequestStatus)} disabled={busy} aria-label="状态"
                                                            className="h-10 w-48 rounded-lg border border-neutral-gray-light bg-white px-3">
                                                            {REQUEST_STATUSES.map(s => <option key={s} value={s}>{STATUS[s].label}</option>)}
                                                        </select>
                                                    </Field>
                                                    <Field label="内部备注" hint="用户看不到。">
                                                        <Textarea value={note} onChange={e => setNote(e.target.value)} maxLength={2000} rows={3} disabled={busy} aria-label="内部备注" />
                                                    </Field>
                                                    <div className="flex items-center gap-3">
                                                        <Button size="sm" onClick={() => void save()} disabled={busy}>保存</Button>
                                                        {saved && <span role="status" className="text-king-forest">已保存</span>}
                                                    </div>
                                                    <Field label="记录" hint="后台共用一个口令，所以只记时间和动作，不记是谁。">
                                                        <ul className="flex flex-col gap-1 text-xs text-neutral-gray-medium">
                                                            {detail.log.map((l, i) => <li key={i}>{time(l.at)}　{l.action === 'account_request_opened' ? '打开' : [
                                                                l.from !== l.to && l.from && l.to && `状态由「${STATUS[l.from].label}」改为「${STATUS[l.to].label}」`,
                                                                l.noteChanged && '修改了备注',
                                                            ].filter(Boolean).join('，')}</li>)}
                                                        </ul>
                                                    </Field>
                                                </div>
                                            )}
                                        </td></tr>
                                    )}
                                </Fragment>
                            ))}
                        </tbody>
                    </TableShell>
                )}
            </Panel>
        </div>
    );
}
