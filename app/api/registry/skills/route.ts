import { NextResponse, type NextRequest } from 'next/server';
import { toZhHant } from '@/lib/zh-hant';
import { listSkills } from '@/lib/skills-store';
import { skillAuthor } from '@/lib/skill-author';
import { authorHandle } from '@/lib/users';
import { skillEnCopy, curatorEnName } from '@/lib/skill-en';
import { siteConfig } from '@/lib/site-config';

export const dynamic = 'force-dynamic';

/**
 * 公开 Skill 注册表 —— 桌面端在线广场（SkillMarketService）消费的契约接口。
 * 返回字段勿随意改名/删除，桌面端按此结构解析。
 */
export async function GET(request: NextRequest) {
  // ?lang=zh-hant serves Traditional (Taiwan) name/description in place; every entry also carries i18n['zh-hant']
  // so a client that fetches once (the desktop backend) can pick per UI language (POLISH X47). Additive only.
  // ?lang=en does the same with the curated English copy, and every curated entry carries i18n.en (W40).
  const lang = request.nextUrl?.searchParams.get('lang')?.toLowerCase();
  const hant = lang === 'zh-hant';
  const skills = listSkills({ sort: 'newest' });
  const entries = skills.map(skill => {
    const author = skillAuthor(skill); // W41: official skills show their publisher account
    const en = skillEnCopy(skill.id);
    const authorDisplayNameEn = curatorEnName(author?.username);
    const i18nEn = en && {
      name: en.name,
      description: en.description,
      triggers: en.triggers ?? skill.triggers,
      ...(authorDisplayNameEn ? { authorDisplayName: authorDisplayNameEn } : {}),
    };
    const inPlaceEn = lang === 'en' && i18nEn;
    return {
      id: skill.id,
      name: hant ? toZhHant(skill.name) : inPlaceEn ? inPlaceEn.name : skill.name,
      description: hant ? toZhHant(skill.description) : inPlaceEn ? inPlaceEn.description : skill.description,
      icon: skill.icon,
      version: skill.version,
      author: author ? authorHandle(author) : 'unknown',
      authorDisplayName: (lang === 'en' && authorDisplayNameEn) || author?.displayName || 'Unknown',
      triggers: inPlaceEn ? inPlaceEn.triggers : skill.triggers,
      allowedTools: skill.allowedTools,
      category: skill.category ?? 'other',
      downloads: skill.downloads,
      updatedAt: skill.updatedAt,
      homepage: `${siteConfig.origin}/${siteConfig.defaultLocale}/skills/${skill.id}`,
      // PR-W3 只增不改：付费元数据，旧桌面端忽略未知字段
      priceCents: skill.priceCents ?? 0,
      pricingModel: skill.pricingModel ?? 'once',
      // Additive (W40): language the skill prompts and answers in, so an English UI can keep an "In Chinese"
      // tag even when i18n.en translates the name. Omitted when the prompt has no Chinese.
      ...(/[\u4e00-\u9fff]/.test(skill.prompt) ? { contentLanguage: 'zh' } : {}),
      i18n: {
        'zh-hant': { name: toZhHant(skill.name), description: toZhHant(skill.description), triggers: skill.triggers.map(toZhHant) },
        ...(i18nEn ? { en: i18nEn } : {}),
      },
    };
  });
  return NextResponse.json(entries);
}
