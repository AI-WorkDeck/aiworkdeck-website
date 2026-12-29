// SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * 移除与加入同时发生，由两个真实进程服务（同一个库文件）。
 *
 * 子进程跑「加入 / 接受邀请 / 重置码 / 发邀请」，在它第 k 条**事务外**的 SQL 之后停住；
 * 父进程此时完成移除，再放它走完。k 从 0 起逐条试到这条请求不再停为止，
 * 所以每个「查完再写」的空档都走到一次，不靠碰运气。结果只有一种可以接受：没进去。
 *
 * 必须在空目录里执行：cd <空目录> && npx tsx --tsconfig <repo>/tsconfig.json <repo>/scripts/verify-team-race.mts
 */
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

assert.ok(!fs.existsSync('package.json'), '必须在隔离目录运行');
const { getDb } = await import('@/lib/db');
const team = await import('@/lib/team');
const { findOrCreateByEmail, findOrCreateByPhone, findUserById } = await import('@/lib/users');

const MAIL_SITE = process.env.NEXT_PUBLIC_AWD_SITE === 'intl';
type Op = 'accept' | 'join' | 'joinFirm' | 'resetCode' | 'invite';
interface Job { op: Op; who: string; arg?: string; pauseAt: number }
interface Reply { value?: string; error?: string; paused: boolean }

function perform({ op, who, arg }: Job): string {
    const user = findUserById(who)!;
    if (op === 'accept') return team.acceptInvite(user, arg!).id;
    if (op === 'join') return team.joinByCode(user, arg).id;
    if (op === 'joinFirm') return team.joinFirmByCode(who, arg).id;
    if (op === 'resetCode') return team.regenerateJoinCode(who);
    return team.createInvite(who, arg, 'ADMIN').id;
}

if (process.argv[2] === 'child') {
    const db = getDb();
    const cell = new Int32Array(new SharedArrayBuffer(4));
    let count = 0;
    let pauseAt = -1;
    const prepare = db.prepare.bind(db);
    db.prepare = ((sql: string) => {
        const stmt = prepare(sql);
        for (const method of ['get', 'all', 'run'] as const) {
            const real = stmt[method].bind(stmt) as (...a: unknown[]) => unknown;
            (stmt as unknown as Record<string, unknown>)[method] = (...args: unknown[]) => {
                const result = real(...args);
                if (!db.inTransaction && pauseAt >= 0 && count++ === pauseAt) {
                    fs.writeFileSync('paused', '');
                    while (!fs.existsSync('go')) Atomics.wait(cell, 0, 0, 1);
                }
                return result;
            };
        }
        return stmt;
    }) as typeof db.prepare;
    process.on('message', (job: Job) => {
        count = 0;
        pauseAt = job.pauseAt;
        const reply: Reply = { paused: false };
        try {
            reply.value = perform(job);
        } catch (e) {
            reply.error = e instanceof team.TeamError ? e.code : String(e);
        }
        reply.paused = count > job.pauseAt;
        process.send!(reply);
    });
    process.send!('ready');
} else {
    getDb();
    let n = 0;
    const person = () => {
        n++;
        const ident = MAIL_SITE ? `race-${n}@test.local` : `139${String(n).padStart(8, '0')}`;
        const { user } = MAIL_SITE ? findOrCreateByEmail(ident) : findOrCreateByPhone(ident);
        return { user, id: user.id, ident };
    };
    const teamOf = (id: string) => team.getMembership(id)?.teamId ?? null;
    /** 一个有律所的总部团队：owner、admin、member。 */
    const world = () => {
        const [owner, admin, member] = [person(), person(), person()];
        const head = team.createTeam(owner.user, '总部').id;
        const code = team.getMyTeamView(owner.user) as { joinCode?: string };
        team.joinByCode(admin.user, code.joinCode);
        team.joinByCode(member.user, code.joinCode);
        team.changeMemberRole(owner.id, admin.id, 'ADMIN');
        team.createFirm(owner.id, '律所');
        const view = team.getMyTeamView(owner.user) as { joinCode: string; firm: { id: string; joinCode: string } };
        return { owner, admin, member, head, code: view.joinCode, firmId: view.firm.id, firmCode: view.firm.joinCode };
    };

    interface Round { op: Op; who: string; arg?: string; remove: () => void; inside: (r: Reply) => boolean }
    const cases: Record<string, () => Round> = {
        '被移除的人接受更早的邀请': () => {
            const w = world();
            const x = person();
            team.joinByCode(x.user, w.code);
            // 直接写库：现在凭码加入会关掉先前的邀请，这里要的是「移除那一刻邀请还开着」
            const now = Date.now();
            const id = `inv-${n}`;
            getDb().prepare(
                `INSERT INTO team_invite (id, teamId, ${MAIL_SITE ? 'email' : 'phone'}, role, createdBy, createdAt, expiresAt)
                 VALUES (?, ?, ?, 'ADMIN', ?, ?, ?)`
            ).run(id, w.head, x.ident, w.owner.id, new Date(now - 60_000).toISOString(), new Date(now + 86_400_000).toISOString());
            return { op: 'accept', who: x.id, arg: id, remove: () => team.removeMember(w.owner.id, x.id), inside: () => teamOf(x.id) === w.head };
        },
        '别人拿着刚作废的团队码加入': () => {
            const w = world();
            const y = person();
            return { op: 'join', who: y.id, arg: w.code, remove: () => team.removeMember(w.owner.id, w.member.id), inside: () => teamOf(y.id) === w.head };
        },
        '别的团队拿着刚作废的律所码并入': () => {
            const w = world();
            const y = person();
            const t = team.createTeam(y.user, '外队').id;
            return { op: 'joinFirm', who: y.id, arg: w.firmCode, remove: () => team.removeMember(w.owner.id, w.admin.id), inside: () => team.getTeam(t)?.firmId === w.firmId };
        },
        '正被移除的 ADMIN 重置团队码': () => {
            const w = world();
            return {
                op: 'resetCode', who: w.admin.id, remove: () => team.removeMember(w.owner.id, w.admin.id),
                inside: r => {
                    if (!r.value) return false;
                    try { team.joinByCode(w.admin.user, r.value); } catch { /* 码已作废 */ }
                    return teamOf(w.admin.id) === w.head;
                },
            };
        },
        '正被移除的 ADMIN 给别人发邀请': () => {
            const w = world();
            const y = person();
            return {
                op: 'invite', who: w.admin.id, arg: y.ident, remove: () => team.removeMember(w.owner.id, w.admin.id),
                inside: r => {
                    if (!r.value) return false;
                    try { team.acceptInvite(y.user, r.value); } catch { /* 邀请已关闭 */ }
                    return teamOf(y.id) === w.head;
                },
            };
        },
    };

    const child = fork(fileURLToPath(import.meta.url), ['child'], { stdio: 'inherit' });
    const next = () => new Promise<Reply>(r => child.once('message', m => r(m as Reply)));
    await next();
    const failed: string[] = [];
    for (const [name, make] of Object.entries(cases)) {
        let pauses = 0;
        for (let k = 0; k < 50; k++) {
            fs.rmSync('paused', { force: true });
            fs.rmSync('go', { force: true });
            const round = make();
            const insideAtStart = round.inside({ paused: false });
            const reply = next();
            let done = false;
            void reply.then(() => { done = true; });
            child.send({ op: round.op, who: round.who, arg: round.arg, pauseAt: k } satisfies Job);
            while (!done && !fs.existsSync('paused')) await new Promise(r => setTimeout(r, 1));
            if (!fs.existsSync('paused')) break; // 走完了，没有更多空档
            // 停下时已经写完提交了：那就是「先加入，后移除了别人」，顺序正当，不算空档
            const joinedFirst = !insideAtStart && round.inside({ paused: true });
            if (!joinedFirst) pauses++;
            round.remove();
            fs.writeFileSync('go', '');
            if (round.inside(await reply) && !joinedFirst) failed.push(`${name}（停在第 ${k + 1} 条查询之后）`);
        }
        console.log(`  ${name}：试了 ${pauses} 个空档`);
    }
    child.kill();
    assert.deepEqual(failed, [], '移除落在空档里时，下列请求仍然成功');
    console.log('\n全部通过：两个进程同时服务时，移除之后没有人进得来');
}
