-- Schema owned by sqlx (Rust). The TS API never migrates: it generates its types from this DB
-- with kysely-codegen. Run: `sqlx migrate run` (cargo install sqlx-cli --no-default-features --features postgres,rustls)
--
-- This first migration holds only the two tables the rest hangs from. The other tables of spec §13
-- arrive with the brick that fills them (one migration each), in this order, each foreign key
-- pointing to an earlier table:
--   trades, trade_aggregates_1m, holder_snapshots, security_assessments, opportunity_signals,
--   paper_positions, paper_trades, provider_health, watched_wallets, wallet_trades,
--   tweet_verifications, jobs
-- Indexes: (token_id, ts) on every time series, and on the scores (spec §13).
--
-- RULE for every table, this one and the future ones: `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`,
-- and every foreign key points to `<table>.id` (like the `_id` of a Mongoose document). A uuid is
-- opaque and not guessable (a sequential id leaks volume and invites enumeration), can be generated
-- by the writer before the insert, and gen_random_uuid() is built into Postgres 13+: no extension.

-- One row per Pump.fun token ever seen.
CREATE TABLE tokens (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    -- base58 address of the mint: the business key, unique but not the primary key, so the
    -- address format can change without touching every foreign key
    mint        text        NOT NULL UNIQUE,
    name        text        NOT NULL,
    symbol      text        NOT NULL,
    -- base58 address of the creator wallet
    creator     text        NOT NULL,
    -- timestamptz, not timestamp: a bare timestamp silently depends on the session time zone
    created_at  timestamptz NOT NULL,
    -- mirror of TokenStatus in api/src/interfaces/memecoin.types.ts: change both together
    status      text        NOT NULL DEFAULT 'watched'
                CHECK (status IN ('rejected', 'quarantined', 'watched', 'paper_eligible'))
);

-- Bonding-curve state of a token at one instant (time series).
CREATE TABLE curve_snapshots (
    id                     uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    -- a token's history goes away with the token
    token_id               uuid        NOT NULL REFERENCES tokens (id) ON DELETE CASCADE,
    ts                     timestamptz NOT NULL,
    -- Reserves are on-chain u64 amounts, and the curve maths run in u128 (reserve products reach
    -- ~2^128). numeric(39,0) holds any u128 exactly (u128 max has 39 digits), where a float
    -- would round: never a float for an amount.
    virtual_sol_reserves   numeric(39, 0) NOT NULL,
    virtual_token_reserves numeric(39, 0) NOT NULL,
    real_sol_reserves      numeric(39, 0) NOT NULL,
    real_token_reserves    numeric(39, 0) NOT NULL,
    -- true once the curve is completed (the token has graduated)
    complete               boolean     NOT NULL,
    -- one snapshot per token and instant; its index is also the (token_id, ts) index of the
    -- time series, so there is no second one to maintain
    UNIQUE (token_id, ts)
);
