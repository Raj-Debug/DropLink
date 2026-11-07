const path = require("node:path");

require("dotenv").config({
    path: path.resolve(__dirname, "../.env")
});

const app = require("./app");
const connectDB = require("./config/db");
const redisClient = require("./config/redis");

const http = require("node:http");
const { Server } = require("socket.io");

const socketAuth = require("./middleware/socketAuth");
const socketHandler = require("./sockets/socketHandler");

// Create HTTP server
const httpServer = http.createServer(app);

// Socket.IO configuration
const io = new Server(httpServer, {
    cors: {
        origin: process.env.FRONTEND_URL || "http://localhost:5173"
    }
});

const PORT = process.env.PORT || 5000;

// Socket authentication and event handlers
io.use(socketAuth);
socketHandler(io);

// Start server
async function startServer() {
    try {
        await connectDB();
        await redisClient.connect();

        httpServer.listen(PORT, "0.0.0.0", () => {
            console.log(`Server running on port ${PORT}`);
        });

    } catch (err) {
        console.error("Server startup failed:", err);
        process.exit(1);
    }
}

startServer();
