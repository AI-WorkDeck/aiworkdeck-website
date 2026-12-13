-- SPDX-FileCopyrightText: 2026 北京公富信息技术有限公司 and AI WorkDeck contributors
-- SPDX-License-Identifier: AGPL-3.0-or-later
-- 回滚到不认识 api_keys.bridge 的旧版本时，换代码前后各执行一次，可重复执行（dev-board#430，见 DEPLOY.md）。
-- 旧代码把两类 Key 合在一起数 10 个名额，超出时从最旧的开始吊销，一次登录可能挤掉多台桌面端。
-- 执行后回到旧代码原本的行为：满 10 把的账号，之后每次登录仍会掉最旧的一把。
-- 这里只吊销超出名额的桥接 Key（最旧的先走），桌面端的 Key 一把不动；
-- 被吊销的那次手机 / 插件登录，国内站 AI 要重新登录后才恢复。
UPDATE api_keys SET revokedAt = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE id IN (
  SELECT id FROM (
    SELECT b.id,
      ROW_NUMBER() OVER (PARTITION BY b.userId ORDER BY b.createdAt DESC, b.id DESC) AS rank,
      (SELECT COUNT(*) FROM api_keys d WHERE d.userId = b.userId AND d.bridge = 0 AND d.revokedAt IS NULL) AS devices
    FROM api_keys b WHERE b.bridge = 1 AND b.revokedAt IS NULL
  ) WHERE rank > 10 - devices
);
