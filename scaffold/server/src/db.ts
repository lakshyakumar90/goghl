import mongoose from 'mongoose';
import { config } from './config.js';

export async function connectDb() {
  await mongoose.connect(config.mongoUrl, { serverSelectionTimeoutMS: 3000 });
}

export const closeDb = () => mongoose.disconnect();
