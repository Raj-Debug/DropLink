const path = require("node:path");

require("dotenv").config({
    path: path.resolve(__dirname, "../.env")
});
const app = require("./app");
const connectDB = require("./config/db");
const redisClient = require("./config/redis");

const http = require("node:http");
const { Server } = require("socket.io");

const httpServer = http.createServer(app);


const socketAuth = require("./middleware/socketAuth");
const socketHandler = require("./sockets/socketHandler");


const io = new Server(httpServer, {
    cors: {
        origin: "http://localhost:5173"
    }
});

const PORT = process.env.PORT || 5000;

io.use(socketAuth);

socketHandler(io);

async function startServer() {
    try {
        await connectDB();
        await redisClient.connect();

        httpServer.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });
    }
    catch (err) {
        console.error("Server startup failed:", err);
        process.exit(1);
    }
}

startServer();