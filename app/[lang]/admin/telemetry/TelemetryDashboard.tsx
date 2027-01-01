'use client';

import { loadFailure } from '../adminApi';
import { useAdminSite } from '../AdminWorkspace';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { T } from '../text';
import { MetricTile, Notice, Panel, Skeleton } from '../ui';
import { AreaChart, HBarChart, RetentionTable } from './Charts';
import { brandName } from '@/lib/brand';

/** 管理后台使用统计看板（维护者专用，固定中文，不走 i18n 词典）。 */

interface Summary {
  range: { from: string; to: string };
  dailyActive: Array<{ date: string; count: number }>;
  totals: {
    installs: number;
    newInstalls: number;
    mau: number;
    wau: number;
    aiTurns: number;
    tokens: number | null;
  };
  hiddenInstalls: number;
  versionDist: Array<{ version: string; count: number }>;
  topTools: Array<{ name: string; count: number }>;
  topSkills: Array<{ name: string; count: number }>;
  matterDist: Array<{ name: string; count: number }>;
  retention: { cohorts: Array<{ cohortWeek: string; size: number; weeks: Array<number | null> }> };
}

const QUICK_RANGES = [
  { key: '7', label: '近 7 天', days: 7 },
  { key: '30', label: '近 30 天', days: 30 },
  { key: '90', label: '近 90 天', days: 90 },
] as const;

function daysAgo(days: number): string {
  return new Date(Date.now() - (days - 1) * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/** 大数字紧凑显示：融资演示口径，万/亿分档。 */
function fmtCompact(v: number): string {
  if (v >= 1e8) return `${(v / 1e8).toFixed(v >= 1e9 ? 0 : 1)} 亿`;
  if (v >= 1e4) return `${(v / 1e4).toFixed(v >= 1e5 ? 0 : 1)} 万`;
  return v.toLocaleString('zh-CN');
}

export function TelemetryDashboard() {
  const { fetch, url, copy, site, needLogin } = useAdminSite();

  const [quick, setQuick] = useState<'7' | '30' | '90' | 'custom'>('90');
  const [from, setFrom] = useState(daysAgo(90));
  const [to, setTo] = useState(today());
  const [data, setData] = useState<Summary | null>(null);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (f: string, t: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/telemetry?from=${f}&to=${t}`);
      if (res.status === 401) {
        needLogin();
        return;
      }
      if (!res.ok) {
        setError(await loadFailure(res, copy));
        return;
      }
      setData(await res.json());
      setAuthed(true);
    } catch {
      setError('加载失败，请检查网络后重试');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(from, to);
    // 仅首次加载；后续区间变化由按钮显式触发
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyQuick = (key: '7' | '30' | '90') => {
    const range = QUICK_RANGES.find(r => r.key === key)!;
    const f = daysAgo(range.days);
    const t = today();
    setQuick(key);
    setFrom(f);
    setTo(t);
    load(f, t);
  };

  const applyCustom = () => {
    if (!from || !to || from > to) {
      setError('起止日期不合法');
      return;
    }
    setQuick('custom');
    load(from, to);
  };

  const csvUrl = useMemo(() => url(`/api/admin/telemetry?from=${from}&to=${to}&format=csv`), [from, to]);

  const hasData = !!data && data.dailyActive.length > 0;

  if (authed === null && error) return <Notice><p>{error}</p><Button onClick={() => load(from, to)} variant="outline" className="mt-3">{copy.retry}</Button></Notice>;

  if (authed === null) {
    return (
      <div className="flex flex-col gap-8">
        <Skeleton className="h-10 w-56" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[0, 1, 2, 3, 4].map(i => (
            <Skeleton key={i} className="h-28 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {site === 'intl' && <Notice>{T.stats.intlPaused}</Notice>}

      {/* 区间选择 + 导出 */}
      <div className="flex items-end justify-between flex-wrap gap-4 border-b border-neutral-gray-light/80 pb-4">
        <div className="flex items-end gap-5 flex-wrap">
          <div className="flex items-center gap-1">
            {QUICK_RANGES.map(r => (
              <button
                key={r.key}
                onClick={() => applyQuick(r.key)}
                className={
                  quick === r.key
                    ? 'px-3 py-1.5 text-sm font-medium text-king-forest border-b-2 border-king-forest'
                    : 'px-3 py-1.5 text-sm font-medium text-neutral-gray-medium border-b-2 border-transparent hover:text-king-forest transition-colors'
                }
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={from}
              onChange={e => setFrom(e.target.value)}
              className="h-9 rounded-lg border border-neutral-gray-light bg-white px-2.5 text-sm text-neutral-gray-dark font-mono"
            />
            <span className="text-neutral-gray-medium text-sm">至</span>
            <input
              type="date"
              value={to}
              onChange={e => setTo(e.target.value)}
              className="h-9 rounded-lg border border-neutral-gray-light bg-white px-2.5 text-sm text-neutral-gray-dark font-mono"
            />
            <Button variant="outline" size="sm" onClick={applyCustom} disabled={loading} className="border-neutral-gray-light text-neutral-gray-dark">
              应用
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => load(from, to)}
            disabled={loading}
            className="gap-1.5 border-neutral-gray-light bg-white/70 text-neutral-gray-dark"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            刷新
          </Button>
          {hasData && (
            <Button asChild size="sm" className="gap-1 font-bold">
              <a href={csvUrl} download>
                <Download className="w-3.5 h-3.5" />
                导出 CSV
              </a>
            </Button>
          )}
        </div>
      </div>

      {error && <Notice tone="danger">{error}</Notice>}

      {!data ? (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[0, 1, 2, 3, 4].map(i => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : !hasData ? (
        <Panel>
          <div className="py-16 text-center">
            <p className="text-xl font-bold text-neutral-dark-bg mb-2">{T.noData}</p>
            <p className="text-sm text-neutral-gray-medium">
              所选区间（{data.range.from} 至 {data.range.to}）内没有收到桌面端统计。
            </p>
          </div>
        </Panel>
      ) : (
        <>
          {/* KPI 大数字行 */}
          {/* 不展示「处理文档量」（editor.action）：现行桌面端不上报该事件，只会是假 0（2026-12-08 lead 决定） */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <MetricTile
              label="活跃安装"
              value={fmtCompact(data.totals.installs)}
              hint={`区间新增 ${data.totals.newInstalls}`}
            />
            <MetricTile
              label="近 30 天在用的电脑"
              value={fmtCompact(data.totals.mau)}
              hint={`近 7 天 ${fmtCompact(data.totals.wau)}`}
            />
            <MetricTile label="AI 对话总量" value={fmtCompact(data.totals.aiTurns)} hint="只含桌面端报上来的" />
            <MetricTile label="AI 处理的字量（Token）" value={data.totals.tokens === null ? T.noData : fmtCompact(data.totals.tokens)} hint={data.totals.tokens === null ? T.stats.neverReported : '区间内输入与输出合计'} />
          </div>

          {/* 日活趋势 */}
          <Panel title="日活趋势" description={`${data.range.from} 至 ${data.range.to}，每天有多少台电脑在用。${data.hiddenInstalls ? T.stats.hidden(data.hiddenInstalls) : ''}`}>
            <AreaChart data={data.dailyActive} />
          </Panel>

          {/* 事项类型 + 版本分布 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel title="事项类型分布" description="AI 识别的法律事项类别 Top 15">
              {data.matterDist.length > 0 ? (
                <HBarChart items={data.matterDist} />
              ) : (
                <EmptyBlock text="区间内暂无事项分类数据" />
              )}
            </Panel>
            <Panel title="版本采用分布" description="区间内每台安装取最新上报版本">
              {data.versionDist.length > 0 ? (
                <HBarChart
                  items={data.versionDist.map(v => ({ name: v.version, count: v.count }))}
                  barColor="var(--king-forest-darker)"
                />
              ) : (
                <EmptyBlock text="区间内暂无版本数据" />
              )}
            </Panel>
          </div>

          {/* 工具 / Skill Top 榜 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Panel title="工具使用 Top 15" description="AI 编排器工具调用次数">
              {data.topTools.length > 0 ? <HBarChart items={data.topTools} /> : <EmptyBlock text="区间内暂无工具调用数据" />}
            </Panel>
            <Panel title="Skill 使用 Top 15" description="Skill 触发次数">
              {data.topSkills.length > 0 ? <HBarChart items={data.topSkills} /> : <EmptyBlock text="区间内暂无 Skill 数据" />}
            </Panel>
          </div>

          {/* 留存 */}
          <Panel title="周留存" description="按首见周分组，第 N 周仍活跃的安装占比；未到期的周以 — 显示">
            {data.retention.cohorts.length > 0 ? (
              <RetentionTable cohorts={data.retention.cohorts} />
            ) : (
              <EmptyBlock text="区间内暂无新增安装，无法计算留存" />
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

function EmptyBlock({ text }: { text: string }) {
  return <p className="text-sm text-neutral-gray-medium text-center py-10">{text}</p>;
}
