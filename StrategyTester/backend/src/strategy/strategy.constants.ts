/** Attempts given to the AI (first answer + repairs) before answering 422. */
export const MAX_PARSE_ATTEMPTS = 3;
/** Total budget of one parse (all attempts): past it, the client has given up anyway → 503. */
export const MAX_PARSE_DURATION_MS = 90_000;
/** Upper bound of the user's description, in characters. */
export const MAX_STRATEGY_TEXT_LENGTH = 2000;
/** Schema errors sent back to the AI / the client: the first ones are enough, the rest is noise. */
export const MAX_RULE_ERRORS = 5;
