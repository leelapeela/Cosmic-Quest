const VALID_NODE_ENVS = ["development", "test", "production"];
const REQUIRED_ENV_VARS = ["MONGODB_URI", "JWT_SECRET", "CLIENT_URL"];
const MIN_JWT_SECRET_BYTES = 32;

/**
 * Validates server environment variables without logging or exposing secret values.
 *
 * @param {NodeJS.ProcessEnv} [env=process.env] - Environment object to validate.
 * @returns {{ port: number, nodeEnv: string, mongoUri: string, jwtSecret: string, clientUrl: string }}
 */
const validateEnv = (env = process.env) => {
    const missingVars = REQUIRED_ENV_VARS.filter((key) => {
        const value = env[key];
        return typeof value !== "string" || value.trim().length === 0;
    });

    if (missingVars.length > 0) {
        throw new Error(
            `Missing required environment variable(s): ${missingVars.join(", ")}`
        );
    }

    const rawNodeEnv = env.NODE_ENV ? env.NODE_ENV.trim() : "development";
    if (!VALID_NODE_ENVS.includes(rawNodeEnv)) {
        throw new Error(
            `Invalid NODE_ENV "${rawNodeEnv}". Expected one of: ${VALID_NODE_ENVS.join(", ")}`
        );
    }

    const rawPort = env.PORT !== undefined && env.PORT !== "" ? String(env.PORT).trim() : "5000";
    const port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error(`Invalid PORT "${rawPort}". Expected an integer between 1 and 65535.`);
    }

    const mongoUri = env.MONGODB_URI.trim();
    if (!mongoUri.startsWith("mongodb://") && !mongoUri.startsWith("mongodb+srv://")) {
        throw new Error("Invalid MONGODB_URI format. Must begin with mongodb:// or mongodb+srv://.");
    }

    const jwtSecret = env.JWT_SECRET.trim();
    if (Buffer.byteLength(jwtSecret, "utf8") < MIN_JWT_SECRET_BYTES) {
        throw new Error(
            `JWT_SECRET must contain at least ${MIN_JWT_SECRET_BYTES} UTF-8 bytes.`
        );
    }

    const clientUrl = env.CLIENT_URL.trim();
    let parsedClientUrl;
    try {
        parsedClientUrl = new URL(clientUrl);
    } catch {
        throw new Error("Invalid CLIENT_URL format. Expected a valid URL.");
    }

    if (parsedClientUrl.protocol !== "http:" && parsedClientUrl.protocol !== "https:") {
        throw new Error("Invalid CLIENT_URL protocol. Expected HTTP or HTTPS.");
    }

    return Object.freeze({
        port,
        nodeEnv: rawNodeEnv,
        mongoUri,
        jwtSecret,
        clientUrl
    });
};

module.exports = {
    VALID_NODE_ENVS,
    REQUIRED_ENV_VARS,
    validateEnv
};
