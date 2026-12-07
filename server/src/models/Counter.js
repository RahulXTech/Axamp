import mongoose from 'mongoose'

// Running numbers (e.g. the next Lead ID), bumped atomically with $inc
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, required: true, default: 0 },
  },
  { versionKey: false, collection: 'counters' },
)

export const Counter = mongoose.models.Counter ?? mongoose.model('Counter', counterSchema)
