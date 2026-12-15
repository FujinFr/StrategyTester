// Keyset pagination shared by every list of the API.
import type { Types } from 'mongoose';

/** Decoded pagination cursor: the sort key of the last row of the previous page, plus its _id as tie-break (a list whose key is unique, like a token's history, ignores `id`). */
export interface ICursor {
  at: Date;
  id: Types.ObjectId;
}
