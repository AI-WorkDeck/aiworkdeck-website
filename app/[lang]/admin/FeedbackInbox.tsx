'use client';

import { useAdminSite } from './AdminWorkspace';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Inbox, RefreshCw, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    EmptyState,
    Notice,
    StatusDot,
    TableShell,
    TableSkeleton,
    Thead,
    TD,
    TH,
    TR,
    type Tone,
} from './ui';

/**
 * 用户反馈收件箱（dev-board#152）。数据在云端收件箱（lib/feedback-inbox.ts），
 * 经 /api/admin/feedback/* 服务端代理取回——取件密钥不进浏览器；
 * 截图与语音以代理路由为 src 内嵌显示/播放（同源 admin cookie 即鉴权）。
 *
 * 优化者邮件里的「在浏览器里看这条反馈」链接落到本分区（?tab=feedback&fb=N）。
 */

interface FeedbackBrief {
    id: number;
    username: string;
    kind: 'BUG' | 'IDEA';
    text: string | null;
    voiceTranscript: string | null;
    page: string | null;
    appVersion: string | null;
    platform: string | null;
    status: 'NEW' | 'HELD' | 'PR_OPENED' | 'EMAILED' | 'SKIPPED' | 'FAILED' | 'RESOLVED';
    triageVerdict: string | null;
    prUrl: string | null;
    lastError: string | null;
    createdAt: string | null;
    /** 两个标记都由收件箱给出，较早的版本没有，缺了按假处理。排序也由收件箱决定，这里不重排。 */
    priorityReview?: boolean;
    reviewOverdue?: boolean;
}

interface Attachment {
    id: number;
    type: 'IMAGE' | 'AUDIO' | string;
    name: string;
    contentType: string;
    sizeBytes: number;
}

interface FeedbackDetail extends FeedbackBrief {
    contextJson: string | null;
    triageJson: string | null;
    attachments: Attachment[];
}

const STATUS: Record<FeedbackBrief['status'], { label: string; tone: Tone }> = {
    NEW: { label: '待处理', tone: 'warn' },
    HELD: { label: '疑似重复', tone: 'muted' },
    PR_OPENED: { label: '在修', tone: 'ok' },
    EMAILED: { label: '已转给维护者', tone: 'ok' },
    SKIPPED: { label: '不用处理', tone: 'muted' },
    FAILED: { label: '处理失败', tone: 'danger' },
    RESOLVED: { label: '已处理', tone: 'ok' },
};

/** 默认只看要人处理的：待处理与处理失败。同一段话灌进来很多次的收在「疑似重复」里。 */
const OPEN = 'open';
const FILTERS: Array<{ key: string; label: string; statuses: string[] }> = [
    { key: OPEN, label: '要处理', statuses: ['NEW', 'FAILED'] },
    { key: 'EMAILED', label: '已转给维护者', statuses: ['EMAILED'] },
    { key: 'HELD', label: '疑似重复', statuses: ['HELD'] },
    { key: '', label: '全部', statuses: [''] },
];

type Row = FeedbackBrief & { same: number };

/** 一字不差的几条并成一行，标出条数；开发测试版自己发的不算用户反馈。 */
function groupSame(items: FeedbackBrief[]): Row[] {
    const rows = new Map<string, Row>();
    for (const fb of items) {
        if (fb.appVersion === 'dev') continue;
        const key = fb.text?.trim() || `#${fb.id}`;
        const row = rows.get(key);
        if (row) row.same++; else rows.set(key, { ...fb, same: 1 });
    }
    return [...rows.values()];
}

function shortTime(t: string | null): string {
    return t ? t.replace('T', ' ').slice(0, 16) : '';
}

/** 分诊 JSON 里维护者关心的三行；解析不动就不显示（verdict 单列已有）。 */
function triageLines(d: FeedbackDetail): string[] {
    const lines: string[] = [];
    if (!d.triageJson) return lines;
    try {
        const t = JSON.parse(d.triageJson);
        if (t.summary) lines.push(`复述：${t.summary}`);
        if (t.reason) lines.push(`依据：${t.reason}`);
        if (t.severity) lines.push(`严重度：${t.severity}`);
    } catch {
        /* 非 JSON 忽略 */
    }
    return lines;
}

export function FeedbackInbox({ focusId }: { focusId?: number }) {
    const { fetch } = useAdminSite();
    const [items, setItems] = useState<Row[] | null>(null);
    const [configured, setConfigured] = useState(true);
    const [error, setError] = useState('');
    const [filter, setFilter] = useState(OPEN);
    const [openId, setOpenId] = useState<number | null>(null);
    const [detail, setDetail] = useState<FeedbackDetail | null>(null);
    const [detailError, setDetailError] = useState('');
    const seq = useRef(0);
    const focusRef = useRef<HTMLTableRowElement | null>(null);
    // 深链只定位一次：之后维护者自由点别的行，不再被拽回去
    const focusConsumed = useRef(false);

    const load = useCallback(async (key: string) => {
        const mine = ++seq.current;
        setItems(null);
        setError('');
        try {
            const pages = await Promise.all(FILTERS.find(f => f.key === key)!.statuses.map(async status => {
                const res = await fetch(`/api/admin/feedback${status ? `?status=${status}` : ''}`);
                if (!res.ok) throw new Error();
                return res.json();
            }));
            if (mine !== seq.current) return;
            setConfigured(pages.every(p => p.configured !== false));
            const all = pages.flatMap(p => p.items ?? []) as FeedbackBrief[];
            setItems(key === '' ? all.map(fb => ({ ...fb, same: 1 })) : groupSame(all));
        } catch {
            if (mine !== seq.current) return;
            setItems([]);
            setError('反馈暂时读不到，稍后重试');
        }
    }, []);

    const openDetail = useCallback(async (id: number) => {
        setOpenId(id);
        setDetail(null);
        setDetailError('');
        const res = await fetch(`/api/admin/feedback/${id}`);
        if (!res.ok) {
            const body = await res.json().catch(() => null);
            setDetailError(body?.detail || '详情读不到，稍后重试');
            return;
        }
        setDetail(await res.json());
    }, []);

    useEffect(() => {
        load(filter);
    }, [load, filter]);

    // 深链（?fb=N）：列表就绪后自动展开并滚到那条
    useEffect(() => {
        if (!focusId || focusConsumed.current || !items) return;
        focusConsumed.current = true;
        openDetail(focusId);
        // 行如果不在当前列表（超出 100 条窗口）也没关系：详情区仍会渲染
        setTimeout(() => focusRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
    }, [focusId, items, openDetail]);

    if (!configured) {
        return (
            <Notice tone="warn">
                这个站还没有连上反馈收件箱。请让负责服务器的同事填上取件密钥（AWD_FEEDBACK_INBOX_TOKEN）。
            </Notice>
        );
    }

    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-5">
                    {FILTERS.map(f => (
                        <button
                            key={f.key}
                            onClick={() => {
                                setFilter(f.key);
                                setOpenId(null);
                                setDetail(null);
                            }}
                            className={`h-11 whitespace-nowrap text-sm transition-colors ${
                                filter === f.key
                                    ? 'font-semibold text-king-forest'
                                    : 'text-neutral-gray-medium hover:text-ink'
                            }`}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => load(filter)}
                    className="gap-1.5 border-neutral-gray-light bg-white/70 text-neutral-gray-dark"
                >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                    刷新
                </Button>
            </div>

            {error && <Notice tone="warn">{error}</Notice>}

            {items === null ? (
                <TableSkeleton rows={5} cols={5} />
            ) : items.length === 0 && openId === null ? (
                <EmptyState icon={Inbox} title={filter === OPEN ? '没有要处理的反馈' : '没有反馈'} />
            ) : (
                <TableShell>
                    <Thead>
                        <tr>
                            <th className={TH}>内容</th>
                            <th className={TH}>编号</th>
                            <th className={TH}>状态</th>
                            <th className={TH}>类型</th>
                            <th className={TH}>时间</th>
                            <th className={TH}>用户</th>
                        </tr>
                    </Thead>
                    <tbody>
                        {items.map(fb => {
                            const snippet =
                                (fb.text && fb.text.trim()) || fb.voiceTranscript || '（语音 / 截图）';
                            const st = STATUS[fb.status] ?? { label: fb.status, tone: 'muted' as Tone };
                            const isOpen = openId === fb.id;
                            return (
                                <FragmentRow
                                    key={fb.id}
                                    rowRef={focusId === fb.id ? focusRef : undefined}
                                    onClick={() => (isOpen ? setOpenId(null) : openDetail(fb.id))}
                                    cells={
                                        <>
                                            <td className={`${TD} min-w-[13rem] max-w-[22rem] text-ink`}>
                                                <span className="line-clamp-2">{snippet}</span>
                                                {fb.same > 1 && <span className="text-xs text-neutral-gray-medium">同样的内容共 {fb.same} 条</span>}
                                            </td>
                                            <td className={`${TD} font-mono tabular-nums`}>{fb.id}</td>
                                            <td className={TD}>
                                                <StatusDot tone={st.tone}>{st.label}</StatusDot>
                                                <ReviewMarks fb={fb} />
                                            </td>
                                            <td className={`${TD} whitespace-nowrap`}>{fb.kind === 'IDEA' ? '建议' : '报障'}</td>
                                            <td className={`${TD} whitespace-nowrap`}>{shortTime(fb.createdAt)}</td>
                                            <td className={TD}>{fb.username}</td>
                                        </>
                                    }
                                    expanded={
                                        isOpen ? (
                                            <DetailBlock detail={detail} error={detailError} />
                                        ) : null
                                    }
                                />
                            );
                        })}
                    </tbody>
                </TableShell>
            )}

            {/* 深链目标不在列表窗口内（老反馈超出最近 100 条）时，详情单独渲染 */}
            {openId !== null && items !== null && !items.some(i => i.id === openId) && (
                <div className="rounded-xl border border-neutral-gray-light/70 bg-white p-5">
                    {detail && <ReviewMarks fb={detail} />}
                    <DetailBlock detail={detail} error={detailError} />
                </div>
            )}
        </div>
    );
}

function ReviewMarks({ fb }: { fb: FeedbackBrief }) {
    const { copy } = useAdminSite();
    const marks = [fb.priorityReview === true && copy.priorityReview, fb.reviewOverdue === true && copy.reviewOverdue].filter(Boolean);
    if (marks.length === 0) return null;
    return (
        <span className="mt-1 flex gap-1">
            {marks.map(m => (
                <span key={String(m)} className="whitespace-nowrap rounded-full border border-king-forest/30 px-1.5 py-px text-[11px] text-king-forest">
                    {m}
                </span>
            ))}
        </span>
    );
}

/** 一行 + 可选的展开详情行（colSpan 全宽）。 */
function FragmentRow({
    cells,
    expanded,
    onClick,
    rowRef,
}: {
    cells: React.ReactNode;
    expanded: React.ReactNode;
    onClick: () => void;
    rowRef?: React.Ref<HTMLTableRowElement>;
}) {
    return (
        <>
            <tr ref={rowRef} className={`${TR} cursor-pointer`} onClick={onClick}>
                {cells}
            </tr>
            {expanded && (
                <tr className="border-t border-neutral-gray-light/40 bg-neutral-gray-pale/40">
                    <td colSpan={6} className="px-5 py-5">
                        {expanded}
                    </td>
                </tr>
            )}
        </>
    );
}

function DetailBlock({ detail, error }: { detail: FeedbackDetail | null; error: string }) {
    const { url } = useAdminSite();
    if (error) return <Notice tone="warn">{error}</Notice>;
    if (!detail) return <TableSkeleton rows={2} cols={1} />;
    const scene = [detail.page, detail.appVersion, detail.platform].filter(Boolean).join(' · ');
    const triage = triageLines(detail);
    return (
        <div className="flex flex-col gap-4 text-sm">
            <div>
                <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium mb-1.5">
                    用户原话
                </p>
                <blockquote className="border-l-2 border-king-forest bg-king-forest-lightest/50 px-4 py-2.5 whitespace-pre-wrap break-words rounded-r-lg">
                    {(detail.text && detail.text.trim()) || '（没写文字）'}
                </blockquote>
            </div>
            {detail.voiceTranscript && (
                <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium mb-1.5">
                        语音转写
                    </p>
                    <p className="whitespace-pre-wrap break-words text-neutral-gray-dark">{detail.voiceTranscript}</p>
                </div>
            )}
            {detail.attachments.length > 0 && (
                <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium mb-1.5">
                        附件（{detail.attachments.length} 件）
                    </p>
                    <div className="flex flex-col gap-3">
                        {detail.attachments.map(a => {
                            const src = url(`/api/admin/feedback/${detail.id}/attachments/${a.id}`);
                            return (
                                <div key={a.id} className="flex flex-col gap-1.5">
                                    <p className="text-xs text-neutral-gray-medium">
                                        {a.type} · {a.name} · {Math.max(1, Math.round(a.sizeBytes / 1024))} KB
                                        <a
                                            href={src}
                                            download={a.name}
                                            className="ml-2 inline-flex items-center gap-0.5 text-king-forest hover:underline"
                                            onClick={e => e.stopPropagation()}
                                        >
                                            下载原件
                                            <ArrowUpRight className="w-3 h-3" strokeWidth={1.75} />
                                        </a>
                                    </p>
                                    {a.type === 'IMAGE' && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={src}
                                            alt={a.name}
                                            className="max-w-xl rounded-lg border border-neutral-gray-light/70"
                                        />
                                    )}
                                    {a.type === 'AUDIO' && (
                                        <audio controls src={src} className="w-full max-w-xl" preload="metadata" />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}
            {(detail.triageVerdict || triage.length > 0) && (
                <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium mb-1.5">
                        优化者分诊
                    </p>
                    <div className="text-neutral-gray-dark whitespace-pre-wrap">
                        {[detail.triageVerdict ? `判定：${detail.triageVerdict}` : '', ...triage]
                            .filter(Boolean)
                            .join('\n')}
                    </div>
                    {detail.prUrl && (
                        <a
                            href={detail.prUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-0.5 text-king-forest hover:underline"
                        >
                            处理去向
                            <ArrowUpRight className="w-3 h-3" strokeWidth={1.75} />
                        </a>
                    )}
                </div>
            )}
            {detail.lastError && <Notice tone="warn">最近一次处理报错：{detail.lastError}</Notice>}
            {scene && <p className="text-xs text-neutral-gray-medium">现场：{scene}</p>}
            {detail.contextJson && (
                <details className="text-xs text-neutral-gray-medium">
                    <summary className="cursor-pointer select-none">运行现场（contextJson）</summary>
                    <pre className="mt-2 max-h-80 overflow-auto rounded-lg border border-neutral-gray-light/70 bg-white p-3 whitespace-pre-wrap break-words">
                        {(() => {
                            try {
                                return JSON.stringify(JSON.parse(detail.contextJson), null, 2);
                            } catch {
                                return detail.contextJson;
                            }
                        })()}
                    </pre>
                </details>
            )}
        </div>
    );
}
