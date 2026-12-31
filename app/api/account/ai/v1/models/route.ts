// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { resolveRuntimeUser } from '@/lib/platform-ai/auth';
import { resolveKeyUser } from '@/lib/account-auth';
import { platformModels, intlDefaultModel, intlMainModel, domesticDefaultModel } from '@/lib/platform-ai/catalog';
import { platformProvider, bailianConfig, deepseekConfig, BAILIAN_MODEL_NOTES, BAILIAN_HELPER_MODELS, bailianMainlandModels } from '@/lib/platform-ai/config';
import { bqtLinkedLawyer } from '@/lib/bqt-member';
import { AiGatewayError, gatewayError } from '@/lib/platform-ai/proxy';
import { canCircleUserCallOverseasModel, getUserMarginMultiplier } from '@/lib/circle-firms';
import { modelAllowed } from '@/lib/platform-ai/ai-region';
import { requestRegion } from '@/lib/platform-ai/person-region';
import { safetyRetentionOnly, withStandardPrices, zeroRetentionFilter } from '@/lib/platform-ai/zero-retention';
export const dynamic='force-dynamic';
export async function GET(request:Request) {
  try {
    const user=resolveRuntimeUser(request)||resolveKeyUser(request);
    if(!user)throw new AiGatewayError('unauthorized',401);
    // 全部模型照常；绑定了包晴天的律师默认落在 DeepSeek（这类用量优先扣包晴天积分）。
    const bqt=!!bqtLinkedLawyer(user.id);
    // intl: closed-weight families only where the region rule allows them (item 302); cn unchanged
    const region=platformProvider()==='bailian'?null:requestRegion(request);
    // intl: and only models with a zero-retention provider, as in the Skill menu; the others can only fail
    const kept=region?await zeroRetentionFilter():()=>true,safety=region?await safetyRetentionOnly():()=>false;
    const all=await platformModels(fetch,true),helper=(m:{id:string})=>!region&&BAILIAN_HELPER_MODELS.some(id=>id===m.id);
    const models=all.filter(m=>!helper(m)&&(!region||modelAllowed(m.id,region)&&kept(m.id)));
    if(!models.length)throw new Error('catalog_unavailable');
    // intl (non-包晴天) uses the same default as /ai-key: DeepSeek V4 Pro, else the previous fallback
    const preferred=bqt?deepseekConfig().defaultModel:bailianConfig().defaultModel;
    const defaultModel=platformProvider()==='bailian'?domesticDefaultModel(models,preferred):!bqt?intlDefaultModel(models)
      :models.find(m=>m.id===preferred&&m.supportsTools)?.id??models.find(m=>m.supportsTools)?.id;
    // Never the default itself: this address can be the app server's, not the person's. A client uses it only after its own region check.
    const mainModel=region&&!bqt&&canCircleUserCallOverseasModel(user.id)?intlMainModel(models):undefined;
    return Response.json({defaultModel,...(mainModel?{mainModel}:{}),provider:platformProvider(),currency:platformProvider()==='bailian'?'CNY':'USD',marginMultiplier:getUserMarginMultiplier(user.id),
      models:region?(await withStandardPrices(models)).map(m=>safety(m.id)?{...m,note:'safety_retention'}:m):models.map(m=>BAILIAN_MODEL_NOTES[m.id]?{...m,note:BAILIAN_MODEL_NOTES[m.id]}:m),...(region?{aiRegion:region}:{helperModels:all.filter(helper),mainlandModels:[...bailianMainlandModels()]})},{headers:{'Cache-Control':'no-store'}});
  }catch(e){return gatewayError(e,request);}
}
