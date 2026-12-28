/** The text is not a link to a tweet of x.com or twitter.com → 400. */
export class InvalidTweetUrlError extends Error {
  constructor() {
    super('url must be a link to a tweet (https://x.com/<account>/status/<id>)');
    this.name = 'InvalidTweetUrlError';
  }
}

/** No verification has this id → 404. */
export class TweetVerificationNotFoundError extends Error {
  constructor() {
    super('Tweet verification not found');
    this.name = 'TweetVerificationNotFoundError';
  }
}
