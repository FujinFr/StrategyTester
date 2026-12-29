import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { mongooseOptions } from './mongoose.config';
import { DatabaseLifecycle } from './services/database-lifecycle.service';

// The Mongoose connection; the entities of each module are the schema, there is no migration.
@Module({
  imports: [MongooseModule.forRootAsync({ inject: [ConfigService], useFactory: mongooseOptions })],
  providers: [DatabaseLifecycle],
})
export class DatabaseModule {}
