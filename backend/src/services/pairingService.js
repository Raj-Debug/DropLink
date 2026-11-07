const crypto = require("crypto");
const redisClient = require("../config/redis");

const CODE_EXPIRY = 120;

async function createPairingCode(socketId) {

    for (let i = 0; i < 5; i++) {

        // Generate a six-digit code
        const code = crypto.randomInt(100000, 1000000).toString();

        // Store code -> socketId in Redis
        const result = await redisClient.set(
            `pairing:${code}`,
            socketId,
            {
                EX: CODE_EXPIRY,
                NX: true
            }
        );

        // NX ensures an existing code isn't overwritten
        if (result === "OK") {
            return code;
        }
    }

    throw new Error("Could not generate pairing code");
}

async function consumePairingCode(code) {

    // Validate code
    if (typeof code !== "string" || !/^\d{6}$/.test(code)) {
        throw new Error("Invalid pairing code");
    }

    // Retrieve and delete atomically
    const socketId = await redisClient.getDel(`pairing:${code}`);

    if (!socketId) {
        throw new Error("Pairing code expired or invalid");
    }

    return socketId;
}

module.exports = {
    createPairingCode,
    consumePairingCode
};