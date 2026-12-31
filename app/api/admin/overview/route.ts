import fs from 'fs';
import path from 'path';
import { NextRequest, NextResponse } from 'next/server';
import { adminDenied, forAdmin, isAdminRequest } from '@/lib/admin';
import { listSkills } from '@/lib/skills-store';
import { findUserById } from '@/lib/users';
import { getAiConfig, getExchangeRateAdminView, maskKey } from '@/lib/ai-config';
import { platformProvider } from '@/lib/platform-ai/config';
import { listDevelopers } from '@/lib/developers';
import { listPlugins } from '@/lib/plugins-store';
import { listPacks } from '@/lib/packs-store';

export const dynamic = 'force-dynamic';

/** 技能、投稿与 AI 配置。用户列表在 /api/admin/users，首屏数字在 /api/admin/summary。 */
export async function GET(request: NextRequest) {
  if (!isAdminRequest(request)) {
    return adminDenied(request, NextResponse.json({ error: 'unauthorized' }, { status: 401 }));
  }

  const skills = listSkills({ sort: 'newest' }).map(s => ({
    id: s.id,
    name: s.name,
    icon: s.icon,
    category: s.category,
    featured: !!s.featured,
    origin: s.origin,
    downloads: s.downloads,
    version: s.version,
    updatedAt: s.updatedAt,
    author: (() => {
      const u = findUserById(s.authorId);
      return u ? { username: u.username, displayName: u.displayName } : undefined;
    })(),
  }));

  // 校验失败留底（最近 50 条，倒序）
  let failedSubmissions: any[] = [];
  try {
    const lines = fs
      .readFileSync(path.join(process.cwd(), 'data', 'failed-submissions.jsonl'), 'utf-8')
      .split('\n')
      .filter(Boolean);
    failedSubmissions = lines
      .slice(-50)
      .reverse()
      .map(l => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
  } catch {
    // 文件不存在即空
  }

  const ai = getAiConfig();
  const fx = getExchangeRateAdminView();
  return NextResponse.json(forAdmin(request, {
    stats: {
      skills: skills.length,
      downloads: skills.reduce((sum, s) => sum + s.downloads, 0),
      failedSubmissions: failedSubmissions.length,
      pendingDevelopers: listDevelopers().filter(p => p.status === 'pending').length,
      pendingPlugins: listPlugins({ status: 'pending' }).length,
      pendingPacks: listPacks({ status: 'pending' }).length,
    },
    skills,
    failedSubmissions,
    ai: {
      provider: platformProvider(),
      configured: !!ai.apiKey,
      keyMasked: maskKey(ai.apiKey),
      model: ai.model,
      keySource: (platformProvider() === 'bailian' ? process.env.DASHSCOPE_API_KEY : process.env.OPENROUTER_API_KEY) ? 'env' : ai.apiKey ? 'file' : 'none',
      exchangeRate: fx.rate,
      marginMultiplier: ai.marginMultiplier,
      fx,
    },
  }));
}
