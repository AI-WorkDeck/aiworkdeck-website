import { collectAutoFigures } from '@/lib/transparency-auto';
import {
    currentPeriod,
    listReports,
    summarizeReport,
    type Receipt,
    type ReportSummary,
    type TransparencyReportData,
} from '@/lib/transparency';
import { listReceipts } from '@/lib/transparency';
import { SITE_ID, siteConfigOf } from '@/lib/site-config';

/**
 * 公开账目的取数（页面与 `/api/transparency` 共用一份）。
 *
 * **国内站是唯一真源**：账目主体、捐赠、凭证都在大陆这边，国际站只是把同一份
 * 报表展示出来（见 `loadPublicTransparency`）。两边各存一份会立刻漂移——
 * 同一笔捐款在两个站显示不同金额，这一页就彻底没有意义了。
 */

export interface PublicReport {
    period: string;
    publishedAt: string | null;
    updatedAt: string;
    data: TransparencyReportData;
    summary: ReportSummary;
    receipts: Array<Pick<Receipt, 'id' | 'mime' | 'caption' | 'fileName'>>;
}

export interface LiveCounters {
    usersTotal: number | null;
    installsTotal: number | null;
    installsActive: number | null;
    downloads: number | null;
    /** 这组数字算出来的时间（ISO）。页面据此写「截至 …」，数字有多旧一目了然。旧版国内站接口没有这个字段。 */
    asOf?: string;
}

export interface PublicTransparency {
    reports: PublicReport[];
    live: LiveCounters;
}

/**
 * 过期后先照旧返回缓存、后台重算（stale-while-revalidate）：没有哪个访客要等一次重算。
 * 只有进程刚起、缓存还空时，第一个请求会等。同一时刻最多一个重算在跑。
 */
function swr<T>(key: string, ttlMs: number, compute: () => Promise<T>): () => Promise<T> {
    // 状态挂在 globalThis 上：instrumentation 的启动预热和页面可能在不同的打包产物里，要共用同一份缓存
    type State = { cache: { at: number; value: T } | null; inflight: Promise<T> | null };
    const g = globalThis as unknown as Record<symbol, State | undefined>;
    const sym = Symbol.for(`awd.transparency.${key}`);
    const state = (g[sym] ??= { cache: null, inflight: null });
    const refresh = () => {
        state.inflight ??= compute()
            .then((value) => {
                state.cache = { at: Date.now(), value };
                return value;
            })
            .finally(() => {
                state.inflight = null;
            });
        return state.inflight;
    };
    return async () => {
        if (!state.cache) return refresh();
        if (Date.now() - state.cache.at >= ttlMs) refresh().catch(() => {}); // 失败就继续用旧值，下次再试
        return state.cache.value;
    };
}

/**
 * 实时计数，10 分钟一算。每次重算都会打 GitHub Releases 接口（匿名限速 60 次/小时/IP），
 * 10 分钟一次是每小时 6 次，留足余量。
 */
export const liveCounters = swr<LiveCounters>('live', 10 * 60_000, async () => {
    const { merged } = await collectAutoFigures(currentPeriod(), { includeRemote: true });
    return {
        usersTotal: merged.metrics.usersTotal.value,
        installsTotal: merged.metrics.installsTotal.value,
        installsActive: merged.metrics.installsActive.value,
        downloads: merged.metrics.downloads.value,
        asOf: new Date().toISOString(),
    };
});

/** 本站库里的公开数据。草稿永远不在其中。 */
export async function getPublicTransparency(): Promise<PublicTransparency> {
    const reports = listReports({ publishedOnly: true }).map((r) => ({
        period: r.period,
        publishedAt: r.publishedAt,
        updatedAt: r.updatedAt,
        data: r.data,
        summary: summarizeReport(r.data),
        receipts: listReceipts(r.period).map((x) => ({
            id: x.id,
            mime: x.mime,
            caption: x.caption,
            fileName: x.fileName,
        })),
    }));
    return { reports, live: await liveCounters() };
}

/**
 * 页面用的取数：国际站向国内站要，拿不到回落本站库。
 *
 * 回落不是摆设——新加坡机拨不通北京时，这一页应当显示「本站已知的那部分」，
 * 而不是整页报错。国际站库里通常没有已发布报表，于是退化成只剩实时计数，
 * 这正是能诚实交付的最大信息量。
 */
export const loadPublicTransparency = swr<PublicTransparency>('page', 5 * 60_000, fetchPublicTransparency);

async function fetchPublicTransparency(): Promise<PublicTransparency> {
    if (SITE_ID !== 'intl') return getPublicTransparency();
    try {
        const res = await fetch(`${siteConfigOf('cn').origin}/api/transparency`, {
            signal: AbortSignal.timeout(5000),
            next: { revalidate: 3600, tags: ['transparency'] },
        });
        if (res.ok) {
            const json = (await res.json()) as PublicTransparency;
            if (Array.isArray(json?.reports)) return json;
        }
    } catch {
        // 落到本站库
    }
    return getPublicTransparency();
}
