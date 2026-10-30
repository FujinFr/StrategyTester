# memecoin/api/src/modules/tweets — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's
> FUNCTIONS.md), reuse it. Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub or not created yet) · `→ path` = defined in another file.

## tweets.controller.ts
- `tweetsController` — POST /tweets/verify (admin), GET /tokens/:mint/tweet-verifications ⬜

## tweets.service.ts
- `TweetsService.requestVerification(url, mint)` ⬜ → `TweetsRepository.enqueueVerification`
- `TweetsService.forMint(mint)` ⬜ → `TweetsRepository.forMint`

## tweets.repository.ts
- `forMint(mint)` · `enqueueVerification(url, mint)` — the verdict itself is computed by the Rust core ⬜
