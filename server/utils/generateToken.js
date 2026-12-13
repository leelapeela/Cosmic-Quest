const jwt = require("jsonwebtoken");

const AUTH_COOKIE_NAME = "cq_token";
const CSRF_COOKIE_NAME = "cq_csrf";
const AUTH_TOKEN_EXPIRES_IN = "7d";
const AUTH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const CSRF_COOKIE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Resolves and validates the JWT signing secret.
 *
 * @param {string} [secret]
 * @returns {string}
 */
const resolveJwtSecret = (secret = process.env.JWT_SECRET) => {
    if (typeof secret !== "string" || secret.trim().length === 0) {
        throw new Error("JWT_SECRET is required.");
    }
    return secret.trim();
};

/**
 * Generates an HS256 JWT with a minimal user ID subject payload and 7-day expiry.
 *
 * @param {string | import("mongoose").Types.ObjectId} userId
 * @param {string} [secret]
 * @returns {string}
 */
const generateAuthToken = (userId, secret = process.env.JWT_SECRET) => {
    if (!userId) {
        throw new Error("User ID is required to generate an auth token.");
    }

    const jwtSecret = resolveJwtSecret(secret);
    return jwt.sign(
        { sub: String(userId) },
        jwtSecret,
        {
            algorithm: "HS256",
            expiresIn: AUTH_TOKEN_EXPIRES_IN
        }
    );
};

/**
 * Verifies an HS256 auth JWT and returns its decoded payload.
 *
 * @param {string} token
 * @param {string} [secret]
 * @returns {import("jsonwebtoken").JwtPayload}
 */
const verifyAuthToken = (token, secret = process.env.JWT_SECRET) => {
    const jwtSecret = resolveJwtSecret(secret);
    return jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
};

/**
 * Returns base cookie attributes shared across environments.
 *
 * @param {string} [nodeEnv]
 * @returns {{ secure: boolean, sameSite: "none" | "lax", path: string }}
 */
const getBaseCookieAttributes = (nodeEnv = process.env.NODE_ENV) => {
    const isProduction = nodeEnv === "production";
    return {
        secure: isProduction,
        sameSite: isProduction ? "none" : "lax",
        path: "/"
    };
};

/**
 * Returns environment-aware cookie options for the HTTP-only JWT cookie.
 *
 * @param {string} [nodeEnv]
 * @returns {{ httpOnly: true, secure: boolean, sameSite: "none" | "lax", path: string, maxAge: number }}
 */
const getAuthCookieOptions = (nodeEnv = process.env.NODE_ENV) => ({
    httpOnly: true,
    ...getBaseCookieAttributes(nodeEnv),
    maxAge: AUTH_COOKIE_MAX_AGE_MS
});

/**
 * Returns environment-aware cookie options for the readable CSRF cookie.
 *
 * @param {string} [nodeEnv]
 * @returns {{ httpOnly: false, secure: boolean, sameSite: "none" | "lax", path: string, maxAge: number }}
 */
const getCsrfCookieOptions = (nodeEnv = process.env.NODE_ENV) => ({
    httpOnly: false,
    ...getBaseCookieAttributes(nodeEnv),
    maxAge: CSRF_COOKIE_MAX_AGE_MS
});

/**
 * Returns matching clear-cookie options for the JWT cookie without maxAge.
 *
 * @param {string} [nodeEnv]
 * @returns {{ httpOnly: true, secure: boolean, sameSite: "none" | "lax", path: string }}
 */
const getClearAuthCookieOptions = (nodeEnv = process.env.NODE_ENV) => ({
    httpOnly: true,
    ...getBaseCookieAttributes(nodeEnv)
});

/**
 * Returns matching clear-cookie options for the CSRF cookie without maxAge.
 *
 * @param {string} [nodeEnv]
 * @returns {{ httpOnly: false, secure: boolean, sameSite: "none" | "lax", path: string }}
 */
const getClearCsrfCookieOptions = (nodeEnv = process.env.NODE_ENV) => ({
    httpOnly: false,
    ...getBaseCookieAttributes(nodeEnv)
});

/**
 * Sets the HTTP-only JWT cookie on the Express response.
 *
 * @param {import("express").Response} res
 * @param {string} token
 * @param {string} [nodeEnv]
 */
const setAuthCookie = (res, token, nodeEnv = process.env.NODE_ENV) => {
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions(nodeEnv));
};

/**
 * Sets the CSRF cookie on the Express response.
 *
 * @param {import("express").Response} res
 * @param {string} csrfToken
 * @param {string} [nodeEnv]
 */
const setCsrfCookie = (res, csrfToken, nodeEnv = process.env.NODE_ENV) => {
    res.cookie(CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions(nodeEnv));
};

/**
 * Clears both JWT and CSRF cookies using matching attributes and no maxAge.
 *
 * @param {import("express").Response} res
 * @param {string} [nodeEnv]
 */
const clearAuthCookies = (res, nodeEnv = process.env.NODE_ENV) => {
    res.clearCookie(AUTH_COOKIE_NAME, getClearAuthCookieOptions(nodeEnv));
    res.clearCookie(CSRF_COOKIE_NAME, getClearCsrfCookieOptions(nodeEnv));
};

module.exports = {
    AUTH_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    AUTH_TOKEN_EXPIRES_IN,
    AUTH_COOKIE_MAX_AGE_MS,
    CSRF_COOKIE_MAX_AGE_MS,
    generateAuthToken,
    verifyAuthToken,
    getAuthCookieOptions,
    getCsrfCookieOptions,
    getClearAuthCookieOptions,
    getClearCsrfCookieOptions,
    setAuthCookie,
    setCsrfCookie,
    clearAuthCookies
};
