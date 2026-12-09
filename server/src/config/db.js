import dns from 'node:dns';
import mongoose from 'mongoose';
import { env } from './env.js';

// Some ISP/router DNS servers block the SRV lookup used by mongodb+srv:// (error: querySrv ECONNREFUSED).
// Using public DNS servers for Node fixes it. Safe to keep, it only affects this app.
dns.setServers(['8.8.8.8', '1.1.1.1']);

export async function connectDb() {
  await mongoose.connect(env.mongoUri);
  console.log('MongoDB connected');
}