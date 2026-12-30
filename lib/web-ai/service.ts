import { platformProvider } from '../platform-ai/config';
import { retireOpenRouter } from '../platform-ai/billing';
// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { getDb } from '@/lib/db';
import { syncAiQuota, usdFromCents } from '@/lib/ai-quota';
import { getAiConfig } from '@/lib/ai-config';
import { getUserMarginMultiplier } from '@/lib/circle-firms';
import { getSpendableBalance } from '@/lib/credits';
import { errorBody, parseProposal, WebError, type WebInput } from './contract';
import { getRequest, markSubmitted, rememberGeneration, markPending, releaseRequest, settleRequest, receipt, refundUnverified, RECONCILIATION_DEADLINE_MS, type WebRequestRow } from './store';
import { requireConsent } from './consent';
import { generationCost, ProviderRejected, streamCompletion } from './provider';
import { siteConfig } from '@/lib/site-config';
/** Don't provision a new desktop key just for web. Existing desktop limits must shrink before spending. */
export async function syncExistingQuota(userId:string, strict=false) {
  if(platformProvider()==='bailian'){await retireOpenRouter(userId);return;}
  if(!getDb().prepare('SELECT 1 FROM openrouter_keys WHERE userId=? AND disabledAt IS NULL').get(userId))return;
  const q=await syncAiQuota(userId);
  const {getExchangeRateInfo}=await import('@/lib/ai-config');
  const target=usdFromCents(getSpendableBalance(userId),getExchangeRateInfo().rate,getUserMarginMultiplier(userId));
  if(strict && (!q.configured || !q.hasKey || q.remainingUsd>target+0.005))throw new WebError('quota_sync_failed',503);
}
export async function reconcile(userId:string,requestId:string):Promise<WebRequestRow|undefined> {
  let row=getRequest(userId,requestId); if(!row)return;
  const age=Date.now()-Date.parse(row.updatedAt);
  if(row.state==='reserved' && age>ABANDONED_MS) {releaseRequest(userId,requestId,'quota_sync_failed');return getRequest(userId,requestId);}
  if(row.state==='submitted' && age>ABANDONED_MS) {markPending(userId,requestId);row=getRequest(userId,requestId)!;}
  const overdue=Date.now()-Date.parse(row.createdAt)>=RECONCILIATION_DEADLINE_MS;
  if(row.state!=='usage_pending')return row;
  if(!row.generationId || age<30_000)return overdue?refundUnverified(userId,requestId):row;
  const apiKey=getAiConfig().apiKey; if(!apiKey)return overdue?refundUnverified(userId,requestId):row;
  // Compare-and-set also rate limits concurrent status polling across processes.
  if(!getDb().prepare("UPDATE web_ai_request SET updatedAt=? WHERE userId=? AND requestId=? AND updatedAt=? AND state='usage_pending'").run(new Date().toISOString(),userId,requestId,row.updatedAt).changes)return row;
  try {const cost=await generationCost(apiKey,row.generationId);if(cost!==null){settleRequest(userId,requestId,cost);await syncExistingQuota(userId).catch(()=>undefined);}}catch{/* Unknown usage remains reserved. */}
  return overdue?refundUnverified(userId,requestId):getRequest(userId,requestId);
}
/** Longer than any running request (LIMITS.timeoutMs): the process that ran it is gone. */
const ABANDONED_MS=180_000;
let sweeping=false;
/**
 * Runs every minute in the server (instrumentation.ts), so nobody has to come back to the page: requests cut off by a restart
 * stop counting as running, open costs are asked for again, and overdue ones are refunded. Same steps and guards as a status query.
 */
export async function reconcileStale() {
  if(sweeping)return; sweeping=true;
  try {
    const before=(ms:number)=>new Date(Date.now()-ms).toISOString();
    const rows=getDb().prepare(`SELECT userId,requestId FROM web_ai_request WHERE (state IN ('reserved','submitted') AND updatedAt<?)
      OR (state='usage_pending' AND (createdAt<=? OR (generationId IS NOT NULL AND updatedAt<=?))) ORDER BY createdAt LIMIT 100`)
      .all(before(ABANDONED_MS),before(RECONCILIATION_DEADLINE_MS),before(30_000)) as {userId:string;requestId:string}[];
    for(const row of rows)try{await reconcile(row.userId,row.requestId);}catch{console.warn('[web-ai] reconcile failed',{requestId:row.requestId});}
  } finally {sweeping=false;}
}
export function responseStream(userId:string,input:WebInput,apiKey:string) {
  const encoder=new TextEncoder(); let detached=false;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const send=(event:string,value:unknown)=>{if(!detached){try{controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(value)}\n\n`));}catch{detached=true;}}};
      const heartbeat=setInterval(()=>{if(!detached){try{controller.enqueue(encoder.encode(': heartbeat\n\n'));}catch{detached=true;}}},10_000);
      void (async()=>{
        try {
          send('start',{requestId:input.requestId});
          try {await syncExistingQuota(userId,true);}catch{releaseRequest(userId,input.requestId,'quota_sync_failed');throw new WebError('quota_sync_failed',503);}
          let generationId:string|undefined;
          const result=await streamCompletion(apiKey,input,{onSubmit:()=>{
            // Quota sync and price lookup can wait on the network; the consent may have been withdrawn meanwhile.
            try {requireConsent(userId);}catch(e){releaseRequest(userId,input.requestId,'consent_required');throw e;}
            markSubmitted(userId,input.requestId);
          },onId:id=>{if(!generationId){generationId=id;rememberGeneration(userId,input.requestId,id);}else if(id!==generationId)throw new WebError('upstream_failed',502);},onDelta:text=>{if(input.mode==='chat')send('delta',{text});}},fetch,getRequest(userId,input.requestId)!.exchangeRate);
          let cost=result.cost;
          if(cost===undefined && generationId){const verified=await generationCost(apiKey,generationId);if(verified!==null)cost=verified;}
          let row:WebRequestRow;
          // An unusable agent tool call delivers nothing: agent mode streams no text and the tool_calls event below is never sent.
          // Only that case is free. Chat text already streamed to the user stays billed.
          const waived=result.invalidTools&&input.mode==='agent';
          if(cost===undefined){markPending(userId,input.requestId);row=getRequest(userId,input.requestId)!;}else row=settleRequest(userId,input.requestId,cost,waived);
          if(row.state==='settled')send('usage',{...receipt(row),currency:siteConfig.currency});
          if(result.invalidTools)throw new WebError(!waived?'upstream_failed':row.state==='settled'?'invalid_tool_call':'usage_pending',502);
          if(!result.complete || (!result.text.trim() && !result.toolCalls.length))throw new WebError('upstream_failed',502);
          if(input.mode==='rewrite')send('proposal',parseProposal(result.text,input));
          if(row.state!=='settled')throw new WebError('usage_pending',503);
          if(input.mode==='agent') {
            if(result.toolCalls.length) send('tool_calls',{requestId:input.requestId,fileId:input.document.id,version:input.document.version,
              calls:result.toolCalls.map(call=>({...call,function:{name:call.function.name,arguments:JSON.parse(call.function.arguments)}})),
              assistant:{role:'assistant',content:result.text || null,tool_calls:result.toolCalls}});
            else send('delta',{text:result.text});
          }
        } catch(e) {
          const row=getRequest(userId,input.requestId)!;
          if(e instanceof ProviderRejected){
            // Internal bounded diagnostic only: never log the response body, key or document.
            console.warn('[web-ai] provider_rejected',{status:e.status,requestId:input.requestId});
            releaseRequest(userId,input.requestId,'upstream_failed',true);send('usage',{...receipt(getRequest(userId,input.requestId)!),currency:siteConfig.currency});}
          else if(row.state==='submitted')markPending(userId,input.requestId);
          else if(row.state==='reserved')releaseRequest(userId,input.requestId,'upstream_failed'); // Preparation failed, nothing was sent.
          const code=e instanceof WebError?e.code:'upstream_failed';
          send('error',errorBody(code,input.language).error);
        } finally {
          await syncExistingQuota(userId).catch(()=>undefined);
          send('done',{requestId:input.requestId});clearInterval(heartbeat);
          if(!detached){try{controller.close();}catch{/* Client disconnected. */}}
        }
      })();
    },
    // Client disconnect does not discard the provider receipt. The bounded upstream request
    // continues to completion and settlement; cancellation is not a promise of zero cost.
    cancel(){detached=true;}
  });
}
