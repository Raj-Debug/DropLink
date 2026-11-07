const {
    addUserSocket,
    removeUserSocket
} = require("../services/presenceService");

const {
    createPairingCode,
    consumePairingCode
} = require("../services/pairingService");

const signalingHandler = require("./signallingHandler");

function socketHandler(io) {

    io.on("connection", async (socket) => {

        const userId = socket.userId;
        const socketId = socket.id;

        // Register device presence
        try {
            await addUserSocket(userId, socketId);
            console.log("Device connected:", socket.deviceName);
        }
        catch (err) {
            console.error("Presence error:", err);
        }

        // Existing WebRTC signaling
        signalingHandler(io, socket);


        // 1. GENERATE PAIRING CODE
        socket.on("pairing:create", async () => {
            try {
                const code = await createPairingCode(socket.id);

                socket.emit("pairing:code", {
                    code,
                    expiresIn: 120
                });

            }
            catch (err) {
                console.error("Pairing error:", err);

                socket.emit("pairing:error", {
                    message: err.message
                });
            }
        });


        // 2. REQUEST CONNECTION USING CODE
        socket.on("pairing:request", async ({ code } = {}) => {
            try {
                // Get the target device's Socket ID
                const targetSocketId = await consumePairingCode(code);

                // Prevent connecting to yourself
                if (targetSocketId === socket.id) {
                    throw new Error("You cannot connect to yourself");
                }

                // Check if target device is connected
                const targetSocket = io.sockets.sockets.get(targetSocketId);

                if (!targetSocket) {
                    throw new Error("Device is no longer connected");
                }

                // Notify the requesting device
                socket.emit("pairing:matched", {
                    targetSocketId,
                    targetDeviceName: targetSocket.deviceName
                });

                // Notify the receiving device
                targetSocket.emit("pairing:peer-found", {
                    requesterDeviceName: socket.deviceName
                });

                console.log(
                    `${socket.deviceName} is connecting to ${targetSocket.deviceName}`
                );

            }
            catch (err) {
                socket.emit("pairing:error", {
                    message: err.message
                });
            }
        });


        // 3. DISCONNECT
        socket.on("disconnect", async () => {
            try {
                await removeUserSocket(userId, socketId);

                console.log("Device disconnected:", socket.deviceName);

            }
            catch (err) {
                console.error("Disconnect error:", err);
            }
        });

    });

}

module.exports = socketHandler;