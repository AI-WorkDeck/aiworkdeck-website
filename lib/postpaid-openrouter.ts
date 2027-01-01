// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { randomUUID } from 'crypto';
import type Database from 'better-sqlite3';
import { getDb,withTransaction } from './db';
import { getSpendableBalance,spendCredits,refundSpend } from './credits';
import { captureServiceFunding,type ServiceFunding } from './subscription';
import { getExchangeRateInfo } from './ai-config';
import { getUserMarginMultiplier,CIRCLE_DEEPSEEK_SOURCE_KIND,getCircleDeepseekBalanceCents } from './circle-firms';
import { getActiveKeyRow,encryptKeyMaterial,holdForClosedAccount,queueKeyReplacement } from './openrouter-keys';
import { lastFullSignOut } from './sign-in-changes';
import * as mgmt from './openrouter-mgmt';
import { addAiCharge,exactCents,sub } from './ai-carry';
import { cloudState } from './postpaid';
import { confirmNewKey,settleUsage,type QuotaState } from './ai-quota';
import { confirmDefaultLock,lockNewKeys } from './platform-ai/closed-block';
import type { AiRegion } from './platform-ai/ai-region';
interface Budget {userId:string;ledgerId:number|null;remainingCents:number;state:string;generation:string;expiresAt:string;keyHash:string|null;settledUsageUsd:number;usageBaseUsd:number;chargedCents:number;fundingJson:string;exchangeRate:number;margin:number}
const row=(userId:string)=>getDb().prepare('SELECT * FROM postpaid_external_budget WHERE userId=?').get(userId) as Budget|undefined;
/**
 * Charge the usage above the budget's watermark out of its reservation and hold the rest again, so usage is billed in full
 * even when the wallet is otherwise empty. Call inside a transaction.
 */
export function settleBudgetUsage(db:Database.Database,current:Budget,usageUsd:number):void {
    if(!(usageUsd>current.settledUsageUsd))return;
    const {userId}=current,cents=addAiCharge(db,userId,exactCents(sub(usageUsd,current.settledUsageUsd),current.exchangeRate,current.margin));
    if(current.ledgerId)refundSpend(db,current.ledgerId);
    const funding=JSON.parse(current.fundingJson) as ServiceFunding;
    if(cents)spendCredits(db,{userId,amountCents:cents,ledgerKind:'ai_alloc',funding,delivered:true,excludeSourceKinds:[CIRCLE_DEEPSEEK_SOURCE_KIND],meta:{service:'openrouter',phase:'settle',keyHash:current.keyHash,usageFrom:current.settledUsageUsd,usageTo:usageUsd}});
    const left=Math.max(0,current.remainingCents-cents);
    // usageBaseUsd / chargedCents are read only by builds before migration 63: rebased here so a rollback never recharges the carried fraction.
    // Still-open provider capacity retains its ORIGINAL funding authorization, even across expiry.
    const hold=left?spendCredits(db,{userId,amountCents:left,ledgerKind:'ai_alloc',funding,delivered:true,excludeSourceKinds:[CIRCLE_DEEPSEEK_SOURCE_KIND],meta:{service:'openrouter',phase:'external_reserve'}}):null;
    db.prepare('UPDATE postpaid_external_budget SET ledgerId=?,remainingCents=?,settledUsageUsd=?,usageBaseUsd=?,chargedCents=0 WHERE userId=?').run(hold?.id??null,left,usageUsd,usageUsd,userId);
    db.prepare('UPDATE openrouter_keys SET settledUsageUsd=?,usageReadAt=? WHERE userId=? AND orKeyHash=?').run(usageUsd,new Date().toISOString(),userId,current.keyHash);
}
/** A replaced key: settle its final usage, then unbind it. The reservation stays and moves to the next key. False = the budget uses another key. */
export function releaseBudgetKey(db:Database.Database,userId:string,keyHash:string,finalUsageUsd:number|null):boolean {
    const current=row(userId);
    if(current?.keyHash!==keyHash)return false;
    if(finalUsageUsd!=null)settleBudgetUsage(db,current,finalUsageUsd);
    db.prepare('UPDATE postpaid_external_budget SET keyHash=NULL,settledUsageUsd=0,usageBaseUsd=0,chargedCents=0 WHERE userId=?').run(userId);
    return true;
}
/** A provider limit is an external reservation, never a second copy of available wallet funds. */
export async function syncPostpaidOpenRouter(userId:string,region?:AiRegion):Promise<QuotaState> {
    if(!mgmt.isMgmtConfigured())throw new Error('not_configured');
    const signedOut=lastFullSignOut(userId);
    const generation=randomUUID(),now=new Date().toISOString();
    let budget=withTransaction(db=>{
        const old=row(userId);
        // A timed-out write can still be accepted remotely. Do not free or reissue its budget automatically.
        if(old&&old.state!=='active')throw new Error(old.state==='syncing'?'quota_sync_busy':'reconciliation_required');
        if(old){db.prepare("UPDATE postpaid_external_budget SET state='syncing',generation=?,expiresAt=? WHERE userId=?").run(generation,new Date(Date.now()+60000).toISOString(),userId);return {...old,generation};}
        const funding=captureServiceFunding(userId),rate=getExchangeRateInfo().rate,margin=getUserMarginMultiplier(userId);
        db.prepare("INSERT INTO postpaid_external_budget(userId,remainingCents,state,generation,expiresAt,fundingJson,exchangeRate,margin) VALUES(?,0,'syncing',?,?,?,?,?)").run(userId,generation,new Date(Date.now()+60000).toISOString(),JSON.stringify(funding),rate,margin);
        return row(userId)!;
    });
    let wroteProvider=false;
    try {
        let key=getActiveKeyRow(userId);
        if(key&&!budget.keyHash) {
            wroteProvider=true;await mgmt.disableKey(key.orKeyHash);
            const observed=await mgmt.getKey(key.orKeyHash);
            if(!observed.disabled)throw new Error('quota_disable_unconfirmed');
            // This is the last old authorization. Historical shortages stay platform shortfalls.
            const legacyFunding=key.fundingJson?JSON.parse(key.fundingJson):captureServiceFunding(userId);
            delete legacyFunding.postpaidVersion;
            settleUsage({...key,fundingJson:JSON.stringify(legacyFunding)},observed.usageUsd,budget.exchangeRate,budget.margin);
            getDb().prepare('UPDATE postpaid_external_budget SET keyHash=?,settledUsageUsd=?,usageBaseUsd=? WHERE userId=? AND generation=?').run(key.orKeyHash,observed.usageUsd,observed.usageUsd,userId,generation);
            budget=row(userId)!;
        }
        if(budget.keyHash) {
            const remote=await mgmt.getKey(budget.keyHash);
            if(!Number.isFinite(remote.usageUsd)||remote.usageUsd<0||!Number.isFinite(remote.limitUsd))throw new Error('invalid_provider_budget');
            if(remote.usageUsd<budget.settledUsageUsd)throw new Error('usage_watermark_regressed');
            if(remote.usageUsd>budget.settledUsageUsd)withTransaction(db=>{
                const current=row(userId)!;if(current.generation!==generation)throw new Error('quota_generation_changed');
                settleBudgetUsage(db,current,remote.usageUsd);
            });
            budget=row(userId)!;
        }
        const state=cloudState(userId);
        if(budget.remainingCents===0&&!state.billing.overLimitAt&&!state.cloudAccess.frozen) {
            budget=withTransaction(db=>{
                const funding=captureServiceFunding(userId),available=Math.max(0,getSpendableBalance(userId,new Date().toISOString(),funding)-getCircleDeepseekBalanceCents(userId));
                // Bounded slice keeps other cloud services usable instead of reserving the whole account.
                const rate=getExchangeRateInfo().rate,margin=getUserMarginMultiplier(userId);
                const amount=Math.min(1000,available,Math.max(Math.ceil(rate*margin),Math.floor(available/4)));
                const providerUsd=Math.floor(amount/(rate*margin))/100;
                const hold=providerUsd>0?spendCredits(db,{userId,amountCents:amount,ledgerKind:'ai_alloc',funding,excludeSourceKinds:[CIRCLE_DEEPSEEK_SOURCE_KIND],meta:{service:'openrouter',phase:'external_reserve'}}):null;
                db.prepare('UPDATE postpaid_external_budget SET ledgerId=?,remainingCents=?,fundingJson=?,exchangeRate=?,margin=?,usageBaseUsd=settledUsageUsd,chargedCents=0 WHERE userId=?').run(hold?.id??null,hold?amount:0,JSON.stringify(funding),rate,margin,userId);
                return row(userId)!;
            });
        }
        const remainingUsd=Math.floor(budget.remainingCents/(budget.exchangeRate*budget.margin))/100;
        const disable=!!state.billing.overLimitAt||state.cloudAccess.frozen||remainingUsd<=0;
        if(!budget.keyHash&&remainingUsd>0&&!disable) {
            const locked=lockNewKeys(mgmt.currentMgmtAccount());if(locked)await confirmDefaultLock(region);
            wroteProvider=true;const created=await mgmt.createKey(`awd-user-${userId}`,remainingUsd);
            const superseded=withTransaction(db=>{
                db.prepare('INSERT INTO openrouter_keys(userId,orKeyHash,limitUsd,createdAt,encKey,settledUsageUsd,fundingJson,mgmtAccount) VALUES(?,?,?,?,?,0,?,?)').run(userId,created.hash,created.limitUsd,now,encryptKeyMaterial(created.key),budget.fundingJson,mgmt.currentMgmtAccount());
                db.prepare('UPDATE postpaid_external_budget SET keyHash=? WHERE userId=? AND generation=?').run(created.hash,userId,generation);
                if(holdForClosedAccount(db,userId))return 'account_closed';
                const same=lastFullSignOut(userId)===signedOut;
                if(!same||locked)queueKeyReplacement(db,userId,new Date().toISOString());
                return same?null:'key_superseded';
            });
            // The password changed or the account closed while the key was being made: never hand it out. The next sync replaces it, or the closing disables it.
            if(superseded){wroteProvider=false;throw new Error(superseded);}
            // Not confirmed: the key stays queued, so the next sync stops it and the reservation moves on, as above
            if(locked)try{await confirmNewKey(userId,created.hash,signedOut,region);}catch(error){wroteProvider=false;throw error;}
            budget=row(userId)!;key=getActiveKeyRow(userId);
        } else if(budget.keyHash) {
            wroteProvider=true;await mgmt.setPostpaidKeyBudget(budget.keyHash,budget.settledUsageUsd+remainingUsd,disable);
            if(key)getDb().prepare('UPDATE openrouter_keys SET limitUsd=?,fundingJson=? WHERE id=?').run(budget.settledUsageUsd+remainingUsd,budget.fundingJson,key.id);
        }
        getDb().prepare("UPDATE postpaid_external_budget SET state='active' WHERE userId=? AND generation=?").run(userId,generation);
        return {configured:true,hasKey:!!budget.keyHash,creditsCents:disable?0:budget.remainingCents+getSpendableBalance(userId),limitUsd:budget.settledUsageUsd+remainingUsd,usageUsd:budget.settledUsageUsd,remainingUsd:disable?0:remainingUsd,disabled:disable};
    } catch(error) {
        getDb().prepare("UPDATE postpaid_external_budget SET state=? WHERE userId=? AND generation=?").run(wroteProvider?'uncertain':'active',userId,generation);
        throw error;
    }
}
