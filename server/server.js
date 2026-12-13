const dns = require("node:dns");

dns.setServers(["8.8.8.8", "1.1.1.1"]);
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const http = require("http");
const { Server } = require("socket.io");
require("dotenv").config();

const { validateEnv } = require("./config/env");
const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const { verifyCsrf } = require("./middleware/csrfMiddleware");
const { notFoundHandler, errorHandler } = require("./middleware/errorMiddleware");

const envConfig = validateEnv();
const allowedOrigin = new URL(envConfig.clientUrl).origin;

// Routes that already run verifyCsrf internally (after route-level rate limiting)
const AUTH_CSRF_ROUTES = new Set([
    "/api/v1/auth/register",
    "/api/v1/auth/login",
    "/api/v1/auth/logout"
]);

const app = express();
const server = http.createServer(app);

// 1. Express settings
if (envConfig.nodeEnv === "production") {
    app.set("trust proxy", 1);
}

// 2. CORS with validated frontend origin and credentials
app.use(cors({
    origin: (requestOrigin, callback) => {
        if (!requestOrigin || requestOrigin === allowedOrigin) {
            return callback(null, true);
        }
        return callback(null, false);
    },
    credentials: true
}));

// 3. JSON body parsing
app.use(express.json());

// 4. Cookie parsing
app.use(cookieParser());

// 5. Global CSRF protection (skip POST auth routes that already invoke verifyCsrf directly)
app.use((req, res, next) => {
    const normalizedPath = req.path.length > 1 ? req.path.replace(/\/+$/, "") : req.path;
    if (req.method === "POST" && AUTH_CSRF_ROUTES.has(normalizedPath)) {
        return next();
    }
    return verifyCsrf(req, res, next);
});

const io = new Server(server, {
    cors: {
        origin: allowedOrigin,
        methods: ["GET", "POST"],
        credentials: true
    }
});

// 6. API routes
app.get("/api/v1/health", (req, res) => {
    res.json({
        success: true,
        message: "Cosmic Quest backend is running!"
    });
});

app.use("/api/v1/auth", authRoutes);

io.on("connection", (socket) => {
    console.log("Player connected:", socket.id);
});

// 7. Not-found handler
app.use(notFoundHandler);

// 8. Centralized error handler
app.use(errorHandler);

let startPromise = null;

const startServer = async () => {
    if (server.listening) {
        return server;
    }

    if (startPromise) {
        return startPromise;
    }

    startPromise = (async () => {
        await connectDB();

        await new Promise((resolve, reject) => {
            const onError = (err) => {
                server.off("listening", onListening);
                reject(err);
            };
            const onListening = () => {
                server.off("error", onError);
                console.log(`Cosmic Quest server running on port ${envConfig.port}`);
                resolve();
            };

            server.once("error", onError);
            server.once("listening", onListening);
            server.listen(envConfig.port);
        });

        return server;
    })();

    try {
        return await startPromise;
    } catch (err) {
        startPromise = null;
        throw err;
    }
};

if (require.main === module) {
    startServer().catch((err) => {
        console.error("Failed to start Cosmic Quest server:", err.message);
        process.exit(1);
    });
}

module.exports = {
    app,
    server,
    io,
    startServer
};
