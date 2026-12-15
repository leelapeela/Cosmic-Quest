const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const {
    AUTH_COOKIE_NAME,
    CSRF_COOKIE_NAME,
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
} = require("../../utils/generateToken");

const TEST_SECRET = "unit-test-jwt-secret-at-least-32-bytes";
const OTHER_SECRET = "other-jwt-secret-at-least-32-bytes-long";

describe("generateToken utility", () => {
    it("generates an HS256 JWT with sub claim and ~7 day expiry", () => {
        const token = generateAuthToken("507f1f77bcf86cd799439011", TEST_SECRET);
        const decoded = verifyAuthToken(token, TEST_SECRET);

        assert.equal(decoded.sub, "507f1f77bcf86cd799439011");
        assert.ok(typeof decoded.iat === "number");
        assert.ok(typeof decoded.exp === "number");
        assert.equal(decoded.exp - decoded.iat, 7 * 24 * 60 * 60);
    });

    it("rejects missing userId, wrong secret, and tampered JWTs", () => {
        assert.throws(() => generateAuthToken("", TEST_SECRET), /User ID is required/);

        const token = generateAuthToken("507f1f77bcf86cd799439011", TEST_SECRET);
        assert.throws(() => verifyAuthToken(token, OTHER_SECRET), jwt.JsonWebTokenError);
        assert.throws(() => verifyAuthToken(`${token}tamper`, TEST_SECRET), jwt.JsonWebTokenError);
    });

    it("returns environment-specific cookie options for development and production", () => {
        assert.deepEqual(getAuthCookieOptions("development"), {
            httpOnly: true,
            secure: false,
            sameSite: "lax",
            path: "/",
            maxAge: AUTH_COOKIE_MAX_AGE_MS
        });

        assert.deepEqual(getAuthCookieOptions("production"), {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            path: "/",
            maxAge: AUTH_COOKIE_MAX_AGE_MS
        });

        assert.deepEqual(getCsrfCookieOptions("development"), {
            httpOnly: false,
            secure: false,
            sameSite: "lax",
            path: "/",
            maxAge: CSRF_COOKIE_MAX_AGE_MS
        });

        assert.deepEqual(getCsrfCookieOptions("production"), {
            httpOnly: false,
            secure: true,
            sameSite: "none",
            path: "/",
            maxAge: CSRF_COOKIE_MAX_AGE_MS
        });
    });

    it("returns cookie clearing options without maxAge and calls res.cookie / res.clearCookie", () => {
        const clearAuthProd = getClearAuthCookieOptions("production");
        const clearCsrfDev = getClearCsrfCookieOptions("development");

        assert.equal("maxAge" in clearAuthProd, false);
        assert.deepEqual(clearAuthProd, {
            httpOnly: true,
            secure: true,
            sameSite: "none",
            path: "/"
        });

        assert.equal("maxAge" in clearCsrfDev, false);
        assert.deepEqual(clearCsrfDev, {
            httpOnly: false,
            secure: false,
            sameSite: "lax",
            path: "/"
        });

        const calls = [];
        const mockRes = {
            cookie: (name, value, opts) => calls.push({ op: "cookie", name, value, opts }),
            clearCookie: (name, opts) => calls.push({ op: "clearCookie", name, opts })
        };

        setAuthCookie(mockRes, "jwt-val", "test");
        setCsrfCookie(mockRes, "csrf-val", "test");
        clearAuthCookies(mockRes, "test");

        assert.equal(calls.length, 4);
        assert.deepEqual(calls[0], {
            op: "cookie",
            name: AUTH_COOKIE_NAME,
            value: "jwt-val",
            opts: getAuthCookieOptions("test")
        });
        assert.deepEqual(calls[1], {
            op: "cookie",
            name: CSRF_COOKIE_NAME,
            value: "csrf-val",
            opts: getCsrfCookieOptions("test")
        });
        assert.deepEqual(calls[2], {
            op: "clearCookie",
            name: AUTH_COOKIE_NAME,
            opts: getClearAuthCookieOptions("test")
        });
        assert.deepEqual(calls[3], {
            op: "clearCookie",
            name: CSRF_COOKIE_NAME,
            opts: getClearCsrfCookieOptions("test")
        });
    });
});
