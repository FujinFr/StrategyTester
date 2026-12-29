// All persistence of the contacts. Every query is bound to a user: there is no way to read or delete another one's.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { HydratedDocument, Model, mongo } from 'mongoose';
import { isDuplicateKeyError } from '../../../utils/mongo-errors';
import { Contact } from '../entities/contact.entity';
import type { IContactRecord, INewContact } from '../interfaces/contacts.interface';

@Injectable()
export class ContactsRepository {
  constructor(@InjectModel(Contact.name) private readonly contactModel: Model<IContactRecord>) {}

  /** The whole list, by handle. */
  async list(userId: string): Promise<IContactRecord[]> {
    return this.contactModel.find({ userId }).sort({ handle: 1 }).lean<IContactRecord[]>().exec();
  }

  async count(userId: string): Promise<number> {
    return this.contactModel.countDocuments({ userId }).exec();
  }

  /** Those of `handles` already in the list. */
  async findExistingHandles(userId: string, handles: string[]): Promise<string[]> {
    return this.contactModel.distinct('handle', { userId, handle: { $in: handles } }).exec();
  }

  /** Null when the handle is already in the list (the unique index decides, even under concurrency). */
  async insert(userId: string, contact: INewContact): Promise<IContactRecord | null> {
    try {
      const created: HydratedDocument<IContactRecord> = await this.contactModel.create({ ...contact, userId });
      return created.toObject();
    } catch (error: unknown) {
      if (isDuplicateKeyError(error)) return null;
      throw error;
    }
  }

  /** Adds the missing ones and leaves the others untouched; returns how many were added. */
  async insertMissing(userId: string, contacts: INewContact[]): Promise<number> {
    const createdAt = new Date();
    const result: mongo.BulkWriteResult = await this.contactModel.bulkWrite(
      contacts.map(({ handle, label }) => ({
        updateOne: { filter: { userId, handle }, update: { $setOnInsert: { label, createdAt } }, upsert: true },
      })),
      { ordered: false },
    );
    return result.upsertedCount;
  }

  /** True when this call removed it. */
  async remove(userId: string, handle: string): Promise<boolean> {
    const result: mongo.DeleteResult = await this.contactModel.deleteOne({ userId, handle }).exec();
    return result.deletedCount === 1;
  }

  async removeAll(userId: string): Promise<void> {
    await this.contactModel.deleteMany({ userId }).exec();
  }
}
