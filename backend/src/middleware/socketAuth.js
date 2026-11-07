const crypto = require("crypto");

function socketAuth(socket, next) {
    try {
        const deviceName = socket.handshake.auth?.deviceName;

        if (
            typeof deviceName !== "string" ||
            !deviceName.trim() ||
            deviceName.trim().length > 30
        ) {
            return next(new Error("Invalid device name"));
        }

        // Generate a unique guest identity
        socket.userId = crypto.randomUUID();

        // Attach device name
        socket.deviceName = deviceName.trim();

        console.log("Device Connected:", socket.deviceName);

        next();
    }
    catch (err) {
        console.error("Socket authentication failed:", err.message);
        next(new Error("Connection failed"));
    }
}

module.exports = socketAuth;