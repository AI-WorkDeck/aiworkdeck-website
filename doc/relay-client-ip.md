<!-- SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors -->
<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# 云端转发时带上用户的真实地址

云端替用户向官网要验证码、登录、重设密码时，官网看到的是云端的地址，所有用户合在一起计次。带上下面两个请求头，官网就按用户的真实地址计：
要验证码的次数、输错密码的次数、重设密码时填错的次数。同一账号、号码或邮箱的限次不变。
实现在 `lib/relay-source.ts`，测试在 `scripts/verify-relay-source.mts`。环境变量见 DEPLOY.md「云端转发的用户地址」。

## 哪些请求要带

六个接口都要带：

| 路径（POST） | 账号取自请求体的 |
|---|---|
| `/api/auth/sms-login/send-code` | `phone` |
| `/api/auth/mail-login/send-code` | `email` |
| `/api/auth/password/reset/send-code` | `phone`；没有或为空时取 `email` |
| `/api/auth/captcha-challenge` | `phone`；没有或为空时取 `email` |
| `/api/auth/exchange-key` | `phone`；没有或为空时取 `email`；再没有取 `account` |
| `/api/auth/password/reset` | `phone`；没有或为空时取 `email` |

- 图形验证和发码要一起带：官网要求发图和核对来自同一个地址，只带一个会通不过。
- `exchange-key` 用密码登录时账号是 `account`，用验证码登录时是 `phone` 或 `email`。验证码登录官网目前不按地址计错误次数（每个验证码错 5 次作废），
  带了不会用到，云端不必区分，一律带上。
- 密码、验证码不参与签名。
- 这些字段都没有或都为空时，不要带这两个头。官网反正会拒绝这个请求。
- `/api/auth/password/setup` 不按地址计次，不用带。

## 请求头

```
X-AWD-Relay-Client-IP: 203.0.113.9
X-AWD-Relay-Sig: v1:<时间戳>:<签名>
```

- 地址：一个 IPv4 或 IPv6 地址。不带端口、方括号、网段或 `%` 后缀。必须是云端自己认定的用户地址，不能照抄用户请求里能随意填写的头。
- 只在用户地址是公网地址时带。内网和本机地址不带这两个头，官网就按云端地址限次：
  `10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、`127.0.0.0/8`、`169.254.0.0/16`、`100.64.0.0/10`，IPv6 的 `::1`、`fc00::/7`、`fe80::/10`，
  以及写成 `::ffff:` 开头的上述 IPv4 地址。这一条由云端判断，官网不检查：签名对的内网地址也会被当成一个用户。
- 时间戳：发出请求时的 Unix 时间，**毫秒**，13 位十进制数字。与官网的时钟相差不超过 60 秒。
- 签名：HMAC-SHA256，64 位小写十六进制。密钥是共享密钥字符串的 UTF-8 字节，不要先做 base64 或十六进制解码。
  官网的环境变量是 `AWD_RELAY_SECRET`，云端的是 `AWD_RELAY_SIG_SECRET`，两边填同一个值。

## 签名的内容

五行，用一个换行符（`\n`，0x0A）连接，末尾没有换行，UTF-8 编码：

```
awd-relay-v1
<时间戳>
<地址>
<路径>
<账号>
```

- 时间戳、地址与请求头里的逐字相同，不改写 IPv6 的写法。
- 路径与上表逐字相同，不含域名、查询参数和末尾的斜杠。
- 账号是请求体里那个字段的原值，不去空格、不改大小写、不补国家码。
- 账号放在最后，前四行都不可能含换行，所以不同的内容不会拼出同一段文字。

## 每次请求重新签

一个签名只认一次，重试也要用新的时间戳重新签。

## 不通过时

来源不在名单里，或者签名缺失、不对、过期、用过，官网都当作没有这两个头，照旧按来源地址限次。响应里不会说明。
要查原因，看官网日志里的 `[relay]`，只有原因代码，没有地址和账号：
`source` 来源不在名单里（每分钟最多记一条），`signature_format` 签名头缺失或格式不对，`address_format` 地址格式不对，
`timestamp` 时间差太大，`signature` 签名不对，`replay` 签名用过。没有任何 `[relay]` 时，要么已经认了，要么官网没配好，或者没收到这两个头。

## 样例

密钥 `example-secret-for-documentation-only-0001`，三组都用它：

```
时间戳  1798761600000
地址    203.0.113.9
路径    /api/auth/sms-login/send-code
账号    '13800138000'（引号不算）
X-AWD-Relay-Sig: v1:1798761600000:53995806f135b3ba5423b202f17da0061bfe2b6b9b3572d9745cff951f8d3a86
```

```
时间戳  1798761600000
地址    2001:db8:1:2::9
路径    /api/auth/mail-login/send-code
账号    ' User+Tag@Example.com'（引号不算）
X-AWD-Relay-Sig: v1:1798761600000:f694f43c4a384d7b5bba36b9271d5e234ca02bb03d7acad15c8ef06549027a77
```

```
时间戳  1798761600000
地址    203.0.113.9
路径    /api/auth/exchange-key
账号    'zhang-san'（引号不算）
X-AWD-Relay-Sig: v1:1798761600000:bc2dbb69a114e9f9dbba64259235a262ea3b65c1a3fbc0a63e85888da9ad22e8
```

第二组的账号开头有一个空格，用来核对没有改写原值。
