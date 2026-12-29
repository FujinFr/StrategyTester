import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

/** An X account a user follows from the app. Private to that user. */
@Schema({ collection: 'x_contacts' })
export class Contact extends Document<any> {
  @Prop({ type: String, required: true, description: 'Id of the user who owns the contact, as hex text' })
  userId: string;

  @Prop({ type: String, required: true, description: 'X handle, lower case, without the @' })
  handle: string;

  @Prop({ type: String, default: null, description: 'Free text of the user, null when there is none' })
  label: string | null;

  @Prop({ type: Date, default: () => new Date(), required: true, description: 'Instant the contact was added' })
  createdAt: Date;
}

export const ContactSchema = SchemaFactory.createForClass(Contact);

// one contact per handle and user; also serves the list, sorted by handle
ContactSchema.index({ userId: 1, handle: 1 }, { unique: true });
