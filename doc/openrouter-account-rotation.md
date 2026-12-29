# OpenRouter 账号轮换运行手册

适用场景：当前 OpenRouter 账号被上游（Anthropic / Google / OpenAI）以 ToS 为由封禁（403），需要把所有用户迁到新账号铸造的子 key，且不丢用量、不重复扣费。

## 原理

- 用户钱包的扣费完全来自各 key 的远端 `usage`（`settleUsage` 回抄）。轮换不碰这条口径，只保证「旧 key 的最后一分钱用量先结算、再禁用」。
- 每个 `openrouter_keys` 行带 `mgmtAccount`（management key 的 sha256 前 12 位，只存指纹，不存 key）。读取、改限额、禁用某个 key 时自动使用铸造它的账号的 management key。
- 迁移 50 会给存量行回填指纹：配了 `OPENROUTER_PROVISIONING_KEY_RETIRED` 则记为旧账号，否则记为当前账号。回填前就是 NULL 的行，在配了旧 key 时一律按旧账号处理。
- 轮换对每把旧账号的活跃 key：结算 -> 禁用 -> 读禁用后的最终用量再结算 -> 标记退役（`disabledAt`）并写入 `openrouter_rotated_key`。不主动铸新 key。
- 用户下一次 `syncAiQuota`（打开账户页 / 桌面端轮询 / 每小时对账）发现没有有效 key，会在新账号下铸造，limit = 折算（钱包余额），而余额已被上面的结算扣过，因此新 limit = 剩余，不会重复发放。
- 对账循环（`/api/admin/ai/reconcile`）继续用旧账号 key 回读退役 key，把迟到用量结算进钱包；超过 7 天宽限期，或用量连续 24 小时不变，或远端 404，即收口。
- 已知边界：新 key 铸造后到迟到用量被回读之间，用户可能多花一点；钱包不够扣时只扣到 0 并写 `admin_audit: ai_usage_shortfall`，由平台承担，口径与既有逻辑一致。
- 后付费用户（`postpaid_external_budget` 有记录）不在本流程范围，会被标为 `skipped_postpaid`，需人工处理（后付费目前开关全关）。

## 步骤

1. 环境变量（`.env` / 进程管理器）：
   - `OPENROUTER_PROVISIONING_KEY` = 新账号的 management key
   - `OPENROUTER_PROVISIONING_KEY_RETIRED` = 旧账号的 management key
2. 部署含迁移 50 的版本并重启（迁移自动回填指纹）。重启后新用户立即在新账号下铸 key，旧 key 仍由旧账号读取，不会 404。
3. 先 dry-run（只读，不写库、不发任何写请求，输出每个会被处理的用户和当前远端用量）：
   `npx tsx --tsconfig tsconfig.json scripts/openrouter-rotate.mts`
   也可调 `POST /api/admin/ai/rotate`（默认 dry-run，管理员 cookie）。确认列表与预期一致（目前 5 个用户 / 5 个活跃 key）。
4. 正式执行（幂等，可重复跑）：
   `npx tsx --tsconfig tsconfig.json scripts/openrouter-rotate.mts --apply`
   或 `POST /api/admin/ai/rotate` body `{"dryRun": false}`。任何一项 `failed` 时退出码为 1，修好原因后直接重跑即可。
5. 验证：
   - 让一个测试用户打开账户页或触发 `POST /api/account/ai-key`，确认铸出新 key（OpenRouter 新账号后台可见 `awd-user-<id>`），并实际调用一次 Claude 成功。
   - 管理后台「AI」页的 OpenRouter 账号行：有效 key 应全部是 current，「待回读的退役 key」等于被轮换的数量，并在宽限期后归零。
   - 对账 cron 照常每小时跑；退役 key 的迟到用量会自动结算。
6. 宽限期（7 天）后「待回读」为 0，再从环境中移除 `OPENROUTER_PROVISIONING_KEY_RETIRED`。在此之前不要移除，否则读不到旧 key 的用量。

## 排错

- `retired_key_missing`：未配置 `OPENROUTER_PROVISIONING_KEY_RETIRED`，轮换拒绝执行，不改任何数据。
- `same_account`：两个 key 是同一账号。
- 日志 / 错误信息里只会出现账号指纹，不会出现 key 材料。

## 按地区分账号（item 302，#5 账号）

这一模式**不是**上面的整体轮换：新账号只发给能用闭源权重模型的地区，其余用户留在旧账号。

- 开关：`OPENROUTER_REGION_GATED_ACCOUNT=1`，且 `OPENROUTER_PROVISIONING_KEY`（新账号）与 `OPENROUTER_PROVISIONING_KEY_RETIRED`（旧账号）都配置、指纹不同；任一条件不满足即按原来的单账号行为。**不要再跑上面的整体轮换步骤**，否则所有人都会被搬到新账号。
- 国家来源：服务器本机 IP 库（`AI_REGION_COUNTRY_SOURCE=geoip`，默认关闭 = 所有人国家未知、留在旧账号），部署与每月更新见 DEPLOY.md 9.4.1。
- 闭源家族开关：`AI_CLOSED_WEIGHT_FAMILIES`（anthropic,openai,google，默认全关）。新账号密钥只看国家是否在任一家族的支持表里，与开关无关。
- 每种情形拿到哪把密钥（`app/api/account/ai-key/route.ts` + `lib/openrouter-account-routing.ts`）：
  - 支持的国家：已有新账号密钥 → 原样返回；持旧账号密钥 → 旧钥排队停用并结算，新账号签一把返回；没有密钥 → 新账号签一把。
  - CN / HK / MO / 未知 / 无可信头：已有旧账号密钥 → 原样返回；没有 → 用旧账号签一把。
  - 持新账号密钥却从不支持的国家来：新钥排队停用，旧账号签一把返回；新钥绝不下发（账号不符时返回 502/409）。
  - `OPENROUTER_RETIRED_ONLY_USERS`（逗号分隔的用户 id）：永远旧账号。eval-ci 账号与北京 QA 账号要列在这里。
  - 后台同步（账户页、对账、购买、网页 AI）在旧账号签发；只有 ai-key 请求按地区改签。
- 余额搬迁：`scripts/openrouter-migrate-new-account.mts [--users 1,2] [--apply]`，默认只读数据库出计划（不调用 OpenRouter 管理接口、不打印密钥，只打印密钥哈希前 8 位与金额）。剩余额度 = 钱包折算额度，新钥 limit 由 `openRouterAllowanceUsd` 算出，旧钥停用后照常回读迟到用量。dry run 用的是上次结算的用量，不是实时用量。`--apply` 只在协调人确认后运行。
- 验证：`npm run test:openrouter-two-accounts`（假管理接口按密钥区分两个账号，含 CN 头的北京 QA 场景）。

## OpenRouter 护栏：按密钥、按家族放行闭源模型（item 302）

账号之外，新账号（当前账号）工作区里还有一道护栏：合并策略（工作区默认，挡三家闭源）加六个按「被挡家族集合」命名的
非默认子集策略。站点在 `/api/account/ai-key` 交密钥前、以及桌面端定时读 `/api/account/ai-usage` 时（后台、节流），
按本次请求的地区判定把密钥放到对应位置：全挡 = 默认；全放 = 退出默认；其余 = 挂一条子集策略。
代码 `lib/platform-ai/closed-block.ts`，环境变量 `OPENROUTER_CLOSED_BLOCK_WORKSPACE_ID` /
`OPENROUTER_CLOSED_BLOCK_DEFAULT_POLICY_ID` / `OPENROUTER_CLOSED_BLOCK_POLICIES`，三项都不配即关闭、行为与以前相同。
规则、失败处理、每日清单刷新、回退步骤与「合并策略必须保持默认、子集策略不能设默认」的警告都在 DEPLOY.md 9.4.1。
只处理当前账号签出的密钥；旧账号（开放权重路径）的密钥不动。

### 不留存总闸（dev-board#2286，2026-12-29，代码已写，没有启用）

客户手里有自己的密钥，客户端带什么参数靠不住，所以由策略本身强制走不留存线路，并允许安全留存。
每把密钥同时只能有一条策略，所以八条策略（默认、六条子集、一条什么都不挡的）都带下面八项，值全是 `true`：
`enforce_zdr_anthropic`、`enforce_zdr_openai`、`enforce_zdr_google`、`enforce_zdr_xai`、`enforce_zdr_other`、
`allow_safety_retention_google`、`allow_safety_retention_openai`、`allow_safety_retention_other`。

**开关**是 `OPENROUTER_CLOSED_BLOCK_POLICIES` 里多出的 `"none"` 键，值为第八条策略的 ID。没有它，行为与上面写的相同。有了它：

- 三家都允许的地区不再退出默认，改挂 `"none"`。
- 交密钥前读回当前策略，模型限制和八项缺一样就不交，接口回 502 `upstream_failed`，提示过几分钟再试。
  管理接口出故障时，美国用户也会遇到（以前不会）。
- 新密钥：先读默认策略和本地区要用的策略，确认都带总闸，再建密钥。建好后停用、读回它确实在默认策略下，
  趁停用着换到本地区的策略、再读回，然后才启用。建密钥的接口不能直接建成停用的，
  所以建好到停用之间有一两秒它是启用的，但这时密钥还没有交给任何人。中途失败，它留在更换队列里，下次同步或每分钟的定时任务会停掉它。
- 启用请求发出去却没拿到确定结果的（超时、断线、同时在注销账号），一律重新排进更换队列。停用满一分钟再回读一次，
  之后每小时回读；读到又被启用了（请求晚到），重新停用，直到确认停住。
- 首次取密钥的管理接口调用次数（假接口实测，`scripts/verify-openrouter-closed-block.mts` 逐步核对）。「首次」指进程刚启动、还没读过策略：

  | 地区 | 未开总闸 | 开总闸，首次 | 开总闸，之后 |
  |---|---|---|---|
  | 美国（三家都放） | 4 | 8（头两次并行，等 7 轮） | 7 |
  | 混合（部分放） | 4 | 8（头两次并行，等 7 轮） | 7 |
  | 中国内地（全挡） | 2 | 5 | 5 |
- 旧账号的密钥没有这道闸。

**启用顺序**。第 2 步和第 4 步会马上影响客户，都要等带「按官网名单显示模型」的桌面正式版发布以后再做，否则客户会点到用不了的模型。

1. 建第八条策略：不挡任何模型，只带八项，不设为默认。
2. 给现有七条策略各加八项，其他字段不动，再逐条读回。工作区里所有继承默认策略的密钥（不只是客户的）会立刻受约束。
   编辑旧策略时，返回的 ID 可能变成新的，以返回的为准，同步改环境变量。每日清单刷新时发现 ID 变了，日志会有一行错误提醒。
3. 只读检查现有密钥：`npx tsx --tsconfig tsconfig.json scripts/openrouter-bind-lock.mts`，要带上含 `"none"` 的环境变量。有冲突先处理，不要继续。
4. 绑定：先用 `--users=<一个测试账户> --apply --record=<新文件>` 试一把，核对后再去掉 `--users`。脚本逐把写、逐把读回，出错就停。
5. 给站点设上 `"none"` 并部署。设上以后，没绑过的密钥也会在客户端下次请求时自动换绑。

**退回**：先从站点环境变量里撤掉 `"none"` 并重启，否则下次请求又会换绑。再用 `--restore=<记录文件>` 看要退回什么，加 `--apply` 执行；加 `--users=<用户ID,…>` 只退这几个。
退回后这些密钥可能重新允许留存，先确认再做。记录文件里有密钥哈希和用户 ID，没有密钥，权限 0600，不入库。

**启用时逐项实测**：

- [ ] 八种地区组合各取一把，读回模型限制和八项。
- [ ] 一个普通模型、一个只有安全留存线路的模型（如 `google/gemini-3.6-flash`）能用；一个没有不留存线路的模型（如 `qwen/qwen3.7-flash`）被拒。
- [ ] 决策辅助 `typesafe/jev-1.13`（接口 `/api/alpha/decisions`）返回 200。12-29 前用只有五项的写法测过，八项的写法要复测一次。
- [ ] 图片模型出一张图。账户可用额度要在 1 美元以上，之前因额度不够没测成。
- [ ] 新注册账户首次取密钥：成功，且总时长在桌面端 15 秒的等待上限以内。

