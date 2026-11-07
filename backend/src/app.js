const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const app = express();

const authRoutes = require("./routes/authRoutes");

app.use(helmet());

app.use(cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173"
}));

app.use(express.json());

app.use("/api/auth", authRoutes);

app.get("/", (req, res) => {
    res.json({
        message: "DropLink API is running"
    });
});

module.exports = app;
