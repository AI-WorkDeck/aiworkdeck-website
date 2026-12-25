'use client';

import { useAdminSite } from './AdminWorkspace';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, PackageOpen, RefreshCw, ShieldX, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { PluginSync } from '@/lib/admin-summary';
import { T } from './text';
import { EmptyState, Notice, StatusDot, type Tone } from './ui';

/**
 * 插件审核面板。与 Skill 不同，插件是可执行代码、与桌面端宿主同 JVM 同权限，
 * 因此必须人工逐个审核后签名才能上架——界面刻意不提供批量通过。
 * 契约见桌面端仓库 docs/PLUGIN_DISTRIBUTION.md。
 */

interface ScanHit {
    rule: string;
    label: string;
    severity: 'high' | 'medium' | 'info';
    why: string;
    files: string[];
}
interface ScanFinding {
    kind: 'hardcoded_ip' | 'plaintext_http';
    value: string;
    file: string;
}
interface CrossCheckIssue {
    permission: string;
    kind: 'undeclared' | 'unused';
    detail: string;
}
interface PluginEntry {
    id: string;
    version: string;
    name: string;
    description: string;
    author: string;
    authorId: string;
    homepage?: string;
    developerStatus: string;
    requiresDeveloperReview?: boolean;
    permissions: string[];
    tools: { name: string; description?: string }[];
    files: Record<string, string>;
    size: number;
    status: 'pending' | 'approved' | 'rejected' | 'revoked';
    scan: {
        classCount: number;
        hits: ScanHit[];
        findings: ScanFinding[];
        crossCheck: CrossCheckIssue[];
        needsAttention: boolean;
    };
    reviewNote?: string;
    submittedAt: string;
    publishedAt?: string;
    downloads: number;
}

const STATUS: Record<PluginEntry['status'], { label: string; tone: Tone }> = {
    pending: { label: '待审核', tone: 'warn' },
    approved: { label: '已上架', tone: 'ok' },
    rejected: { label: '已驳回', tone: 'muted' },
    revoked: { label: '已封禁', tone: 'danger' },
};

/** 扫描命中按严重度着色：只染左侧竖线与底纹，正文保持中性灰，一屏十几条也不刺眼 */
const SEVERITY_CLASS: Record<ScanHit['severity'], string> = {
    high: 'border-l-red-400 bg-red-50/60',
    medium: 'border-l-amber-400 bg-amber-50/60',
    info: 'border-l-neutral-gray-light bg-neutral-gray-pale/70',
};

const SEVERITY_LABEL: Record<ScanHit['severity'], string> = {
    high: '高',
    medium: '中',
    info: '提示',
};

function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

interface PluginGroup { id: string; latest: PluginEntry; versions: PluginEntry[]; pending: number }

/** 一个插件一行，版本由新到旧收在里面；有待审核的排最前，其余按最近提交排。 */
function groupPlugins(plugins: PluginEntry[]): PluginGroup[] {
    const byId = new Map<string, PluginEntry[]>();
    for (const p of plugins) byId.set(p.id, [...(byId.get(p.id) ?? []), p]);
    return [...byId].map(([id, all]) => {
        const versions = all.sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending') || (a.submittedAt < b.submittedAt ? 1 : -1));
        const latest = all.reduce((x, p) => (p.submittedAt > x.submittedAt ? p : x));
        return { id, versions, latest, pending: all.filter(p => p.status === 'pending').length };
    }).sort((a, b) => Number(b.pending > 0) - Number(a.pending > 0) || (a.latest.submittedAt < b.latest.submittedAt ? 1 : -1));
}

export function PluginReview({ onReviewed }: { onReviewed?: () => Promise<void> }) {
    const { fetch, url, adminUrl } = useAdminSite();
    const [plugins, setPlugins] = useState<PluginEntry[]>([]);
    const [signingConfigured, setSigningConfigured] = useState(true);
    // 国际站只有国内站同步过来的副本：不能在这里审核，改了也会被下一次同步覆盖
    const [mirror, setMirror] = useState<PluginSync | null>(null);
    const [openGroup, setOpenGroup] = useState<string | null>(null);
    const [busy, setBusy] = useState('');
    const [expanded, setExpanded] = useState<string | null>(null);
    const [msg, setMsg] = useState('');
    const [loading, setLoading] = useState(true);
    const loadSeq = useRef(0);

    const load = useCallback(async () => {
        const seq = ++loadSeq.current;
        setLoading(true);
        setMsg('');
        try {
            const res = await fetch('/api/admin/plugins');
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.message || d.error || `HTTP ${res.status}`);
            if (seq !== loadSeq.current) return;
            setPlugins(d.plugins || []);
            setSigningConfigured(d.signingConfigured !== false);
            setMirror(d.mirror ?? null);
        } catch (error) {
            if (seq === loadSeq.current) setMsg(error instanceof Error ? `审核队列读取失败：${error.message}` : '审核队列读取失败，请重试');
        } finally {
            if (seq === loadSeq.current) setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const groups = groupPlugins(plugins);
    // 有待审核的默认展开第一个；点过之后以点的为准
    const isGroupOpen = (g: PluginGroup) => (openGroup ?? groups.find(x => x.pending > 0)?.id) === g.id;

    const act = async (p: PluginEntry, action: 'approve' | 'reject' | 'revoke') => {
        let note = '';
        if (action !== 'approve') {
            const label = action === 'reject' ? '驳回原因（会展示给作者）' : '封禁原因（会下发到已安装的客户端）';
            const input = window.prompt(label);
            if (!input || !input.trim()) return;
            note = input.trim();
        } else if (
            !window.confirm(
                `确认上架 ${p.name} v${p.version}？\n\n通过即对该版本签名，桌面端可安装。` +
                    `\n插件与宿主同权限，请确认已核对扫描报告与 JAR 内容。`
            )
        ) {
            return;
        }

        setBusy(`${p.id}@${p.version}`);
        setMsg('');
        try {
            const res = await fetch(`/api/admin/plugins/${p.id}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ version: p.version, action, note }),
            });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) {
                setMsg(d.message || d.error || '操作失败');
                return;
            }
            await load();
            await onReviewed?.();
        } catch {
            setMsg('请求中断，审核结果尚未确认。请先刷新队列，再决定是否重试。');
        } finally {
            setBusy('');
        }
    };

    return (
        <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-4">
                <p className="text-sm text-neutral-gray-medium">{groups.length > 0 && `${groups.length} 个插件`}</p>
                <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    刷新
                </Button>
            </div>

            {mirror && (
                <Notice tone={mirror.late ? 'danger' : 'info'}>
                    <p>
                        {T.mirror.plugins}
                        {mirror.lastAt ? T.mirror.lastSync(new Date(mirror.lastAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }), mirror.versions ?? 0) : T.mirror.never}
                    </p>
                    {mirror.late && <p className="mt-1">{T.mirror.late}</p>}
                    <a href={adminUrl('plugins', 'cn')} className="mt-2 inline-block font-medium text-king-forest underline underline-offset-4">{T.mirror.open}</a>
                </Notice>
            )}
            {!signingConfigured && !mirror && (
                <Notice tone="danger">
                    服务器未配置 <code className="font-mono">AWD_PLUGIN_SIGNING_KEY</code>，无法签名上架。
                    请先生成 Ed25519 密钥对并写入环境变量，公钥同步到桌面端配置。
                </Notice>
            )}
            <p role="status" aria-live="polite" className="sr-only">{loading ? '正在读取审核队列' : msg}</p>
            {msg && <Notice tone="danger">{msg}</Notice>}
            {loading && <Notice>正在读取审核队列…</Notice>}

            {!loading && plugins.length === 0 && (
                <div className="bg-white/65 backdrop-blur-xl border border-neutral-gray-light/90 rounded-xl">
                    <EmptyState
                        icon={PackageOpen}
                        title="还没有插件提交"
                        hint="开发者通过网页或 CLI 提交插件包后，会在这里排队等待人工审核与签名。"
                    />
                </div>
            )}

            {groups.map(g => (
                <section key={g.id} className="border-t border-neutral-gray-light/80 pt-2">
                    <button type="button" aria-expanded={isGroupOpen(g)} onClick={() => setOpenGroup(isGroupOpen(g) ? '' : g.id)} className="flex min-h-14 w-full items-center justify-between gap-4 text-start">
                        <span className="min-w-0">
                            <span className="block text-base font-semibold text-ink">{g.latest.name}</span>
                            <span className="text-xs text-neutral-gray-medium">最新 {g.latest.version} · 共 {g.versions.length} 个版本</span>
                        </span>
                        <span className="shrink-0 text-xs">
                            {g.pending > 0 ? <StatusDot tone="warn">{g.pending} 个版本待审核</StatusDot> : <StatusDot tone={STATUS[g.latest.status].tone}>{STATUS[g.latest.status].label}</StatusDot>}
                        </span>
                    </button>
                    {isGroupOpen(g) && <div className="flex flex-col gap-4 pb-4 pt-2">{g.versions.map(p => {
                const key = `${p.id}@${p.version}`;
                const isOpen = expanded === key;
                const undeclared = p.scan.crossCheck.filter(c => c.kind === 'undeclared');
                return (
                    <div
                        key={key}
                        className="bg-white/65 backdrop-blur-xl border border-neutral-gray-light/90 rounded-xl overflow-hidden"
                    >
                        <div className="flex flex-wrap items-start gap-4 p-5">
                            <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                    <span className="text-lg font-bold text-neutral-dark-bg">{p.name}</span>
                                    <code className="font-mono text-xs text-neutral-gray-medium">
                                        {p.id}@{p.version}
                                    </code>
                                    <span className="w-px h-3 bg-neutral-gray-light" />
                                    <span className="text-xs">
                                        <StatusDot tone={STATUS[p.status].tone}>{STATUS[p.status].label}</StatusDot>
                                    </span>
                                    {p.scan.needsAttention && p.status === 'pending' && (
                                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600">
                                            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} />
                                            需重点核查
                                        </span>
                                    )}
                                </div>
                                <p className="mt-2 text-sm leading-relaxed text-neutral-gray-medium">
                                    {p.description || '（无描述）'}
                                </p>
                                <p className="mt-1.5 text-xs text-neutral-gray-medium/90">
                                    作者 {p.author}（{p.authorId}）· {p.requiresDeveloperReview === false ? '免费开源社区投稿' : `资格 ${p.developerStatus}`} · {formatSize(p.size)} · {p.scan.classCount} 个 class ·{' '}
                                    {new Date(p.submittedAt).toLocaleString('zh-CN')}
                                </p>
                                {p.homepage && <a href={p.homepage} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-block text-xs text-king-forest underline underline-offset-2">公开源码地址</a>}
                            </div>
                            <div className="flex shrink-0 flex-wrap gap-2">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setExpanded(isOpen ? null : key)}
                                    className="border-neutral-gray-light bg-white text-neutral-gray-dark"
                                >
                                    {isOpen ? '收起' : '扫描报告'}
                                </Button>
                                {!mirror && p.status === 'pending' && (
                                    <>
                                        <Button
                                            size="sm"
                                            disabled={busy === key || !signingConfigured}
                                            onClick={() => act(p, 'approve')}
                                        >
                                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" strokeWidth={1.75} />
                                            通过并签名
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            disabled={busy === key}
                                            onClick={() => act(p, 'reject')}
                                            className="border-neutral-gray-light bg-white text-neutral-gray-dark"
                                        >
                                            <XCircle className="mr-1.5 h-3.5 w-3.5" strokeWidth={1.75} />
                                            驳回
                                        </Button>
                                    </>
                                )}
                                {!mirror && p.status === 'approved' && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={busy === key}
                                        onClick={() => act(p, 'revoke')}
                                        className="border-red-200 bg-white text-red-700 hover:bg-red-50"
                                    >
                                        <ShieldX className="mr-1.5 h-3.5 w-3.5" strokeWidth={1.75} />
                                        封禁下架
                                    </Button>
                                )}
                            </div>
                        </div>

                        {p.reviewNote && (
                            <p className="border-t border-neutral-gray-light/70 px-5 py-3 text-sm text-neutral-gray-dark">
                                <span className="text-neutral-gray-medium">审核意见：</span>
                                {p.reviewNote}
                            </p>
                        )}

                        {isOpen && (
                            <div className="flex flex-col gap-6 border-t border-neutral-gray-light/70 bg-neutral-gray-pale/60 p-5 text-sm">
                                {undeclared.length > 0 && (
                                    <section>
                                        <h4 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-red-600">
                                            权限声明与代码行为不符
                                        </h4>
                                        <ul className="flex flex-col gap-1.5">
                                            {undeclared.map((c, i) => (
                                                <li
                                                    key={i}
                                                    className="rounded-r-lg border-l-2 border-l-red-400 bg-red-50/60 px-3.5 py-2 text-neutral-gray-dark"
                                                >
                                                    {c.detail}
                                                </li>
                                            ))}
                                        </ul>
                                        <p className="mt-2 text-xs leading-relaxed text-neutral-gray-medium">
                                            声明与实际引用不一致通常应当驳回——要么作者疏漏，要么刻意隐瞒能力。
                                        </p>
                                    </section>
                                )}

                                <section>
                                    <h4 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium">
                                        自述权限
                                    </h4>
                                    {p.permissions.length ? (
                                        <p className="flex flex-wrap gap-x-3 gap-y-1.5">
                                            {p.permissions.map(x => (
                                                <code key={x} className="font-mono text-xs text-neutral-gray-dark">
                                                    {x}
                                                </code>
                                            ))}
                                        </p>
                                    ) : (
                                        <p className="text-neutral-gray-medium">无</p>
                                    )}
                                </section>

                                <section>
                                    <h4 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium">
                                        静态扫描命中
                                    </h4>
                                    {p.scan.hits.length === 0 ? (
                                        <p className="text-neutral-gray-medium leading-relaxed">
                                            无命中。仍建议抽查 JAR 内容——扫描只做字符串匹配，可被混淆规避。
                                        </p>
                                    ) : (
                                        <ul className="flex flex-col gap-2">
                                            {p.scan.hits.map(h => (
                                                <li
                                                    key={h.rule}
                                                    className={`rounded-r-lg border-l-2 px-3.5 py-2.5 ${SEVERITY_CLASS[h.severity]}`}
                                                >
                                                    <div className="font-medium text-neutral-dark-bg">
                                                        {h.label}
                                                        <span className="ml-2 text-xs font-normal text-neutral-gray-medium">
                                                            严重度 {SEVERITY_LABEL[h.severity]}
                                                        </span>
                                                    </div>
                                                    <div className="mt-1 text-xs leading-relaxed text-neutral-gray-dark">
                                                        {h.why}
                                                    </div>
                                                    <div className="mt-1.5 font-mono text-xs text-neutral-gray-medium">
                                                        {h.files.join('、')}
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>

                                {p.scan.findings.length > 0 && (
                                    <section>
                                        <h4 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium">
                                            硬编码出口
                                        </h4>
                                        <ul className="flex flex-col gap-1.5 font-mono text-xs">
                                            {p.scan.findings.map((f, i) => (
                                                <li
                                                    key={i}
                                                    className="rounded-r-lg border-l-2 border-l-amber-400 bg-amber-50/60 px-3.5 py-2 text-neutral-gray-dark"
                                                >
                                                    {f.kind === 'hardcoded_ip' ? 'IP' : 'HTTP'} {f.value}
                                                    <span className="ml-2 text-neutral-gray-medium">{f.file}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </section>
                                )}

                                <section>
                                    <h4 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium">
                                        工具清单
                                    </h4>
                                    {p.tools.length === 0 ? (
                                        <p className="text-neutral-gray-medium">manifest 未声明 tools</p>
                                    ) : (
                                        <ul className="flex flex-col gap-1.5">
                                            {p.tools.map(t => (
                                                <li key={t.name}>
                                                    <code className="font-mono text-xs text-neutral-dark-bg">{t.name}</code>
                                                    <span className="ml-2 text-neutral-gray-medium">{t.description}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </section>

                                <section>
                                    <h4 className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-gray-medium">
                                        包内文件（点击下载人工核查）
                                    </h4>
                                    <ul className="flex flex-col gap-1.5">
                                        {Object.entries(p.files).map(([name, hash]) => (
                                            <li key={name} className="flex flex-wrap items-center gap-2">
                                                <a
                                                    href={url(`/api/admin/plugins/${p.id}?version=${p.version}&path=${encodeURIComponent(name)}`)}
                                                    className="inline-flex items-center gap-1.5 font-mono text-xs text-king-forest underline decoration-dotted underline-offset-2 hover:decoration-solid"
                                                >
                                                    <Download className="h-3 w-3" strokeWidth={1.75} />
                                                    {name}
                                                </a>
                                                <code className="font-mono text-xs text-neutral-gray-medium/70">
                                                    {hash.slice(0, 16)}…
                                                </code>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            </div>
                        )}
                    </div>
                );
            })}</div>}
                </section>
            ))}
        </div>
    );
}
