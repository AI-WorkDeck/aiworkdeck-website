import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { resolveKeyUser } from '@/lib/account-auth';
import { resolveRequestLocale } from '@/lib/api-locale';
import { withTransaction } from '@/lib/db';
import { GatewayError, gatewayErrorResponse } from '@/lib/gateway/errors';
import { requireEnabledPricing, assertUnitsWithinCap, creditsFor } from '@/lib/gateway/pricing';
import { openHold, releaseHold, attachUpstreamRef, findHoldByRequest, holdMeta, updateHold } from '@/lib/gateway/spend';
import * as idem from '@/lib/gateway/idempotency';
import {
    ASR_SERVICE,
    ASR_OP,
    FILE_URL_TTL_SEC,
    POLL_THROTTLE_SEC,
    assertObjectKeyOwnedBy,
    assertValidDuration,
    asrUpstream,
    deleteObjectQuietly,
    maxUploadBytesFor,
    minutesOf,
    requireAsrConfig,
} from '@/lib/gateway/asr';

export const dynamic = 'force-dynamic';

/**
 * 语音转写第二步：预扣 + 建听悟任务。**会扣费，所以必须带 Idempotency-Key。**
 *
 * <h3>三道校验，每一道防的是不同的人</h3>
 * 1. `assertObjectKeyOwnedBy` —— 防的是「拿别人的 objectKey 提交」：
 *    不校验的话，用自己的余额就能把别人的会议录音转出来读走。
 * 2. `assertUnitsWithinCap` —— 防的是单次调用把余额一次性打穿。
 * 3. **实际体积复核** —— 防的是「申报 1 分钟、传两小时」。
 *    这一道必须在服务端做：OSS 的预签名 PUT 签的是方法/对象键/Content-Type/有效期，
 *    **签名里没有一个字段能绑定请求体大小**（v1 与 v4 都一样），
 *    所以 ticket 下发的 maxUploadBytes 只是给客户端自检用的，真正的闸在这里。
 *    体积不符时把对象删掉再拒——留着它就是替一个已经被拒的请求存了几十 MB。
 *
 * <h3>同一个编号最多一笔预扣</h3>
 * 预扣行的 meta 里记着请求编号，以及建任务请求是否已经发出。处理太久被回收、或进程退出之后，
 * 同编号的重试沿用原来那笔预扣和任务号。旧的那次后来才返回，只要已有重试接手，就不能动这笔预扣。
 *
 * <h3>失败必须把钱退干净</h3>
 * 预扣之后到建任务成功之间的任何一步失败，都要 `releaseHold`：
 * 听悟没收到任务 = 我们没有向上游付过任何费用 = 用户不该花一分钱。
 */
export async function POST(request: NextRequest) {
    const user = resolveKeyUser(request);
    if (!user) {
        return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    let idempotencyKey: string;
    let objectKey: string;
    let durationSec: number;
    let pricing: ReturnType<typeof requireEnabledPricing>;

    // 占幂等键**之前**的全部拒绝路径：任何一条都不该留下一行 in_flight，
    // 否则一次参数写错就把这个键锁死在 409 直到回收任务扫到它。
    try {
        idempotencyKey = idem.assertValidKey(request.headers.get('idempotency-key'));
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        durationSec = assertValidDuration(body.durationSec);
        objectKey = assertObjectKeyOwnedBy(user.id, body.objectKey);

        requireAsrConfig();
        pricing = requireEnabledPricing(ASR_SERVICE, ASR_OP);
        assertUnitsWithinCap(pricing, minutesOf(durationSec));
    } catch (e) {
        return gatewayErrorResponse(e);
    }

    const lang = resolveRequestLocale(request);
    let claimed: idem.ClaimResult;
    try {
        claimed = idem.claim(user.id, idempotencyKey, ASR_SERVICE, 'submit', undefined, lang);
    } catch (e) {
        return gatewayErrorResponse(e);
    }
    if (claimed.kind === 'replay') {
        return NextResponse.json(claimed.response, { headers: { 'x-gateway-replay': '1' } });
    }
    const { attempt } = claimed;

    try {
        const size = await asrUpstream().objectSize(objectKey);
        if (size === null) {
            throw new GatewayError('bad_request', '没有找到已上传的音频，重新上传后再提交');
        }
        const cap = maxUploadBytesFor(durationSec);
        if (size > cap) {
            await deleteObjectQuietly(objectKey);
            throw new GatewayError('bad_request', '上传的音频体积与申报时长不符', {
                sizeBytes: size,
                maxUploadBytes: cap,
            });
        }

        const task = withTransaction(() => {
            // 已被回收或被重试接手的，不再预扣、不再建任务
            if (!idem.isCurrent(user.id, idempotencyKey, attempt)) throw new idem.SupersededError();
            // 上一次执行留下的预扣和任务号，接手时沿用：同一个编号任何时候最多占一笔
            const prior = findHoldByRequest(user.id, idempotencyKey);
            if (prior) {
                const meta = holdMeta(prior);
                return { taskId: prior.taskId, holdLedgerId: prior.holdLedgerId, heldCents: Number(meta.heldCents), estimatedUnits: prior.estimatedUnits, objectKey: String(meta.objectKey), sentBefore: !!meta.submittedAt };
            }
            const taskId = `asr_${crypto.randomUUID().replace(/-/g, '')}`;
            const estimatedUnits = minutesOf(durationSec);
            const held = openHold({
                userId: user.id,
                taskId,
                pricing,
                estimatedUnits,
                nowMs: Date.now(),
                // objectKey 必须与 hold 同生：删对象是我们的清理义务，
                // 靠客户端回传等于「客户端不回来我们就永远不删」，而躺在里面的是客户的会议录音
                meta: { objectKey, requestKey: idempotencyKey, heldCents: creditsFor(pricing, estimatedUnits) },
            });
            return { taskId, ...held, estimatedUnits, objectKey, sentBefore: false };
        });

        const fileUrl = await asrUpstream().presignGet(task.objectKey, FILE_URL_TTL_SEC);
        withTransaction(() => {
            if (!idem.isCurrent(user.id, idempotencyKey, attempt)) throw new idem.SupersededError();
            updateHold(task.taskId, { submittedAt: new Date().toISOString() });
        });
        // 上一次发出过、但不知道上游收没收到。听悟没有防重编号，也不能按业务编号查任务，只能再建一次：
        // 用户还是这一笔预扣，上游可能多收平台一次费用
        if (task.sentBefore) console.warn(`[gateway/asr] ${task.taskId} is submitted again: the outcome of the earlier request is unknown, the provider may bill it twice`);
        const upstreamTaskId = await asrUpstream().createTask(fileUrl);

        const response = {
            taskId: task.taskId,
            heldCents: task.heldCents,
            estimatedUnits: task.estimatedUnits,
            unit: pricing.unit,
            pollAfterSec: POLL_THROTTLE_SEC,
        };
        withTransaction(() => {
            // 建任务期间被重试接手的，不改它的预扣，也不交出这个上游任务
            if (!idem.markDone(user.id, idempotencyKey, attempt, response, task.holdLedgerId)) throw new idem.SupersededError();
            attachUpstreamRef(task.taskId, upstreamTaskId);
        });
        idem.clearSomeExpired();
        return NextResponse.json(response);
    } catch (e) {
        try { withTransaction(() => {
            // 已经有重试接手的，这笔预扣归它，不能退
            if (idem.isLatest(user.id, idempotencyKey, attempt)) {
                const left = findHoldByRequest(user.id, idempotencyKey);
                if (left) releaseHold(left.taskId, 'asr_submit_failed');
            }
            idem.fail(user.id, idempotencyKey, attempt);
        }); } catch { /* 库仍写不进去：预扣与编号都留着，重试会沿用，到期也会退回 */ }
        try {
            return NextResponse.json(idem.resultInstead(user.id, idempotencyKey, ASR_SERVICE, 'submit', e, lang).response, { headers: { 'x-gateway-replay': '1' } });
        } catch (reason) {
            return gatewayErrorResponse(reason);
        }
    }
}
