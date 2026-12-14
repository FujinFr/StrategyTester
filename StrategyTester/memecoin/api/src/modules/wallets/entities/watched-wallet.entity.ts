import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

@Schema()
export class WatchedWallet extends Document<any> {
  @Prop({ type: String, required: true, unique: true, description: 'Base58 address of the watched wallet (business key)' })
  address: string;

  @Prop({ type: Boolean, default: true, required: true, description: 'True while the wallet is watched, false once it was removed (soft removal)' })
  active: boolean;

  @Prop({ type: Date, default: () => new Date(), required: true, description: 'Instant the wallet was first added to the watch list' })
  createdAt: Date;

  @Prop({ type: Date, default: null, description: 'Instant the wallet was removed from the watch list, null while it is watched' })
  deactivatedAt: Date | null;
}

export const WatchedWalletSchema = SchemaFactory.createForClass(WatchedWallet);

WatchedWalletSchema.index({ active: 1, createdAt: -1, _id: -1 });
