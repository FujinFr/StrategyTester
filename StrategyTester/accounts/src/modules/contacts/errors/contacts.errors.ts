import { MAX_CONTACTS } from '../contacts.constants';

/** The text is neither an X handle nor the address of an X profile. */
export class InvalidHandleError extends Error {
  constructor() {
    super('handle must be an X handle (1 to 15 letters, digits or _) or the address of an X profile');
    this.name = 'InvalidHandleError';
  }
}

export class EmptyCsvError extends Error {
  constructor() {
    super('the file has no line to import');
    this.name = 'EmptyCsvError';
  }
}

export class TooManyContactsError extends Error {
  constructor() {
    super(`a list holds at most ${MAX_CONTACTS} contacts`);
    this.name = 'TooManyContactsError';
  }
}

export class ContactAlreadyExistsError extends Error {
  constructor(handle: string) {
    super(`@${handle} is already in the list`);
    this.name = 'ContactAlreadyExistsError';
  }
}

export class ContactNotFoundError extends Error {
  constructor() {
    super('no such contact');
    this.name = 'ContactNotFoundError';
  }
}
