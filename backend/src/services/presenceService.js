const redisClient = require("../config/redis");

async function addUserSocket(userId, socketId) {
    const key = `user:${userId}:sockets`;

    await redisClient.sAdd(key, socketId);
}

async function removeUserSocket(userId, socketId) {
    const key = `user:${userId}:sockets`;

    await redisClient.sRem(key, socketId);
}

async function getUserSockets(userId) {
    const key = `user:${userId}:sockets`;

    return await redisClient.sMembers(key);
}

module.exports = {
    addUserSocket,
    removeUserSocket,
    getUserSockets
};