const dns = require("node:dns");
const mongoose = require("mongoose");
const { configureTestEnv } = require("./testEnv");

const BLOCKED_DB_NAMES = new Set([
    "admin",
    "local",
    "config",
    "prod",
    "production",
    "cosmic-quest",
    "cosmic_quest"
]);

/**
 * Extracts the database name from a MongoDB URI pathname, or null if omitted.
 *
 * @param {string} uri
 * @returns {string | null}
 */
const extractDatabaseName = (uri) => {
    try {
        const parsed = new URL(uri);
        const dbName = parsed.pathname.replace(/^\/+/, "").trim();
        return dbName.length > 0 ? dbName : null;
    } catch {
        throw new Error("Invalid TEST_MONGODB_URI format.");
    }
};

/**
 * Verifies that the target database name is explicitly isolated for testing.
 *
 * @param {string} uri
 * @param {string} [overrideDbName]
 * @returns {string}
 */
const assertSafeTestDatabase = (uri, overrideDbName) => {
    if (process.env.NODE_ENV !== "test") {
        throw new Error("Refusing database connection outside NODE_ENV=\"test\".");
    }

    const resolvedDbName = (overrideDbName || extractDatabaseName(uri) || "").trim();
    if (!resolvedDbName) {
        throw new Error(
            "TEST_MONGODB_URI must specify an explicit test database name (containing 'test')."
        );
    }

    const normalized = resolvedDbName.toLowerCase();
    if (BLOCKED_DB_NAMES.has(normalized) || !normalized.includes("test")) {
        throw new Error(
            `Refusing to connect to unsafe database "${resolvedDbName}". Test database name must explicitly include "test".`
        );
    }

    return resolvedDbName;
};

/**
 * Connects Mongoose strictly to the isolated test database and ensures User indexes exist.
 *
 * @param {{ dbName?: string }} [options]
 * @returns {Promise<import("mongoose").Connection>}
 */
const connectTestDatabase = async (options = {}) => {
    configureTestEnv();

    const testUri = process.env.TEST_MONGODB_URI.trim();
    const safeDbName = assertSafeTestDatabase(testUri, options.dbName);

    if (testUri.startsWith("mongodb+srv://")) {
        dns.setServers(["8.8.8.8", "1.1.1.1"]);
    }

    if (mongoose.connection.readyState === 1) {
        const currentName = (mongoose.connection.name || "").toLowerCase();
        if (!currentName.includes("test")) {
            await mongoose.disconnect();
            throw new Error("Active Mongoose connection is not an isolated test database.");
        }
        return mongoose.connection;
    }

    await mongoose.connect(testUri, {
        ...(options.dbName ? { dbName: safeDbName } : {}),
        serverSelectionTimeoutMS: 10000
    });

    const connectedName = (mongoose.connection.name || "").toLowerCase();
    if (BLOCKED_DB_NAMES.has(connectedName) || !connectedName.includes("test")) {
        await mongoose.disconnect();
        throw new Error(`Disconnected from unsafe database "${mongoose.connection.name}".`);
    }

    const User = require("../../models/User");
    await User.init();

    return mongoose.connection;
};

/**
 * Safely closes the Mongoose test connection without calling process.exit().
 *
 * @returns {Promise<void>}
 */
const disconnectTestDatabase = async () => {
    if (mongoose.connection.readyState !== 0) {
        await mongoose.disconnect();
    }
};

module.exports = {
    BLOCKED_DB_NAMES,
    extractDatabaseName,
    assertSafeTestDatabase,
    connectTestDatabase,
    disconnectTestDatabase
};
