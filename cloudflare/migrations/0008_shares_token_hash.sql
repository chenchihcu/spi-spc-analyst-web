-- 0008_shares_token_hash.sql: 分享 token 只存 SHA-256 雜湊（v10.142.0）
-- shares.id 改為非秘密 handle；token 明文只出現在連結裡，D1 只存 token_hash。
-- 既有列 token_hash='' 為 legacy（id 仍是明文 token），由 tools/backfill-share-token-hash.mjs
-- 在部署後一次性轉換（產 handle、搬 R2 物件、清 audit）。部署順序：先套用本 migration，
-- 再部署程式，最後跑 backfill；合併前須經使用者核准套用（AGENTS.md 發布規則）。
ALTER TABLE shares ADD COLUMN token_hash TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_shares_token_hash ON shares (token_hash) WHERE token_hash <> '';
