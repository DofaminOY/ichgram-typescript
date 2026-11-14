import mongoose from "mongoose";
/** Создаёт подключение к MongoDB через Mongoose. */
export async function connectToDatabase(uri: string): Promise<void> {
    await mongoose.connect(uri);
    console.info("MongoDB connected");
}
