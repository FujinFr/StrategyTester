/** Attempts given to the AI (first answer + repairs) before answering 422. */
export const MAX_PARSE_ATTEMPTS = 3;
/** Upper bound of the user's description, in characters. */
export const MAX_STRATEGY_TEXT_LENGTH = 2000;
/** Schema errors sent back to the AI / the client: the first ones are enough, the rest is noise. */
export const MAX_RULE_ERRORS = 5;
