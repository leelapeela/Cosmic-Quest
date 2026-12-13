const AppError = require("../utils/AppError");

/**
 * Creates an in-memory sliding-window rate limiter keyed per IP and route.
 * Note: Suitable for single-instance deployments; multi-instance production scaling
 * requires a shared external store (such as Redis).
 *
 * @param {{
 *   windowMs?: number,
 *   max?: number,
 *   message?: string,
 *   cleanupIntervalMs?: number
 * }} [options]
 */
const createRateLimiter = (options = {}) => {
    const windowMs = options.windowMs !== undefined ? options.windowMs : 15 * 60 * 1000;
    const max = options.max !== undefined ? options.max : 10;
    const message = options.message ?? "Too many requests. Please try again later.";
    const cleanupIntervalMs =
        options.cleanupIntervalMs !== undefined
            ? options.cleanupIntervalMs
            : Math.min(windowMs, 5 * 60 * 1000);

    if (typeof windowMs !== "number" || !Number.isFinite(windowMs) || windowMs <= 0) {
        throw new Error("Rate limiter option 'windowMs' must be a positive finite number.");
    }

    if (typeof max !== "number" || !Number.isInteger(max) || max <= 0) {
        throw new Error("Rate limiter option 'max' must be a positive integer.");
    }

    if (
        typeof cleanupIntervalMs !== "number" ||
        !Number.isFinite(cleanupIntervalMs) ||
        cleanupIntervalMs <= 0
    ) {
        throw new Error(
            "Rate limiter option 'cleanupIntervalMs' must be a positive finite number."
        );
    }

    /** @type {Map<string, number[]>} */
    const requestStore = new Map();

    const cleanupExpiredEntries = (now = Date.now()) => {
        const windowStart = now - windowMs;
        for (const [key, timestamps] of requestStore.entries()) {
            const activeTimestamps = timestamps.filter((ts) => ts > windowStart);
            if (activeTimestamps.length === 0) {
                requestStore.delete(key);
            } else if (activeTimestamps.length !== timestamps.length) {
                requestStore.set(key, activeTimestamps);
            }
        }
    };

    const cleanupTimer = setInterval(() => {
        cleanupExpiredEntries();
    }, cleanupIntervalMs);

    // Do not keep the Node.js event loop alive for background cleanup
    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    const rateLimiter = (req, res, next) => {
        const now = Date.now();
        const windowStart = now - windowMs;

        const clientIp = req.ip || req.socket?.remoteAddress || "unknown";
        const routeKey = `${req.baseUrl || ""}${req.path || "/"}`;
        const storeKey = `${clientIp}:${routeKey}`;

        const existing = requestStore.get(storeKey) || [];
        const activeTimestamps = existing.filter((ts) => ts > windowStart);

        if (activeTimestamps.length >= max) {
            const oldestActive = activeTimestamps[0];
            const retryAfterSeconds = Math.max(
                1,
                Math.ceil((oldestActive + windowMs - now) / 1000)
            );

            requestStore.set(storeKey, activeTimestamps);
            if (typeof res.set === "function") {
                res.set("Retry-After", String(retryAfterSeconds));
            } else if (typeof res.setHeader === "function") {
                res.setHeader("Retry-After", String(retryAfterSeconds));
            }

            return next(new AppError(message, 429));
        }

        activeTimestamps.push(now);
        requestStore.set(storeKey, activeTimestamps);
        return next();
    };

    rateLimiter.cleanupExpiredEntries = cleanupExpiredEntries;
    rateLimiter.store = requestStore;
    rateLimiter.stopCleanup = () => clearInterval(cleanupTimer);

    return rateLimiter;
};

module.exports = {
    createRateLimiter
};
