/** Contacts one user can keep: the whole list travels in one answer. */
export const MAX_CONTACTS = 5000;
/** Refused lines detailed in the answer of an import; the others are only counted. */
export const MAX_REPORTED_REJECTIONS = 20;
export const MAX_LABEL_LENGTH = 80;
/** Longest CSV accepted, in characters (the JSON body itself is limited to JSON_BODY_LIMIT). */
export const MAX_CSV_LENGTH = 900_000;
