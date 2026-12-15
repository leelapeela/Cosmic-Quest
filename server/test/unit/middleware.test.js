const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { body } = require("express-validator");

const User = require("../../models/User");
const AppError = require("../../utils/AppError");
const { createCsrfToken } = require("../../utils/csrf");
const { AUTH_COOKIE_NAME, CSRF_COOKIE_NAME, generateAuthToken } = require("../../utils/generateToken");
const { protect } = require("../../middleware/authMiddleware");
const { createCsrfMiddleware } = require("../../middleware/csrfMiddleware");
const { validateRequest } = require("../../middleware/validateMiddleware");
const { createRateLimiter } = require("../../middleware/rateLimitMiddleware");
const { notFoundHandler, errorHandler } = require("../../middleware/errorMiddleware");

const TEST_SECRET = "middleware-test-secret-32-bytes-minimum";

const runMiddleware = (mw, req, res = {}) =>
    new Promise((resolve) => {
        mw(req, res, (err) => resolve(err || null));
    });

describe("middleware", () => {
    describe("authMiddleware.protect", () => {
        it("rejects missing, malformed, and invalid-subject tokens", async () => {
            const errNoCookie = await runMiddleware(protect, { cookies: {} });
            assert.equal(errNoCookie.statusCode, 401);

            const prevSecret = process.env.JWT_SECRET;
            process.env.JWT_SECRET = TEST_SECRET;
            try {
                const errBadJwt = await runMiddleware(protect, {
                    cookies: { [AUTH_COOKIE_NAME]: "invalid.jwt.token" }
                });
                assert.equal(errBadJwt.statusCode, 401);

                const badSubToken = generateAuthToken("not-an-object-id", TEST_SECRET);
                const errBadSub = await runMiddleware(protect, {
                    cookies: { [AUTH_COOKIE_NAME]: badSubToken }
                });
                assert.equal(errBadSub.statusCode, 401);
            } finally {
                if (prevSecret === undefined) delete process.env.JWT_SECRET;
                else process.env.JWT_SECRET = prevSecret;
            }
        });

        it("attaches user when JWT and DB lookup succeed, and returns 401 when user is missing", async () => {
            const prevSecret = process.env.JWT_SECRET;
            const origFindById = User.findById;
            process.env.JWT_SECRET = TEST_SECRET;

            try {
                const userId = "507f1f77bcf86cd799439011";
                const token = generateAuthToken(userId, TEST_SECRET);

                User.findById = async () => null;
                const errMissingUser = await runMiddleware(protect, {
                    cookies: { [AUTH_COOKIE_NAME]: token }
                });
                assert.equal(errMissingUser.statusCode, 401);

                const fakeUser = { _id: userId, username: "Hero_1" };
                User.findById = async () => fakeUser;
                const req = { cookies: { [AUTH_COOKIE_NAME]: token } };
                const errSuccess = await runMiddleware(protect, req);
                assert.equal(errSuccess, null);
                assert.equal(req.user, fakeUser);
            } finally {
                User.findById = origFindById;
                if (prevSecret === undefined) delete process.env.JWT_SECRET;
                else process.env.JWT_SECRET = prevSecret;
            }
        });
    });

    describe("csrfMiddleware", () => {
        const csrfMw = createCsrfMiddleware({
            clientUrl: "http://localhost:5173",
            jwtSecret: TEST_SECRET
        });

        it("allows safe GET requests without origin or CSRF token", async () => {
            const err = await runMiddleware(csrfMw, { method: "GET", headers: {}, cookies: {} });
            assert.equal(err, null);
        });

        it("rejects protected requests with missing/wrong origin, missing tokens, mismatch, or invalid signature", async () => {
            const validToken = createCsrfToken(TEST_SECRET);

            const errNoOrigin = await runMiddleware(csrfMw, { method: "POST", headers: {}, cookies: {} });
            assert.equal(errNoOrigin.statusCode, 403);

            const errWrongOrigin = await runMiddleware(csrfMw, {
                method: "POST",
                headers: { origin: "https://evil.example" },
                cookies: {}
            });
            assert.equal(errWrongOrigin.statusCode, 403);

            const errMissingToken = await runMiddleware(csrfMw, {
                method: "POST",
                headers: { origin: "http://localhost:5173" },
                cookies: {}
            });
            assert.equal(errMissingToken.statusCode, 403);

            const errMismatch = await runMiddleware(csrfMw, {
                method: "POST",
                headers: {
                    origin: "http://localhost:5173",
                    "x-csrf-token": createCsrfToken(TEST_SECRET)
                },
                cookies: { [CSRF_COOKIE_NAME]: validToken }
            });
            assert.equal(errMismatch.statusCode, 403);

            const badToken = createCsrfToken("different-secret-32-bytes-minimum-1");
            const errBadSig = await runMiddleware(csrfMw, {
                method: "DELETE",
                headers: {
                    origin: "http://localhost:5173",
                    "x-csrf-token": badToken
                },
                cookies: { [CSRF_COOKIE_NAME]: badToken }
            });
            assert.equal(errBadSig.statusCode, 403);
        });

        it("allows protected requests with valid Origin (or Referer) and matching signed CSRF tokens", async () => {
            const token = createCsrfToken(TEST_SECRET);
            const err = await runMiddleware(csrfMw, {
                method: "POST",
                headers: {
                    referer: "http://localhost:5173/login",
                    "x-csrf-token": token
                },
                cookies: { [CSRF_COOKIE_NAME]: token }
            });
            assert.equal(err, null);
        });
    });

    describe("validateMiddleware", () => {
        it("passes when there are no validation errors and formats errors into 400 AppError", async () => {
            const validator = body("email").isEmail().withMessage("Invalid email");

            const validReq = { body: { email: "player@example.com" } };
            await validator.run(validReq);
            const okErr = await runMiddleware(validateRequest, validReq);
            assert.equal(okErr, null);

            const badReq = { body: { email: "secret-bad-input" } };
            await validator.run(badReq);
            const failErr = await runMiddleware(validateRequest, badReq);
            assert.equal(failErr.statusCode, 400);
            assert.deepEqual(failErr.details, [{ field: "email", message: "Invalid email" }]);
            assert.equal(JSON.stringify(failErr.details).includes("secret-bad-input"), false);
        });
    });

    describe("rateLimitMiddleware", () => {
        it("allows up to max requests, blocks excess with 429 + Retry-After, and cleans up", async () => {
            const limiter = createRateLimiter({
                windowMs: 60_000,
                max: 2,
                message: "Rate limit hit."
            });

            try {
                const headersSet = {};
                const req = { ip: "127.0.0.1", baseUrl: "/api/v1/auth", path: "/login" };
                const res = {
                    set: (k, v) => {
                        headersSet[k] = v;
                    }
                };

                assert.equal(await runMiddleware(limiter, req, res), null);
                assert.equal(await runMiddleware(limiter, req, res), null);

                const blockedErr = await runMiddleware(limiter, req, res);
                assert.equal(blockedErr.statusCode, 429);
                assert.equal(blockedErr.message, "Rate limit hit.");
                assert.ok(Number(headersSet["Retry-After"]) >= 1);

                limiter.cleanupExpiredEntries(Date.now() + 120_000);
                assert.equal(limiter.store.size, 0);
            } finally {
                limiter.stopCleanup();
            }
        });
    });

    describe("errorMiddleware", () => {
        const makeMockRes = () => {
            const res = { statusCode: 200, body: null };
            res.status = (code) => {
                res.statusCode = code;
                return res;
            };
            res.json = (payload) => {
                res.body = payload;
                return res;
            };
            return res;
        };

        it("forwards 404 from notFoundHandler and normalizes known error types", () => {
            let forwarded;
            notFoundHandler({}, {}, (err) => {
                forwarded = err;
            });
            assert.equal(forwarded.statusCode, 404);

            const resDup = makeMockRes();
            errorHandler({ code: 11000, keyPattern: { email: 1 } }, {}, resDup, () => {});
            assert.equal(resDup.statusCode, 409);
            assert.equal(resDup.body.message, "email is already in use.");

            const resJwt = makeMockRes();
            errorHandler({ name: "TokenExpiredError" }, {}, resJwt, () => {});
            assert.equal(resJwt.statusCode, 401);

            const resJson = makeMockRes();
            errorHandler(new SyntaxError("Unexpected token"), {}, resJson, () => {});
            assert.equal(resJson.statusCode, 400);

            const resValidation = makeMockRes();
            errorHandler(
                {
                    name: "ValidationError",
                    errors: {
                        email: { path: "email", kind: "required" },
                        xp: { path: "xp", kind: "min" }
                    }
                },
                {},
                resValidation,
                () => {}
            );
            assert.equal(resValidation.statusCode, 400);
            assert.deepEqual(resValidation.body.details, [
                { field: "email", message: "This field is required." },
                { field: "xp", message: "Value is below the minimum allowed value." }
            ]);

            const resCast = makeMockRes();
            errorHandler({ name: "CastError", path: "id" }, {}, resCast, () => {});
            assert.equal(resCast.statusCode, 400);
            assert.equal(resCast.body.message, "Invalid id format.");
        });

        it("hides stack traces and internal error details in production", () => {
            const prevNodeEnv = process.env.NODE_ENV;
            process.env.NODE_ENV = "production";
            const origConsoleError = console.error;
            console.error = () => {};

            try {
                const res = makeMockRes();
                errorHandler(new Error("Sensitive DB string"), {}, res, () => {});
                assert.equal(res.statusCode, 500);
                assert.equal(res.body.message, "Internal server error.");
                assert.equal("stack" in res.body, false);
            } finally {
                console.error = origConsoleError;
                if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
                else process.env.NODE_ENV = prevNodeEnv;
            }
        });
    });
});
