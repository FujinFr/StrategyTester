# modules/tweets — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

## controllers/tweets.controller.ts
- `TweetsController` — POST /tweets/verify (admin), GET /tokens/:mint/tweet-verifications ⬜ (no route yet)

## services/tweets.service.ts
- `TweetsService.requestVerification(url, mint)` ⬜ → `TweetsRepository.enqueueVerification`
- `TweetsService.forMint(mint)` ⬜ → `TweetsRepository.forMint`

## repositories/tweets.repository.ts
- `forMint(mint)` · `enqueueVerification(url, mint)` — the verdict itself is computed by the Rust core ⬜

## dto/verify-tweet.dto.ts
- `VerifyTweetDto` — `url`, optional `mint`
