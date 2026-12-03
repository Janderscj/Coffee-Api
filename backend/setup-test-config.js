process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL ??= 'error';
process.env.JWT_SECRET = 'test-secret-not-real';

process.env.MONGO_URI = 'mongodb://127.0.0.1:27019/coffee_test';
process.env.CACHE_ENABLED = 'false';
