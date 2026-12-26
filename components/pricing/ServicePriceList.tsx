import type { ServicePrices } from '@/lib/service-prices';

/** 按用量计费的每一项多少钱，价格来自价目表。定价页、常见问题和充值窗口用同一份。 */
export function ServicePriceList({ prices, compact = false }: { prices: ServicePrices; compact?: boolean }) {
    return (
        <div>
            {!compact && <h2 className="text-base font-semibold text-neutral-dark-bg">{prices.title}</h2>}
            <dl className={`${compact ? '' : 'mt-3 '}divide-y divide-neutral-gray-light border-y border-neutral-gray-light text-sm`}>
                {prices.rows.map(r => (
                    <div key={r.label} className="flex items-baseline justify-between gap-4 py-2">
                        <dt className="text-neutral-gray-dark">{r.label}</dt>
                        <dd className="whitespace-nowrap font-medium tabular-nums text-neutral-dark-bg">{r.price}</dd>
                    </div>
                ))}
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-neutral-gray-medium">{prices.note}</p>
        </div>
    );
}
