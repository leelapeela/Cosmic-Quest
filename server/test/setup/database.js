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
    "cosmic_quest",
    "cosmicquest"
]);

/**
 * Extracts the database name from a standard, SRV, or multi-host MongoDB URI, or null if omitted.
 *
 * @param {string} uri
 * @returns {string | null}
 */
const extractDatabaseName = (uri) => {
    if (typeof uri !== "string") {
        throw new Error("Invalid TEST_MONGODB_URI format.");
    }

    const trimmed = uri.trim();
    let withoutScheme;
    if (trimmed.startsWith("mongodb://")) {
        withoutScheme = trimmed.slice("mongodb://".length);
    } else if (trimmed.startsWith("mongodb+srv://")) {
        withoutScheme = trimmed.slice("mongodb+srv://".length);
    } else {
        throw new Error("Invalid TEST_MONGODB_URI format.");
    }

    const beforeQuery = withoutScheme.split(/[?#]/)[0];
    const slashIndex = beforeQuery.indexOf("/");
    const authority = slashIndex === -1 ? beforeQuery : beforeQuery.slice(0, slashIndex);

    const atIndex = authority.lastIndexOf("@");
    const hostsPart = (atIndex === -1 ? authority : authority.slice(atIndex + 1)).trim();
    if (!hostsPart) {
        throw new Error("Invalid TEST_MONGODB_URI format.");
    }

    if (slashIndex === -1) {
        return null;
    }

    const rawPath = beforeQuery.slice(slashIndex + 1).replace(/^\/+/, "").trim();
    if (!rawPath) {
        return null;
    }

    if (rawPath.includes("/")) {
        throw new Error("Invalid TEST_MONGODB_URI format.");
    }

    try {
        const decoded = decodeURIComponent(rawPath).trim();
        return decoded.length > 0 ? decoded : null;
    } catch {
        throw new Error("Invalid TEST_MONGODB_URI format.");
    }
};

/**
 * Validates that a single database name is explicitly isolated for testing.
 *
 * @param {string} dbName
 * @returns {string}
 */
const validateSafeDbName = (dbName) => {
    const trimmed = typeof dbName === "string" ? dbName.trim() : "";
    if (!trimmed) {
        throw new Error(
            "TEST_MONGODB_URI must specify an explicit test database name (containing 'test')."
        );
    }

    const normalized = trimmed.toLowerCase();
    if (BLOCKED_DB_NAMES.has(normalized) || !normalized.includes("test")) {
        throw new Error(
            `Refusing to connect to unsafe database "${trimmed}". Test database name must explicitly include "test".`
        );
    }

    return trimmed;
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

    const uriDbName = extractDatabaseName(uri);

    if (overrideDbName !== undefined && overrideDbName !== null) {
        const safeOverride = validateSafeDbName(overrideDbName);
        if (uriDbName && uriDbName !== safeOverride) {
            throw new Error(
                `Requested test database "${safeOverride}" does not match configured TEST_MONGODB_URI database "${uriDbName}".`
            );
        }
        return safeOverride;
    }

    return validateSafeDbName(uriDbName || "");
};

/**
 * Waits for an in-flight Mongoose disconnection to finish before reconnecting.
 *
 * @returns {Promise<void>}
 */
const waitForDisconnection = async () => {
    if (mongoose.connection.readyState === 0) {
        return;
    }

    await new Promise((resolve) => {
        if (mongoose.connection.readyState === 0) {
            resolve();
            return;
        }
        mongoose.connection.once("disconnected", resolve);
    });
};

/**
 * Verifies that an active Mongoose connection is bound to the expected isolated test database.
 *
 * @param {string} expectedDbName
 */
const assertConnectedTestDatabase = async (expectedDbName) => {
    const actualName = (mongoose.connection.name || "").trim();
    const normalized = actualName.toLowerCase();

    if (
        !actualName ||
        BLOCKED_DB_NAMES.has(normalized) ||
        !normalized.includes("test") ||
        actualName !== expectedDbName
    ) {
        await mongoose.disconnect();
        throw new Error(
            `Disconnected from unsafe or unexpected database "${actualName || "unknown"}" (expected "${expectedDbName}").`
        );
    }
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

    if (mongoose.connection.readyState === 3) {
        await waitForDisconnection();
    }

    if (mongoose.connection.readyState === 2) {
        try {
            await mongoose.connection.asPromise();
        } catch (err) {
            await disconnectTestDatabase();
            throw err;
        }
    }

    if (mongoose.connection.readyState === 1) {
        await assertConnectedTestDatabase(safeDbName);
        return mongoose.connection;
    }

    await mongoose.connect(testUri, {
        ...(options.dbName ? { dbName: safeDbName } : {}),
        serverSelectionTimeoutMS: 10000
    });

    await assertConnectedTestDatabase(safeDbName);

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
