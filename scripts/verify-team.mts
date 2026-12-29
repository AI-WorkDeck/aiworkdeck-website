/**
 * 团队 / 律所 API 验证脚本（dev-board#496，设计稿 §4/§5/§6/§10）。
 *
 * 与 contract-check.mts 同一套路：直接调 route handler，不起 next 服务。
 * 覆盖建队、邀请-接受（含被邀请人当时还没注册）、角色规则、一人一团队、
 * usage 幂等 upsert 与限流、summary 聚合与 savedMinutes、MEMBER 只看自己，
 * 以及 §10 的层级：邀请码加入、律所创建/并入/退出、firm scope 三种视角、
 * 邀请码只对管理者可见、Cookie 会话与 Bearer 同样能进。
 *
 * **按站点跑两遍**（CI 的 contracts 矩阵就是这么跑的）：账号本体大陆站是手机号、
 * 国际站是邮箱（dev-board#778），所以门槛、邀请入参、邀请对象的字段、错误码
 * 全部随 `NEXT_PUBLIC_AWD_SITE` 分叉。断言里凡是涉及这条分叉的都走 `ident` /
 * `IDENT_FIELD` / `identBody()` / `errRequired` 这几个出口，别在断言里写死一边。
 *
 * 必须在一个空目录里执行（data/awd.db 与 users.json 会建在 cwd，与真实数据隔离）：
 *   npm run test:team
 * 或手工：
 *   cd <空目录> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-team.mts
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import assert from 'assert';

const cwd = process.cwd();
console.log('isolated cwd =', cwd);
assert.ok(!fs.existsSync(path.join(cwd, 'package.json')), '必须在隔离目录运行');

// ---------- 0. 隔离数据 ----------
fs.mkdirSync(path.join(cwd, 'data'), { recursive: true });
const createdAt = new Date().toISOString();
const ids = {
    owner: crypto.randomUUID(),
    admin: crypto.randomUUID(),
    member: crypto.randomUUID(),
    outsider: crypto.randomUUID(),
    nophone: crypto.randomUUID(),
    unbound: crypto.randomUUID(),
};
// 账号本体：大陆站手机号、国际站邮箱（lib/phone-policy.ts / lib/mail-policy.ts）。
const MAIL_SITE = process.env.NEXT_PUBLIC_AWD_SITE === 'intl';
const phones = {
    owner: '13800000001',
    admin: '13800000002',
    member: '13800000003',
    outsider: '13800000004',
    nophone: '13800000005', // 大陆站下 nophone 建队前才补绑，见 [2]
    late: '13800000009', // 邀请发出时这个号还没有账号
    tmp: '13800000077', // 只用来测「发出再撤销」
    stranger: '13800000088', // MEMBER 越权邀请时用，不需要真存在
};
const emails = {
    owner: 'tm-owner@test.local',
    admin: 'tm-admin@test.local',
    member: 'tm-member@test.local',
    outsider: 'tm-outsider@test.local',
    nophone: 'tm-nophone@test.local',
    late: 'tm-late@test.local',
    tmp: 'tm-tmp@test.local',
    stranger: 'tm-stranger@test.local',
};
/** 本站的账号本体取值。断言一律用它，不要直接引 phones / emails。 */
const ident = MAIL_SITE ? emails : phones;
/** 邀请对象里承载标识的字段名，另一个字段必须是 null。 */
const IDENT_FIELD = MAIL_SITE ? 'email' : 'phone';
const OTHER_FIELD = MAIL_SITE ? 'phone' : 'email';
/** 邀请 POST 的 body 片段：大陆站 { phone }，国际站 { email }。 */
const identBody = (v: string) => (MAIL_SITE ? { email: v } : { phone: v });
/** 账号本体缺失的错误码；格式非法的错误码。 */
const errRequired = MAIL_SITE ? 'email_required' : 'phone_required';
const errBadIdent = MAIL_SITE ? 'bad_email' : 'bad_phone';
/** 一个一定过不了格式校验的输入。 */
const badIdent = MAIL_SITE ? 'not-an-email' : '123';

/**
 * 种一个「本体已就位」的账号。国际站的邮箱必须带 `emailVerifiedAt`：
 * `findUserByEmail` 只认已验证的邮箱（lib/users.ts），不盖戳的话
 * 「邀请一个已经在别队的人 → 409」那条预检永远查不到人。
 */
function seed(id: string, username: string, key: keyof typeof phones, displayName: string) {
    return MAIL_SITE
        ? { id, username, email: emails[key as keyof typeof emails], emailVerifiedAt: createdAt, passwordHash: '', displayName, createdAt }
        : { id, username, email: '', passwordHash: '', phone: phones[key], displayName, createdAt };
}
fs.writeFileSync(
    path.join(cwd, 'data', 'users.json'),
    JSON.stringify([
        seed(ids.owner, 'tm-owner', 'owner', '所长'),
        seed(ids.admin, 'tm-admin', 'admin', '主任'),
        seed(ids.member, 'tm-member', 'member', '律师甲'),
        seed(ids.outsider, 'tm-outsider', 'outsider', '外人'),
        // nophone：大陆站下先不绑号，[2] 里补绑以验证「绑完就能建队」；
        // 国际站没有「补绑邮箱」这条路——邮箱就是登录本体，登进来就已经有了，
        // 所以直接按已就位来种。
        MAIL_SITE
            ? seed(ids.nophone, 'tm-nophone', 'nophone', '无号者')
            : { id: ids.nophone, username: 'tm-nophone', email: 'np@test.local', passwordHash: 'x:y', displayName: '无号者', createdAt },
        // unbound：两站都**没有**本站的账号本体，专门用来打门槛那几条断言。
        // 大陆站下它有邮箱没手机号，国际站下反过来。
        MAIL_SITE
            ? { id: ids.unbound, username: 'tm-unbound', email: '', passwordHash: 'x:y', phone: '13800000006', displayName: '未绑号者', createdAt }
            : { id: ids.unbound, username: 'tm-unbound', email: 'unbound@test.local', passwordHash: 'x:y', displayName: '未绑号者', createdAt },
    ])
);

const { getDb } = await import('@/lib/db');
const { generateApiKey } = await import('@/lib/api-keys');
const { findOrCreateByEmail, findOrCreateByPhone, bindPhone } = await import('@/lib/users');
const { NextRequest } = await import('next/server');

const teamRoute = await import('@/app/api/account/team/route');
const invitesRoute = await import('@/app/api/account/team/invites/route');
const inviteIdRoute = await import('@/app/api/account/team/invites/[id]/route');
const acceptRoute = await import('@/app/api/account/team/invites/[id]/accept/route');
const memberRoute = await import('@/app/api/account/team/members/[accountId]/route');
const usageRoute = await import('@/app/api/account/team/usage/route');
const consentRoute = await import('@/app/api/account/team/consent/route');
const summaryRoute = await import('@/app/api/account/team/summary/route');
const aliasRoute = await import('@/app/api/account/team/projects/[projectKey]/alias/route');
const joinRoute = await import('@/app/api/account/team/join/route');
const joinCodeRoute = await import('@/app/api/account/team/join-code/regenerate/route');
const firmRoute = await import('@/app/api/account/team/firm/route');
const firmJoinRoute = await import('@/app/api/account/team/firm/join/route');
const firmCodeRoute = await import('@/app/api/account/team/firm/join-code/regenerate/route');
const firmTeamRoute = await import('@/app/api/account/team/firm/teams/[teamId]/route');

let passed = 0;
function ok(name: string) {
    passed++;
    console.log('  PASS', name);
}

const keys = {
    owner: generateApiKey(ids.owner).key!.plaintextKey,
    admin: generateApiKey(ids.admin).key!.plaintextKey,
    member: generateApiKey(ids.member).key!.plaintextKey,
    outsider: generateApiKey(ids.outsider).key!.plaintextKey,
    nophone: generateApiKey(ids.nophone).key!.plaintextKey,
    unbound: generateApiKey(ids.unbound).key!.plaintextKey,
};

interface ReqInit {
    method?: string;
    body?: string;
    headers?: Record<string, string>;
}
const req = (url: string, key?: string, init: ReqInit = {}) =>
    new NextRequest(`http://localhost${url}`, {
        ...init,
        headers: { ...init.headers, ...(key ? { authorization: `Bearer ${key}` } : {}) },
    });
const jreq = (url: string, key: string | undefined, method: string, body: unknown) =>
    req(url, key, {
        method,
        body: JSON.stringify(body),
        headers: { 'content-type': 'application/json' },
    });
const p = <T extends object>(v: T) => ({ params: Promise.resolve(v) });

/* eslint-disable @typescript-eslint/no-explicit-any */
async function read(res: Response, status: number, label: string): Promise<any> {
    const body = await res.json();
    assert.strictEqual(
        res.status,
        status,
        `${label}：期望 ${status}，实际 ${res.status} ${JSON.stringify(body)}`
    );
    return body;
}
async function expectErr(res: Response, status: number, code: string, label: string) {
    const body = await read(res, status, label);
    assert.strictEqual(body.error, code, `${label}：错误码期望 ${code}，实际 ${body.error}`);
}

const today = new Date().toISOString().slice(0, 10);
const dayBefore = (n: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
};
const D0 = today;
const D1 = dayBefore(1);

// ===========================================================================
console.log('\n[1] 鉴权与空态');
// ===========================================================================
{
    await expectErr(
        await teamRoute.GET(req('/api/account/team')),
        401,
        'unauthorized',
        '无 Bearer 的 GET /team'
    );
    ok('无 Bearer → 401 unauthorized');

    const body = await read(await teamRoute.GET(req('/api/account/team', keys.owner)), 200, '空态 GET');
    assert.strictEqual(body.team, null, '还没有团队时 team 必须是 null');
    assert.deepStrictEqual(body.invites, [], '也还没有收到任何邀请');
    ok('无团队 → { team: null, invites: [] }');
}

// ===========================================================================
console.log('\n[2] 创建团队与一人一团队约束');
// ===========================================================================
let teamId = '';
{
    const created = await read(
        await teamRoute.POST(jreq('/api/account/team', keys.owner, 'POST', { name: '测试律所' })),
        200,
        'POST /team'
    );
    teamId = created.team.id;
    assert.strictEqual(created.team.name, '测试律所');
    assert.strictEqual(created.team.ownerAccountId, ids.owner);
    assert.strictEqual(created.team.shareProjectNames, true, '项目名默认共享上云');
    ok('POST /team → 建队，建队者为 OWNER，shareProjectNames 默认 true');

    const view = await read(await teamRoute.GET(req('/api/account/team', keys.owner)), 200, 'GET /team');
    assert.strictEqual(view.myRole, 'OWNER');
    assert.strictEqual(view.myAccountId, ids.owner, 'GET /team 必须回 myAccountId（桌面端「退出团队」靠它定位自己）');
    assert.strictEqual(view.members.length, 1);
    assert.strictEqual(view.members[0].displayName, '所长');
    assert.deepStrictEqual(view.pendingInvites, []);
    assert.strictEqual(view.team.workloadBoardEnabled, false, '看板开关默认关（dev-board#1890）');
    ok('GET /team → { team, myRole, members[], pendingInvites[] }，team.workloadBoardEnabled 默认 false');

    await expectErr(
        await teamRoute.POST(jreq('/api/account/team', keys.owner, 'POST', { name: '第二家' })),
        409,
        'already_in_team',
        '已有团队再建队'
    );
    ok('已有团队再建队 → 409 already_in_team（一人一团队）');

    // 账号本体缺失：建队一律 403，且这道闸排在名称校验之前。
    // 大陆站是 phone_required，国际站是 email_required——两个码分开，因为用户
    // 看到的下一步不同（去绑手机号 / 去用邮箱登录）。
    await expectErr(
        await teamRoute.POST(jreq('/api/account/team', keys.unbound, 'POST', { name: '无号建队' })),
        403,
        errRequired,
        '无账号本体建队'
    );
    ok(`无账号本体建队 → 403 ${errRequired}`);

    if (MAIL_SITE) {
        // 国际站没有「补绑邮箱」这条路（邮箱就是登录本体），nophone 建号即带已验证邮箱。
        ok('国际站无补绑邮箱流程，nophone 建号即带已验证邮箱（跳过补绑断言）');
    } else {
        // nophone 补绑手机号：往后的建队/加入断言都要用到一个已绑号的账号
        const bound = bindPhone(ids.nophone, phones.nophone);
        assert.ok(!bound.error, `绑定手机号应当成功，实际 ${bound.error}`);
        ok('nophone 补绑手机号成功');
    }

    await expectErr(
        await teamRoute.POST(jreq('/api/account/team', keys.nophone, 'POST', { name: '' })),
        400,
        'bad_name',
        '空名建队'
    );
    ok(`本体就位后空团队名 → 400 bad_name（${errRequired} 已经过，走到名称校验）`);
}

// ===========================================================================
console.log('\n[3] 邀请与接受');
// ===========================================================================
let lateInviteId = '';
// 邀请发出时还不存在的那个账号，注册后再补上
let lateId = '';
let lateKey = '';
{
    const invite = async (key: string, who: string, role: string) =>
        read(
            await invitesRoute.POST(
                jreq('/api/account/team/invites', key, 'POST', { ...identBody(who), role })
            ),
            200,
            `邀请 ${who}`
        );

    const a = await invite(keys.owner, ident.admin, 'MEMBER');
    assert.strictEqual(a.invite.teamId, teamId);
    assert.ok(a.invite.expiresAt > a.invite.createdAt, '邀请必须有有效期');
    // 邀请对象按站点带字段：本站那一列有值，另一列必须是 null（迁移 32 的 CHECK）
    assert.strictEqual(
        a.invite[IDENT_FIELD],
        ident.admin,
        `邀请对象必须带 ${IDENT_FIELD}`
    );
    assert.strictEqual(a.invite[OTHER_FIELD], null, `另一站的 ${OTHER_FIELD} 必须是 null`);
    const b = await invite(keys.owner, ident.member, 'MEMBER');
    // 被邀请人此刻还没有账号——邀请挂在账号本体上
    const c = await invite(keys.owner, ident.late, 'MEMBER');
    lateInviteId = c.invite.id;
    ok(`OWNER 可邀请（按 ${IDENT_FIELD}），含尚未注册的标识`);

    await expectErr(
        await invitesRoute.POST(
            jreq('/api/account/team/invites', keys.owner, 'POST', {
                ...identBody(badIdent),
                role: 'MEMBER',
            })
        ),
        400,
        errBadIdent,
        '标识格式非法'
    );
    // 另一站的字段名不被兼容：国际站收 { phone } 等于没给标识
    await expectErr(
        await invitesRoute.POST(
            jreq('/api/account/team/invites', keys.owner, 'POST', {
                [OTHER_FIELD]: ident.member,
                role: 'MEMBER',
            })
        ),
        400,
        errBadIdent,
        '用另一站的字段名邀请'
    );
    await expectErr(
        await invitesRoute.POST(
            jreq('/api/account/team/invites', keys.owner, 'POST', {
                ...identBody(ident.admin),
                role: 'OWNER',
            })
        ),
        400,
        'bad_role',
        '邀请成 OWNER'
    );
    ok(`标识/角色非法 → 400（${errBadIdent} / bad_role）；OWNER 不是可邀请角色`);

    const pending = await read(
        await teamRoute.GET(req('/api/account/team', keys.owner)),
        200,
        'OWNER 看待接受邀请'
    );
    assert.strictEqual(pending.pendingInvites.length, 3);
    ok('pendingInvites 列出 3 条未接受邀请');

    // 无账号本体：连比对都无从比起，单独给 phone_required / email_required，
    // 与「标识对不上」的 forbidden 区分开
    await expectErr(
        await acceptRoute.POST(
            jreq(`/api/account/team/invites/${a.invite.id}/accept`, keys.unbound, 'POST', {}),
            p({ id: a.invite.id })
        ),
        403,
        errRequired,
        '无账号本体接受邀请'
    );
    ok(`无账号本体接受邀请 → 403 ${errRequired}`);

    // 别人的邀请 id 拿到了也进不来：按当前登录人的账号本体匹配
    await expectErr(
        await acceptRoute.POST(
            jreq(`/api/account/team/invites/${a.invite.id}/accept`, keys.outsider, 'POST', {}),
            p({ id: a.invite.id })
        ),
        403,
        'forbidden',
        '拿别人的邀请 id 接受'
    );
    ok('账号本体对不上的人接受邀请 → 403 forbidden');

    for (const [key, inv] of [
        [keys.admin, a],
        [keys.member, b],
    ] as const) {
        const joined = await read(
            await acceptRoute.POST(
                jreq(`/api/account/team/invites/${inv.invite.id}/accept`, key, 'POST', {}),
                p({ id: inv.invite.id })
            ),
            200,
            '接受邀请'
        );
        assert.strictEqual(joined.team.id, teamId);
    }
    ok('本人接受邀请 → 加入团队');

    await expectErr(
        await acceptRoute.POST(
            jreq(`/api/account/team/invites/${a.invite.id}/accept`, keys.admin, 'POST', {}),
            p({ id: a.invite.id })
        ),
        409,
        'invite_accepted',
        '重复接受'
    );
    ok('重复接受同一邀请 → 409 invite_accepted');

    // 被邀请人此时才注册（验证码登录：cn 走 findOrCreateByPhone，intl 走 findOrCreateByEmail）
    const late = MAIL_SITE ? findOrCreateByEmail(emails.late) : findOrCreateByPhone(phones.late);
    assert.strictEqual(late.created, true, '这个标识此前不该存在');
    lateId = late.user.id;
    lateKey = generateApiKey(late.user.id).key!.plaintextKey;
    const lateView = await read(
        await teamRoute.GET(req('/api/account/team', lateKey)),
        200,
        '新注册者看邀请'
    );
    assert.strictEqual(lateView.team, null);
    assert.strictEqual(lateView.invites.length, 1, '注册后应当看到发给这个标识的邀请');
    assert.strictEqual(lateView.invites[0].teamName, '测试律所', '邀请要带团队名，否则用户不知道是谁邀请的');
    await read(
        await acceptRoute.POST(
            jreq(`/api/account/team/invites/${lateInviteId}/accept`, lateKey, 'POST', {}),
            p({ id: lateInviteId })
        ),
        200,
        '注册后接受'
    );
    ok(`邀请时未注册 → 注册后仍可看到并接受（按 ${IDENT_FIELD} 匹配）`);

    // 撤销：先发一条再撤
    const tmp = await invite(keys.owner, ident.tmp, 'MEMBER');
    await read(
        await inviteIdRoute.DELETE(
            req(`/api/account/team/invites/${tmp.invite.id}`, keys.owner, { method: 'DELETE' }),
            p({ id: tmp.invite.id })
        ),
        200,
        '撤销邀请'
    );
    await expectErr(
        await inviteIdRoute.DELETE(
            req(`/api/account/team/invites/${tmp.invite.id}`, keys.owner, { method: 'DELETE' }),
            p({ id: tmp.invite.id })
        ),
        404,
        'invite_not_found',
        '重复撤销'
    );
    ok('撤销邀请 → 删行，再撤 404');

    // 一人一团队：先收到邀请，自己先建了队，再来接受就该被挡
    const forOutsider = await invite(keys.owner, ident.outsider, 'MEMBER');
    await read(
        await teamRoute.POST(jreq('/api/account/team', keys.outsider, 'POST', { name: '外人所' })),
        200,
        '外人自己建队'
    );
    await expectErr(
        await acceptRoute.POST(
            jreq(`/api/account/team/invites/${forOutsider.invite.id}/accept`, keys.outsider, 'POST', {}),
            p({ id: forOutsider.invite.id })
        ),
        409,
        'already_in_team',
        '已有团队者接受邀请'
    );
    await expectErr(
        await invitesRoute.POST(
            jreq('/api/account/team/invites', keys.owner, 'POST', {
                ...identBody(ident.outsider),
                role: 'MEMBER',
            })
        ),
        409,
        'already_in_team',
        '邀请已在别队的人'
    );
    ok('已有团队者接受/被邀请 → 409 already_in_team');
}

// ===========================================================================
console.log('\n[4] usage 幂等 upsert / 上限 / 项目名默认上云');
// ===========================================================================
const db = getDb();
const postUsage = async (key: string, payload: unknown) =>
    usageRoute.POST(jreq('/api/account/team/usage', key, 'POST', payload));
const patchTeam = async (key: string, body: unknown) =>
    teamRoute.PATCH(jreq('/api/account/team', key, 'PATCH', body));
{
    // 看板开关（dev-board#1890）：未入所团队由本队 OWNER/ADMIN 决定，关着时服务端拒收上报。
    await expectErr(
        await postUsage(keys.owner, { date: D0, aiTurns: 1 }),
        403,
        'workload_board_off',
        '看板没开就上报'
    );
    assert.strictEqual(
        (db.prepare('SELECT COUNT(*) n FROM team_usage_daily_device').get() as { n: number }).n,
        0,
        '被拒的上报一行都不该落库'
    );
    ok('看板关着 → POST /usage 403 workload_board_off，不落库');

    await expectErr(
        await patchTeam(keys.member, { workloadBoardEnabled: true }),
        403,
        'forbidden',
        'MEMBER 开看板'
    );
    await expectErr(
        await patchTeam(keys.owner, { name: '不该被改', workloadBoardEnabled: 'yes' }),
        400,
        'bad_workloadBoardEnabled',
        '非布尔的看板开关'
    );
    const unchanged = await read(await teamRoute.GET(req('/api/account/team', keys.owner)), 200, 'GET /team');
    assert.strictEqual(unchanged.team.name, '测试律所', '被拒的 PATCH 不该把同一次带的改名写进去');
    ok('PATCH /team 看板开关：MEMBER 403，非布尔 400 且整个请求不生效');

    const opened = await read(
        await patchTeam(keys.owner, { workloadBoardEnabled: true }),
        200,
        'OWNER 开看板'
    );
    assert.strictEqual(opened.team.workloadBoardEnabled, true);
    const memberSees = await read(await teamRoute.GET(req('/api/account/team', keys.member)), 200, 'GET /team');
    assert.strictEqual(memberSees.team.workloadBoardEnabled, true, '成员的 GET /team 也拿到算好的开关');
    ok('未入所团队：OWNER 可打开看板，GET /team 对全队回 workloadBoardEnabled=true');
    // 统一起算日为最晚同意时刻的次日，后续基础用例回溯建队/开看板时刻以便上报 D0/D1
    const baseEarlier = new Date(Date.now() - 10 * 86_400_000).toISOString();
    db.prepare('UPDATE team SET workload_board_enabled_at = ? WHERE id = ?').run(baseEarlier, teamId);
    db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ?').run(baseEarlier, teamId);
}
{
    // 第一版：故意超上限、带项目名、两个项目
    const first = await read(
        await postUsage(keys.owner, {
            date: D0,
            appStarts: 9,
            activeMinutes: 5000,
            aiTurns: 99,
            agentEditActions: 99,
            projectsCreated: 9,
            projects: [
                { projectKey: 'aaa', label: 'AAA 项目', minutes: 10, aiTurns: 1, editActions: 1 },
                { projectKey: 'zzz', label: 'ZZZ 项目', minutes: 10, aiTurns: 1, editActions: 1 },
            ],
        }),
        200,
        '首次上报'
    );
    assert.strictEqual(first.date, D0);
    assert.strictEqual(first.projects, 2);

    const stored = JSON.parse(
        (db
            .prepare('SELECT payload FROM team_usage_daily_device WHERE accountId = ? AND date = ?')
            .get(ids.owner, D0) as { payload: string }).payload
    );
    assert.strictEqual(stored.activeMinutes, 16 * 60, 'activeMinutes 必须截到 16 小时');
    ok('activeMinutes 超 16 小时 → 截断而不是拒收');

    const labels = db
        .prepare('SELECT projectLabel FROM team_project_daily_device WHERE accountId = ? AND date = ?')
        .all(ids.owner, D0) as Array<{ projectLabel: string | null }>;
    assert.deepStrictEqual(
        labels.map(r => r.projectLabel).sort(),
        ['AAA 项目', 'ZZZ 项目'],
        'shareProjectNames 默认 true 时项目名应当随上报落库'
    );
    ok('shareProjectNames 默认 true → 上报带的项目名直接落库');

    // 第二版：同一天重传，项目从 2 个变 1 个
    await read(
        await postUsage(keys.owner, {
            date: D0,
            appStarts: 2,
            activeMinutes: 120,
            aiTurns: 5,
            agentEditActions: 10,
            projectsCreated: 1,
            projects: [{ projectKey: 'aaa', label: 'AAA 项目', minutes: 60, aiTurns: 3, editActions: 4 }],
        }),
        200,
        '同日重传'
    );
    const dayRows = (
        db
            .prepare('SELECT COUNT(*) AS n FROM team_usage_daily_device WHERE accountId = ? AND date = ?')
            .get(ids.owner, D0) as { n: number }
    ).n;
    const projRows = db
        .prepare('SELECT projectKey FROM team_project_daily_device WHERE accountId = ? AND date = ?')
        .all(ids.owner, D0) as Array<{ projectKey: string }>;
    assert.strictEqual(dayRows, 1, '同一 (accountId, date) 只能有一行');
    assert.deepStrictEqual(projRows.map(r => r.projectKey), ['aaa'], '重传少掉的项目行必须消失');
    ok('同日重传 → 幂等覆盖，项目明细整天替换（zzz 行消失）');

    // 关闭项目名共享后再上报，项目名必须被丢弃
    await read(
        await teamRoute.PATCH(
            jreq('/api/account/team', keys.owner, 'PATCH', { shareProjectNames: false })
        ),
        200,
        'PATCH shareProjectNames'
    );
    await read(
        await postUsage(keys.admin, {
            date: D1,
            appStarts: 1,
            activeMinutes: 60,
            aiTurns: 4,
            agentEditActions: 2,
            projectsCreated: 0,
            unassignedTasks: 2,
            projects: [
                { projectKey: 'aaa', label: 'AAA 项目', minutes: 30, aiTurns: 2, editActions: 1 },
                { projectKey: 'bbb', label: 'BBB 项目', minutes: 30, aiTurns: 2, editActions: 1 },
            ],
        }),
        200,
        'admin 上报'
    );
    await read(
        await postUsage(keys.member, {
            date: D0,
            appStarts: 3,
            activeMinutes: 30,
            aiTurns: 1,
            agentEditActions: 1,
            projectsCreated: 2,
            unassignedTasks: 3,
            projects: [{ projectKey: 'ccc', label: 'CCC 项目', minutes: 30, aiTurns: 1, editActions: 1 }],
        }),
        200,
        'member 上报'
    );
    const dropped = (
        db
            .prepare(
                'SELECT projectLabel FROM team_project_daily_device WHERE accountId = ? AND projectKey = ?'
            )
            .get(ids.admin, 'aaa') as { projectLabel: string | null }
    ).projectLabel;
    assert.strictEqual(dropped, null, 'shareProjectNames=false 后项目名必须被服务端丢弃');
    ok('PATCH shareProjectNames=false → 上报带的项目名不再落库');

    await expectErr(
        await postUsage(keys.owner, { date: '昨天' }),
        400,
        'bad_date',
        '非法日期'
    );
    await expectErr(
        await postUsage(keys.nophone, { date: D0 }),
        404,
        'no_team',
        '无团队者上报'
    );
    ok('日期非法 → 400；无团队者上报 → 404 no_team');
}

// ===========================================================================
console.log('\n[5] summary 聚合与 savedMinutes');
// ===========================================================================
{
    const s = await read(
        await summaryRoute.GET(req('/api/account/team/summary?range=7', keys.owner)),
        200,
        'OWNER summary'
    );
    assert.strictEqual(s.range, 7);
    assert.deepStrictEqual(
        s.kpi,
        {
            activeMembers: 3,
            memberCount: 4,
            appStarts: 6,
            projectsCreated: 3,
            activeMinutes: 210,
            aiTurns: 10,
            // (10*3+5*2) + (2*3+4*2) + (1*3+1*2) = 40 + 14 + 5
            savedMinutes: 59,
            agentEditActions: 13,
            // aaa / bbb / ccc
            activeProjects: 3,
            // admin 2 + member 3（各取最近一次上报的快照）
            unassignedTasks: 5,
        },
        'kpi 聚合'
    );
    assert.deepStrictEqual(s.savedMinutesFormula, { perAgentEdit: 3, perAiTurn: 2 });
    ok('kpi 聚合与 savedMinutes = agentEditActions*3 + aiTurns*2');

    assert.deepStrictEqual(
        s.daily,
        [
            { date: D1, activeMembers: 1, aiTurns: 4, activeMinutes: 60 },
            { date: D0, activeMembers: 2, aiTurns: 6, activeMinutes: 150 },
        ],
        'daily 按日期升序'
    );
    ok('daily 按日聚合、按日期升序');

    const byId = new Map<string, any>(s.members.map((m: any) => [m.accountId, m]));
    assert.strictEqual(s.members.length, 4, '成员表含全部在队成员，包括没数据的');
    assert.deepStrictEqual(
        byId.get(ids.owner),
        {
            accountId: ids.owner,
            displayName: '所长',
            role: 'OWNER',
            title: null,
            activeDays: 1,
            activeMinutes: 120,
            aiTurns: 5,
            agentEditActions: 10,
            projectsCreated: 1,
            lastActiveDate: D0,
            daily: [{ date: D0, activeMinutes: 120 }],
            currentProject: { projectKey: 'aaa', label: 'AAA 项目' },
        },
        'OWNER 行'
    );
    // admin 当天两个项目各 30 分钟：取先出现的那个；shareProjectNames 已关、尚无别名 → label null
    assert.deepStrictEqual(
        byId.get(ids.admin).currentProject,
        { projectKey: 'aaa', label: null },
        '项目名未共享时「正在处理」不得带出上报的项目名'
    );
    assert.deepStrictEqual(byId.get(ids.admin).daily, [{ date: D1, activeMinutes: 60 }]);
    const lateRow = byId.get(lateId);
    assert.strictEqual(lateRow.activeDays, 0);
    assert.deepStrictEqual(lateRow.daily, [], '没上报过的成员 daily 为空数组');
    assert.strictEqual(lateRow.currentProject, null);
    assert.strictEqual(lateRow.lastActiveDate, null, '没上报过的成员 lastActiveDate 必须是 null 而不是 0');
    ok('members 逐人聚合，未上报的成员也在表里');

    const proj = new Map<string, any>(s.projects.map((r: any) => [r.projectKey, r]));
    assert.deepStrictEqual(proj.get('aaa'), {
        projectKey: 'aaa',
        label: 'AAA 项目',
        minutes: 90,
        members: 2,
        aiTurns: 5,
    });
    assert.strictEqual(proj.get('bbb').members, 1);
    assert.strictEqual(proj.get('ccc').minutes, 30);
    assert.strictEqual(s.projects[0].projectKey, 'aaa', '项目按投入时长倒序');
    ok('projects 按 projectKey 跨成员聚合（同一案件在两台机器上聚成一行）');

    // 别名优先于上报带来的项目名
    await read(
        await aliasRoute.PUT(
            jreq('/api/account/team/projects/aaa/alias', keys.owner, 'PUT', { label: '张三诉李四' }),
            p({ projectKey: 'aaa' })
        ),
        200,
        '设别名'
    );
    const s2 = await read(
        await summaryRoute.GET(req('/api/account/team/summary?range=30', keys.owner)),
        200,
        '设别名后'
    );
    assert.strictEqual(s2.range, 30);
    assert.strictEqual(
        s2.projects.find((r: any) => r.projectKey === 'aaa').label,
        '张三诉李四',
        '管理者起的别名要盖过上报带来的项目名'
    );
    assert.deepStrictEqual(
        s2.members.find((m: any) => m.accountId === ids.admin).currentProject,
        { projectKey: 'aaa', label: '张三诉李四' },
        '「正在处理」同样以别名为准'
    );
    ok('PUT alias → 别名优先于上报的项目名（projects 与 members.currentProject 一致）');

    const s3 = await read(
        await summaryRoute.GET(req('/api/account/team/summary?range=abc', keys.owner)),
        200,
        '非法 range'
    );
    assert.strictEqual(s3.range, 7, '非法 range 回落到 7');
    ok('range 非法 → 回落 7（不报错，面板不至于空着）');
}

// ===========================================================================
console.log('\n[6] MEMBER 只看自己');
// ===========================================================================
{
    const s = await read(
        await summaryRoute.GET(req('/api/account/team/summary?range=7', keys.member)),
        200,
        'MEMBER summary'
    );
    assert.strictEqual(s.members.length, 1, 'MEMBER 的成员表只含自己');
    assert.strictEqual(s.members[0].accountId, ids.member);
    assert.deepStrictEqual(
        s.projects.map((r: any) => r.projectKey),
        ['ccc'],
        'MEMBER 的项目表只含自己参与的'
    );
    // kpi/daily 是全队合计（设计稿 §6 只把 members/projects 收窄到本人）
    assert.strictEqual(s.kpi.aiTurns, 10, 'kpi 仍是全队合计');
    ok('MEMBER：members/projects 只含自己，kpi/daily 仍是全队合计');

    const view = await read(
        await teamRoute.GET(req('/api/account/team', keys.member)),
        200,
        'MEMBER GET /team'
    );
    assert.strictEqual(view.members.length, 4, '成员名册对全队可见');
    assert.deepStrictEqual(view.pendingInvites, [], 'MEMBER 看不到待接受邀请');
    ok('MEMBER：看得到成员名册，看不到邀请列表');

    await expectErr(
        await aliasRoute.PUT(
            jreq('/api/account/team/projects/aaa/alias', keys.member, 'PUT', { label: '乱改' }),
            p({ projectKey: 'aaa' })
        ),
        403,
        'forbidden',
        'MEMBER 设别名'
    );
    await expectErr(
        await teamRoute.PATCH(jreq('/api/account/team', keys.member, 'PATCH', { name: '改名' })),
        403,
        'forbidden',
        'MEMBER 改团队'
    );
    await expectErr(
        await invitesRoute.POST(
            jreq('/api/account/team/invites', keys.member, 'POST', {
                ...identBody(ident.stranger),
                role: 'MEMBER',
            })
        ),
        403,
        'forbidden',
        'MEMBER 邀请'
    );
    ok('MEMBER：改团队/邀请/设别名一律 403');
}

// ===========================================================================
console.log('\n[7] 角色规则');
// ===========================================================================
const patchRole = async (key: string, target: string, role: string) =>
    memberRoute.PATCH(
        jreq(`/api/account/team/members/${target}`, key, 'PATCH', { role }),
        p({ accountId: target })
    );
{
    const promoted = await read(await patchRole(keys.owner, ids.admin, 'ADMIN'), 200, 'OWNER 提 ADMIN');
    assert.strictEqual(promoted.member.role, 'ADMIN');
    ok('OWNER 可以把 MEMBER 提成 ADMIN');

    await expectErr(
        await patchRole(keys.admin, ids.owner, 'MEMBER'),
        403,
        'forbidden',
        'ADMIN 改 OWNER'
    );
    ok('ADMIN 改 OWNER → 403');

    // ADMIN 只能动当前是 MEMBER 的人：提得动，提完就动不了了
    await read(await patchRole(keys.admin, ids.member, 'ADMIN'), 200, 'ADMIN 提 MEMBER');
    await expectErr(
        await patchRole(keys.admin, ids.member, 'MEMBER'),
        403,
        'forbidden',
        'ADMIN 降 ADMIN'
    );
    ok('ADMIN 只能动 MEMBER：能提，不能再降（收权只有 OWNER 说了算）');

    await read(await patchRole(keys.owner, ids.member, 'MEMBER'), 200, 'OWNER 降回');
    ok('OWNER 可以降 ADMIN 回 MEMBER');

    await expectErr(
        await patchRole(keys.member, ids.admin, 'MEMBER'),
        403,
        'forbidden',
        'MEMBER 改角色'
    );
    await expectErr(await patchRole(keys.owner, ids.owner, 'MEMBER'), 403, 'forbidden', 'OWNER 自降');
    await expectErr(await patchRole(keys.owner, ids.admin, 'OWNER'), 400, 'bad_role', '提成 OWNER');
    await expectErr(
        await patchRole(keys.owner, crypto.randomUUID(), 'MEMBER'),
        404,
        'member_not_found',
        '改不在队里的人'
    );
    await expectErr(
        await patchRole(keys.owner, ids.outsider, 'MEMBER'),
        404,
        'member_not_found',
        '改别队的人'
    );
    ok('MEMBER 改角色 403 / OWNER 不可被降 403 / 提成 OWNER 400 / 队外人 404');
}

// ===========================================================================
console.log('\n[7b] 职务（迁移 46）');
// ===========================================================================
const patchMember = async (key: string, target: string, body: Record<string, unknown>) =>
    memberRoute.PATCH(
        jreq(`/api/account/team/members/${target}`, key, 'PATCH', body),
        p({ accountId: target })
    );
{
    const r1 = await read(await patchMember(keys.owner, ids.owner, { title: '  合伙人 ' }), 200, 'OWNER 给自己设职务');
    assert.strictEqual(r1.member.title, '合伙人', '职务两端空白要去掉');
    assert.strictEqual(r1.member.role, 'OWNER', '只改职务不动角色');
    const r2 = await read(await patchMember(keys.admin, ids.owner, { title: '主任' }), 200, 'ADMIN 改 OWNER 职务');
    assert.strictEqual(r2.member.title, '主任');
    ok('OWNER/ADMIN 可以给任何人（含 OWNER）设职务——职务不是权限');

    // 同时带 title 与 role：角色那步被拒时职务不能已经改掉（同一事务）
    await expectErr(
        await patchMember(keys.admin, ids.owner, { title: '半截修改', role: 'MEMBER' }),
        403,
        'forbidden',
        'ADMIN 同时改 OWNER 的职务与角色'
    );
    const afterReject = await read(await teamRoute.GET(req('/api/account/team', keys.owner)), 200, 'GET /team');
    assert.strictEqual(afterReject.members.find((m: any) => m.accountId === ids.owner).title, '主任', '被拒的请求不得留下半截职务修改');
    ok('title+role 同传、角色被拒 → 整体回滚，职务不变');

    await expectErr(await patchMember(keys.member, ids.member, { title: '合伙人' }), 403, 'forbidden', 'MEMBER 自封职务');
    await expectErr(await patchMember(keys.owner, ids.member, { title: '律'.repeat(31) }), 400, 'bad_title', '职务超长');
    await expectErr(await patchMember(keys.owner, ids.member, { title: 42 }), 400, 'bad_title', '职务非字符串');
    await expectErr(await patchMember(keys.owner, ids.member, {}), 400, 'bad_request', '空 PATCH');
    ok('MEMBER 设职务 403 / 超长或非字符串 400 bad_title / 空 PATCH 400');

    const both = await read(
        await patchMember(keys.owner, ids.member, { title: '律师助理', role: 'MEMBER' }),
        200,
        '同时改职务与角色'
    );
    assert.strictEqual(both.member.title, '律师助理', '同传时返回的成员行带新职务');
    const view = await read(await teamRoute.GET(req('/api/account/team', keys.member)), 200, 'GET /team');
    assert.strictEqual(view.members.find((m: any) => m.accountId === ids.member).title, '律师助理');
    const s = await read(
        await summaryRoute.GET(req('/api/account/team/summary?range=7', keys.owner)),
        200,
        'summary 带职务'
    );
    assert.strictEqual(s.members.find((m: any) => m.accountId === ids.owner).title, '主任');
    ok('职务出现在 GET /team 名册与 summary.members');

    const cleared = await read(await patchMember(keys.owner, ids.owner, { title: '' }), 200, '清除职务');
    assert.strictEqual(cleared.member.title, null, '空串 = 清除');
    ok('title 传空串 → 清除为 null');
}

// ===========================================================================
console.log('\n[8] 移除与退出');
// ===========================================================================
const del = async (key: string, target: string) =>
    memberRoute.DELETE(
        req(`/api/account/team/members/${target}`, key, { method: 'DELETE' }),
        p({ accountId: target })
    );
{
    await expectErr(await del(keys.owner, ids.owner), 403, 'owner_cannot_leave', 'OWNER 退出');
    ok('OWNER 退出 → 403 owner_cannot_leave');

    await expectErr(await del(keys.member, ids.admin), 403, 'forbidden', 'MEMBER 移除别人');
    ok('MEMBER 移除他人 → 403');

    await read(await del(keys.member, ids.member), 200, 'MEMBER 自己退出');
    const after = await read(
        await teamRoute.GET(req('/api/account/team', keys.owner)),
        200,
        '退出后名册'
    );
    assert.strictEqual(after.members.length, 3);
    ok('MEMBER 本人退出 → 成功');

    // 退队的人的历史数据不删：那几天的产出仍然是团队当期的
    const s = await read(
        await summaryRoute.GET(req('/api/account/team/summary?range=7', keys.owner)),
        200,
        '退队后 summary'
    );
    assert.strictEqual(s.kpi.aiTurns, 10, '退队不该让历史 KPI 缩水');
    assert.strictEqual(s.kpi.memberCount, 3);
    assert.strictEqual(s.members.length, 3, '成员表只列在队的人');
    ok('退队后历史数据保留，成员表只列在队的人');

    await read(await del(keys.owner, lateId), 200, 'OWNER 移除 MEMBER');
    await expectErr(await del(keys.admin, ids.owner), 403, 'forbidden', 'ADMIN 移除 OWNER');
    ok('OWNER 可移除成员；ADMIN 移不动 OWNER');
}

// ===========================================================================
console.log('\n[9] 上报 body 上限与限流');
// ===========================================================================
{
    const { USAGE_RATE_LIMIT_PER_MINUTE } = await import('@/lib/team');
    const big = { date: D0, junk: 'x'.repeat(70 * 1024) };
    await expectErr(await postUsage(keys.outsider, big), 413, 'payload_too_large', '超 64KB');
    ok('body > 64KB → 413 payload_too_large');

    // 同一 accountId 每分钟 USAGE_RATE_LIMIT_PER_MINUTE 次（上面那次 413 已经占掉 1 个）
    let limited = 0;
    for (let i = 0; i < USAGE_RATE_LIMIT_PER_MINUTE + 2; i++) {
        const res = await postUsage(keys.outsider, { date: D0, aiTurns: 1 });
        if (res.status === 429) limited++;
    }
    assert.ok(
        limited >= 2,
        `每分钟第 ${USAGE_RATE_LIMIT_PER_MINUTE + 1} 次起必须被限流，实际被限 ${limited} 次`
    );
    ok(`同 accountId 每分钟 ≤ ${USAGE_RATE_LIMIT_PER_MINUTE} 次 → 超出被 429（本轮被限 ${limited} 次）`);
}

// ===========================================================================
console.log('\n[10] 团队邀请码');
// ===========================================================================
let teamCode = '';
{
    const view = await read(
        await teamRoute.GET(req('/api/account/team', keys.owner)),
        200,
        'OWNER 看邀请码'
    );
    teamCode = view.joinCode;
    assert.match(teamCode, /^[23456789A-HJ-NP-Z]{8}$/, `邀请码必须是 8 位去混淆大写码，实际 ${teamCode}`);
    ok(`OWNER 拿得到 8 位团队邀请码（${teamCode}）`);

    const adminView = await read(
        await teamRoute.GET(req('/api/account/team', keys.admin)),
        200,
        'ADMIN 看邀请码'
    );
    assert.strictEqual(adminView.joinCode, teamCode, 'ADMIN 也是管理者，看得到同一个码');
    ok('ADMIN 也能看到邀请码');

    // 无账号本体：哪怕码是对的也进不来，这道闸排在「码对不对」之前
    await expectErr(
        await joinRoute.POST(jreq('/api/account/team/join', keys.unbound, 'POST', { code: teamCode })),
        403,
        errRequired,
        '无账号本体用码加入'
    );
    ok(`无账号本体凭码加入 → 403 ${errRequired}（排在码校验之前）`);

    // 用「此刻没有团队」的账号试错码：joinByCode 有意先判「我已经有队了」再判码，
    // 已有团队的人试码只会拿到 409，测不出 bad_code 这条。
    await expectErr(
        await joinRoute.POST(jreq('/api/account/team/join', keys.member, 'POST', { code: 'AAAAAAAA' })),
        404,
        'bad_code',
        '错码加入'
    );
    await expectErr(
        await joinRoute.POST(jreq('/api/account/team/join', keys.member, 'POST', { code: 'abc' })),
        404,
        'bad_code',
        '长度不对的码'
    );
    ok('错码 / 长度不对 → 404 bad_code');

    await expectErr(
        await joinRoute.POST(jreq('/api/account/team/join', keys.outsider, 'POST', { code: 'AAAAAAAA' })),
        409,
        'already_in_team',
        '已有团队者试错码'
    );
    ok('已有团队者试码 → 一律 409，不泄露码存不存在');

    await expectErr(
        await joinRoute.POST(jreq('/api/account/team/join', keys.owner, 'POST', { code: teamCode })),
        409,
        'already_in_team',
        '已有团队者用码加入'
    );
    ok('已有团队者用码加入 → 409 already_in_team');

    // 大小写与空格都规范化掉：这个码是要被人抄在纸上、念在电话里的
    const joined = await read(
        await joinRoute.POST(
            jreq('/api/account/team/join', keys.member, 'POST', { code: ` ${teamCode.toLowerCase()} ` })
        ),
        200,
        '按码加入'
    );
    assert.strictEqual(joined.team.id, teamId);
    const memberView = await read(
        await teamRoute.GET(req('/api/account/team', keys.member)),
        200,
        'MEMBER 视角'
    );
    assert.strictEqual(memberView.myRole, 'MEMBER', '凭码加入一律是 MEMBER');
    assert.strictEqual(memberView.joinCode, undefined, 'MEMBER 不该看得到邀请码');
    ok('按码加入（大小写/空格规范化）→ 角色 MEMBER，且看不到邀请码');

    await expectErr(
        await joinCodeRoute.POST(req('/api/account/team/join-code/regenerate', keys.member, { method: 'POST' })),
        403,
        'forbidden',
        'MEMBER 重置邀请码'
    );
    ok('MEMBER 重置邀请码 → 403');

    const regen = await read(
        await joinCodeRoute.POST(req('/api/account/team/join-code/regenerate', keys.owner, { method: 'POST' })),
        200,
        '重置邀请码'
    );
    assert.notStrictEqual(regen.joinCode, teamCode, '重置后必须换一个码');
    await expectErr(
        await joinRoute.POST(jreq('/api/account/team/join', lateKey, 'POST', { code: teamCode })),
        404,
        'bad_code',
        '旧码'
    );
    teamCode = regen.joinCode;
    ok('重置后旧码立即失效');
}

// ===========================================================================
console.log('\n[11] 律所：创建 / 并入 / 改名 / 退出');
// ===========================================================================
let firmCode = '';
let subTeamId = '';
{
    // 子团队：另一个账号自己的队。用 nophone 而不是 outsider——outsider 的上报
    // 限流桶在 [9] 里已经打满，拿它做 usage 会被 429。
    // nophone 的账号本体在 [2] 之后是就位的（cn 补绑手机号 / intl 建号即带邮箱），
    // 这次建队成功也顺带证明了「无本体 403，本体就位后可以正常建队」。
    const subTeam = await read(
        await teamRoute.POST(jreq('/api/account/team', keys.nophone, 'POST', { name: '分所团队' })),
        200,
        '建子团队'
    );
    subTeamId = subTeam.team.id;
    assert.strictEqual(subTeam.team.firmId, null, '新建团队默认不属于任何律所');
    ok('新建团队 firmId 默认 null');

    await expectErr(
        await firmRoute.POST(jreq('/api/account/team/firm', keys.admin, 'POST', { name: '某某律所' })),
        403,
        'forbidden',
        'ADMIN 建律所'
    );
    ok('ADMIN 建律所 → 403（改团队归属只有 OWNER 能做）');

    const firm = await read(
        await firmRoute.POST(jreq('/api/account/team/firm', keys.owner, 'POST', { name: '某某律师事务所' })),
        200,
        '建律所'
    );
    assert.strictEqual(firm.firm.headTeamId, teamId, '建所的团队就是总部团队');
    ok('团队 OWNER 建律所 → 本队成为总部团队');

    await expectErr(
        await firmRoute.POST(jreq('/api/account/team/firm', keys.owner, 'POST', { name: '第二家所' })),
        409,
        'already_in_firm',
        '已入所再建所'
    );
    ok('已入所再建所 → 409 already_in_firm');

    const headView = await read(
        await teamRoute.GET(req('/api/account/team', keys.owner)),
        200,
        '总部 OWNER 视角'
    );
    assert.strictEqual(headView.firm.isHead, true);
    assert.strictEqual(headView.firm.name, '某某律师事务所');
    assert.strictEqual(headView.firm.teams.length, 1);
    assert.strictEqual(headView.firm.teams[0].id, teamId);
    assert.strictEqual(headView.firm.teams[0].isHead, true);
    assert.strictEqual(headView.firm.teams[0].memberCount, 3, '总部团队此刻 3 个人');
    firmCode = headView.firm.joinCode;
    assert.match(firmCode, /^[23456789A-HJ-NP-Z]{8}$/, '律所邀请码同样是 8 位去混淆大写码');
    ok('GET /team 的 firm：isHead / teams[] / 律所邀请码（总部 OWNER 可见）');

    const memberFirmView = await read(
        await teamRoute.GET(req('/api/account/team', keys.member)),
        200,
        '总部 MEMBER 视角'
    );
    assert.strictEqual(memberFirmView.firm.joinCode, undefined, 'MEMBER 看不到律所邀请码');
    assert.strictEqual(memberFirmView.firm.teams.length, 1, '所内团队列表对全所可见');
    ok('MEMBER 看得到律所与团队列表，看不到律所邀请码');

    await expectErr(
        await firmJoinRoute.POST(
            jreq('/api/account/team/firm/join', keys.nophone, 'POST', { code: 'ZZZZZZZZ' })
        ),
        404,
        'bad_code',
        '错的律所码'
    );
    ok('错的律所邀请码 → 404 bad_code');

    const joinedFirm = await read(
        await firmJoinRoute.POST(
            jreq('/api/account/team/firm/join', keys.nophone, 'POST', { code: firmCode })
        ),
        200,
        '并入律所'
    );
    assert.strictEqual(joinedFirm.firm.headTeamId, teamId);
    const subView = await read(
        await teamRoute.GET(req('/api/account/team', keys.nophone)),
        200,
        '子团队视角'
    );
    assert.strictEqual(subView.firm.isHead, false);
    assert.strictEqual(subView.firm.joinCode, undefined, '子团队的 OWNER 也不该拿到律所邀请码');
    assert.strictEqual(subView.firm.teams.length, 2);
    assert.strictEqual(subView.firm.teams[0].isHead, true, '总部排在最前');
    ok('团队 OWNER 凭码并入律所 → teams[] 两个队，子团队拿不到律所码');

    await expectErr(
        await firmRoute.PATCH(jreq('/api/account/team/firm', keys.nophone, 'PATCH', { name: '改名试试' })),
        403,
        'forbidden',
        '子团队 OWNER 改所名'
    );
    ok('子团队 OWNER 改所名 → 403（律所的事只有总部说了算）');

    const renamed = await read(
        await firmRoute.PATCH(jreq('/api/account/team/firm', keys.admin, 'PATCH', { name: '某某（上海）律师事务所' })),
        200,
        '总部 ADMIN 改所名'
    );
    assert.strictEqual(renamed.firm.name, '某某（上海）律师事务所');
    ok('总部 ADMIN 可改所名');

    await expectErr(
        await firmCodeRoute.POST(
            req('/api/account/team/firm/join-code/regenerate', keys.nophone, { method: 'POST' })
        ),
        403,
        'forbidden',
        '子团队重置律所码'
    );
    const firmRegen = await read(
        await firmCodeRoute.POST(
            req('/api/account/team/firm/join-code/regenerate', keys.owner, { method: 'POST' })
        ),
        200,
        '总部重置律所码'
    );
    assert.notStrictEqual(firmRegen.joinCode, firmCode);
    firmCode = firmRegen.joinCode;
    ok('律所邀请码：子团队重置不了，总部重置后换码');
}

// ===========================================================================
console.log('\n[11b] 律所级看板开关（dev-board#1890）');
// ===========================================================================
const patchFirm = async (key: string, body: unknown) =>
    firmRoute.PATCH(jreq('/api/account/team/firm', key, 'PATCH', body));
{
    // 总部团队入所前自己的开关是开的（[4]），入所后改由律所开关决定，律所默认关
    const headView = await read(await teamRoute.GET(req('/api/account/team', keys.owner)), 200, 'GET /team');
    assert.strictEqual(headView.team.workloadBoardEnabled, false, '入所后看律所的开关，不看本队的');
    await expectErr(
        await postUsage(keys.admin, { date: D0, aiTurns: 1 }),
        403,
        'workload_board_off',
        '律所没开时上报'
    );
    ok('入所团队：GET /team 回律所开关（默认关），上报 403 workload_board_off');

    await expectErr(
        await patchTeam(keys.owner, { workloadBoardEnabled: true }),
        409,
        'firm_managed',
        '入所团队改本队开关'
    );
    await expectErr(
        await patchTeam(keys.nophone, { workloadBoardEnabled: false }),
        409,
        'firm_managed',
        '子团队改本队开关'
    );
    ok('入所团队 PATCH /team {workloadBoardEnabled} → 409 firm_managed');

    await expectErr(
        await patchFirm(keys.nophone, { workloadBoardEnabled: true }),
        403,
        'forbidden',
        '子团队 OWNER 开律所看板'
    );
    await expectErr(
        await patchFirm(keys.member, { workloadBoardEnabled: true }),
        403,
        'forbidden',
        '总部 MEMBER 开律所看板'
    );
    await expectErr(
        await patchFirm(keys.owner, { workloadBoardEnabled: 1 }),
        400,
        'bad_workloadBoardEnabled',
        '非布尔的律所看板开关'
    );
    const stillOff = await read(await teamRoute.GET(req('/api/account/team', keys.nophone)), 200, 'GET /team');
    assert.strictEqual(stillOff.team.workloadBoardEnabled, false);
    ok('PATCH /team/firm 看板开关：子团队 OWNER 403、总部 MEMBER 403、非布尔 400');

    const opened = await read(
        await patchFirm(keys.admin, { workloadBoardEnabled: true }),
        200,
        '总部 ADMIN 开律所看板'
    );
    assert.strictEqual(opened.firm.workloadBoardEnabled, true);
    for (const key of [keys.owner, keys.member, keys.nophone]) {
        const v = await read(await teamRoute.GET(req('/api/account/team', key)), 200, 'GET /team');
        assert.strictEqual(v.team.workloadBoardEnabled, true, '律所开关对所内每个团队、每个人都生效');
    }
    ok('总部 ADMIN 打开律所看板 → 所内各团队 GET /team 都回 true');
}

// ===========================================================================
console.log('\n[12] 退出律所与「总部不可退」');
// ===========================================================================
const leaveFirm = async (key: string, target: string) =>
    firmTeamRoute.DELETE(
        req(`/api/account/team/firm/teams/${target}`, key, { method: 'DELETE' }),
        p({ teamId: target })
    );
{
    await expectErr(await leaveFirm(keys.owner, teamId), 403, 'head_cannot_leave', '总部退出');
    await expectErr(await leaveFirm(keys.nophone, teamId), 403, 'head_cannot_leave', '子团队踢总部');
    ok('总部团队不可退出、也踢不掉 → 403 head_cannot_leave');

    await expectErr(await leaveFirm(keys.member, subTeamId), 403, 'forbidden', 'MEMBER 移团队');
    ok('总部的 MEMBER 移不动团队 → 403');

    await read(await leaveFirm(keys.nophone, subTeamId), 200, '子团队 OWNER 自退');
    const afterLeave = await read(
        await teamRoute.GET(req('/api/account/team', keys.nophone)),
        200,
        '退所后'
    );
    assert.strictEqual(afterLeave.firm, null, '退所后 firm 必须回 null');
    assert.strictEqual(afterLeave.team.firmId, null);
    ok('子团队 OWNER 可自行退出律所');

    // 再并回来，后面的 firm scope 统计要两个队
    await read(
        await firmJoinRoute.POST(
            jreq('/api/account/team/firm/join', keys.nophone, 'POST', { code: firmCode })
        ),
        200,
        '重新并入'
    );
    const subEarlier = new Date(Date.now() - 10 * 86_400_000).toISOString();
    db.prepare('UPDATE team SET firm_joined_at = ? WHERE id = ?').run(subEarlier, subTeamId);
    db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ?').run(subEarlier, subTeamId);
    db.prepare('UPDATE firm SET workload_board_enabled_at = ?').run(subEarlier);
    ok('重置后的律所码可用（重新并入）');
}

// ===========================================================================
console.log('\n[13] summary 的 scope=firm 三种视角');
// ===========================================================================
{
    const sum = async (key: string, query: string) =>
        read(
            await summaryRoute.GET(req(`/api/account/team/summary?${query}`, key)),
            200,
            `summary ${query}`
        );

    // 子团队刚并入律所：未重新同意前上报 403，带上当前 consentEpoch 重新同意后上报成功
    const subTeamView = await read(await teamRoute.GET(req('/api/account/team', keys.nophone)), 200, '子团队 GET /team');
    assert.strictEqual(subTeamView.memberConsentRequired, true, '并入律所后须重新同意');
    await expectErr(
        await usageRoute.POST(
            jreq('/api/account/team/usage', keys.nophone, 'POST', {
                date: D0,
                aiTurns: 7,
                activeMinutes: 60,
            })
        ),
        403,
        'firm_reconsent_required',
        '子团队并入律所未重新同意前上报'
    );
    await read(
        await usageRoute.POST(
            jreq('/api/account/team/usage', keys.nophone, 'POST', {
                date: D0,
                consentEpoch: subTeamView.team.consentEpoch,
                aiTurns: 7,
                activeMinutes: 60,
                appStarts: 1,
                projectsCreated: 1,
                projects: [{ projectKey: 'subkey', minutes: 60, aiTurns: 7 }],
            })
        ),
        200,
        '子团队重新同意后上报'
    );

    const teamScope = await sum(keys.owner, 'range=7&scope=team');
    assert.strictEqual(teamScope.scope, 'team');
    assert.strictEqual(teamScope.teams, undefined, 'scope=team 不该带 teams[]');
    assert.strictEqual(teamScope.kpi.memberCount, 3, '本团队 3 个人');

    const firmScope = await sum(keys.owner, 'range=7&scope=firm');
    assert.strictEqual(firmScope.scope, 'firm');
    assert.strictEqual(
        firmScope.kpi.aiTurns,
        teamScope.kpi.aiTurns + 7,
        '全所 KPI = 本团队 + 子团队'
    );
    assert.strictEqual(firmScope.kpi.memberCount, 4, '全所人数 = 3 + 1');
    assert.strictEqual(firmScope.members.length, 4, '总部管理者看得到全所成员明细');
    assert.ok(
        firmScope.projects.some((x: any) => x.projectKey === 'subkey'),
        '总部管理者看得到子团队的项目'
    );
    assert.strictEqual(firmScope.teams.length, 2, '总部管理者拿得到 teams[]');
    const sub = firmScope.teams.find((x: any) => x.teamId === subTeamId);
    assert.strictEqual(sub.id, subTeamId, 'teams[] 带 id（桌面端按 id 键行）');
    assert.strictEqual(sub.isHead, false);
    assert.strictEqual(sub.aiTurns, 7);
    assert.strictEqual(sub.memberCount, 1, 'teams[] 带在册人数（桌面端「各团队」表读 memberCount）');
    const headRow = firmScope.teams.find((x: any) => x.teamId !== subTeamId);
    assert.strictEqual(headRow.memberCount, 3, '总部团队在册 3 人');
    assert.strictEqual(sub.activeMinutes, 60);
    assert.strictEqual(sub.activeMembers, 1);
    assert.strictEqual(sub.projectsCreated, 1);
    ok('总部 OWNER + scope=firm → 全所 KPI/成员/项目 + 按团队合计 teams[]');

    const subManager = await sum(keys.nophone, 'range=7&scope=firm');
    assert.strictEqual(subManager.kpi.aiTurns, firmScope.kpi.aiTurns, '子团队管理者也拿全所 KPI 合计');
    assert.strictEqual(subManager.members.length, 1, '但成员明细只有本团队');
    assert.strictEqual(subManager.projects.length, 1, '项目明细也只有本团队');
    assert.strictEqual(subManager.projects[0].projectKey, 'subkey');
    assert.strictEqual(subManager.teams, undefined, '子团队管理者没有 teams[]');
    ok('子团队 OWNER + scope=firm → 全所 KPI 合计 + 只有本团队明细');

    const memberScope = await sum(keys.member, 'range=7&scope=firm');
    assert.strictEqual(memberScope.kpi.aiTurns, firmScope.kpi.aiTurns, 'MEMBER 也拿全所 KPI 合计');
    assert.strictEqual(memberScope.members.length, 1, 'MEMBER 只看得到自己');
    assert.strictEqual(memberScope.members[0].accountId, ids.member);
    assert.strictEqual(memberScope.teams, undefined, 'MEMBER 没有 teams[]');
    ok('MEMBER + scope=firm → 全所 KPI 合计 + 只有自己');

    // 没入所的团队要不到全所口径
    await read(
        await teamRoute.POST(jreq('/api/account/team', lateKey, 'POST', { name: '孤零零团队' })),
        200,
        '建无所团队'
    );
    await expectErr(
        await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', lateKey)),
        404,
        'no_firm',
        '未入所要全所口径'
    );
    ok('未入所的团队请求 scope=firm → 404 no_firm');

    await expectErr(
        await patchFirm(lateKey, { workloadBoardEnabled: true }),
        404,
        'no_firm',
        '未入所改律所开关'
    );
    ok('未入所的团队 PATCH /team/firm {workloadBoardEnabled} → 404 no_firm');

    const bogus = await sum(keys.owner, 'range=7&scope=whatever');
    assert.strictEqual(bogus.scope, 'team', '非法 scope 回落到 team');
    ok('非法 scope → 回落 team（展示选项不报错）');
}

// ===========================================================================
console.log('\n[13b] 看板关掉：旧数据保留但不展示，再打开照常（dev-board#1890）');
// ===========================================================================
{
    const sum = async (key: string, query: string) =>
        read(
            await summaryRoute.GET(req(`/api/account/team/summary?${query}`, key)),
            200,
            `summary ${query}`
        );
    const before = await sum(keys.owner, 'range=7&scope=firm');
    const beforeTeam = await sum(keys.owner, 'range=7&scope=team');
    assert.ok(before.kpi.activeMinutes > 0, '前提：关之前看板上有工时');
    const stored = () =>
        (db.prepare('SELECT COUNT(*) n FROM team_usage_daily_device').get() as { n: number }).n +
        (db.prepare('SELECT COUNT(*) n FROM team_project_daily_device').get() as { n: number }).n;
    const storedBefore = stored();

    await read(await patchFirm(keys.owner, { workloadBoardEnabled: false }), 200, '总部 OWNER 关律所看板');

    for (const [key, query] of [
        [keys.owner, 'range=7&scope=firm'],
        [keys.owner, 'range=7&scope=team'],
        [keys.nophone, 'range=7&scope=firm'],
        [keys.member, 'range=30&scope=team'],
    ] as const) {
        const s = await sum(key, query);
        assert.strictEqual(s.kpi.activeMinutes, 0, `${query}：关着时不出工时`);
        assert.strictEqual(s.kpi.aiTurns, 0, `${query}：关着时不出任何上报数据`);
        assert.strictEqual(s.kpi.activeMembers, 0);
        assert.deepStrictEqual(s.daily, []);
        assert.deepStrictEqual(s.projects, []);
        assert.ok(s.members.length > 0, `${query}：名册照常`);
        for (const m of s.members) {
            assert.deepStrictEqual(m.daily, [], `${query}：members[].daily 为空`);
            assert.strictEqual(m.activeMinutes, 0);
            assert.strictEqual(m.currentProject, null);
        }
        for (const t of s.teams ?? []) assert.strictEqual(t.activeMinutes, 0, 'teams[] 也不出工时');
    }
    ok('看板关 → summary（team/firm，管理者/子团队/MEMBER）不出工时与任何上报数据，名册照常');

    await expectErr(
        await postUsage(keys.admin, { date: D0, aiTurns: 1 }),
        403,
        'workload_board_off',
        '关掉后上报'
    );
    assert.strictEqual(stored(), storedBefore, '关掉看板不删旧数据，被拒的上报也不落库');
    ok('看板关 → 上报 403，库里旧数据一行不少');

    await read(await patchFirm(keys.owner, { workloadBoardEnabled: true }), 200, '重新打开');
    assert.deepStrictEqual(await sum(keys.owner, 'range=7&scope=firm'), before, '重新打开后全所 summary 与关之前一致');
    assert.deepStrictEqual(await sum(keys.owner, 'range=7&scope=team'), beforeTeam, '本队 summary 也一致');
    ok('看板重新打开 → 旧数据原样回到 summary');
}

// ===========================================================================
console.log('\n[14] Cookie 会话与 Bearer 同样能进');
// ===========================================================================
{
    const { createSession } = await import('@/lib/sessions');
    const { token } = createSession(ids.owner);
    const cookieReq = (url: string) => req(url, undefined, { headers: { cookie: `awd_session=${token}` } });

    const view = await read(await teamRoute.GET(cookieReq('/api/account/team')), 200, 'Cookie GET /team');
    assert.strictEqual(view.myAccountId, ids.owner, 'Cookie 会话必须解析成会话本人');
    assert.strictEqual(view.joinCode, teamCode, '账户页也要拿得到邀请码');
    ok('awd_session Cookie → GET /api/account/team 通过');

    const s = await read(
        await summaryRoute.GET(cookieReq('/api/account/team/summary?range=7&scope=firm')),
        200,
        'Cookie summary'
    );
    assert.strictEqual(s.scope, 'firm');
    ok('awd_session Cookie → GET /summary?scope=firm 通过');

    // Bearer 优先：同一个请求里两种凭据都在时，以 Bearer 为准
    const both = await read(
        await teamRoute.GET(
            req('/api/account/team', keys.nophone, { headers: { cookie: `awd_session=${token}` } })
        ),
        200,
        'Bearer + Cookie'
    );
    assert.strictEqual(both.myAccountId, ids.nophone, 'Bearer 必须压过 Cookie');
    ok('Bearer 与 Cookie 同时在场 → 以 Bearer 为准');

    await expectErr(
        await teamRoute.GET(req('/api/account/team', undefined, { headers: { cookie: 'awd_session=deadbeef' } })),
        401,
        'unauthorized',
        '假 Cookie'
    );
    ok('无效 Cookie → 401 unauthorized');
}

// ===========================================================================
console.log('\n[15] 总部移除子团队');
// ===========================================================================
{
    // 放在最后：把子团队摘出去之后，上面那些 firm scope 的口径就不成立了
    await read(await leaveFirm(keys.owner, subTeamId), 200, '总部移除子团队');
    const after = await read(
        await teamRoute.GET(req('/api/account/team', keys.nophone)),
        200,
        '被移除后'
    );
    assert.strictEqual(after.firm, null, '被移出后 firm 回 null');
    const head = await read(
        await teamRoute.GET(req('/api/account/team', keys.owner)),
        200,
        '总部视角'
    );
    assert.strictEqual(head.firm.teams.length, 1, '所里只剩总部团队');
    // 移出不删使用数据：那几天的产出仍然发生过（与退队同一口径）
    const s2 = await read(
        await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', keys.owner)),
        200,
        '移除后全所 summary'
    );
    assert.strictEqual(s2.kpi.memberCount, 3, '全所只剩总部团队的 3 个人');
    ok('总部 OWNER/ADMIN 可把子团队移出律所');
}

// ===========================================================================
console.log('\n[16] 移除之后旧邀请码作废');
// ===========================================================================
{
    const person = (phone: string, email: string) => {
        const user = MAIL_SITE ? findOrCreateByEmail(email).user : findOrCreateByPhone(phone).user;
        return { id: user.id, key: generateApiKey(user.id).key!.plaintextKey, ident: MAIL_SITE ? email : phone };
    };
    const view = async (key: string) =>
        read(await teamRoute.GET(req('/api/account/team', key)), 200, 'GET /team');
    const join = (key: string, code: string) =>
        joinRoute.POST(jreq('/api/account/team/join', key, 'POST', { code }));
    const joinFirm = (key: string, code: string) =>
        firmJoinRoute.POST(jreq('/api/account/team/firm/join', key, 'POST', { code }));
    const invite = async (to: string, role: string) =>
        (await read(
            await invitesRoute.POST(jreq('/api/account/team/invites', keys.owner, 'POST', { ...identBody(to), role })),
            200,
            '发邀请'
        )).invite.id as string;
    const accept = (key: string, id: string) =>
        acceptRoute.POST(jreq(`/api/account/team/invites/${id}/accept`, key, 'POST', {}), p({ id }));
    const setRole = async (target: string, role: string) =>
        read(
            await memberRoute.PATCH(
                jreq(`/api/account/team/members/${target}`, keys.owner, 'PATCH', { role }),
                p({ accountId: target })
            ),
            200,
            `改成 ${role}`
        );

    const x = person('13800000101', 'tm-x@test.local');
    const y = person('13800000102', 'tm-y@test.local');
    const oldCode = (await view(keys.owner)).joinCode;
    const others = (await view(keys.owner)).members.map((m: any) => m.accountId).sort();

    // x 先收到定向邀请，却是凭码进来的：那条邀请一直开着
    const xInvite = await invite(x.ident, 'ADMIN');
    const yInvite = await invite(y.ident, 'MEMBER');
    await read(await join(x.key, oldCode), 200, 'x 凭码加入');
    const removed = await read(await del(keys.owner, x.id), 200, '移除 x');
    await expectErr(await join(x.key, oldCode), 404, 'bad_code', '被移除的人拿旧码');
    ok('被移除的成员拿旧码再加入 → 404 bad_code');

    await expectErr(await accept(x.key, xInvite), 404, 'invite_not_found', '被移除的人拿旧邀请');
    assert.deepStrictEqual((await view(x.key)).invites, [], '他也看不到那条邀请了');
    ok('发给他的未接受邀请一并关闭 → 404 invite_not_found');

    const ownerView = await view(keys.owner);
    assert.strictEqual(removed.joinCode, ownerView.joinCode, '响应里带回的就是现行的码');
    assert.notStrictEqual(removed.joinCode, oldCode);
    assert.strictEqual(removed.firmJoinCode, undefined, '普通成员看不到律所码，律所码不换');
    assert.deepStrictEqual(ownerView.members.map((m: any) => m.accountId).sort(), others, '其他人都还在');
    ok('移除带回新码，其他成员不受影响');

    await read(await accept(y.key, yInvite), 200, '别人的邀请照常可用');
    ok('发给别人的邀请不受影响');

    await read(await join(x.key, removed.joinCode), 200, 'x 凭新码回来');
    ok('管理者把新码给他 → 可以再加入');

    const left = await read(await del(y.key, y.id), 200, 'y 自己退出');
    assert.strictEqual(left.joinCode, undefined);
    assert.strictEqual((await view(keys.owner)).joinCode, removed.joinCode, '本人退出不换码');
    ok('本人退出 → 码不变');

    // —— 律所码 ——
    const firmCodeNow = async () => (await view(keys.owner)).firm.joinCode as string;
    let firmOld = await firmCodeNow();
    await read(await joinFirm(keys.nophone, firmOld), 200, '子团队并入');
    const headTeams = (await view(keys.owner)).firm.teams.length;
    await read(await leaveFirm(keys.nophone, subTeamId), 200, '子团队自退');
    assert.strictEqual(await firmCodeNow(), firmOld);
    ok('子团队自行退出律所 → 律所码不变');

    await read(await joinFirm(keys.nophone, firmOld), 200, '子团队再并入');
    const out = await read(await leaveFirm(keys.owner, subTeamId), 200, '总部移出子团队');
    await expectErr(await joinFirm(keys.nophone, firmOld), 404, 'bad_code', '被移出的团队拿旧码');
    assert.strictEqual(out.firmJoinCode, await firmCodeNow());
    await read(await joinFirm(keys.nophone, out.firmJoinCode), 200, '凭新码回来');
    assert.strictEqual((await view(keys.owner)).firm.teams.length, headTeams);
    ok('总部移出子团队 → 旧律所码作废，新码可用');

    // 总部的 ADMIN 看得到律所码
    await setRole(x.id, 'ADMIN');
    firmOld = (await view(x.key)).firm.joinCode;
    assert.ok(firmOld, '总部 ADMIN 看得到律所码');
    const gone = await read(await del(keys.owner, x.id), 200, '移除总部 ADMIN');
    await read(await teamRoute.POST(jreq('/api/account/team', x.key, 'POST', { name: '另起的队' })), 200, 'x 另建一队');
    await expectErr(await joinFirm(x.key, firmOld), 404, 'bad_code', '前总部 ADMIN 拿旧律所码');
    assert.strictEqual(gone.firmJoinCode, await firmCodeNow());
    ok('移除总部 ADMIN → 律所码一起换，另建团队也并不回来');

    await read(await join(y.key, gone.joinCode), 200, 'y 加入');
    const up = await setRole(y.id, 'ADMIN');
    assert.strictEqual(up.firmJoinCode, undefined, '升为 ADMIN 不换码');
    firmOld = await firmCodeNow();
    const down = await setRole(y.id, 'MEMBER');
    assert.strictEqual(down.member.role, 'MEMBER');
    assert.notStrictEqual(down.firmJoinCode, firmOld);
    assert.strictEqual(down.firmJoinCode, await firmCodeNow());
    assert.strictEqual((await view(keys.owner)).joinCode, gone.joinCode, '人还在队里，团队码不换');
    ok('总部 ADMIN 降为 MEMBER → 换律所码，团队码不变');
}

// ===========================================================================
console.log('\n[17] 移除之前的邀请，与被移除 / 降级的 ADMIN 发出的邀请');
// ===========================================================================
{
    let n = 0;
    const freshIdent = () => (MAIL_SITE ? `tm-r${++n}@test.local` : `138000002${String(++n).padStart(2, '0')}`);
    const person = () => {
        const ident = freshIdent();
        const user = MAIL_SITE ? findOrCreateByEmail(ident).user : findOrCreateByPhone(ident).user;
        return { id: user.id, key: generateApiKey(user.id).key!.plaintextKey, ident };
    };
    /** 换号。国际站没有自助换邮箱的入口，直接改存量数据，让同一条规则两站都验到。 */
    const rebind = (id: string, ident: string) => {
        if (!MAIL_SITE) return assert.deepStrictEqual(bindPhone(id, ident), {});
        const file = path.join(cwd, 'data', 'users.json');
        const users = JSON.parse(fs.readFileSync(file, 'utf8'));
        users.find((u: any) => u.id === id).email = ident;
        fs.writeFileSync(file, JSON.stringify(users));
    };
    const view = async (key: string) =>
        read(await teamRoute.GET(req('/api/account/team', key)), 200, 'GET /team');
    const join = async (key: string) =>
        read(
            await joinRoute.POST(jreq('/api/account/team/join', key, 'POST', { code: (await view(keys.owner)).joinCode })),
            200,
            '凭码加入'
        );
    const invite = async (by: string, to: string, role = 'ADMIN') =>
        (await read(
            await invitesRoute.POST(jreq('/api/account/team/invites', by, 'POST', { ...identBody(to), role })),
            200,
            '发邀请'
        )).invite.id as string;
    const accept = (key: string, id: string) =>
        acceptRoute.POST(jreq(`/api/account/team/invites/${id}/accept`, key, 'POST', {}), p({ id }));
    const setRole = async (target: string, role: string) =>
        read(
            await memberRoute.PATCH(
                jreq(`/api/account/team/members/${target}`, keys.owner, 'PATCH', { role }),
                p({ accountId: target })
            ),
            200,
            `改成 ${role}`
        );
    const pendingIds = async () => (await view(keys.owner)).pendingInvites.map((i: any) => i.id);

    // 号码 A 收到邀请 → 先换到 B 再凭码加入 → 被移除 → 换回 A
    const x = person();
    const early = await invite(keys.owner, x.ident);
    rebind(x.id, freshIdent());
    await join(x.key);
    await read(await del(keys.owner, x.id), 200, '移除 x');
    rebind(x.id, x.ident);
    assert.deepStrictEqual((await view(x.key)).invites, [], '移除前的邀请不再列给他');
    await expectErr(await accept(x.key, early), 404, 'invite_not_found', '换回旧号接受移除前的邀请');
    ok('发到旧号码的邀请：被移除的人换回旧号也接受不了');

    // 移除之后重新邀请：同一秒算移除之前，晚一秒就有效
    const again = await invite(keys.owner, x.ident, 'MEMBER');
    const removedAt = Date.parse(
        (getDb().prepare('SELECT removedAt AS t FROM team_removal WHERE accountId = ?').get(x.id) as { t: string }).t
    );
    const stamp = (ms: number) =>
        getDb().prepare('UPDATE team_invite SET createdAt = ? WHERE id = ?').run(new Date(ms).toISOString(), again);
    stamp(Math.floor(removedAt / 1000) * 1000 + 999);
    await expectErr(await accept(x.key, again), 404, 'invite_not_found', '同一秒');
    stamp(Math.floor(removedAt / 1000) * 1000 + 1000);
    assert.strictEqual((await view(x.key)).invites.length, 1);
    await read(await accept(x.key, again), 200, '移除后的新邀请');
    ok('移除之后的新邀请照常可用（同一秒内的算移除之前）');

    // 凭码加入后换号、被移除，再用空出来的旧号注册第二个账号
    const y = person();
    const forOldNumber = await invite(keys.owner, y.ident);
    await join(y.key);
    assert.ok(!(await pendingIds()).includes(forOldNumber), '凭码加入后，先前发给他的邀请随之关闭');
    rebind(y.id, freshIdent());
    await read(await del(keys.owner, y.id), 200, '移除 y');
    const second = MAIL_SITE ? findOrCreateByEmail(y.ident).user : findOrCreateByPhone(y.ident).user;
    assert.notStrictEqual(second.id, y.id);
    await expectErr(await accept(generateApiKey(second.id).key!.plaintextKey, forOldNumber), 404, 'invite_not_found', '第二个账号');
    ok('凭码加入会关闭先前的邀请：旧号上的第二个账号也进不来');

    // ADMIN 发出的邀请：移除与降级都关，别人发的不动
    for (const how of ['移除', '降级'] as const) {
        const boss = person();
        await join(boss.key);
        await setRole(boss.id, 'ADMIN');
        const [a, b, c] = [person(), person(), person()];
        const sent = [await invite(boss.key, a.ident), await invite(boss.key, b.ident, 'MEMBER')];
        const other = await invite(keys.owner, c.ident, 'MEMBER');
        const row = (v: any) => v.members.find((m: any) => m.accountId === boss.id);
        assert.strictEqual(row(await view(keys.owner)).openInvites, 2, '弹窗要报的数');
        assert.strictEqual(row(await view(x.key)).openInvites, undefined, 'MEMBER 看不到');
        if (how === '移除') await read(await del(keys.owner, boss.id), 200, how);
        else {
            await setRole(boss.id, 'MEMBER');
            assert.strictEqual(row(await view(keys.owner)).openInvites, undefined, '没有就缺字段');
        }
        await expectErr(await accept(a.key, sent[0]), 404, 'invite_not_found', `${how}后 a`);
        await expectErr(await accept(b.key, sent[1]), 404, 'invite_not_found', `${how}后 b`);
        const left = await pendingIds();
        assert.ok(left.includes(other) && !left.some((id: string) => sent.includes(id)));
        await read(await accept(c.key, other), 200, 'OWNER 发的邀请照常可用');
        ok(`${how} ADMIN → 他发出的邀请一并关闭，别人发的不受影响`);
    }

    // 降级之前收到的 ADMIN 邀请，降级后自己退出也用不回来
    const z = person();
    const zInvite = await invite(keys.owner, z.ident);
    rebind(z.id, freshIdent());
    await join(z.key);
    await setRole(z.id, 'ADMIN');
    await setRole(z.id, 'MEMBER');
    await read(await del(z.key, z.id), 200, 'z 自己退出');
    rebind(z.id, z.ident);
    await expectErr(await accept(z.key, zInvite), 404, 'invite_not_found', '降级前的邀请');
    ok('降级之前的 ADMIN 邀请不能用来恢复 ADMIN');
}

// ===========================================================================
console.log('\n[18] 复核修复：看板开启时刻 / 换队不挪旧日 / 换律所隔离与重征同意 / 多设备合并与旧桌面兼容');
// ===========================================================================
{
    let seq = 0;
    const mkUser = (label: string) => {
        const idx = ++seq;
        const idVal = MAIL_SITE ? `tm-rev${idx}@test.local` : `138000009${String(idx).padStart(2, '0')}`;
        const user = MAIL_SITE ? findOrCreateByEmail(idVal).user : findOrCreateByPhone(idVal).user;
        return {
            id: user.id,
            key: generateApiKey(user.id).key!.plaintextKey,
            ident: idVal,
            label,
        };
    };
    const D2 = dayBefore(2);

    // --- 18.1 看板开启时刻 workloadBoardEnabledAt（第 1 条） ---
    const uBoard = mkUser('board-owner');
    await read(await teamRoute.POST(jreq('/api/account/team', uBoard.key, 'POST', { name: '开启时刻团队' })), 200, '建队');
    const vOff = await read(await teamRoute.GET(req('/api/account/team', uBoard.key)), 200, '关态 GET');
    assert.strictEqual(vOff.team.workloadBoardEnabled, false);
    assert.strictEqual(vOff.team.workloadBoardEnabledAt, null, '看板未开启时 workloadBoardEnabledAt 必须为 null');
    await read(await patchTeam(uBoard.key, { workloadBoardEnabled: true }), 200, '开启看板');
    const vOn = await read(await teamRoute.GET(req('/api/account/team', uBoard.key)), 200, '开态 GET');
    assert.strictEqual(vOn.team.workloadBoardEnabled, true);
    assert.strictEqual(typeof vOn.team.workloadBoardEnabledAt, 'string', '开启后必须记录 workloadBoardEnabledAt');
    assert.ok(vOn.team.workloadBoardEnabledAt.length >= 20);
    await read(await patchTeam(uBoard.key, { workloadBoardEnabled: false }), 200, '关闭看板');
    const vOff2 = await read(await teamRoute.GET(req('/api/account/team', uBoard.key)), 200, '关闭后 GET');
    assert.strictEqual(vOff2.team.workloadBoardEnabledAt, null, '关闭后 workloadBoardEnabledAt 清回 null');
    ok('18.1 看板开启/关闭准确维护 workloadBoardEnabledAt');

    // --- 18.2 换团队 + 重置台账重传旧日子：旧团队数据不得被挪走（第 2 条） ---
    const ownerA = mkUser('ownerA');
    const ownerB = mkUser('ownerB');
    const mover = mkUser('mover');
    await read(await teamRoute.POST(jreq('/api/account/team', ownerA.key, 'POST', { name: '甲团队' })), 200, '建甲团队');
    await read(await patchTeam(ownerA.key, { workloadBoardEnabled: true }), 200, '甲团队开看板');
    const viewA = await read(await teamRoute.GET(req('/api/account/team', ownerA.key)), 200, '甲团队码');
    const codeA = viewA.joinCode;
    await read(await joinRoute.POST(jreq('/api/account/team/join', mover.key, 'POST', { code: codeA })), 200, 'mover 进甲团队');

    await read(await teamRoute.POST(jreq('/api/account/team', ownerB.key, 'POST', { name: '乙团队' })), 200, '建乙团队');
    await read(await patchTeam(ownerB.key, { workloadBoardEnabled: true }), 200, '乙团队开看板');
    const viewB = await read(await teamRoute.GET(req('/api/account/team', ownerB.key)), 200, '乙团队码');
    const codeB = viewB.joinCode;

    const earlier18 = new Date(Date.now() - 10 * 86_400_000).toISOString();
    db.prepare('UPDATE team SET workload_board_enabled_at = ? WHERE id IN (?, ?)').run(earlier18, viewA.team.id, viewB.team.id);
    db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId IN (?, ?)').run(earlier18, viewA.team.id, viewB.team.id);

    // mover 在甲团队上传 D1
    await read(
        await postUsage(mover.key, {
            date: D1,
            deviceId: 'dev-mover-1',
            activeMinutes: 60,
            aiTurns: 4,
            projects: [{ projectKey: 'case-a', label: '甲队案件', minutes: 60, aiTurns: 4 }],
        }),
        200,
        'mover 在甲团队上报 D1'
    );
    // mover 离开甲团队并加入乙团队
    await read(await del(mover.key, mover.id), 200, 'mover 退甲团队');
    await read(await joinRoute.POST(jreq('/api/account/team/join', mover.key, 'POST', { code: codeB })), 200, 'mover 进乙团队');
    db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ? AND accountId = ?').run(earlier18, viewB.team.id, mover.id);
    const moverViewB = await read(await teamRoute.GET(req('/api/account/team', mover.key)), 200, 'mover 进乙团队视图');
    // 模拟桌面重置台账后在乙团队（带新队同意纪元）重传同一天 D1
    await read(
        await postUsage(mover.key, {
            date: D1,
            deviceId: 'dev-mover-1',
            consentEpoch: moverViewB.team.consentEpoch,
            activeMinutes: 45,
            aiTurns: 2,
            projects: [{ projectKey: 'case-b', label: '乙队案件', minutes: 45, aiTurns: 2 }],
        }),
        200,
        'mover 在乙团队上报 D1'
    );
    const sumA = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7', ownerA.key)), 200, '甲团队 summary');
    const sumB = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7', ownerB.key)), 200, '乙团队 summary');
    assert.strictEqual(sumA.kpi.activeMinutes, 60, '换团队重传同一天不得把甲团队旧日子挪走');
    assert.ok(sumA.projects.some((p: any) => p.projectKey === 'case-a' && p.minutes === 60), '甲团队项目明细保留');
    assert.strictEqual(sumB.kpi.activeMinutes, 45, '乙团队只有乙团队口径的 45 分钟');
    assert.ok(!sumB.projects.some((p: any) => p.projectKey === 'case-a'), '乙团队不得出现甲团队旧项目');
    ok('18.2 换团队后重传旧日子：甲团队数据原样保留，两队互不覆盖');

    // --- 18.3 换律所：新律所只算并入后的日子，旧律所期间不给看，并重新征求每位成员同意（第 3 条） ---
    const f1Head = mkUser('f1Head');
    const f2Head = mkUser('f2Head');
    const subOwner = mkUser('subOwner');
    const subMem = mkUser('subMem');
    await read(await teamRoute.POST(jreq('/api/account/team', f1Head.key, 'POST', { name: '一号总部' })), 200, '建一号总部');
    await read(await firmRoute.POST(jreq('/api/account/team/firm', f1Head.key, 'POST', { name: '旧律所' })), 200, '建旧律所');
    await read(await patchFirm(f1Head.key, { workloadBoardEnabled: true }), 200, '旧律所开看板');
    const f1Code = (await read(await teamRoute.GET(req('/api/account/team', f1Head.key)), 200, '旧律所码')).firm.joinCode;

    await read(await teamRoute.POST(jreq('/api/account/team', f2Head.key, 'POST', { name: '二号总部' })), 200, '建二号总部');
    await read(await firmRoute.POST(jreq('/api/account/team/firm', f2Head.key, 'POST', { name: '新律所' })), 200, '建新律所');
    await read(await patchFirm(f2Head.key, { workloadBoardEnabled: true }), 200, '新律所开看板');
    const f2Code = (await read(await teamRoute.GET(req('/api/account/team', f2Head.key)), 200, '新律所码')).firm.joinCode;

    const moveTeam = await read(await teamRoute.POST(jreq('/api/account/team', subOwner.key, 'POST', { name: '调动团队' })), 200, '建调动团队');
    const moveTeamId = moveTeam.team.id;
    const moveCode = (await read(await teamRoute.GET(req('/api/account/team', subOwner.key)), 200, '调动团队码')).joinCode;
    await read(await joinRoute.POST(jreq('/api/account/team/join', subMem.key, 'POST', { code: moveCode })), 200, '成员加入调动团队');

    // 并入旧律所（回溯到 10 天前以便在旧律所上报 D1，之后再于 D1 并入新律所并上报 D0）
    await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', subOwner.key, 'POST', { code: f1Code })), 200, '并入旧律所');
    const f1OldIso = new Date(Date.now() - 10 * 86_400_000).toISOString();
    db.prepare('UPDATE firm SET workload_board_enabled_at = ? WHERE headTeamId IN (SELECT teamId FROM team_member WHERE accountId IN (?, ?))').run(f1OldIso, f1Head.id, f2Head.id);
    db.prepare('UPDATE team SET firm_joined_at = ? WHERE id = ?').run(f1OldIso, moveTeamId);
    db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ?').run(f1OldIso, moveTeamId);
    const vInF1 = await read(await teamRoute.GET(req('/api/account/team', subMem.key)), 200, '成员看旧律所');
    assert.strictEqual(vInF1.memberConsentRequired, true, '并入律所后必须重新征求成员同意');
    assert.strictEqual(typeof vInF1.team.consentEpoch, 'string');
    assert.strictEqual(typeof vInF1.team.firmJoinedAt, 'string');
    assert.strictEqual(typeof vInF1.myJoinedAt, 'string');

    // 未带新 consentEpoch 上报 → 403 firm_reconsent_required
    await expectErr(
        await postUsage(subMem.key, { date: D2, activeMinutes: 50, aiTurns: 3 }),
        403,
        'firm_reconsent_required',
        '并入旧律所前未重新同意就上报'
    );
    // 带上旧律所 consentEpoch 同意并上报 D2（旧律所期间）
    const epochF1 = vInF1.team.consentEpoch;
    await read(
        await postUsage(subMem.key, {
            date: D2,
            deviceId: 'dev-sub-1',
            consentEpoch: epochF1,
            activeMinutes: 50,
            aiTurns: 3,
            projects: [{ projectKey: 'old-firm-case', label: '旧律所机密案件', minutes: 50, aiTurns: 3 }],
        }),
        200,
        '成员同意旧律所后上报'
    );
    db.prepare('UPDATE team_usage_daily_device SET receivedAt = ? WHERE teamId = ? AND date = ?').run(new Date(Date.now() - 4 * 86_400_000).toISOString(), moveTeamId, D2);
    db.prepare('UPDATE team_project_daily_device SET receivedAt = ? WHERE teamId = ? AND date = ?').run(new Date(Date.now() - 4 * 86_400_000).toISOString(), moveTeamId, D2);
    const vInF1After = await read(await teamRoute.GET(req('/api/account/team', subMem.key)), 200, '同意后 GET');
    assert.strictEqual(vInF1After.memberConsentRequired, false, '同意并上报后不再提示需重新同意');
    const f1Sum = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', f1Head.key)), 200, '旧律所汇总');
    assert.strictEqual(f1Sum.kpi.activeMinutes, 50);
    assert.ok(f1Sum.projects.some((p: any) => p.projectKey === 'old-firm-case'));

    // 调动团队退出旧律所、并入新律所（把新律所并入时刻设为 2 天前，起算日早于 D0 且晚于 D2）
    await read(await leaveFirm(subOwner.key, moveTeamId), 200, '退旧律所');
    await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', subOwner.key, 'POST', { code: f2Code })), 200, '并入新律所');
    const f2JoinIso = new Date(Date.now() - 2 * 86_400_000).toISOString();
    db.prepare('UPDATE team SET firm_joined_at = ? WHERE id = ?').run(f2JoinIso, moveTeamId);

    // 新律所汇总立刻查：0 分钟，绝不得看到旧律所的 old-firm-case 或 旧律所机密案件
    const f2SumBefore = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', f2Head.key)), 200, '新律所并入后立刻查汇总');
    assert.strictEqual(f2SumBefore.kpi.activeMinutes, 0, '新律所不得看见旧律所期间的工时');
    assert.deepStrictEqual(f2SumBefore.projects, [], '新律所不得看见旧律所期间的项目名/项目');
    assert.ok(!JSON.stringify(f2SumBefore).includes('old-firm-case'), '新律所汇总不得泄露旧律所 projectKey');
    assert.ok(!JSON.stringify(f2SumBefore).includes('旧律所机密案件'), '新律所汇总不得泄露旧律所项目名');

    // 新律所要求每位成员（含团队 OWNER 与普通成员）重新同意
    const vF2Owner = await read(await teamRoute.GET(req('/api/account/team', subOwner.key)), 200, 'OWNER 看新律所');
    const vF2Mem = await read(await teamRoute.GET(req('/api/account/team', subMem.key)), 200, 'MEMBER 看新律所');
    assert.strictEqual(vF2Owner.memberConsentRequired, true, '换律所后 OWNER 也必须重新同意');
    assert.strictEqual(vF2Mem.memberConsentRequired, true, '换律所后 MEMBER 必须重新同意');
    assert.notStrictEqual(vF2Mem.team.consentEpoch, epochF1, '换律所后 consentEpoch 必须变化');

    // 用旧 epoch 或不带 epoch（模拟旧桌面）上报一律 403
    await expectErr(
        await postUsage(subMem.key, { date: D0, consentEpoch: epochF1, activeMinutes: 10 }),
        403,
        'firm_reconsent_required',
        '用旧律所 epoch 上报'
    );
    await expectErr(
        await postUsage(subMem.key, { date: D0, activeMinutes: 10 }),
        403,
        'firm_reconsent_required',
        '旧桌面不带 epoch 上报'
    );
    // 试图补传并入新律所之前的日期 D2 → 403 date_before_firm_join
    await expectErr(
        await postUsage(subMem.key, { date: D2, consentEpoch: vF2Mem.team.consentEpoch, activeMinutes: 20 }),
        403,
        'date_before_firm_join',
        '补传并入新律所之前的日子'
    );
    // 成员用新 epoch 上报并入后次日起算日及之后的 D0 → 200，新律所只算这 25 分钟
    await read(
        await postUsage(subMem.key, {
            date: D0,
            deviceId: 'dev-sub-1',
            consentEpoch: vF2Mem.team.consentEpoch,
            activeMinutes: 25,
            aiTurns: 1,
            projects: [{ projectKey: 'new-firm-case', label: '新律所案件', minutes: 25, aiTurns: 1 }],
        }),
        200,
        '成员同意新律所后上报'
    );
    const f2SumAfter = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', f2Head.key)), 200, '新律所并入后新数据汇总');
    assert.strictEqual(f2SumAfter.kpi.activeMinutes, 25, '新律所只算并入后的 25 分钟，不算旧律所的 50 分钟');
    assert.deepStrictEqual(f2SumAfter.projects.map((p: any) => p.projectKey), ['new-firm-case']);
    ok('18.3 换律所：旧律所数据对新律所完全不可见，并强制所有成员重新同意，拒收并入前日期');

    // --- 18.4 多设备按设备分开存再相加 + 旧桌面无 deviceId 兼容且不重复相加（第 7 条） ---
    const devOwner = mkUser('devOwner');
    const devTeamRes = await read(await teamRoute.POST(jreq('/api/account/team', devOwner.key, 'POST', { name: '多设备团队' })), 200, '建多设备团队');
    await read(await patchTeam(devOwner.key, { workloadBoardEnabled: true, shareProjectNames: true }), 200, '多设备团队开看板');
    db.prepare('UPDATE team SET workload_board_enabled_at = ? WHERE id = ?').run(earlier18, devTeamRes.team.id);
    db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ?').run(earlier18, devTeamRes.team.id);

    await read(
        await postUsage(devOwner.key, {
            date: D0,
            deviceId: 'dev-laptop',
            activeMinutes: 77,
            aiTurns: 3,
            unassignedTasks: 2,
            projects: [{ projectKey: 'p-multi', label: '跨电脑案件', minutes: 77, aiTurns: 3 }],
        }),
        200,
        '笔记本上报 D0'
    );
    await read(
        await postUsage(devOwner.key, {
            date: D0,
            deviceId: 'dev-office',
            activeMinutes: 30,
            aiTurns: 2,
            unassignedTasks: 1,
            projects: [{ projectKey: 'p-multi', label: '跨电脑案件', minutes: 30, aiTurns: 2 }],
        }),
        200,
        '办公室电脑上报 D0'
    );
    const devSum1 = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7', devOwner.key)), 200, '双设备汇总');
    assert.strictEqual(devSum1.kpi.activeMinutes, 107, '两台电脑同一天 77 + 30 = 107 分钟');
    assert.strictEqual(devSum1.kpi.aiTurns, 5);
    assert.strictEqual(devSum1.kpi.unassignedTasks, 3, '两台电脑未分派待办相加');
    assert.strictEqual(devSum1.members[0].activeDays, 1, '同一天两台设备只计 1 个活跃天');
    assert.deepStrictEqual(devSum1.members[0].daily, [{ date: D0, activeMinutes: 107 }], '成员日明细合并为 1 条');
    assert.strictEqual(devSum1.projects[0].minutes, 107);

    // 笔记本重传 D0（幂等覆盖 dev-laptop，保留 dev-office 的 30 分钟）
    await read(
        await postUsage(devOwner.key, {
            date: D0,
            deviceId: 'dev-laptop',
            activeMinutes: 80,
            aiTurns: 4,
            unassignedTasks: 2,
            projects: [{ projectKey: 'p-multi', label: '跨电脑案件', minutes: 80, aiTurns: 4 }],
        }),
        200,
        '笔记本重传 D0'
    );
    const devSum2 = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7', devOwner.key)), 200, '笔记本重传后汇总');
    assert.strictEqual(devSum2.kpi.activeMinutes, 110, '80 + 30 = 110（幂等覆盖单设备）');

    // 旧桌面不带 deviceId 传 D1 两次：不得重复相加
    await read(
        await postUsage(devOwner.key, {
            date: D1,
            activeMinutes: 40,
            aiTurns: 1,
            projects: [{ projectKey: 'p-legacy', label: '旧桌面案件', minutes: 40, aiTurns: 1 }],
        }),
        200,
        '旧桌面首传 D1'
    );
    await read(
        await postUsage(devOwner.key, {
            date: D1,
            activeMinutes: 45,
            aiTurns: 2,
            projects: [{ projectKey: 'p-legacy', label: '旧桌面案件', minutes: 45, aiTurns: 2 }],
        }),
        200,
        '旧桌面重传 D1'
    );
    const devSum3 = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7', devOwner.key)), 200, '旧桌面重传后汇总');
    assert.strictEqual(devSum3.kpi.activeMinutes, 155, 'D0(110) + D1(45) = 155，旧桌面重传不重复相加');
    assert.strictEqual(devSum3.members[0].activeDays, 2);

    // 多设备单日合计同样受 16 小时上限约束
    await read(await postUsage(devOwner.key, { date: D2, deviceId: 'dev-laptop', activeMinutes: 600 }), 200, 'D2 设备1');
    await read(await postUsage(devOwner.key, { date: D2, deviceId: 'dev-office', activeMinutes: 500 }), 200, 'D2 设备2');
    const devSum4 = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7', devOwner.key)), 200, 'D2 上限汇总');
    const d2Row = devSum4.members[0].daily.find((d: any) => d.date === D2);
    assert.strictEqual(d2Row.activeMinutes, 16 * 60, '跨设备单日合计仍截断至 16 小时');
    ok('18.4 多设备按设备分开存再相加、旧桌面无 deviceId 兼容且不重复相加、跨设备 16h 封顶');

    // ===========================================================================
    console.log('\n[19] PR #392 复核必改 1–6 与小问题 3、5');
    // ===========================================================================
    const pastIso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    const backdateTeamAll = (tId: string, iso: string) => {
        db.prepare('UPDATE team SET workload_board_enabled_at = CASE WHEN workload_board_enabled = 1 THEN ? ELSE workload_board_enabled_at END, firm_joined_at = CASE WHEN firmId IS NOT NULL THEN ? ELSE firm_joined_at END WHERE id = ?').run(iso, iso, tId);
        db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ?').run(iso, tId);
        const fRow = db.prepare('SELECT firmId FROM team WHERE id = ?').get(tId) as { firmId: string | null } | undefined;
        if (fRow?.firmId) {
            db.prepare('UPDATE firm SET workload_board_enabled_at = CASE WHEN workload_board_enabled = 1 THEN ? ELSE workload_board_enabled_at END WHERE id = ?').run(iso, fRow.firmId);
        }
    };
    const postConsent = async (key: string | undefined, body: unknown) =>
        consentRoute.POST(jreq('/api/account/team/consent', key, 'POST', body));

    // --- 19.1 起算日 usageStartDate（时区换算、新旧桌面处理、重开看板、跨队老桌面防漏）---
    {
        const uStart = mkUser('start-owner');
        const tStartRes = await read(await teamRoute.POST(jreq('/api/account/team', uStart.key, 'POST', { name: '起算日团队' })), 200, '建起算日团队');
        const tStartId = tStartRes.team.id;
        const vStartOff = await read(await teamRoute.GET(req('/api/account/team', uStart.key)), 200, '关态 GET');
        assert.strictEqual(vStartOff.usageStartDate, null, '看板关着时 usageStartDate 必须为 null');
        await read(await patchTeam(uStart.key, { workloadBoardEnabled: true }), 200, '开看板');

        // 东八区 2026-12-30 01:00 = UTC 2026-12-29T17:00:00.000Z：两站下起算日都必须是 2026-12-31（不能漏放 2026-12-29 或 2026-12-30）
        db.prepare('UPDATE team SET workload_board_enabled_at = ? WHERE id = ?').run('2026-12-29T17:00:00.000Z', tStartId);
        db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ?').run('2026-12-20T00:00:00.000Z', tStartId);
        const vTz1 = await read(await teamRoute.GET(req('/api/account/team', uStart.key)), 200, '凌晨时刻 GET');
        assert.strictEqual(vTz1.usageStartDate, '2026-12-31', 'UTC 17:00 对应北京/UTC+14 均已入 12-30，起算日为次日 12-31');

        // UTC 2026-12-29T11:00:00.000Z：北京为 12-29 19:00 → 起算日 12-30；国际站按 UTC+14 为 12-30 01:00 → 起算日 12-31
        db.prepare('UPDATE team SET workload_board_enabled_at = ? WHERE id = ?').run('2026-12-29T11:00:00.000Z', tStartId);
        const vTz2 = await read(await teamRoute.GET(req('/api/account/team', uStart.key)), 200, 'CN vs INTL 时区区分 GET');
        assert.strictEqual(vTz2.usageStartDate, MAIL_SITE ? '2026-12-31' : '2026-12-30', '国内站按北京日期+1，国际站按 UTC+14+1');

        // 把起算日锚定到 D1（即开启时刻为 D2 前），测试新桌面 403、老桌面 200 ignored 不落库
        const d3Iso = pastIso(3);
        backdateTeamAll(tStartId, d3Iso);
        const vAnchored = await read(await teamRoute.GET(req('/api/account/team', uStart.key)), 200, '锚定起算日 GET');
        const startDay: string = vAnchored.usageStartDate;
        assert.ok(typeof startDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDay), 'usageStartDate 应为 YYYY-MM-DD');
        const beforeStartDay = dayBefore(5);
        assert.ok(beforeStartDay < startDay, 'D-5 必早于起算日');

        // 新桌面带 deviceId 上报早于起算日 → 403，不落库
        await expectErr(
            await postUsage(uStart.key, { date: beforeStartDay, deviceId: 'dev-new-start', activeMinutes: 88, projects: [{ projectKey: 'pre-start', label: '开启前案子', minutes: 88 }] }),
            403,
            'date_before_usage_start',
            '新桌面早于起算日上报'
        );
        // 老桌面不带新字段上报早于起算日 → 200 { ignored: true }，不落库，让老桌面继续往后传
        const legacyEarly = await read(
            await postUsage(uStart.key, { date: beforeStartDay, activeMinutes: 88, projects: [{ projectKey: 'pre-start', label: '开启前案子', minutes: 88 }] }),
            200,
            '老桌面早于起算日上报'
        );
        assert.strictEqual(legacyEarly.ignored, true, '老桌面早于起算日应返回 ignored: true');
        assert.strictEqual(legacyEarly.projects, 0);
        const preStartRows = (db.prepare('SELECT COUNT(*) n FROM team_usage_daily_device WHERE teamId = ? AND date = ?').get(tStartId, beforeStartDay) as { n: number }).n;
        assert.strictEqual(preStartRows, 0, '被忽略的老桌面旧日不得落库');

        // 老桌面随后传 startDay（合法日）→ 200 且正常落库
        const legacyValid = await read(
            await postUsage(uStart.key, { date: startDay, activeMinutes: 35, aiTurns: 2 }),
            200,
            '老桌面跳过旧日后传起算日当天'
        );
        assert.strictEqual(legacyValid.ignored, undefined, '合法日不该标 ignored');
        const validRows = (db.prepare('SELECT COUNT(*) n FROM team_usage_daily_device WHERE teamId = ? AND date = ?').get(tStartId, startDay) as { n: number }).n;
        assert.strictEqual(validRows, 1, '合法日应正常落库');

        // 重新开启看板：起算日跟着新的开启时刻走，撤回期间不补（D0 尚未上报过，且早于重开后的起算日）
        await read(await patchTeam(uStart.key, { workloadBoardEnabled: false }), 200, '关闭看板');
        await read(await patchTeam(uStart.key, { workloadBoardEnabled: true }), 200, '重新开启看板');
        const vReopen = await read(await teamRoute.GET(req('/api/account/team', uStart.key)), 200, '重开后 GET');
        assert.ok(vReopen.usageStartDate > D0, '重开后起算日应推进到新开启时刻次日（晚于今日）');
        await expectErr(
            await postUsage(uStart.key, { date: D0, deviceId: 'dev-new-start', activeMinutes: 44 }),
            403,
            'date_before_usage_start',
            '重开看板后撤回期 D0 不可补传'
        );
        const legacyGap = await read(await postUsage(uStart.key, { date: D0, activeMinutes: 44 }), 200, '老桌面传撤回期 D0 应被忽略');
        assert.strictEqual(legacyGap.ignored, true);
        assert.strictEqual(
            (db.prepare('SELECT COUNT(*) n FROM team_usage_daily_device WHERE teamId = ? AND date = ?').get(tStartId, D0) as { n: number }).n,
            0,
            '撤回期数据绝不得落库'
        );

        // 本人以前在别的团队传过数据、换队后上报没带同意编号 → 403 firm_reconsent_required
        const tOtherOwner = mkUser('other-owner');
        const tOtherRes = await read(await teamRoute.POST(jreq('/api/account/team', tOtherOwner.key, 'POST', { name: '新团队乙' })), 200, '建新团队乙');
        await read(await patchTeam(tOtherOwner.key, { workloadBoardEnabled: true }), 200, '新团队乙开看板');
        backdateTeamAll(tOtherRes.team.id, pastIso(10));
        const otherCode = (await read(await teamRoute.GET(req('/api/account/team', tOtherOwner.key)), 200, '新团队乙码')).joinCode;

        const switcher = mkUser('team-switcher');
        const tOldOwner = mkUser('old-owner');
        const tOldRes = await read(await teamRoute.POST(jreq('/api/account/team', tOldOwner.key, 'POST', { name: '旧团队甲' })), 200, '建旧团队甲');
        await read(await patchTeam(tOldOwner.key, { workloadBoardEnabled: true }), 200, '旧团队甲开看板');
        const oldCode = (await read(await teamRoute.GET(req('/api/account/team', tOldOwner.key)), 200, '旧团队甲码')).joinCode;
        await read(await joinRoute.POST(jreq('/api/account/team/join', switcher.key, 'POST', { code: oldCode })), 200, '进旧团队甲');
        backdateTeamAll(tOldRes.team.id, pastIso(10));
        await read(await postUsage(switcher.key, { date: D2, activeMinutes: 50 }), 200, '在旧团队甲上报过数据');
        await read(await del(switcher.key, switcher.id), 200, '退旧团队甲');
        await read(await joinRoute.POST(jreq('/api/account/team/join', switcher.key, 'POST', { code: otherCode })), 200, '进新团队乙');
        db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ? AND accountId = ?').run(pastIso(5), tOtherRes.team.id, switcher.id);
        const vSwitched = await read(await teamRoute.GET(req('/api/account/team', switcher.key)), 200, '换队后 GET');
        assert.strictEqual(vSwitched.memberConsentRequired, true, '曾在别队传过数据，入新队必须要求重新同意');
        await expectErr(
            await postUsage(switcher.key, { date: D0, activeMinutes: 30 }),
            403,
            'firm_reconsent_required',
            '曾在别队传过数据、入新队未带同意编号必须 403'
        );
        // 带上新队同意编号后放行
        await read(
            await postUsage(switcher.key, { date: D0, deviceId: 'dev-sw', consentEpoch: vSwitched.team.consentEpoch, activeMinutes: 30 }),
            200,
            '带上新队同意编号后正常上报'
        );
        ok('19.1 起算日（CN/INTL 时区、新桌面 403 / 老桌面 200 ignored、重开看板推进、跨队无编号 403）全通过');
    }

    // --- 19.2 同律所换子团队隔离 & 总部跨子团队按天合并受 16h 上限（必改 1） ---
    {
        const azHead = mkUser('az-head');
        const azOwnerA = mkUser('az-owner-a');
        const azOwnerB = mkUser('az-owner-b');
        const azMover = mkUser('az-mover');
        const hRes = await read(await teamRoute.POST(jreq('/api/account/team', azHead.key, 'POST', { name: 'AZ总部' })), 200, '建AZ总部');
        await read(await firmRoute.POST(jreq('/api/account/team/firm', azHead.key, 'POST', { name: 'AZ律所' })), 200, '建AZ律所');
        await read(await patchFirm(azHead.key, { workloadBoardEnabled: true }), 200, 'AZ律所开看板');
        const azFirmCode = (await read(await teamRoute.GET(req('/api/account/team', azHead.key)), 200, 'AZ律所码')).firm.joinCode;

        const aRes = await read(await teamRoute.POST(jreq('/api/account/team', azOwnerA.key, 'POST', { name: 'AZ-A子队' })), 200, '建A子队');
        const bRes = await read(await teamRoute.POST(jreq('/api/account/team', azOwnerB.key, 'POST', { name: 'AZ-B子队' })), 200, '建B子队');
        await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', azOwnerA.key, 'POST', { code: azFirmCode })), 200, 'A并入AZ所');
        await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', azOwnerB.key, 'POST', { code: azFirmCode })), 200, 'B并入AZ所');

        const codeAzA = (await read(await teamRoute.GET(req('/api/account/team', azOwnerA.key)), 200, 'A码')).joinCode;
        const codeAzB = (await read(await teamRoute.GET(req('/api/account/team', azOwnerB.key)), 200, 'B码')).joinCode;
        await read(await joinRoute.POST(jreq('/api/account/team/join', azMover.key, 'POST', { code: codeAzA })), 200, 'azMover进A');
        backdateTeamAll(hRes.team.id, pastIso(10));
        backdateTeamAll(aRes.team.id, pastIso(10));
        backdateTeamAll(bRes.team.id, pastIso(10));

        const vA = await read(await teamRoute.GET(req('/api/account/team', azMover.key)), 200, 'azMover在A');
        await read(
            await postUsage(azMover.key, {
                date: D0,
                deviceId: 'dev-az-1',
                consentEpoch: vA.team.consentEpoch,
                activeMinutes: 600,
                aiTurns: 5,
                projects: [{ projectKey: 'secret-subA', label: 'A队保密客户案', minutes: 600, aiTurns: 5 }],
            }),
            200,
            'azMover在A上报D0 600m'
        );

        // 换到同律所 B 子团队，尚未在 B 上报
        await read(await del(azMover.key, azMover.id), 200, 'azMover退A');
        await read(await joinRoute.POST(jreq('/api/account/team/join', azMover.key, 'POST', { code: codeAzB })), 200, 'azMover进B');
        db.prepare('UPDATE team_member SET joinedAt = ? WHERE teamId = ? AND accountId = ?').run(pastIso(8), bRes.team.id, azMover.id);

        const sumB1 = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', azOwnerB.key)), 200, 'B负责人查firm汇总');
        const moverInB = sumB1.members.find((m: any) => m.accountId === azMover.id);
        assert.ok(moverInB, 'B子团队名册有azMover');
        assert.strictEqual(moverInB.activeMinutes, 0, 'B子团队负责人不得看到A子团队的工时');
        assert.strictEqual(moverInB.activeDays, 0, 'B子团队负责人不得看到A子团队活跃天');
        assert.deepStrictEqual(moverInB.daily, [], 'B子团队负责人不得看到A子团队日明细');
        assert.strictEqual(moverInB.currentProject, null, 'B子团队负责人不得看到A子团队保密项目名');
        assert.ok(!JSON.stringify(sumB1).includes('secret-subA'), 'B汇总不得泄露secret-subA');
        assert.ok(!JSON.stringify(sumB1).includes('A队保密客户案'), 'B汇总不得泄露A队保密客户案');

        // azMover 同日在 B 上报 500m → 总部查 scope=firm：按天合并为 1 天、受 16h(960m) 上限
        const vB = await read(await teamRoute.GET(req('/api/account/team', azMover.key)), 200, 'azMover在B');
        await read(
            await postUsage(azMover.key, {
                date: D0,
                deviceId: 'dev-az-1',
                consentEpoch: vB.team.consentEpoch,
                activeMinutes: 500,
                aiTurns: 3,
                projects: [{ projectKey: 'proj-subB', label: 'B队案件', minutes: 500, aiTurns: 3 }],
            }),
            200,
            'azMover在B上报D0 500m'
        );
        const sumHead = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', azHead.key)), 200, '总部查firm汇总');
        const moverInHead = sumHead.members.find((m: any) => m.accountId === azMover.id);
        assert.strictEqual(moverInHead.activeDays, 1, '同一个人同日跨子团队只算 1 个活跃天');
        assert.strictEqual(moverInHead.daily.length, 1, 'daily 同日合并为 1 行');
        assert.strictEqual(moverInHead.daily[0].activeMinutes, 16 * 60, '跨子团队同日合计仍受 16 小时上限');
        assert.strictEqual(moverInHead.activeMinutes, 16 * 60);
        ok('19.2 同律所换子团队明细隔离 + 总部跨子团队按天合并及 16h 封顶');
    }

    // --- 19.3 老桌面升级去重：unassignedTasks 不翻倍 + replaceLegacy 原子替换 + 双机仍相加（必改 2） ---
    {
        const upOwner = mkUser('upgrade-owner');
        const upTeam = await read(await teamRoute.POST(jreq('/api/account/team', upOwner.key, 'POST', { name: '升级去重团队' })), 200, '建升级团队');
        await read(await patchTeam(upOwner.key, { workloadBoardEnabled: true, shareProjectNames: true }), 200, '升级团队开看板');
        backdateTeamAll(upTeam.team.id, pastIso(15));
        const D5 = dayBefore(5);

        // 跨日升级：D5 老桌面 unassignedTasks=4，D1 新桌面 unassignedTasks=4 → 合计必须是 4
        await read(await postUsage(upOwner.key, { date: D5, activeMinutes: 30, unassignedTasks: 4 }), 200, 'D5老桌面');
        await read(await postUsage(upOwner.key, { date: D1, deviceId: 'dev-upgraded', activeMinutes: 40, unassignedTasks: 4 }), 200, 'D1新桌面');
        const sumCross = await read(await summaryRoute.GET(req('/api/account/team/summary?range=30', upOwner.key)), 200, '跨日升级汇总');
        assert.strictEqual(sumCross.kpi.unassignedTasks, 4, '新设备快照不早于老桌面时不得再加老桌面未分派待办');

        // 同日升级带 replaceLegacy: true → 同一事务删掉当日 legacy 行并用新设备替换，不翻倍
        await read(
            await postUsage(upOwner.key, {
                date: D0,
                activeMinutes: 60,
                unassignedTasks: 3,
                projects: [{ projectKey: 'up-case', label: '案子1', minutes: 60 }],
            }),
            200,
            'D0老桌面先报'
        );
        await read(
            await postUsage(upOwner.key, {
                date: D0,
                deviceId: 'dev-upgraded',
                replaceLegacy: true,
                activeMinutes: 70,
                unassignedTasks: 3,
                projects: [{ projectKey: 'up-case', label: '案子1', minutes: 70 }],
            }),
            200,
            'D0新桌面带replaceLegacy重传'
        );
        const sumReplace = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7', upOwner.key)), 200, 'replaceLegacy汇总');
        const d0Day = sumReplace.members[0].daily.find((d: any) => d.date === D0);
        assert.strictEqual(d0Day.activeMinutes, 70, 'replaceLegacy 后 D0 应为 70 分钟而非 60+70=130');
        assert.strictEqual(sumReplace.projects.find((p: any) => p.projectKey === 'up-case')?.minutes, 70, '项目时长也应替换而非翻倍');
        assert.strictEqual(sumReplace.kpi.unassignedTasks, 3, '未分派待办为 3 而非 6');
        const leftLegacy = (db.prepare("SELECT COUNT(*) n FROM team_usage_daily_device WHERE teamId = ? AND accountId = ? AND date = ? AND deviceId = 'legacy'").get(upTeam.team.id, upOwner.id, D0) as { n: number }).n;
        assert.strictEqual(leftLegacy, 0, 'legacy 行应已在同一事务内删除');

        // 没带 replaceLegacy 的真实两台电脑（一台老桌面 + 一台新桌面）同日仍相加
        await read(await postUsage(upOwner.key, { date: D2, activeMinutes: 40 }), 200, 'D2老桌面电脑A');
        await read(await postUsage(upOwner.key, { date: D2, deviceId: 'dev-second-pc', activeMinutes: 50 }), 200, 'D2新桌面电脑B无replaceLegacy');
        const sumTwoPc = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7', upOwner.key)), 200, '真实双机汇总');
        const d2Day = sumTwoPc.members[0].daily.find((d: any) => d.date === D2);
        assert.strictEqual(d2Day.activeMinutes, 90, '无 replaceLegacy 时一老一新两台电脑同日照旧相加 40+50=90');
        ok('19.3 老桌面升级去重（unassignedTasks 不翻倍、replaceLegacy 原子替换、无标记双机仍相加）');
    }

    // --- 19.4 必改 5：补齐 4 处测试缺口（/consent 端点、updateFirm enabledAt、退所重入同所 M5、跨所建新所总部 M4）---
    {
        // (a) POST /api/account/team/consent: 401 / 404 / 409 stale_consent_epoch / 200
        await expectErr(await postConsent(undefined, { consentEpoch: 'x' }), 401, 'unauthorized', '未登录调 /consent');
        const lone = mkUser('consent-lone');
        await expectErr(await postConsent(lone.key, { consentEpoch: 'x' }), 404, 'no_team', '无团队调 /consent');

        // (b) updateFirm workloadBoardEnabledAt 开启 / 幂等保持 / 关闭清 null（打红 M9）
        const mHead = mkUser('m9-head');
        const mSub = mkUser('m9-sub');
        const mHeadTeam = await read(await teamRoute.POST(jreq('/api/account/team', mHead.key, 'POST', { name: 'M9总部' })), 200, 'M9总部');
        await read(await firmRoute.POST(jreq('/api/account/team/firm', mHead.key, 'POST', { name: 'M9律所' })), 200, 'M9律所');
        const vf0 = await read(await teamRoute.GET(req('/api/account/team', mHead.key)), 200, 'M9初始');
        assert.strictEqual(vf0.team.workloadBoardEnabledAt, null);
        const fOn1 = await read(await patchFirm(mHead.key, { workloadBoardEnabled: true }), 200, 'M9开律所看板');
        assert.strictEqual(typeof fOn1.firm.workloadBoardEnabledAt, 'string', 'updateFirm 开启必须写入 workloadBoardEnabledAt');
        const vf1 = await read(await teamRoute.GET(req('/api/account/team', mHead.key)), 200, 'M9开后GET');
        assert.strictEqual(vf1.team.workloadBoardEnabledAt, fOn1.firm.workloadBoardEnabledAt);
        const fOn2 = await read(await patchFirm(mHead.key, { workloadBoardEnabled: true }), 200, 'M9幂等再开');
        assert.strictEqual(fOn2.firm.workloadBoardEnabledAt, fOn1.firm.workloadBoardEnabledAt, '重复开启保持原开启时刻');
        const fOff = await read(await patchFirm(mHead.key, { workloadBoardEnabled: false }), 200, 'M9关律所看板');
        assert.strictEqual(fOff.firm.workloadBoardEnabledAt, null, 'updateFirm 关闭清回 null');
        await read(await patchFirm(mHead.key, { workloadBoardEnabled: true }), 200, 'M9再开');
        const mFirmCode = (await read(await teamRoute.GET(req('/api/account/team', mHead.key)), 200, 'M9所码')).firm.joinCode;

        // 子团队并入 M9 律所 → 用 /consent 测试 409 与 200（打红 M8）
        const mSubTeam = await read(await teamRoute.POST(jreq('/api/account/team', mSub.key, 'POST', { name: 'M9子队' })), 200, 'M9子队');
        await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', mSub.key, 'POST', { code: mFirmCode })), 200, 'M9子队入所');
        const vSubNeed = await read(await teamRoute.GET(req('/api/account/team', mSub.key)), 200, 'M9子队待同意');
        assert.strictEqual(vSubNeed.memberConsentRequired, true);
        await expectErr(await postConsent(mSub.key, {}), 409, 'stale_consent_epoch', '缺 epoch 调 /consent');
        await expectErr(await postConsent(mSub.key, { consentEpoch: 'firm:wrong:epoch' }), 409, 'stale_consent_epoch', '旧 epoch 调 /consent');
        const cOk = await read(await postConsent(mSub.key, { consentEpoch: vSubNeed.team.consentEpoch }), 200, '正确 epoch 调 /consent');
        assert.strictEqual(cOk.memberConsentRequired, false);
        assert.strictEqual(cOk.consentEpoch, vSubNeed.team.consentEpoch);
        const vSubDone = await read(await teamRoute.GET(req('/api/account/team', mSub.key)), 200, '同意后 GET');
        assert.strictEqual(vSubDone.memberConsentRequired, false);

        // (c) 退出 M9 律所后重新并入【同一 M9 律所】→ 同一 firmId，单靠 allowedInFirmScope 屏蔽旧数据（单独打红 M5）
        backdateTeamAll(mHeadTeam.team.id, pastIso(15));
        backdateTeamAll(mSubTeam.team.id, pastIso(15));
        await read(await postConsent(mSub.key, { consentEpoch: (await read(await teamRoute.GET(req('/api/account/team', mSub.key)), 200, '重读epoch')).team.consentEpoch }), 200, '回溯后重确认');
        await read(
            await postUsage(mSub.key, {
                date: D2,
                deviceId: 'dev-m5',
                activeMinutes: 75,
                projects: [{ projectKey: 'm5-old-stay', label: '前次入所旧案', minutes: 75 }],
            }),
            200,
            '首次在M9律所上报D2'
        );
        // 把 receivedAt 也回溯到 5 天前，模拟历史期上报
        db.prepare('UPDATE team_usage_daily_device SET receivedAt = ? WHERE teamId = ? AND date = ?').run(pastIso(5), mSubTeam.team.id, D2);
        db.prepare('UPDATE team_project_daily_device SET receivedAt = ? WHERE teamId = ? AND date = ?').run(pastIso(5), mSubTeam.team.id, D2);
        // 退所后重新并入【同一律所 M9】
        await read(await leaveFirm(mSub.key, mSubTeam.team.id), 200, 'M5退M9所');
        await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', mSub.key, 'POST', { code: mFirmCode })), 200, 'M5重新并入同一M9所');
        const sumRejoinSame = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', mHead.key)), 200, '重入同所立刻查汇总');
        assert.strictEqual(sumRejoinSame.kpi.activeMinutes, 0, '退所重入同一律所后，前次入所的旧数据不得出现在本次入所汇总（打红 M5）');
        assert.deepStrictEqual(sumRejoinSame.projects, []);

        // (d) 退所后自己建【新律所 M4】成为总部团队 → teamId === headTeamId，单靠 SQL AND firmId = ? 屏蔽 M9 旧数据（单独打红 M4）
        await read(await leaveFirm(mSub.key, mSubTeam.team.id), 200, 'M4退M9所');
        await read(await firmRoute.POST(jreq('/api/account/team/firm', mSub.key, 'POST', { name: 'M4新建律所' })), 200, 'M4子队自建新所当总部');
        await read(await patchFirm(mSub.key, { workloadBoardEnabled: true }), 200, 'M4新所开看板');
        const sumM4 = await read(await summaryRoute.GET(req('/api/account/team/summary?range=7&scope=firm', mSub.key)), 200, 'M4新所总部查汇总');
        assert.strictEqual(sumM4.kpi.activeMinutes, 0, '前旧律所 firmId 的历史行不得泄漏进自建新所总部汇总（打红 M4）');
        assert.deepStrictEqual(sumM4.projects, []);
        ok('19.4 /consent 全路径(M8)、updateFirm enabledAt(M9)、重入同所隔离(M5)、旧所退所建新所隔离(M4)');
    }

    // --- 19.5 回滚期 NULL firm_consent_epoch 处理（必改 6） ---
    {
        // (a) 独立团队（不在任何律所）且 firm_consent_epoch = NULL → 视为已同意，照常上报
        const rbSolo = mkUser('rb-solo');
        const rbSoloTeam = await read(await teamRoute.POST(jreq('/api/account/team', rbSolo.key, 'POST', { name: '回滚独立队' })), 200, '建回滚独立队');
        await read(await patchTeam(rbSolo.key, { workloadBoardEnabled: true }), 200, '独立队开看板');
        backdateTeamAll(rbSoloTeam.team.id, pastIso(10));
        db.prepare('UPDATE team_member SET firm_consent_epoch = NULL WHERE teamId = ? AND accountId = ?').run(rbSoloTeam.team.id, rbSolo.id);
        const vRbSolo = await read(await teamRoute.GET(req('/api/account/team', rbSolo.key)), 200, '独立队NULL纪元GET');
        assert.strictEqual(vRbSolo.memberConsentRequired, false, '不在律所且同意编号为 NULL 时视为已同意');
        await read(await postUsage(rbSolo.key, { date: D0, activeMinutes: 20 }), 200, '独立队NULL纪元照常上报');

        // (b) 已在律所里的团队且 firm_consent_epoch = NULL（即便回滚期并入导致 firm_joined_at 为 NULL）→ 仍要重新同意！
        const rbFirmHead = mkUser('rb-firm-head');
        const rbFirmSub = mkUser('rb-firm-sub');
        await read(await teamRoute.POST(jreq('/api/account/team', rbFirmHead.key, 'POST', { name: '回滚总部' })), 200, '建回滚总部');
        await read(await firmRoute.POST(jreq('/api/account/team/firm', rbFirmHead.key, 'POST', { name: '回滚律所' })), 200, '建回滚律所');
        await read(await patchFirm(rbFirmHead.key, { workloadBoardEnabled: true }), 200, '回滚律所开看板');
        const rbFirmCode = (await read(await teamRoute.GET(req('/api/account/team', rbFirmHead.key)), 200, '回滚所码')).firm.joinCode;
        const rbSubTeam = await read(await teamRoute.POST(jreq('/api/account/team', rbFirmSub.key, 'POST', { name: '回滚并入子队' })), 200, '建回滚子队');
        await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', rbFirmSub.key, 'POST', { code: rbFirmCode })), 200, '子队并入回滚律所');
        backdateTeamAll(rbSubTeam.team.id, pastIso(10));
        // 模拟回滚期 v82 代码并入：firm_joined_at = NULL 且 firm_consent_epoch = NULL
        db.prepare('UPDATE team SET firm_joined_at = NULL WHERE id = ?').run(rbSubTeam.team.id);
        db.prepare('UPDATE team_member SET firm_consent_epoch = NULL WHERE teamId = ?').run(rbSubTeam.team.id);
        const vRbFirm = await read(await teamRoute.GET(req('/api/account/team', rbFirmSub.key)), 200, '律所内NULL纪元GET');
        assert.strictEqual(vRbFirm.memberConsentRequired, true, '团队在律所里且同意编号为空时必须仍要求重新同意（不可按无并入时刻放行）');
        await expectErr(
            await postUsage(rbFirmSub.key, { date: D0, activeMinutes: 20 }),
            403,
            'firm_reconsent_required',
            '回滚期并入律所且无同意编号上报必须 403'
        );
        ok('19.5 回滚期 NULL 同意编号：独立团队照常上报，律所内团队（含无并入时刻）仍须重新同意');
    }

    // --- 19.6 小问题 3（同日换律所不覆写旧所当日行）& 小问题 5（退所后看板保持关闭） ---
    {
        // 小问题 5：独立团队开看板 → 入所 → 退所 → 看板必须保持关闭
        const s5Head = mkUser('s5-head');
        const s5Sub = mkUser('s5-sub');
        await read(await teamRoute.POST(jreq('/api/account/team', s5Head.key, 'POST', { name: 'S5总部' })), 200, 'S5总部');
        await read(await firmRoute.POST(jreq('/api/account/team/firm', s5Head.key, 'POST', { name: 'S5律所' })), 200, 'S5律所');
        const s5Code = (await read(await teamRoute.GET(req('/api/account/team', s5Head.key)), 200, 'S5码')).firm.joinCode;
        const s5SubTeam = await read(await teamRoute.POST(jreq('/api/account/team', s5Sub.key, 'POST', { name: 'S5子队' })), 200, 'S5子队');
        await read(await patchTeam(s5Sub.key, { workloadBoardEnabled: true }), 200, 'S5子队独立时先开看板');
        await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', s5Sub.key, 'POST', { code: s5Code })), 200, 'S5子队入所');
        await read(await leaveFirm(s5Sub.key, s5SubTeam.team.id), 200, 'S5子队退所');
        const vS5After = await read(await teamRoute.GET(req('/api/account/team', s5Sub.key)), 200, 'S5退所后GET');
        assert.strictEqual(vS5After.team.workloadBoardEnabled, false, '退所后看板必须保持关闭，由管理者重新打开');
        assert.strictEqual(vS5After.team.workloadBoardEnabledAt, null);

        // 小问题 3：同日换律所 → 新律所起算日为次日，当日上报被拒/忽略，旧律所当日行原样保留不被覆盖
        const s3F1 = mkUser('s3-f1');
        const s3F2 = mkUser('s3-f2');
        const s3Sub = mkUser('s3-sub');
        await read(await teamRoute.POST(jreq('/api/account/team', s3F1.key, 'POST', { name: 'S3甲总部' })), 200, 'S3甲总部');
        const s3Firm1 = await read(await firmRoute.POST(jreq('/api/account/team/firm', s3F1.key, 'POST', { name: 'S3甲所' })), 200, 'S3甲所');
        await read(await patchFirm(s3F1.key, { workloadBoardEnabled: true }), 200, 'S3甲所开看板');
        const s3Code1 = (await read(await teamRoute.GET(req('/api/account/team', s3F1.key)), 200, 'S3甲码')).firm.joinCode;

        await read(await teamRoute.POST(jreq('/api/account/team', s3F2.key, 'POST', { name: 'S3乙总部' })), 200, 'S3乙总部');
        await read(await firmRoute.POST(jreq('/api/account/team/firm', s3F2.key, 'POST', { name: 'S3乙所' })), 200, 'S3乙所');
        await read(await patchFirm(s3F2.key, { workloadBoardEnabled: true }), 200, 'S3乙所开看板');
        const s3Code2 = (await read(await teamRoute.GET(req('/api/account/team', s3F2.key)), 200, 'S3乙码')).firm.joinCode;

        const s3Team = await read(await teamRoute.POST(jreq('/api/account/team', s3Sub.key, 'POST', { name: 'S3调动队' })), 200, 'S3调动队');
        await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', s3Sub.key, 'POST', { code: s3Code1 })), 200, 'S3入甲所');
        backdateTeamAll(s3Team.team.id, pastIso(10));
        const vS3F1 = await read(await teamRoute.GET(req('/api/account/team', s3Sub.key)), 200, 'S3甲所视图');
        await read(await postUsage(s3Sub.key, { date: D0, deviceId: 'dev-s3', consentEpoch: vS3F1.team.consentEpoch, activeMinutes: 55 }), 200, '在甲所上报D0');

        // 同日退出甲所并入乙所
        await read(await leaveFirm(s3Sub.key, s3Team.team.id), 200, 'S3退甲所');
        await read(await firmJoinRoute.POST(jreq('/api/account/team/firm/join', s3Sub.key, 'POST', { code: s3Code2 })), 200, 'S3并入乙所');
        const vS3F2 = await read(await teamRoute.GET(req('/api/account/team', s3Sub.key)), 200, 'S3乙所视图');
        await expectErr(
            await postUsage(s3Sub.key, { date: D0, deviceId: 'dev-s3', consentEpoch: vS3F2.team.consentEpoch, activeMinutes: 25 }),
            403,
            'date_before_firm_join',
            '同日并入乙所后，当日 D0 不可上报到乙所'
        );
        const f1RowCount = (db.prepare('SELECT COUNT(*) n FROM team_usage_daily_device WHERE teamId = ? AND accountId = ? AND date = ? AND firmId = ?').get(s3Team.team.id, s3Sub.id, D0, s3Firm1.firm.id) as { n: number }).n;
        assert.strictEqual(f1RowCount, 1, '旧律所甲的当日行必须原样保留、不得被乙所覆盖');
        ok('19.6 小问题 3（同日换律所不覆写旧所当日行）与小问题 5（退所后看板保持关闭）');
    }
}

console.log(`\n全部通过：${passed} 项`);
