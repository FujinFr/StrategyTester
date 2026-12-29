import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ContactsDataModule } from './contacts-data.module';
import { ContactsController } from './controllers/contacts.controller';
import { ContactsService } from './services/contacts.service';

/** The X accounts each user follows. */
@Module({
  imports: [AuthModule, ContactsDataModule],
  controllers: [ContactsController],
  providers: [ContactsService],
})
export class ContactsModule {}
