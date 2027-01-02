import { PostpaidSection } from './PostpaidSection';
import { cloudState, cloudUsedBytes } from '@/lib/postpaid';
import { bqtScanEnabled } from '@/lib/bqt-auth';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { PencilLine, Plus } from 'lucide-react';
import { getDictionary } from '@/get-dictionary';
import { Locale, LOCALE_META, toBaseLocale } from '@/i18n-config';
import { emailIsAccount } from '@/lib/mail-policy';
import { getSessionUser, SESSION_COOKIE } from '@/lib/sessions';
import { listSkills } from '@/lib/skills-store';
import { toPublicUser, isDefaultDisplayName } from '@/lib/users';
import { getBalance } from '@/lib/wallet';
import { SkillCard } from '@/components/skills/SkillCard';
import { Button } from '@/components/ui/button';
import { AuthForms } from './AuthForms';
import { LegacyEmailForm } from './LegacyEmailForm';
import { mailEnabled } from '@/lib/mail-auth';
import { phoneIsAccount } from '@/lib/phone-policy';
import { maskPhoneForName } from '@/lib/users';
import { ProfileCard } from './ProfileCard';
import { WalletSection } from './WalletSection';
import { SubscriptionSection } from './SubscriptionSection';
import { earningsSummary, listEntitlements, listUserPurchases } from '@/lib/purchases';
import { getDb } from '@/lib/db';
import { getProIntroQuote } from '@/lib/pro-products';
import { isProPurchaseEnabled } from '@/lib/pro-purchase-flag';
import { siteConfig, siteConfigOf } from '@/lib/site-config';
import { MembershipSection } from './MembershipSection';
import { hasLevels } from '@/lib/membership';
import { servicePrices } from '@/lib/service-prices';
import { fillAmounts, shortAmount } from '@/lib/saas-pricing';
import { amountMinor, amountText } from '@/lib/top-up';
import { DesktopConnectSection } from './DesktopConnectSection';
import { TeamSection } from './TeamSection';
import { PurchasesSection } from './PurchasesSection';
import { SiteNotice } from './SiteNotice';
import { DangerZoneSection } from './DangerZoneSection';
import { RequestSection } from './RequestSection';
import { paymentClosedNote } from '@/components/pricing/PaymentClosedNote';
import { TermsConsentCard } from './TermsConsentCard';
import { CrossBorderConsent } from './CrossBorderConsent';
import { consentCard, crossBorderState, needsCrossBorderConsent, needsTermsConsent, termsCardHidden, TERMS_VERSION } from '@/lib/terms-consent';
import { PREVIOUS_COMPANY, previousVersionOf } from '@/lib/operator-change.generated';
import { previousTextsPath } from '@/content/legal/previous-link';
import { legalShownIn } from '@/content/legal/shown-language';
import { BindPhoneGate } from './BindPhoneGate';
import { hasEverSignedInToApp } from '@/lib/api-keys';
import { hasUsedWebAi } from '@/lib/web-ai/store';
import { gateForUser, bindingDeadlineLabel } from '@/lib/phone-policy';
import { codeChannelReady } from '@/lib/login-channel';
import { captchaClientConfig } from '@/lib/captcha';
import { NOINDEX } from '@/lib/page-metadata';
import { refreshBqtSnapshot } from '@/lib/bqt-account';
import { brand } from '@/lib/brand';
import { MEMBERSHIP_TIERS, SELLS_ITEMS, SELLS_PRO, SELLS_TOP_UP, SELLS_UNLOCKS } from '@/lib/features';
import { bqtProRightsUntil } from '@/lib/bqt-member';
import { accountRequestsEnabled } from '@/lib/account-request-policy';
import { listOwnRequests, openRequestNotice } from '@/lib/account-requests';
import { labelRequestNotice } from '@/lib/label-request';
import { routeParams } from '@/lib/route-locale';

export const dynamic = 'force-dynamic';

/**
 * 分区组标题。走 DESIGN.md 的眉标语言（细线 + 宽字距小字），不是又一级 h2——
 * 页面里已经有六个 h2 了，再加一层同等重量的标题只会更乱。
 */
function GroupHeading({ children }: { children: ReactNode }) {
    return (
        <div className="flex items-center gap-3 mt-14 mb-5">
            <span className="w-8 h-px bg-king-forest/40" />
            <span className="text-[11px] tracking-[0.22em] uppercase text-king-forest font-medium">
                {children}
            </span>
        </div>
    );
}

/** 服务端格式化：客户端组件里现算会让 SSR 与浏览器的 ICU/时区差异撞出 hydration 不一致。 */
function formatJoined(iso: string, lang: Locale): string {
    return new Date(iso).toLocaleDateString(LOCALE_META[lang].bcp47, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
    });
}

/** 个人账户页：不进索引。页面内容因人而异且需要登录，进索引没有意义。 */
export const metadata: Metadata = { robots: NOINDEX };

export default async function AccountPage({
    params,
    searchParams,
}: {
    params: Promise<{ lang: Locale }>;
    searchParams: Promise<{ next?: string; flow?: string; legacyEmail?: string; review?: string; agree?: string; back?: string; recharge?: string; amount?: string }>;
}) {
    const { lang } = await routeParams(params);
    const { next, flow, legacyEmail, review, agree, back, recharge, amount = '' } = await searchParams;
    // 从定价页点「充值」来的：登录后回到这里，由 WalletSection 打开充值窗口
    const topUp = recharge === '1' && SELLS_TOP_UP && /^[1-9]\d{0,3}(\.\d{1,2})?$/.test(amount) ? amountMinor(amount) : null;
    const migrateEmail = phoneIsAccount() && legacyEmail === '1';
    const dict = await getDictionary(lang);
    const t = dict.authPage;

    const user = await getSessionUser();

    if (migrateEmail && user?.phone && user.passwordHash) {
        return <div className="min-h-screen bg-neutral-gray-pale pt-32 pb-24"><div className="container mx-auto px-4 max-w-md">
            <SiteNotice lang={lang} dict={dict} />
            <LegacyEmailForm lang={lang} dict={dict} phoneLabel={maskPhoneForName(user.phone)} mailReady={mailEnabled()} captcha={captchaClientConfig()} />
        </div></div>;
    }

    // 已登录的人不需要注册表单（例如登录后带着 flow=register 回来）
    if (!user || migrateEmail || flow === 'reset') {
        return (
            <div className="min-h-screen bg-neutral-gray-pale pt-32 pb-24">
                <div className="gs-glass-stage container mx-auto px-4 max-w-md">
                    {/* 注册前就要知道自己在哪个站注册——注册完再发现走错门，账户已经建在别处了 */}
                    <SiteNotice lang={lang} dict={dict} />
                    {topUp && <p className="mb-4 text-center text-sm font-semibold text-king-forest">{fillAmounts(t.topUpNext, { amount: shortAmount(topUp) })}</p>}
                    <AuthForms bqtEnabled={bqtScanEnabled()} lang={lang} dict={dict} next={topUp ? `/${lang}/account?recharge=1&amount=${amountText(topUp)}` : next} legacyEmail={migrateEmail} codeChannelReady={codeChannelReady()} captcha={captchaClientConfig()} reviewEntry={review === '1'} />
                    {/* 直接落到这张登录卡的新用户，此前没有任何去处 */}
                    <p className="mt-6 text-center text-sm text-neutral-gray-medium">
                        {t.newHere}{' '}
                        <Link href={`/${lang}/start`} className="font-medium text-king-forest hover:underline">
                            {t.newHereLink}
                        </Link>
                    </p>
                    {accountRequestsEnabled() && emailIsAccount() && (
                        <p className="mt-3 text-center text-sm">
                            <Link href={`/${lang}/account/request`} className="font-medium text-king-forest hover:underline">
                                {dict.accountRequest.signedOutLink}
                            </Link>
                        </p>
                    )}
                </div>
            </div>
        );
    }

    // 绑定了包晴天的律师：先刷新权益快照（积分卡与 Pro 读快照）。Pro 正由包晴天会员提供时，续费指向包晴天；会员失效后照常可在本站买 Pro。
    await refreshBqtSnapshot(user.id);
    const bqtMember = !!bqtProRightsUntil(user.id);
    const mySkills = listSkills({ authorId: user.id, sort: 'newest' });
    const ta = dict.accountPage;

    // 大陆站存量账号还没绑手机号：挂强制补绑闸。
    // 期限后 `blocked` 的账号根本登不进来（login 路由拦在建会话之前），所以这里
    // 只会遇到 must_bind——但仍按 gate 判而不是判 `!user.phone`，免得两处口径漂。
    const mustBindPhone = gateForUser(user) === 'must_bind';
    const postpaid = cloudState(user.id);
    const usedBytes = cloudUsedBytes(user.id);
    // 云端这张卡给用着云空间或欠着费的账户看；后付费一开放（AWD_POSTPAID_ENABLED）人人都看得到；欠费和已冻结的有清理期限，排在最前
    const cloudUrgent = postpaid.cloudAccess.frozen || postpaid.billing.debtCents > 0;
    // Another brand shows the terms for paid cloud space only when its server sells it (AWD_POSTPAID_ENABLED).
    const offersPostpaid = brand.isDefault || (SELLS_TOP_UP && postpaid.billing.acceptEnabled);
    const cloudInUse = offersPostpaid && !cloudUrgent && (postpaid.billing.accepted || postpaid.billing.acceptEnabled || !!usedBytes);
    const showLevels = MEMBERSHIP_TIERS && hasLevels(user.createdAt);
    const showPurchases = (SELLS_ITEMS || SELLS_UNLOCKS) && (listUserPurchases(user.id).length > 0 || earningsSummary(user.id).totalCents > 0);
    const introOffer = getProIntroQuote(getDb(), user.id);

    const transfer = crossBorderState(user.id);
    // 从没点过「同意」的老账户：原来签约方的条款一直可以从这里打开，收起卡片也在
    const previous = needsTermsConsent(user) && !user.termsVersion ? previousVersionOf(user.createdAt) : null;
    const ownTerms = previous && { href: `${previousTextsPath(lang)}/${previous}/terms`, company: PREVIOUS_COMPANY[previous][toBaseLocale(lang)] };

    const card = consentCard(user);

    const paymentClosed = paymentClosedNote(user, lang, ta.paymentClosed);

    return (
        <div className="min-h-screen bg-neutral-gray-pale pt-28 pb-24">
            <div className="container mx-auto px-4 md:px-8 max-w-6xl">
                {mustBindPhone && (
                    <BindPhoneGate lang={lang} dict={dict} deadline={bindingDeadlineLabel()} captcha={captchaClientConfig()} />
                )}

                {ownTerms && (
                    <p className="mb-4 text-sm text-neutral-gray-medium">
                        <Link href={ownTerms.href} className="text-king-forest underline underline-offset-4">{ta.termsConsent.ownTerms}</Link>{' · '}{ownTerms.company}
                    </p>
                )}

                {transfer && <CrossBorderConsent lang={lang} copy={ta.termsConsent} withdrawnOn={transfer.action === 'withdrawn' ? formatJoined(transfer.at, lang) : undefined} />}

                {/* 境内公司的老账户暂不开放换约时，代替同意卡片的一句 */}
                {!card && needsCrossBorderConsent(user) && (
                    <p lang={legalShownIn(lang) ? 'en' : undefined} dir={legalShownIn(lang) ? 'ltr' : undefined} className="mb-6 max-w-3xl rounded-xl border border-king-forest/25 bg-white p-5 text-sm leading-relaxed text-neutral-gray-dark">{ta.termsConsent.staysPut}</p>
                )}

                {TERMS_VERSION && card && (agree === '1' || !termsCardHidden((await cookies()).get(SESSION_COOKIE)?.value)) && (
                    <TermsConsentCard
                        lang={lang}
                        copy={ta.termsConsent}
                        update={card.update && ta.termsUpdate}
                        version={TERMS_VERSION}
                        required={agree === '1'}
                        back={back}
                        original={ownTerms?.company ?? siteConfig.legalEntity.nameEn}
                        crossBorder={card.crossBorder}
                    />
                )}

                {/* 还没在任何应用里登录过、也没用过网页版的 AI：先给下一步，资料与订阅排在后面 */}
                {!hasEverSignedInToApp(user.id) && !hasUsedWebAi(user.id) && (
                    <div className="mb-6 flex flex-col gap-4 rounded-xl border border-king-forest/40 bg-white p-6 sm:flex-row sm:items-center sm:justify-between md:p-8">
                        <div>
                            <h2 className="text-xl font-semibold text-neutral-dark-bg">{dict.accountReady.downloadOther}</h2>
                            <p className="mt-1 text-sm text-neutral-gray-dark">{dict.accountReady.downloadingNext}</p>
                        </div>
                        <Link href={`/${lang}/account/ready`} className="shrink-0"><Button size="lg" className="w-full font-bold">{ta.groupStart}</Button></Link>
                    </div>
                )}

                <ProfileCard
                    lang={lang}
                    dict={dict}
                    user={{ ...toPublicUser(user), email: user.email }}
                    joined={formatJoined(user.createdAt, lang)}
                    nameIsDefault={isDefaultDisplayName(user)}
                    stats={{
                        // 两个都是同步的本地读（SQLite / JSON），服务端直出，页面上没有加载态
                        balanceCents: getBalance(user.id),
                        skillCount: mySkills.length,
                        downloads: mySkills.reduce((sum, s) => sum + s.downloads, 0),
                    }}
                />

                {cloudUrgent && <PostpaidSection lang={lang} dict={dict} initial={postpaid} usedBytes={usedBytes} />}

                {/* 先是余额与充值，再是 Pro，然后才是设备和团队 */}
                <div id="wallet" className={`scroll-mt-28 ${cloudUrgent ? 'mt-8' : ''}`}>
                    <WalletSection lang={lang} dict={dict} prices={servicePrices(dict.pricingPage, lang)} paymentClosed={paymentClosed} />
                </div>

                {(SELLS_PRO || bqtMember) && <SubscriptionSection
                    lang={lang}
                    dict={dict}
                    entitlement={listEntitlements(user.id).find(e => e.feature === 'pro') ?? null}
                    paymentChannel={siteConfig.paymentChannel}
                    purchaseEnabled={isProPurchaseEnabled()}
                    bqtMember={bqtMember}
                    introOffer={introOffer}
                    paymentClosed={paymentClosed}
                />}

                {/* 桌面连接（AWD Key） */}
                <GroupHeading>{ta.groupStart}</GroupHeading>
                <DesktopConnectSection lang={lang} dict={dict} />

                {/* 我的团队：创建/加入、成员与律所、使用看板（dev-board#496） */}
                <GroupHeading>{ta.groupTeam}</GroupHeading>
                <div id="team" className="scroll-mt-28">
                    <TeamSection
                        lang={lang}
                        dict={dict}
                        hasIdentity={emailIsAccount() ? !!user.email : !!user.phone}
                    />
                </div>

                {/* 多数账户这里什么也没有，连组标题一起不出 */}
                {(showLevels || showPurchases || cloudInUse) && <GroupHeading>{ta.groupAssets}</GroupHeading>}
                {showLevels && <MembershipSection lang={lang} dict={dict} />}
                {showPurchases && <PurchasesSection lang={lang} dict={dict} />}
                {cloudInUse && <PostpaidSection lang={lang} dict={dict} initial={postpaid} usedBytes={usedBytes} />}

                <GroupHeading>{ta.groupCreate}</GroupHeading>
                <div className="mb-6 rounded-xl border border-neutral-gray-light bg-white p-5">
                    <h2 className="text-xl font-semibold text-neutral-dark-bg">{ta.developerCenterTitle}</h2>
                    {SELLS_ITEMS ? <p className="my-3 text-sm text-neutral-gray-medium">{ta.developerCenterDesc}</p> : <div className="my-3" />}
                    <Link href={`/${lang}/plugins/developer`}><Button variant="accent" size="sm">{ta.developerCenterCta}</Button></Link>
                </div>
                <div id="creations" className="scroll-mt-28">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                        <h2 className="text-xl font-semibold text-neutral-dark-bg">{t.mySkills}</h2>
                        <Link href={`/${lang}/skills/submit`}>
                            <Button variant="accent" size="sm" className="font-bold gap-1">
                                <Plus className="w-4 h-4" />
                                {t.submitNew}
                            </Button>
                        </Link>
                    </div>
                    {mySkills.length === 0 ? (
                        <p className="text-neutral-gray-medium py-12 text-center">
                            {dict.skillsPage.noSkillsYet}
                        </p>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            {mySkills.map(skill => (
                                <div key={skill.id} className="relative group/wrap">
                                    <SkillCard
                                        lang={lang}
                                        dict={dict}
                                        skill={skill}
                                        author={toPublicUser(user)}
                                    />
                                    <Link
                                        href={`/${lang}/skills/submit?edit=${skill.id}`}
                                        className="absolute top-4 right-4 p-2 rounded-lg bg-white border border-neutral-gray-light text-neutral-gray-medium opacity-0 group-hover/wrap:opacity-100 hover:text-king-forest hover:border-king-forest transition-all"
                                        title={dict.skillsPage.edit}
                                    >
                                        <PencilLine className="w-4 h-4" />
                                    </Link>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* 注销账户：不可逆，按惯例压在最底部 */}
                <GroupHeading>{ta.groupSecurity}</GroupHeading>
                {accountRequestsEnabled() && <RequestSection lang={lang} dict={dict} requests={listOwnRequests(user)} />}
                <div id="delete-account" className="scroll-mt-28">
                    <DangerZoneSection lang={lang} dict={dict} openRequest={openRequestNotice(user, ta)} labelRequest={labelRequestNotice(ta)} />
                </div>
            </div>
        </div>
    );
}
