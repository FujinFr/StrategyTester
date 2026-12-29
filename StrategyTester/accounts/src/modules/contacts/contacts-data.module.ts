import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Contact, ContactSchema } from './entities/contact.entity';
import { ContactsRepository } from './repositories/contacts.repository';

/** The contacts' persistence alone: AuthModule erases them with the account, and ContactsModule itself needs AuthModule. */
@Module({
  imports: [MongooseModule.forFeature([{ name: Contact.name, schema: ContactSchema }])],
  providers: [ContactsRepository],
  exports: [ContactsRepository],
})
export class ContactsDataModule {}
