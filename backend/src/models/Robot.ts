import mongoose, { Schema, Document } from 'mongoose';

export interface IRobotDoc extends Document {
  ownerId: string;
  ownerUsername: string;
  name: string;
  description: string;
  chassisType: string;
  components: any[];
  appearance: Record<string, any>;
  stats: Record<string, number>;
  program: Record<string, any>;
  isPublished: boolean;
  likes: number;
  likedBy: string[];
  clonesCount: number;
  remixedFromId?: string;
  compileXpAwarded?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const RobotSchema = new Schema<IRobotDoc>(
  {
    ownerId: { type: String, required: true, index: true },
    ownerUsername: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    chassisType: { type: String, default: 'body_basic' },
    components: { type: Schema.Types.Mixed, default: [] },
    appearance: { type: Schema.Types.Mixed, default: {} },
    stats: { type: Schema.Types.Mixed, default: {} },
    program: { type: Schema.Types.Mixed, default: {} },
    isPublished: { type: Boolean, default: false, index: true },
    likes: { type: Number, default: 0, index: true },
    likedBy: { type: [String], default: [] },
    clonesCount: { type: Number, default: 0 },
    remixedFromId: { type: String },
    compileXpAwarded: { type: Boolean, default: false },
  },
  { timestamps: true }
);

RobotSchema.index({ isPublished: 1, likes: -1 });

export const RobotModel = mongoose.model<IRobotDoc>('Robot', RobotSchema);
