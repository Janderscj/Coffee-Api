import mongoose from 'mongoose';
import logger from './logger.js';

const connectDB = async () => {
  try {
    // Fail fast (5 s) when MongoDB is unreachable instead of the 30 s default,
    // so clients get a 500 before they give up and the error is recorded in metrics.
    const conn = await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    logger.info(`MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    logger.error(`Error: ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;
