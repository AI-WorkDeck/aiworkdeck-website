import { acceptsPostpaid } from '../postpaid';
// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash } from 'crypto';
import type Database from 'better-sqlite3';
import { getDb, withTransaction } from '../db';
import { spendCredits, refundSpend, getSpendableBalance, grantCredits, PRICE_CORRECTION_SOURCE_KIND } from '../credits';
import { captureAiFunding, settleUsage, usdFromCents } from '../ai-quota';
import { getAiConfig, getExchangeRateInfo } from '../ai-config';
import type { ServiceFunding } from '../subscription';
import type { OrKeyRow } from '../openrouter-keys';
import * as mgmt from '../openrouter-mgmt';
import { bailianConfigured, deepseekConfigured, isDeepSeekModelId } from './config';
import { hasCacheWrite, usageCostCnyExact, type PlatformModel } from './catalog';
import { addAiCharge, reverseAiCharge, ceilCents, dec, decString, exactCents, sub, toNumber, type Dec } from '../ai-carry';
import { CIRCLE_DEEPSEEK_SOURCE_KIND, getCircleDeepseekBalanceCents, getUserMarginMultiplier } from '../circle-firms';
import { LANES, laneOf, runningIn } from './queue';
import { bqtLinkedLawyer, bqtMarginMultiplier, enqueueConsume } from '../bqt-member';
import { isBqtEligibleModel, bqtAiCreditsCents, bqtAuthorize, bqtFunding, bqtFundingJson, bqtHasActiveRequest, bqtReserveLedgerId, bqtTakeApproval, dispatchBqtConsume } from '../bqt-ai';
export interface PlatformRequest {
  userId:string; requestId:string; payloadHash:string; state:string; model:string;
  reserveCents:number; reserveLedgerId:number; fundingJson:string; priceJson:string; thinking:number;
  exchangeRate:number; margin:number; createdAt:string; updatedAt:string; costCny:number|null; costUsd:number|null;
  chargedCents:number|null; usageJson:string|null; errorCode:string|null; turnTag?:string|null; keyId?:number|null; settleLedgerId?:number|null; chargeExact?:string|null;
}
export const requestRow=(userId:string,id:string)=>getDb().prepare('SELECT * FROM platform_ai_request WHERE userId=? AND requestId=?').get(userId,id) as PlatformRequest|undefined;
/** Q24: `X-AWD-Turn` is a 32-hex opaque hash from the desktop. Anything else is ignored, never rejected. */
export function turnTagFrom(request:Request):string|null {
  const tag=request.headers.get('x-awd-turn');
  return tag&&/^[0-9a-f]{32}$/.test(tag)?tag:null;
}
const retirement = new Map<string,Promise<void>>();
const PENDING_RECOVERY_MS=15*60_000;
/** Stop the old credential first; keep rereading retired receipts so late OR usage is not lost. */
export function retireOpenRouter(userId:string,includeRetired=false):Promise<void> {
  const prior=retirement.get(userId);
  const next=(prior?prior.catch(()=>undefined):Promise.resolve()).then(async()=>{
    const rows=getDb().prepare(`SELECT k.*, k.disabledAt < (SELECT appliedAt FROM schema_version WHERE version=63) closedBefore FROM openrouter_keys k WHERE k.userId=? AND
      (k.disabledAt IS NULL OR EXISTS(SELECT 1 FROM bailian_retired_key r WHERE r.keyId=k.id AND (r.lastCheckedAt IS NULL OR ?=1)))`).all(userId,includeRetired?1:0) as (OrKeyRow&{closedBefore:number|null})[];
    for(const row of rows) {
      if(!row.disabledAt) {
        await mgmt.disableKey(row.orKeyHash);
        withTransaction(db=>{
          db.prepare('INSERT OR IGNORE INTO bailian_retired_key(keyId) VALUES (?)').run(row.id);
          db.prepare('UPDATE openrouter_keys SET disabledAt=? WHERE id=?').run(new Date().toISOString(),row.id);
        });
      }
      const remote=await mgmt.getKey(row.orKeyHash);
      settleUsage(row,remote.usageUsd,getExchangeRateInfo().rate,getUserMarginMultiplier(userId),undefined,!!row.closedBefore);
      getDb().prepare('UPDATE bailian_retired_key SET lastCheckedAt=? WHERE keyId=?').run(new Date().toISOString(),row.id);
    }
  });
  retirement.set(userId,next);void next.finally(()=>{if(retirement.get(userId)===next)retirement.delete(userId);}).catch(()=>undefined);return next;
}
type Receipt=Record<string,unknown>;
/** How recovery concludes an open call whose receipt was saved: kept in errorCode, which an open call does not use otherwise. */
const DELIVERED='receipt_delivered',UNDELIVERED='receipt_undelivered',OPEN=['submitted','usage_pending'];
/** Keeps a receipt the moment it arrives, whatever happens to the reply afterwards. `cost` null = it cannot be priced. Never changes state, and never forgets a delivery. */
export function saveReceipt(userId:string,id:string,usage:Receipt,cost:number|Dec|null,delivered:boolean) {
  const cny=cost===null||typeof cost==='number'?cost:toNumber(cost);
  getDb().prepare(`UPDATE platform_ai_request SET usageJson=?,costCny=?,costUsd=?/exchangeRate,updatedAt=?,
    errorCode=CASE WHEN errorCode='${DELIVERED}' THEN errorCode WHEN state='submitted' OR errorCode='${UNDELIVERED}' THEN ? ELSE errorCode END WHERE userId=? AND requestId=? AND state NOT IN ('settled','released')`)
    .run(JSON.stringify(usage),cny,cny,new Date().toISOString(),delivered?DELIVERED:UNDELIVERED,userId,id);
}
/** We paid the supplier and the user does not pay: hold returned, receipt kept, entry in the admin log. */
function absorbCost(db:Database.Database,row:PlatformRequest,reason:'nothing_delivered'|'cache_write_receipt'|'check_unfinished') {
  if(!bqtFunding(row.fundingJson))refundSpend(db,row.reserveLedgerId,{meta:{service:'platform_ai',phase:'release',requestId:row.requestId,reason}});
  markAbsorbed(db,row,reason);
}
function markAbsorbed(db:Database.Database,row:PlatformRequest,reason:string) {
  const {userId,requestId:id}=row,now=new Date().toISOString();
  db.prepare("UPDATE platform_ai_request SET state='released',chargedCents=0,errorCode=?,updatedAt=? WHERE userId=? AND requestId=?").run(reason,now,userId,id);
  db.prepare('INSERT INTO admin_audit(ts,action,detail) VALUES (?,?,?)').run(now,'platform_ai_cost_absorbed',JSON.stringify({userId,requestId:id,model:row.model,reason,costCny:row.costCny,usage:JSON.parse(row.usageJson!)}));
}
/**
 * The phone assistant could not finish its content check, so the user never saw this turn's answer (dev-board#3046): every
 * model call of the turn becomes our cost. A settled call is refunded to where it was paid from; points already sent to BQT
 * cannot be taken back, so the same amount is given as Credits. A call without a receipt stays open and is refunded by
 * recoverPending. Safe to repeat: a waived call is no longer settled or open.
 */
export function waiveTurn(userId:string,tag:string):{waived:number;pending:number} {
  return withTransaction(db=>{
    const rows=db.prepare("SELECT * FROM platform_ai_request WHERE userId=? AND turnTag=? AND state IN ('settled','submitted','usage_pending')").all(userId,tag) as PlatformRequest[];
    let waived=0;
    for(const row of rows) {
      if(row.state!=='settled') { if(row.usageJson){absorbCost(db,row,'check_unfinished');waived++;} continue; }
      const cents=row.chargedCents??0,bqt=!!bqtFunding(row.fundingJson),meta={service:'platform_ai',phase:'check_unfinished',requestId:row.requestId};
      if(row.settleLedgerId)refundSpend(db,row.settleLedgerId,{meta});
      else if(bqt&&cents>0)grantCredits(db,{userId,pool:'topup',amountCents:cents,ledgerKind:'adjust',sourceKind:PRICE_CORRECTION_SOURCE_KIND,meta:{...meta,note:'内容检查未完成，费用退回'}});
      reverseAiCharge(db,userId,dec(row.chargeExact??cents),cents,bqt?'bqt':'wallet');
      markAbsorbed(db,row,'check_unfinished');waived++;
    }
    return {waived,pending:rows.length-waived};
  });
}
type Concluded={row:PlatformRequest;requestNo?:string};
/** Inside a write transaction: decides by the row as it is now. `cost` is the exact amount; recovery only has the stored one. */
function concludeSaved(db:Database.Database,userId:string,id:string,cost?:number|Dec|null):Concluded {
  const row=requestRow(userId,id)!;
  // Above the hold the call stays open for recovery to refund, as before.
  if(!OPEN.includes(row.state)||!row.usageJson||row.errorCode==='cost_cap_exceeded')return {row};
  const usage=JSON.parse(row.usageJson) as Receipt,price=cost===undefined?row.costCny:cost;
  if(price===null&&hasCacheWrite(usage))absorbCost(db,row,'cache_write_receipt');
  else if(price===null)pending(userId,id);
  else if(row.errorCode===DELIVERED)return settleIn(db,userId,id,price,usage);
  else absorbCost(db,row,'nothing_delivered');
  return {row:requestRow(userId,id)!};
}
/**
 * Ends an open call whose receipt arrived. Answer text or a tool call reached the user: charge exactly the receipt.
 * Nothing did: our cost. A cache write has its own price: charged when the supplier reports the cost (OpenRouter), otherwise flagged, not charged.
 * Safe to repeat: a settled, released or refunded call is never charged again.
 */
export function concludeReceipt(userId:string,id:string,usage:Receipt,cost:number|Dec|null,delivered:boolean) {
  const {row,requestNo}=withTransaction(db=>{saveReceipt(userId,id,usage,cost,delivered);return concludeSaved(db,userId,id,cost);});
  dispatchBqtConsume(requestNo);
  return row;
}
/**
 * Calls still open after 15 minutes. With a saved receipt (the server stopped before settling): concluded by it.
 * Without one, or if that is impossible: unknown accepted calls are never assumed free, refund and retain the incident without blocking users.
 * Each call is read again and ended in one write transaction, so a receipt saved by another process in the meantime counts.
 */
export function recoverPending(now=new Date().toISOString()) {
  const before=new Date(Date.parse(now)-PENDING_RECOVERY_MS).toISOString();
  const old=getDb().prepare("SELECT userId,requestId FROM platform_ai_request WHERE state IN ('reserved','submitted','usage_pending') AND createdAt<?").all(before) as {userId:string;requestId:string}[];
  let refunded=0;
  for(const {userId,requestId} of old) {
    const requestNo=withTransaction(db=>{
      let row=requestRow(userId,requestId)!,charge:string|undefined;
      if(row.errorCode===DELIVERED||row.errorCode===UNDELIVERED)
        try{({row,requestNo:charge}=db.transaction(()=>concludeSaved(db,userId,requestId))());}
        catch(e){console.warn(`[platform-ai] saved receipt not concluded requestId=${requestId}: ${e instanceof Error?e.message:'unknown'}`);}
      if(row.state!=='reserved'&&!OPEN.includes(row.state))return charge;
      // BQT rows never debited the wallet; preserve recovery and audit semantics without a local refund.
      if(!bqtFunding(row.fundingJson))refundSpend(db,row.reserveLedgerId,{meta:{service:'platform_ai',phase:'incident_refund',requestId,reason:'unverified_usage'}});
      db.prepare('UPDATE platform_ai_request SET state=?,chargedCents=0,errorCode=?,updatedAt=? WHERE userId=? AND requestId=?')
        .run(row.state==='reserved'?'released':'refunded_pending',row.state==='reserved'?'not_submitted':'refunded_unverified',now,userId,requestId);
      refunded++;return undefined;
    });
    dispatchBqtConsume(requestNo);
  }
  return refunded;
}
function maxCostCnyFor(model:PlatformModel,inputTokens:number,outputTokens:number,thinking:boolean) {
  const prices=model.priceTiers;
  // Reserve the highest applicable tier, including the upper bound for image input. Actual receipt selects its exact tier.
  const relevant=prices.filter(t=>t.min<inputTokens);
  const input=Math.max(...relevant.map(t=>thinking?(t.thinkingInput??t.input):t.input));
  const output=Math.max(...relevant.map(t=>thinking?(t.thinkingOutput??t.output):t.output));
  return (inputTokens*input+outputTokens*output)/1e6;
}
export function reserve(userId:string,id:string,payload:unknown,model:PlatformModel,inputTokens:number,outputTokens:number,thinking:boolean,turnTag:string|null=null,keyId:number|null=null) {
  return reserveCostCny(userId,id,payload,model.id,maxCostCnyFor(model,inputTokens,outputTokens,thinking),model,thinking,turnTag,keyId);
}
/** Points-funded requests use the BQT margin; wallet-funded ones keep the user's (Circle/global) margin. */
function reserveTerms(userId:string,maxCostCny:number,bqtLine:boolean) {
  const margin=bqtLine?bqtMarginMultiplier():getUserMarginMultiplier(userId), exchangeRate=getExchangeRateInfo().rate;
  if(!Number.isFinite(maxCostCny)||maxCostCny<0)throw new Error('invalid_request');
  const cents=Math.max(1,Math.ceil(maxCostCny*margin*100));
  if(!Number.isSafeInteger(cents)||cents>100000||!(margin>0)||!(exchangeRate>0))throw new Error('invalid_request');
  return {margin,exchangeRate,cents};
}
/**
 * Await before reserveCostCny. For a linked BQT lawyer on a DeepSeek model this tries BQT points first;
 * any BQT problem just means this request is paid from the wallet. No-op for everyone else.
 */
export async function authorizeCostCny(userId:string,id:string,maxCostCny:number,modelId:string) {
  if(!bqtLinkedLawyer(userId)||!isBqtEligibleModel(modelId))return;
  await bqtAuthorize(userId,`platform_ai:${id}`,reserveTerms(userId,maxCostCny,true).cents,modelId);
}
export function authorizeReserve(userId:string,id:string,model:PlatformModel,inputTokens:number,outputTokens:number,thinking:boolean) {
  return authorizeCostCny(userId,id,maxCostCnyFor(model,inputTokens,outputTokens,thinking),model.id);
}
export const payloadHash=(payload:unknown)=>createHash('sha256').update(JSON.stringify(payload)).digest('hex');
/** A request number is used once: the same content again is a repeat, other content is a conflict. */
function assertNewRequest(userId:string,id:string,hash:string|(()=>string)) {
  const previous=requestRow(userId,id);
  if(previous)throw new Error(previous.payloadHash===(typeof hash==='string'?hash:hash())?'request_already_submitted':'request_id_conflict');
}
/** Before a request may queue: repeats are answered at once, and calls left open too long stop counting. */
export function prepareToQueue(userId:string,id:string,payload:unknown) {
  assertNewRequest(userId,id,()=>payloadHash(payload));
  recoverPending();
}
/** keyId = the account key behind the token that made this call; null for calls made without one (paid Skills). */
export function reserveCostCny(userId:string,id:string,payload:unknown,modelId:string,maxCostCny:number,priceSnapshot:unknown,thinking=false,turnTag:string|null=null,keyId:number|null=null) {
  const hash=payloadHash(payload);
  const linked=isBqtEligibleModel(modelId)?bqtLinkedLawyer(userId):null;
  const bqtTerms=linked?reserveTerms(userId,maxCostCny,true):null;
  const bqt=linked&&bqtTakeApproval(userId,`platform_ai:${id}`,bqtTerms!.cents)?linked:null;
  const walletTerms=reserveTerms(userId,maxCostCny,false);
  recoverPending();
  return withTransaction(db=>{
    assertNewRequest(userId,id,hash);
    const lane=laneOf(modelId),running=runningIn(lane);
    if(running.total>=LANES[lane].total||running.own(userId)>=LANES[lane].own)throw new Error('busy');
    // Points first. A second concurrent points request (check-then-deduct race) goes to the wallet instead.
    if(bqt&&!bqtHasActiveRequest(db,userId)) {
      const {cents,margin,exchangeRate}=bqtTerms!, now=new Date().toISOString();
      db.prepare(`INSERT INTO platform_ai_request(userId,requestId,payloadHash,state,model,reserveCents,reserveLedgerId,fundingJson,priceJson,thinking,exchangeRate,margin,createdAt,updatedAt,turnTag,keyId)
        VALUES (?,?,?,'reserved',?,?,?,?,?,?,?,?,?,?,?,?)`).run(userId,id,hash,modelId,cents,bqtReserveLedgerId(db),bqtFundingJson(bqt.lawyerId),JSON.stringify(priceSnapshot),thinking?1:0,exchangeRate,margin,now,now,turnTag,keyId);
      return requestRow(userId,id)!;
    }
    const {cents,margin,exchangeRate}=walletTerms;
    const now=new Date().toISOString(), funding=captureAiFunding(userId);
    const excludeSourceKinds=isDeepSeekModelId(modelId)?undefined:[CIRCLE_DEEPSEEK_SOURCE_KIND];
    const ledger=spendCredits(db,{userId,amountCents:cents,funding,ledgerKind:'ai_alloc',nowIso:now,excludeSourceKinds,
      meta:{service:'platform_ai',provider:'bailian',phase:'reserve',requestId:id,model:modelId}});
    db.prepare(`INSERT INTO platform_ai_request(userId,requestId,payloadHash,state,model,reserveCents,reserveLedgerId,fundingJson,priceJson,thinking,exchangeRate,margin,createdAt,updatedAt,turnTag,keyId)
      VALUES (?,?,?,'reserved',?,?,?,?,?,?,?,?,?,?,?,?)`).run(userId,id,hash,modelId,cents,ledger.id,JSON.stringify(funding),JSON.stringify(priceSnapshot),thinking?1:0,exchangeRate,margin,now,now,turnTag,keyId);
    return requestRow(userId,id)!;
  });
}
export function submitted(userId:string,id:string) {
  if(!getDb().prepare("UPDATE platform_ai_request SET state='submitted',updatedAt=? WHERE userId=? AND requestId=? AND state='reserved'").run(new Date().toISOString(),userId,id).changes)throw new Error('request_already_submitted');
}
export function pending(userId:string,id:string,code='usage_pending') {
  getDb().prepare("UPDATE platform_ai_request SET state='usage_pending',errorCode=?,updatedAt=? WHERE userId=? AND requestId=? AND state='submitted'").run(code,new Date().toISOString(),userId,id);
}
export function release(userId:string,id:string,definitiveRejection=false) {
  withTransaction(db=>{
    const row=requestRow(userId,id)!;
    if(row.state==='released')return;
    if(row.state!=='reserved'&&!(definitiveRejection&&row.state==='submitted'))throw new Error('uncertain_request');
    if(!bqtFunding(row.fundingJson))refundSpend(db,row.reserveLedgerId,{meta:{service:'platform_ai',phase:'release',requestId:id}});
    db.prepare("UPDATE platform_ai_request SET state='released',chargedCents=0,updatedAt=? WHERE userId=? AND requestId=?").run(new Date().toISOString(),userId,id);
  });
}
export function settle(userId:string,id:string,usage:Record<string,unknown>) {
  const row=requestRow(userId,id)!;
  const cost=usageCostCnyExact(JSON.parse(row.priceJson),usage,!!row.thinking,row.createdAt);
  return settleCostCny(userId,id,cost,usage);
}
/** Charges exactly cost × margin: whole cents now, the rest carried on the account (lib/ai-carry.ts). */
export function settleCostCny(userId:string,id:string,exactCost:number|Dec,usage:Record<string,unknown>) {
  const {row,requestNo}=withTransaction(db=>settleIn(db,userId,id,exactCost,usage));
  dispatchBqtConsume(requestNo);
  return row;
}
/** The settlement itself, inside the caller's write transaction. The caller dispatches requestNo after the commit. */
function settleIn(db:Database.Database,userId:string,id:string,exactCost:number|Dec,usage:Record<string,unknown>):Concluded {
  const cost=typeof exactCost==='number'?exactCost:toNumber(exactCost);
  if(!Number.isFinite(cost)||cost<0)throw new Error('usage_pending');
  let requestNo:string|undefined;
  const settled=(()=>{
    const row=requestRow(userId,id)!;
    if(row.state==='settled')return row;
    if(!OPEN.includes(row.state))throw new Error('uncertain_request');
    const exact=exactCents(dec(exactCost),row.margin), cap=ceilCents(exact);
    db.prepare('UPDATE platform_ai_request SET usageJson=?,costCny=?,costUsd=? WHERE userId=? AND requestId=?').run(JSON.stringify(usage),cost,cost/row.exchangeRate,userId,id);
    const bqt=bqtFunding(row.fundingJson);
    if(bqt) {
      // Never bill points beyond the preflighted ceiling; same incident path as wallet rows.
      if(cap>row.reserveCents){pending(userId,id,'cost_cap_exceeded');return requestRow(userId,id)!;}
      const cents=addAiCharge(db,userId,exact,'bqt');
      // requestId is client-chosen and only unique per user, so the BQT refId includes the user.
      if(cents>0)requestNo=enqueueConsume(db,{userId,lawyerId:bqt.lawyerId,cents,service:'platform_ai',refId:`${userId}:${id}`}).requestNo;
      db.prepare("UPDATE platform_ai_request SET state='settled',chargedCents=?,chargeExact=?,errorCode=NULL,updatedAt=? WHERE userId=? AND requestId=?").run(cents,decString(exact),new Date().toISOString(),userId,id);
      return requestRow(userId,id)!;
    }
    const funding=JSON.parse(row.fundingJson) as ServiceFunding,over=cap>row.reserveCents&&!acceptsPostpaid(userId,funding);
    // Overseas calls are charged by the reported cost, which can hold fees nobody can know beforehand (searches).
    if(over&&!JSON.parse(row.priceJson).international){pending(userId,id,'cost_cap_exceeded');return requestRow(userId,id)!;}
    refundSpend(db,row.reserveLedgerId,{meta:{service:'platform_ai',phase:'unreserve',requestId:id}});
    const owed=addAiCharge(db,userId,exact);
    let cents=owed;
    if(over) { // The balance pays what is above the hold, down to zero; the rest is ours, recorded and not carried.
      const circleOnly=funding.walletAllowed&&!isDeepSeekModelId(row.model)?getCircleDeepseekBalanceCents(userId,row.createdAt):0;
      cents=Math.min(owed,Math.max(0,getSpendableBalance(userId,row.createdAt,funding)-circleOnly));
      if(cents<owed)db.prepare('INSERT INTO admin_audit(ts,action,detail) VALUES (?,?,?)').run(new Date().toISOString(),'ai_usage_shortfall',
        JSON.stringify({userId,requestId:id,owedCents:owed,takenCents:cents,shortfallCents:owed-cents,phase:'platform_ai'}));
    }
    const paid=sub(exact,owed-cents),chargeExact=toNumber(paid)<0?'0':decString(paid);
    const excludeSourceKinds=isDeepSeekModelId(row.model)?undefined:[CIRCLE_DEEPSEEK_SOURCE_KIND];
    const spend=cents>0?spendCredits(db,{userId,amountCents:cents,funding,delivered:true,ledgerKind:'ai_alloc',nowIso:row.createdAt,excludeSourceKinds,
      meta:{service:'platform_ai',provider:'bailian',phase:'settle',requestId:id,model:row.model,costCny:cost,exchangeRate:row.exchangeRate,margin:row.margin}}):null;
    db.prepare("UPDATE platform_ai_request SET state='settled',chargedCents=?,chargeExact=?,settleLedgerId=?,errorCode=NULL,updatedAt=? WHERE userId=? AND requestId=?").run(cents,chargeExact,spend?.id??null,new Date().toISOString(),userId,id);
    return requestRow(userId,id)!;
  })();
  return {row:settled,requestNo};
}
/** Wallet credits plus, for a linked BQT lawyer, their BQT points (snapshot; refresh with refreshBqtSnapshot first). */
export function domesticQuota(userId:string) {
  recoverPending();
  const bqt=bqtLinkedLawyer(userId), rate=getExchangeRateInfo().rate;
  const walletCents=getSpendableBalance(userId,new Date().toISOString(),captureAiFunding(userId));
  const pointsCents=bqt?bqtAiCreditsCents(userId,bqt.lawyerId):0;
  const creditsCents=walletCents+pointsCents;
  const row=getDb().prepare("SELECT COALESCE(SUM(costUsd),0) total FROM platform_ai_request WHERE userId=? AND state='settled'").get(userId) as {total:number};
  const remainingUsd=usdFromCents(walletCents,rate,getUserMarginMultiplier(userId))+(pointsCents?usdFromCents(pointsCents,rate,bqtMarginMultiplier()):0);
  const configured=bailianConfigured()||deepseekConfigured();
  return {configured,provider:'bailian',hasKey:configured,creditsCents,usageUsd:row.total,remainingUsd,limitUsd:row.total+remainingUsd,disabled:false};
}
