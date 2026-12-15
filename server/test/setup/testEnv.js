const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");
const { validateEnv } = require("../../config/env");

const MIN_TEST_JWT_SECRET_BYTES = 32;
const DEFAULT_TEST_PORT = "5001";
const DEFAULT_ENV_TEST_PATH = path.resolve(__dirname, "../../.env.test");

/**
 * Loads optional `.env.test` without touching production `.env`, then validates
 * and binds strictly isolated test environment variables before backend imports.
 *
 * @param {{ env?: NodeJS.ProcessEnv, envFilePath?: string }} [options]
 * @returns {{ nodeEnv: "test", clientUrl: string, hasTestMongoUri: true, hasTestJwtSecret: true }}
 */
const configureTestEnv = (options = {}) => {
    const targetEnv = options.env || process.env;
    const envFilePath = options.envFilePath || DEFAULT_ENV_TEST_PATH;

    if (targetEnv === process.env && fs.existsSync(envFilePath)) {
        dotenv.config({ path: envFilePath, quiet: true });
    }

    if (targetEnv.NODE_ENV !== "test") {
        throw new Error(
            `Test environment requires NODE_ENV="test" (received "${targetEnv.NODE_ENV || "undefined"}").`
        );
    }

    const rawTestMongoUri = targetEnv.TEST_MONGODB_URI;
    if (typeof rawTestMongoUri !== "string" || rawTestMongoUri.trim().length === 0) {
        throw new Error(
            "Missing TEST_MONGODB_URI. Tests require an isolated test MongoDB URI."
        );
    }

    const rawTestJwtSecret = targetEnv.TEST_JWT_SECRET;
    if (typeof rawTestJwtSecret !== "string" || rawTestJwtSecret.trim().length === 0) {
        throw new Error(
            "Missing TEST_JWT_SECRET. Tests require a separate JWT signing secret."
        );
    }

    const testJwtSecret = rawTestJwtSecret.trim();
    if (Buffer.byteLength(testJwtSecret, "utf8") < MIN_TEST_JWT_SECRET_BYTES) {
        throw new Error(
            `TEST_JWT_SECRET must contain at least ${MIN_TEST_JWT_SECRET_BYTES} UTF-8 bytes.`
        );
    }

    const rawClientUrl = targetEnv.CLIENT_URL;
    if (typeof rawClientUrl !== "string" || rawClientUrl.trim().length === 0) {
        throw new Error("Missing CLIENT_URL for CORS and CSRF test verification.");
    }

    targetEnv.MONGODB_URI = rawTestMongoUri.trim();
    targetEnv.JWT_SECRET = testJwtSecret;
    targetEnv.CLIENT_URL = rawClientUrl.trim();
    if (!targetEnv.PORT || String(targetEnv.PORT).trim() === "0") {
        targetEnv.PORT = DEFAULT_TEST_PORT;
    }

    const validated = validateEnv(targetEnv);

    return Object.freeze({
        nodeEnv: "test",
        clientUrl: validated.clientUrl,
        hasTestMongoUri: true,
        hasTestJwtSecret: true
    });
};

module.exports = {
    MIN_TEST_JWT_SECRET_BYTES,
    DEFAULT_TEST_PORT,
    configureTestEnv
};
