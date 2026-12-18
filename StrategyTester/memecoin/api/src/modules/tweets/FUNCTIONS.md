# modules/tweets — function map

> Read this BEFORE writing a function: if it already exists (here or in another part's FUNCTIONS.md), reuse it.
> Update this file in the same change as the code (add, rename, delete).
> Format: caller first, the functions it calls indented below, one short line each.
> ✅ written · ⬜ planned (stub: throws 'TODO') · `→ path` = defined in another file.

Skeleton (spec §10.4–10.6): the contract is visible (dto/ and interfaces/ are written), every function body is `throw new Error('TODO')`.
The verdict is deterministic and computed by the Rust core; the API only queues a request and serves the stored reports.

## controllers/tweets.controller.ts
- `TweetsController` — POST /tweets/verify (admin) ⬜ → `TweetsService.requestVerification` (request `VerifyTweetDto`, answer `TweetVerificationRequestedDto`)
- `TweetsController` — GET /tokens/:mint/tweet-verifications ⬜ → `TweetsService.forMint` (answer `TweetVerificationDto[]`; the mint is validated like `MintParamsDto` → modules/tokens/dto/)
- no route yet: the controller class is empty

## services/tweets.service.ts
- `TweetsService.requestVerification(url, mint)` ⬜ → `TweetsRepository.enqueueVerification` (returns the job id)
- `TweetsService.forMint(mint)` ⬜ → `TweetsRepository.forMint`

## repositories/tweets.repository.ts
- `TweetsRepository.forMint(mint)` ⬜ — the stored reports of a token (collection `tweet_verifications`, written by the worker)
- `TweetsRepository.enqueueVerification(url, mint)` ⬜ — queues the request for the Rust core, returns the job id

## dto/
- `tweets.dto.ts` — `VerifyTweetDto`: `url` (https, ≤ 2048), optional `mint` (`@IsSolanaAddress`) ✅
- `tweets-response.dto.ts` — `TweetVerificationRequestedDto` (`jobId`), `TweetVerificationDto` (`tweetId` as decimal text, `verdict` of `TWEET_VERDICTS`, `reasons`) ✅

## interfaces/tweet-records.interface.ts
- `ITweetVerificationRecord` — a stored report as the repository returns it (`TweetVerdict` → src/interfaces/memecoin.types.ts) ✅

## entities/ · utils/ · errors/
- none yet ⬜: the entity (`tweet_verifications`), a record → DTO mapper and the errors (invalid tweet URL…) come with the routes
