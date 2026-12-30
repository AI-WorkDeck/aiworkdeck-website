import { NextResponse, type NextRequest } from 'next/server';
import { listPlugins, compareSemver, getPluginDisplay, getPluginMinHostVersion } from '@/lib/plugins-store';
import { authorHandle, findUserById } from '@/lib/users';
import { siteConfig } from '@/lib/site-config';
import { HIDDEN_FROM_STORE, OFFICIAL_AUTHOR_ID, OFFICIAL_AUTHOR_NAME } from '@/lib/store-plugins';
import { brand } from '@/lib/brand';
import { PLUGIN_CONTENT_ZH } from '@/lib/plugin-en';
import { resolveKeyUser } from '@/lib/account-auth';
import { isPrivatePlugin, mayAccessPlugin } from '@/lib/private-plugins';

export const dynamic = 'force-dynamic';

/**
 * 公开插件注册表 —— 桌面端 PluginMarketService 消费的契约接口。
 * 契约见桌面端仓库 docs/PLUGIN_DISTRIBUTION.md §6，字段勿随意改名/删除。
 *
 * 只暴露 approved 状态；pending / rejected / revoked 一律不出现在这里。
 */
export async function GET(request: NextRequest) {
  // ?lang=zh-hant serves Traditional (Taiwan) name/description in place; every entry also carries i18n['zh-hant']
  // so a client that fetches once (the desktop backend) can pick per UI language (POLISH X47). Additive only.
  // ?lang=en serves English in place when the plugin has it; such entries also carry i18n.en (W40).
  const lang = request.nextUrl?.searchParams.get('lang')?.toLowerCase();
  const hant = lang === 'zh-hant';
  const approved = listPlugins({ status: 'approved' });
  // Private plugins (dev-board #1934) only for the allowlisted account whose key the desktop sent.
  const keyUser = resolveKeyUser(request);

  // 同一 id 只暴露最高版本
  const latest = new Map<string, (typeof approved)[number]>();
  for (const p of approved) {
    if (HIDDEN_FROM_STORE.has(p.id)) continue; // developer samples (hello-plugin) are not listed, as in the web store
    if (!mayAccessPlugin(p.id, keyUser)) continue;
    const cur = latest.get(p.id);
    if (!cur || compareSemver(p.version, cur.version) > 0) latest.set(p.id, p);
  }

  const entries = [...latest.values()].map((p) => {
    const author = findUserById(p.authorId);
    // Own plugins of a brand carry its name, also those published before; the default brand's stay as they were stored.
    const stored = !brand.isDefault && p.authorId === OFFICIAL_AUTHOR_ID ? OFFICIAL_AUTHOR_NAME : p.author;
    const zhHant = getPluginDisplay(p, 'zh-hant');
    const enDisplay = getPluginDisplay(p, 'en');
    const en = /[\u4e00-\u9fff]/.test(enDisplay.name + enDisplay.description) ? undefined : enDisplay;
    const entry = {
      id: p.id,
      ...(hant ? zhHant : lang === 'en' && en ? en : getPluginDisplay(p)),
      icon: p.icon,
      version: p.version,
      author: author ? authorHandle(author) : stored,
      authorDisplayName: author?.displayName || stored,
      permissions: p.permissions,
      tools: p.tools,
      size: p.size,
      downloads: p.downloads,
      publishedAt: p.publishedAt,
      homepage: p.homepage || `${siteConfig.origin}/${siteConfig.defaultLocale}/plugins/${p.id}`,
      // PR-W3 只增不改：付费元数据，旧桌面端忽略未知字段
      priceCents: p.priceCents ?? 0,
      pricingModel: p.pricingModel ?? 'once',
      // i18n.zh (canonical Simplified) lets a Chinese desktop UI on intl, where the base follows English, show Chinese.
      i18n: { zh: getPluginDisplay(p, 'zh'), 'zh-hant': zhHant, ...(en ? { en } : {}) },
    };
    // W39, additive: the app version this entry's version needs; omitted when the manifest has none.
    const minHostVersion = getPluginMinHostVersion(p);
    return {
      ...entry,
      ...(minHostVersion ? { minHostVersion } : {}),
      ...(PLUGIN_CONTENT_ZH.has(p.id) ? { contentLanguage: 'zh' as const } : {}),
      ...(isPrivatePlugin(p.id) ? { visibility: 'private' as const } : {}),
    };
  });

  // The answer depends on the caller's key: never let a shared cache serve it to someone else.
  return NextResponse.json(entries, { headers: { 'Cache-Control': 'private, no-store', Vary: 'Authorization' } });
}
