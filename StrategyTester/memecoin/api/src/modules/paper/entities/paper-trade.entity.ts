import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { TRADE_SIDES, type TradeSide } from '../../../interfaces/memecoin.types';
import { PaperPosition } from './paper-position.entity';

@Schema()
export class PaperTrade extends Document<any> {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: PaperPosition.name, required: true, description: '_id of the paper position this simulated trade belongs to' })
  positionId: Types.ObjectId;

  @Prop({ type: String, enum: TRADE_SIDES, required: true, description: 'buy at entry, sell at exit' })
  side: TradeSide;

  @Prop({ type: Date, required: true, description: 'Instant of the simulated execution (signal + simulated latency)' })
  at: Date;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'SOL spent (buy) or received (sell), in lamports (u64, exact)' })
  solLamports: Types.Decimal128;

  @Prop({ type: MongooseSchema.Types.Decimal128, required: true, description: 'Tokens received (buy) or sold (sell), in smallest token units (u64, exact)' })
  tokens: Types.Decimal128;

  @Prop({ type: Date, required: true, description: 'capturedAt of the curve snapshot the price was computed on, rounded up to the second: proves the simulated latency' })
  curveSnapshotAt: Date;

  @Prop({ type: [String], default: [], description: 'The reasons the system gave for this decision' })
  reasons: string[];
}

export const PaperTradeSchema = SchemaFactory.createForClass(PaperTrade);

// One buy and one sell per position: saving a trade again changes nothing.
PaperTradeSchema.index({ positionId: 1, side: 1 }, { unique: true });
// The trades of one position, in order; _id makes the order total when two trades share an instant.
PaperTradeSchema.index({ positionId: 1, at: 1, _id: 1 });
