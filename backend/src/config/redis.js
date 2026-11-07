const redis = require("redis");

const redisUrl = process.env.REDIS_URL?.trim();

console.log("Redis URL check:", {
    exists: Boolean(redisUrl),
    validProtocol: redisUrl?.startsWith("rediss://"),
    containsExtraVariable: redisUrl?.includes("REDIS_URL="),
    startsWithQuote: redisUrl?.startsWith('"')
});

const redisClient = redis.createClient({
    url: redisUrl
});

redisClient.on("error", (err) => {
    console.log("Redis error:", err);
});

module.exports = redisClient;