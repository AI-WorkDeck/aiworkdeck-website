'use client';

import { useEffect, useState } from 'react';
import { Locale, LOCALE_META, toBaseLocale } from '@/i18n-config';

interface MembershipTier {
    key: string;
    level: number;
    nameZh: string;
    nameEn: string;
    threshold: number;
    bonusPermille: number;
}

interface MembershipData {
    growthPoints: number;
    tier: { key: string; level: number; nameZh: string; nameEn: string; bonusPermille: number };
    nextTier: (MembershipTier & { remainingPoints: number }) | null;
    tiers: MembershipTier[];
}

function tierName(t: { nameZh: string; nameEn: string }, lang: Locale): string {
    return toBaseLocale(lang) === 'zh' ? t.nameZh : t.nameEn;
}

/** 你的当前等级；取不到就不渲染，不打扰。 */
export function MembershipYourStatus({ lang, dict }: { lang: Locale; dict: any }) {
    const t = dict.membership;
    const [data, setData] = useState<MembershipData | null>(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await fetch('/api/account/membership');
                if (!res.ok) return; // 其余失败静默
                const json = await res.json();
                if (!cancelled) setData(json);
            } catch {
                // 静默跳过：网络失败不打扰这个公开页
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    if (!data) return null;

    const currentThreshold = data.tiers.find(tr => tr.key === data.tier.key)?.threshold ?? 0;
    const progress = data.nextTier
        ? Math.min(
              100,
              Math.max(
                  0,
                  ((data.growthPoints - currentThreshold) /
                      (data.nextTier.threshold - currentThreshold)) *
                      100
              )
          )
        : 100;

    return (
        <div className="mb-10 rounded-xl border border-king-forest/25 bg-king-forest/5 p-6">
            <p className="text-[11px] tracking-[0.22em] uppercase text-king-forest font-medium mb-3">
                {t.yourStatusTitle}
            </p>
            <div className="flex flex-col md:flex-row md:items-center gap-6">
                <div>
                    <p className="text-xs text-neutral-gray-medium mb-1">{t.yourStatusLevel}</p>
                    <span className="inline-block rounded-lg border border-king-forest/25 bg-white px-3 py-1 text-lg font-bold text-king-forest">
                        {tierName(data.tier, lang)}
                    </span>
                </div>
                <div>
                    <p className="text-xs text-neutral-gray-medium mb-1">{t.yourStatusGrowth}</p>
                    <p className="text-2xl font-bold text-king-forest">
                        {data.growthPoints.toLocaleString(LOCALE_META[lang].bcp47)}
                    </p>
                </div>
                <div className="flex-1 min-w-[180px]">
                    <div className="h-2 rounded-full bg-neutral-gray-light overflow-hidden">
                        <div
                            className="h-full rounded-full bg-king-forest transition-[width]"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                    <p className="mt-2 text-xs text-neutral-gray-medium">
                        {data.nextTier
                            ? t.yourStatusNext
                                  .replace('{name}', tierName(data.nextTier, lang))
                                  .replace(
                                      '{points}',
                                      data.nextTier.remainingPoints.toLocaleString(
                                          LOCALE_META[lang].bcp47
                                      )
                                  )
                            : t.yourStatusMax}
                    </p>
                </div>
            </div>
        </div>
    );
}
