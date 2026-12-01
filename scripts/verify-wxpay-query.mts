// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 微信支付「主动回查」兜底路径全链路（dev-board#13：回查签名恒 401，兜底路径一直是死的）。
 *
 * 用一个假的微信支付端点替换 axios 的 adapter（不发任何网络请求），它像真微信一样：
 *   1. 用商户公钥校验请求的 Authorization —— 待签名串的 URL 必须含 `?mchid=…`，否则回 401；
 *   2. 用「微信支付公钥」对应的私钥给应答签名，Wechatpay-Serial 回 PUB_KEY_ID_…（公钥模式）。
 * 然后走真实路由 GET /api/payment/query：notify 没到、订单 pending → 回查 → 验签 → 置 paid。
 * 只用合成密钥与合成订单。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

assert.ok(!fs.existsSync(path.join(process.cwd(), 'package.json')), '必须在隔离目录运行');
let passed = 0;
const ok = (name: string) => { passed++; console.log('  PASS', name); };

// 两对合成密钥：商户 API 私钥（我们签请求）与微信支付公钥对（微信签应答）
const pair = () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    return { pub: publicKey.export({ type: 'spki', format: 'pem' }).toString(), priv: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() };
};
const merchant = pair(), wechat = pair();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wxpay-query-'));
fs.writeFileSync(path.join(tmp, 'apiclient_key.pem'), merchant.priv);
fs.writeFileSync(path.join(tmp, 'pub_key.pem'), wechat.pub);
const MCHID = '1900000000', PUB_KEY_ID = 'PUB_KEY_ID_0111114077852026041700111649000001';
Object.assign(process.env, {
    WXPAY_MCHID: MCHID, WXPAY_APPID: 'wxnativetest00001', WXPAY_APP_APPID: 'wxapptest0000001', WXPAY_SERIAL_NO: 'MERCHANTSERIAL0001', WXPAY_APIV3_KEY: '0'.repeat(32),
    WXPAY_PRIVATE_KEY_PATH: path.join(tmp, 'apiclient_key.pem'),
    WXPAY_PUBLIC_KEY_PATH: path.join(tmp, 'pub_key.pem'), WXPAY_PUBLIC_KEY_ID: PUB_KEY_ID,
});

const { AxiosError } = await import('axios');
const { getWxPayAxios, queryOrder } = await import('@/lib/wxpay');

// ---------- 假微信支付 ----------
interface Seen { method: string; signedUrl: string; authorizationValid: boolean }
const seen: Seen[] = [];
let respond: (outTradeNo: string) => { body: string; serial?: string; tamper?: boolean } = outTradeNo => ({ body: JSON.stringify({
    appid: 'wxnativetest00001', mchid: MCHID, out_trade_no: outTradeNo, transaction_id: `wx-${outTradeNo}`,
    trade_state: 'SUCCESS', amount: { total: 100, payer_total: 100, currency: 'CNY' }, payer: { openid: 'o-fake' },
}) });
const instance = getWxPayAxios();
instance.defaults.adapter = async config => {
    // 微信的口径：待签名串里的 URL = 请求行里真实发出的 path + query（axios 自己拼出来的那一个）
    const sent = new URL(instance.getUri(config));
    const signedUrl = sent.pathname + sent.search;
    const auth = String(config.headers?.Authorization ?? '');
    const field = (k: string) => new RegExp(`${k}="([^"]*)"`).exec(auth)?.[1] ?? '';
    const method = (config.method ?? 'get').toUpperCase();
    const message = `${method}\n${signedUrl}\n${field('timestamp')}\n${field('nonce_str')}\n${config.data ?? ''}\n`;
    const authorizationValid = auth.startsWith('WECHATPAY2-SHA256-RSA2048 ') && field('mchid') === MCHID &&
        crypto.createVerify('RSA-SHA256').update(message).verify(merchant.pub, field('signature'), 'base64');
    seen.push({ method, signedUrl, authorizationValid });
    if (!authorizationValid) {
        const body = JSON.stringify({ code: 'SIGN_ERROR', message: '签名错误' });
        throw new AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST', config, null,
            { status: 401, statusText: 'Unauthorized', data: body, headers: {}, config });
    }
    const outTradeNo = decodeURIComponent(sent.pathname.split('/').at(-1)!);
    const r = respond(outTradeNo);
    const timestamp = Math.floor(Date.now() / 1000).toString(), nonce = crypto.randomBytes(16).toString('hex');
    const signature = crypto.createSign('RSA-SHA256').update(`${timestamp}\n${nonce}\n${r.body}\n`).sign(wechat.priv, 'base64');
    return {
        data: r.tamper ? r.body.replace('SUCCESS', 'SUCCESS ') : r.body, status: 200, statusText: 'OK', config, request: {},
        headers: { 'wechatpay-timestamp': timestamp, 'wechatpay-nonce': nonce, 'wechatpay-serial': r.serial ?? PUB_KEY_ID, 'wechatpay-signature': signature },
    };
};

// ---------- 1. 请求签名：GET 回查的待签名 URL 含 ?mchid=，微信接受 ----------
const order = await queryOrder('WXQ-1');
assert.equal(order.trade_state, 'SUCCESS');
assert.equal(seen.at(-1)!.signedUrl, `/v3/pay/transactions/out-trade-no/WXQ-1?mchid=${MCHID}`);
assert.equal(seen.at(-1)!.authorizationValid, true);
ok('回查 GET 的签名覆盖 path+query，假微信按真微信口径验签通过（修复前这里恒 401）');

// 假微信本身是严格的：签名串漏掉 query（修复前的行为）就是 401
{
    const timestamp = Math.floor(Date.now() / 1000).toString(), nonce = 'n'.repeat(32);
    const sig = crypto.createSign('RSA-SHA256').update(`GET\n/v3/pay/transactions/out-trade-no/WXQ-1\n${timestamp}\n${nonce}\n\n`).sign(merchant.priv, 'base64');
    const bare = (await import('axios')).default.create({ baseURL: 'https://api.mch.weixin.qq.com', adapter: instance.defaults.adapter });
    await assert.rejects(bare.get('/v3/pay/transactions/out-trade-no/WXQ-1', { params: { mchid: MCHID }, headers: {
        Authorization: `WECHATPAY2-SHA256-RSA2048 mchid="${MCHID}",serial_no="x",timestamp="${timestamp}",nonce_str="${nonce}",signature="${sig}"`,
    } }), (e: { response?: { status: number } }) => e.response?.status === 401);
    ok('对照：签名串不含 query string → 假微信 401（复现卡片症状）');
}

// ---------- 2. 应答验签（公钥模式）fail closed ----------
respond = outTradeNo => ({ body: JSON.stringify({ mchid: MCHID, out_trade_no: outTradeNo, trade_state: 'SUCCESS' }), tamper: true });
await assert.rejects(queryOrder('WXQ-2'), /验签失败/);
ok('应答报文被篡改 → 回查抛错，不信任');
respond = outTradeNo => ({ body: JSON.stringify({ mchid: MCHID, out_trade_no: outTradeNo, trade_state: 'SUCCESS' }), serial: 'PUB_KEY_ID_0999' });
await assert.rejects(queryOrder('WXQ-3'), /验签失败/);
ok('应答 Wechatpay-Serial 与配置的公钥 ID 不符 → 回查抛错');

// ---------- 3. 真实路由：notify 未到，前端轮询 /api/payment/query 触发回查 → 置 paid ----------
respond = outTradeNo => ({ body: JSON.stringify({
    appid: 'wxnativetest00001', mchid: MCHID, out_trade_no: outTradeNo, transaction_id: `wx-${outTradeNo}`,
    trade_state: 'SUCCESS', amount: { total: 100, payer_total: 100, currency: 'CNY' }, payer: { openid: 'o-fake' },
}) });
const { createOrder, getOrder } = await import('@/lib/orders');
const { GET: queryGET } = await import('@/app/api/payment/query/route');
const { NextRequest } = await import('next/server');
const outTradeNo = 'WXQ-ROUTE-1';
createOrder({ id: outTradeNo, outTradeNo, description: '回查兜底验证', amount: 100, status: 'pending', kind: 'support', channel: 'wxpay', currency: 'CNY' });
const before = seen.length;
const response = await queryGET(new NextRequest(`https://www.aiworkdeck.com/api/payment/query?outTradeNo=${outTradeNo}`));
const json = await response.json();
assert.equal(response.status, 200, JSON.stringify(json));
assert.equal(seen.length, before + 1, '路由确实出站回查了一次');
assert.equal(seen.at(-1)!.authorizationValid, true);
assert.equal(getOrder(outTradeNo)!.status, 'paid', '兜底回查把订单置为已支付');
assert.equal(getOrder(outTradeNo)!.transactionId, `wx-${outTradeNo}`);
ok('GET /api/payment/query：pending 订单经回查验签后置 paid（兜底路径可用）');

// ---------- 4. 收款方 / 订单号 / 金额：与回调同口径，对不上一律不结算（dev-board#13 评审） ----------
const success = (o: string, over: Record<string, unknown> = {}) => JSON.stringify({
    appid: 'wxnativetest00001', mchid: MCHID, out_trade_no: o, transaction_id: `wx-${o}`, trade_state: 'SUCCESS',
    amount: { total: 100, payer_total: 100, currency: 'CNY' }, payer: { openid: 'o-fake' }, ...over,
});
const viaRoute = async (o: string, over: Record<string, unknown>) => {
    createOrder({ id: o, outTradeNo: o, description: '回查收款方核对', amount: 100, status: 'pending', kind: 'support', channel: 'wxpay', currency: 'CNY' });
    respond = () => ({ body: success(o, over) });
    const res = await queryGET(new NextRequest(`https://www.aiworkdeck.com/api/payment/query?outTradeNo=${o}`));
    return { status: res.status, order: getOrder(o)! };
};
let res = await viaRoute('WXQ-PAYEE-MCH', { mchid: '1999999999' });
assert.notEqual(res.status, 200); assert.equal(res.order.status, 'pending', '别的商户号的回查结果不能结算');
ok('回查：收款商户号不符 → 不结算，订单仍 pending');
res = await viaRoute('WXQ-PAYEE-APP', { appid: 'wxsomeoneelse001' });
assert.notEqual(res.status, 200); assert.equal(res.order.status, 'pending');
ok('回查：AppID 不是我们的 → 不结算');
res = await viaRoute('WXQ-PAYEE-APPAPP', { appid: 'wxapptest0000001' });
assert.equal(res.status, 200); assert.equal(res.order.status, 'paid', 'APP 支付的开放平台 AppID 同样是我们的');
ok('回查：APP 通道 AppID（WXPAY_APP_APPID）→ 正常结算');
res = await viaRoute('WXQ-PAYEE-OTN', { out_trade_no: 'WXQ-SOMETHING-ELSE' });
assert.notEqual(res.status, 200); assert.equal(res.order.status, 'pending');
ok('回查：应答订单号与所查订单不符 → 不结算');
res = await viaRoute('WXQ-AMOUNT', { amount: { total: 99, payer_total: 99, currency: 'CNY' } });
assert.equal(res.status, 409); assert.equal(res.order.status, 'pending', '金额不符留人工核查');
ok('回查：金额与订单不符 → 409 待人工核查，订单仍 pending');

const unpaid = 'WXQ-ROUTE-2';
createOrder({ id: unpaid, outTradeNo: unpaid, description: '回查未支付', amount: 100, status: 'pending', kind: 'support', channel: 'wxpay', currency: 'CNY' });
respond = o => ({ body: JSON.stringify({ appid: 'wxnativetest00001', mchid: MCHID, out_trade_no: o, trade_state: 'NOTPAY', amount: { total: 100 } }) });
await queryGET(new NextRequest(`https://www.aiworkdeck.com/api/payment/query?outTradeNo=${unpaid}`));
assert.equal(getOrder(unpaid)!.status, 'pending', '未支付仍是 pending');
ok('回查结果 NOTPAY → 订单保持 pending');

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`全部通过：${passed} 项`);
