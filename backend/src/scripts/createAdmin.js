// Creates the first admin, or promotes an existing user to admin.
// Input comes from environment variables so the password never appears in shell history:
//   ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD
// On the server: docker compose exec -T -e ADMIN_NAME -e ADMIN_EMAIL -e ADMIN_PASSWORD coffee-api node src/scripts/createAdmin.js
import 'dotenv/config';
import mongoose from 'mongoose';
import connectDB from '#config/db.js';
import { createOrPromoteAdmin } from '#services/user.service.js';

const run = async () => {
  await connectDB();
  try {
    const { email, result } = await createOrPromoteAdmin({
      name: process.env.ADMIN_NAME,
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    });
    console.log(`${email}: ${result}`);
  } catch (error) {
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

run();
