import { afterAll, beforeAll, beforeEach } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.JWT_SECRET = "test-jwt-secret-with-at-least-thirty-two-characters";
process.env.JWT_EXPIRES_IN = "1h";
process.env.NODE_ENV = "test";

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri("mtto-tests");

beforeAll(async () => {
  await mongoose.connect(process.env.MONGODB_URI ?? "");
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});
