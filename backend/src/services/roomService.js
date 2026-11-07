const redisClient = require("../config/redis");
const crypto = require("crypto");

async function createRoom(userId) {
    const roomId = crypto.randomUUID();

    const roomKey = `room:${roomId}`;
    const membersKey = `room:${roomId}:members`;

    // Store host information
    await redisClient.set(roomKey, JSON.stringify({
        host: userId
    }), {
        EX: 1800
    });

    // Add host as the first member
    await redisClient.sAdd(membersKey, userId);

    // Set expiry for members too
    await redisClient.expire(membersKey, 1800);

    return roomId;
}

async function joinRoom(roomId, userId) {
    const roomKey = `room:${roomId}`;
    const membersKey = `room:${roomId}:members`;

    // Check if room exists
    const room = await redisClient.get(roomKey);

    if (!room) {
        throw new Error("Room does not exist or has expired");
    }

    // Add user to members
    await redisClient.sAdd(membersKey, userId);

    // Refresh expiry
    await redisClient.expire(roomKey, 1800);
    await redisClient.expire(membersKey, 1800);

    return true;
}

async function getRoomMembers(roomId) {
    const membersKey = `room:${roomId}:members`;

    return await redisClient.sMembers(membersKey);
}

async function deleteRoom(roomId) {
    const roomKey = `room:${roomId}`;
    const membersKey = `room:${roomId}:members`;

    await redisClient.del([roomKey, membersKey]);
}

module.exports = {
    createRoom,
    joinRoom,
    getRoomMembers,
    deleteRoom
};