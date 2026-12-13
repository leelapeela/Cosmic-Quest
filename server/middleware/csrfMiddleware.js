const AppError = require("../utils/AppError");
const { CSRF_COOKIE_NAME } = require("../utils/generateToken");
const { verifyCsrfToken, timingSafeStringEqual } = require("../utils/csrf");

const PROTECTED_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Extracts normalized origin (`scheme://host[:port]`) from an Origin or Referer URL.
 *
 * @param {string | undefined} rawUrl
 * @returns {string | null}
 */
const parseOrigin = (rawUrl) => {
    if (typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
        return null;
    }

    try {
        return new URL(rawUrl.trim()).origin;
    } catch {
        return null;
    }
};

/**
 * Creates CSRF protection middleware verifying Origin and signed double-submit tokens.
 *
 * @param {{ clientUrl?: string, jwtSecret?: string }} [options]
 * @returns {import("express").RequestHandler}
 */
const createCsrfMiddleware = (options = {}) => {
    return (req, _res, next) => {
        const method = typeof req.method === "string" ? req.method.toUpperCase() : "";
        if (!PROTECTED_METHODS.has(method)) {
            return next();
        }

        const configuredClientUrl = options.clientUrl ?? process.env.CLIENT_URL;
        const expectedOrigin = parseOrigin(configuredClientUrl);
        if (!expectedOrigin) {
            return next(new AppError("Server CSRF origin configuration is invalid.", 500));
        }

        const requestOrigin = parseOrigin(req.headers?.origin) || parseOrigin(req.headers?.referer);
        if (!requestOrigin || !timingSafeStringEqual(requestOrigin, expectedOrigin)) {
            return next(new AppError("Forbidden: invalid request origin.", 403));
        }

        const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
        const headerToken = req.headers?.["x-csrf-token"];

        if (
            typeof cookieToken !== "string" ||
            typeof headerToken !== "string" ||
            cookieToken.length === 0 ||
            headerToken.length === 0
        ) {
            return next(new AppError("Forbidden: missing CSRF token.", 403));
        }

        if (!timingSafeStringEqual(cookieToken, headerToken)) {
            return next(new AppError("Forbidden: CSRF token mismatch.", 403));
        }

        const signingSecret = options.jwtSecret ?? process.env.JWT_SECRET;
        if (!verifyCsrfToken(cookieToken, signingSecret)) {
            return next(new AppError("Forbidden: invalid CSRF token.", 403));
        }

        return next();
    };
};

const verifyCsrf = createCsrfMiddleware();

module.exports = {
    PROTECTED_METHODS,
    createCsrfMiddleware,
    verifyCsrf
};
