// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest } from 'next/server';
import { getAiConfig,getExchangeRateInfo } from '@/lib/ai-config';
import { getSpendableBalance } from '@/lib/credits';
import { getTrialBalance } from '@/lib/trial';
import { getDb } from '@/lib/db';
import { siteConfig } from '@/lib/site-config';
import { authorize,failure,json,languageOf } from '@/lib/web-ai/http';
import { AGENT_LIMITS } from '@/web-workbench/src/agent-contract.js';
import { LIMITS,reserveUsd,WEB_MODEL,WebError } from '@/lib/web-ai/contract';
import { reservePrice } from '@/lib/web-ai/provider';
import { consentState } from '@/lib/web-ai/consent';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function GET(request:NextRequest) {
  const lang=languageOf(request), loginUrl=`/${lang}/account?next=${encodeURIComponent(`/web/?lang=${lang}`)}`;
  try {
    const config=getAiConfig(),enabled=process.env.WEB_AI_ENABLED==='1'&&!!config.apiKey;
    const rate=getExchangeRateInfo().rate,price=await reservePrice(rate);
    const quote=(margin:number)=>{
      const maxChargeCents=Math.ceil(reserveUsd('chat',price)*rate*margin*100);
      const agentMaxChargeCents=Math.ceil(reserveUsd('agent',price)*rate*margin*100);
      const agent={limits:AGENT_LIMITS,maxGenerations:AGENT_LIMITS.maxGenerations,maxChargeCents:agentMaxChargeCents,maxRunChargeCents:agentMaxChargeCents*AGENT_LIMITS.maxGenerations};
      return {maxChargeCents,agentMaxChargeCents,common:{agent,model:WEB_MODEL,limits:LIMITS,currency:siteConfig.currency,maxChargeCents,webTrialSupported:false,loginUrl}};
    };
    const {maxChargeCents,agentMaxChargeCents,common}=quote(config.marginMultiplier);
    let user;
    try {user=authorize(request);}catch(e){if(e instanceof WebError && e.code==='unauthorized')return json({...common,authenticated:false,aiEnabled:false,agentEnabled:false,reason:'unauthorized',agentReason:'unauthorized'});throw e;}
    const spendableCents=getSpendableBalance(user.id);
    const active=getDb().prepare("SELECT requestId,state FROM web_ai_request WHERE userId=? AND state IN ('reserved','submitted','usage_pending')").get(user.id);
    const consent=consentState(user.id),blocked=consent?.required===true;
    return json({...common,authenticated:true,consent,agentEnabled:enabled&&!blocked&&spendableCents>=agentMaxChargeCents&&!active,agentReason:!enabled?'ai_unavailable':blocked?'consent_required':active?'busy':spendableCents<agentMaxChargeCents?'no_credits':null,aiEnabled:enabled&&!blocked&&spendableCents>=maxChargeCents&&!active,reason:!enabled?'ai_unavailable':blocked?'consent_required':active?'busy':spendableCents<maxChargeCents?'no_credits':null,spendableCents,trial:getTrialBalance(user.id),activeRequest:active??null});
  }catch(e){return failure(e,lang);}
}
