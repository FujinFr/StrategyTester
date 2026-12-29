import { Injectable } from '@nestjs/common';
import { MAX_CONTACTS, MAX_REPORTED_REJECTIONS } from '../contacts.constants';
import type { ContactDto, ContactImportDto, ContactListDto } from '../dto/contact-response.dto';
import { ContactAlreadyExistsError, ContactNotFoundError, EmptyCsvError, InvalidHandleError, TooManyContactsError } from '../errors/contacts.errors';
import type { IContactRecord, INewContact, IParsedContacts } from '../interfaces/contacts.interface';
import { ContactsRepository } from '../repositories/contacts.repository';
import { cleanLabel, parseContactsCsv } from '../utils/parse-contacts-csv';
import { parseXHandle } from '../utils/x-handle';

@Injectable()
export class ContactsService {
  constructor(private readonly contactsRepository: ContactsRepository) {}

  async list(userId: string): Promise<ContactListDto> {
    const records: IContactRecord[] = await this.contactsRepository.list(userId);
    return { items: records.map(toContactDto) };
  }

  async add(userId: string, handleText: string, label: string | undefined): Promise<ContactDto> {
    const handle: string = requireHandle(handleText);
    if ((await this.contactsRepository.count(userId)) >= MAX_CONTACTS) throw new TooManyContactsError();
    const created: IContactRecord | null = await this.contactsRepository.insert(userId, { handle, label: cleanLabel(label) });
    if (created === null) throw new ContactAlreadyExistsError(handle);
    return toContactDto(created);
  }

  /** Adds what is missing. A bad line never blocks the others; a file that would pass the limit adds nothing. */
  async importCsv(userId: string, csv: string): Promise<ContactImportDto> {
    const { contacts, rejected }: IParsedContacts = parseContactsCsv(csv);
    if (contacts.length === 0 && rejected.length === 0) throw new EmptyCsvError();
    if (contacts.length > MAX_CONTACTS) throw new TooManyContactsError();

    const missing: INewContact[] = await this.missingFrom(userId, contacts);
    if (missing.length + (await this.contactsRepository.count(userId)) > MAX_CONTACTS) throw new TooManyContactsError();
    const added: number = missing.length === 0 ? 0 : await this.contactsRepository.insertMissing(userId, missing);
    return {
      added,
      alreadyPresent: contacts.length - added,
      rejectedCount: rejected.length,
      rejected: rejected.slice(0, MAX_REPORTED_REJECTIONS),
    };
  }

  async remove(userId: string, handleText: string): Promise<void> {
    if (!(await this.contactsRepository.remove(userId, requireHandle(handleText)))) throw new ContactNotFoundError();
  }

  async removeAll(userId: string): Promise<void> {
    await this.contactsRepository.removeAll(userId);
  }

  private async missingFrom(userId: string, contacts: INewContact[]): Promise<INewContact[]> {
    const existing = new Set<string>(await this.contactsRepository.findExistingHandles(userId, contacts.map(({ handle }) => handle)));
    return contacts.filter(({ handle }) => !existing.has(handle));
  }
}

function requireHandle(text: string): string {
  const handle: string | null = parseXHandle(text);
  if (handle === null) throw new InvalidHandleError();
  return handle;
}

function toContactDto({ handle, label, createdAt }: IContactRecord): ContactDto {
  return { handle, label, createdAt };
}
