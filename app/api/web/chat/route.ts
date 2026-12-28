// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { NextRequest } from 'next/server';
import { getAiConfig, getExchangeRateInfo } from '@/lib/ai-config';
import { validateInput, WEB_MAIN_MODEL, WebError } from '@/lib/web-ai/contract';
import { authorize, failure, languageOf, readBody } from '@/lib/web-ai/http';
import { reserveRequest } from '@/lib/web-ai/store';
import { AGENT_LIMITS } from '@/web-workbench/src/agent-contract.js';
import { responseStream } from '@/lib/web-ai/service';
import { reservePrice, webModelFor } from '@/lib/web-ai/provider';
import { aiRegion, modelAllowed } from '@/lib/platform-ai/ai-region';
import { requireConsent } from '@/lib/web-ai/consent';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export async function POST(request:NextRequest) {
  let lang=languageOf(request);
  try {
    const user=authorize(request,true);
    requireConsent(user.id);
    const input=validateInput(await readBody(request, AGENT_LIMITS.bodyBytes));lang=input.language;
    const config=getAiConfig();
    if(process.env.WEB_AI_ENABLED!=='1'||!config.apiKey)throw new WebError('ai_unavailable',503);
    const rate=getExchangeRateInfo().rate,margin=config.marginMultiplier,model=await webModelFor(request.headers,user.id);
    reserveRequest(user.id,input,rate,margin,undefined,await reservePrice(rate,fetch,model),model);
    return new Response(responseStream(user.id,input,config.apiKey,()=>modelAllowed(WEB_MAIN_MODEL,aiRegion(request.headers))),{headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store, no-transform','X-Accel-Buffering':'no','Vary':'Cookie'}});
  }catch(e){return failure(e,lang);}
}
