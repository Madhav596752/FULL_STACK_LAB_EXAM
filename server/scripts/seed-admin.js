import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { connectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';

const ADMIN_EMAIL = 'admin@demo.com';
const ADMIN_USERNAME = 'admin';

async function seedAdmin() {
  if (env.nodeEnv === 'production') {
    throw new Error('Refusing to seed admin credentials in production.');
  }
  if (
    !env.adminPassword ||
    Buffer.byteLength(env.adminPassword, 'utf8') < 8 ||
    Buffer.byteLength(env.adminPassword, 'utf8') > 72
  ) {
    throw new Error('Set ADMIN_PASSWORD to 8–72 bytes in server/.env.');
  }

  await connectDb();
  const [usernameAccount, emailAccount] = await Promise.all([
    User.findOne({ username: ADMIN_USERNAME }),
    User.findOne({ email: ADMIN_EMAIL }),
  ]);
  if (usernameAccount && emailAccount && usernameAccount.id !== emailAccount.id) {
    throw new Error('The admin username and email belong to different accounts.');
  }

  const admin = usernameAccount || emailAccount;
  if (admin && admin.role !== 'ADMIN') {
    throw new Error('Refusing to promote a non-admin account.');
  }

  const passwordHash = await bcrypt.hash(env.adminPassword, 10);
  if (admin) {
    await User.updateOne(
      { _id: admin._id },
      {
        $set: {
          username: ADMIN_USERNAME,
          passwordHash,
        },
      },
    );
  } else {
    await User.create({
      name: 'Admin',
      username: ADMIN_USERNAME,
      email: ADMIN_EMAIL,
      phone: '9000000000',
      passwordHash,
      role: 'ADMIN',
    });
  }

  console.log('Admin login configured: username admin, password from ADMIN_PASSWORD.');
}

seedAdmin()
  .catch((error) => {
    console.error('Admin seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
