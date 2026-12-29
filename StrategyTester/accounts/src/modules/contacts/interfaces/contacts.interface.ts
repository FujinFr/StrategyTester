import type { Types } from 'mongoose';

/** What identifies a contact: its X handle, lower case and without the @. */
export interface INewContact {
  handle: string;
  /** Free text, null when there is none. */
  label: string | null;
}

export interface IContactRecord extends INewContact {
  _id: Types.ObjectId;
  /** Id of the user (Better Auth), as hex text. */
  userId: string;
  createdAt: Date;
}

export interface ICsvRejection {
  /** Line of the file, the first one being 1. */
  line: number;
  value: string;
}

export interface IParsedContacts {
  /** One per handle, in the order of the file. */
  contacts: INewContact[];
  rejected: ICsvRejection[];
}
