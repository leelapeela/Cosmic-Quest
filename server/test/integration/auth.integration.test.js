const { describe, it, before, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const { startTestServer } = require("../setup/server");
const { createCleanupRegistry } = require("../setup/cleanup");
const { createHttpClient } = require("../helpers/httpClient");
const { buildUniqueUserData, createTestUserFactory } = require("../helpers/testUser");

describe("Auth & API Integration Tests", { concurrency: 1 }, () => {
    const cleanupRegistry = createCleanupRegistry();
    const userFactory = createTestUserFactory(cleanupRegistry);

    /** @type {Awaited<ReturnType<typeof startTestServer>>} */
    let serverHandle;

    before(async () => {
        serverHandle = await startTestServer();
    });

    afterEach(async () => {
        await cleanupRegistry.cleanupTrackedUsers();
    });

    after(async () => {
        if (serverHandle) {
            await serverHandle.stop();
        }
    });

    it("GET /api/v1/health returns 200 OK", async () => {
        const client = createHttpClient({ baseUrl: serverHandle.baseUrl });
        const res = await client.get("/api/v1/health");

        assert.equal(res.status, 200);
        assert.equal(res.data?.success, true);
    });

    it("handles CORS headers and preflight for allowed vs disallowed origins", async () => {
        const allowedOrigin = new URL(process.env.CLIENT_URL).origin;
        const client = createHttpClient({ baseUrl: serverHandle.baseUrl });

        const allowedPreflight = await client.request("/api/v1/auth/login", {
            method: "OPTIONS",
            headers: {
                Origin: allowedOrigin,
                "Access-Control-Request-Method": "POST"
            }
        });
        assert.equal(allowedPreflight.headers.get("access-control-allow-origin"), allowedOrigin);
        assert.equal(allowedPreflight.headers.get("access-control-allow-credentials"), "true");

        const blockedPreflight = await client.request("/api/v1/auth/login", {
            method: "OPTIONS",
            headers: {
                Origin: "https://evil.example",
                "Access-Control-Request-Method": "POST"
            }
        });
        assert.equal(blockedPreflight.headers.get("access-control-allow-origin"), null);
    });

    it("enforces CSRF origin and double-submit token checks", async () => {
        const client = createHttpClient({ baseUrl: serverHandle.baseUrl });
        const userData = buildUniqueUserData();

        const csrfRes = await client.get("/api/v1/auth/csrf");
        assert.equal(csrfRes.status, 200);
        assert.ok(csrfRes.data?.data?.csrfToken);
        assert.equal(client.cookieJar.has("cq_csrf"), true);

        const missingOriginRes = await client.post("/api/v1/auth/register", userData, {
            includeOrigin: false,
            includeCsrf: true
        });
        assert.equal(missingOriginRes.status, 403);

        const missingHeaderRes = await client.post("/api/v1/auth/register", userData, {
            includeOrigin: true,
            includeCsrf: false
        });
        assert.equal(missingHeaderRes.status, 403);

        const mismatchRes = await client.post("/api/v1/auth/register", userData, {
            includeOrigin: true,
            headers: { "X-CSRF-Token": "invalid-csrf-token" }
        });
        assert.equal(mismatchRes.status, 403);
    });

    it("registers a user, ignores client-supplied XP, and rejects duplicate registration", async () => {
        const client = createHttpClient({ baseUrl: serverHandle.baseUrl });
        await client.get("/api/v1/auth/csrf");

        const userData = buildUniqueUserData({ xp: 99999 });
        const registerRes = await client.post("/api/v1/auth/register", userData, {
            includeOrigin: true,
            includeCsrf: true
        });

        assert.equal(registerRes.status, 201);
        assert.equal(registerRes.data?.success, true);

        const createdUser = registerRes.data?.data?.user;
        assert.ok(createdUser?._id);
        cleanupRegistry.trackUser(createdUser._id);

        assert.equal(createdUser.username, userData.username);
        assert.equal(createdUser.email, userData.email.toLowerCase());
        assert.equal(createdUser.xp, 0);
        assert.equal(createdUser.level, 1);
        assert.equal("password" in createdUser, false);
        assert.equal(client.cookieJar.has("cq_token"), true);
        assert.equal(client.cookieJar.has("cq_csrf"), true);

        const dupRes = await client.post("/api/v1/auth/register", userData, {
            includeOrigin: true,
            includeCsrf: true
        });
        assert.equal(dupRes.status, 409);
        assert.equal(dupRes.data?.success, false);
    });

    it("logs in with valid credentials, rejects invalid credentials, serves /me, and clears cookies on logout", async () => {
        const { credentials } = await userFactory.createUserInDb();
        const client = createHttpClient({ baseUrl: serverHandle.baseUrl });

        const unauthMe = await client.get("/api/v1/auth/me");
        assert.equal(unauthMe.status, 401);

        await client.get("/api/v1/auth/csrf");

        const badLogin = await client.post(
            "/api/v1/auth/login",
            { email: credentials.email, password: "WrongPassword123!" },
            { includeOrigin: true, includeCsrf: true }
        );
        assert.equal(badLogin.status, 401);

        const goodLogin = await client.post(
            "/api/v1/auth/login",
            { email: credentials.email, password: credentials.password },
            { includeOrigin: true, includeCsrf: true }
        );
        assert.equal(goodLogin.status, 200);
        assert.equal(client.cookieJar.has("cq_token"), true);

        const meRes = await client.get("/api/v1/auth/me");
        assert.equal(meRes.status, 200);
        assert.equal(meRes.data?.data?.user?.email, credentials.email);
        assert.equal("password" in (meRes.data?.data?.user || {}), false);
        assert.ok(meRes.data?.data?.progression);

        const logoutRes = await client.post("/api/v1/auth/logout", undefined, {
            includeOrigin: true,
            includeCsrf: true
        });
        assert.equal(logoutRes.status, 200);
        assert.equal(client.cookieJar.has("cq_token"), false);
        assert.equal(client.cookieJar.has("cq_csrf"), false);

        const postLogoutMe = await client.get("/api/v1/auth/me");
        assert.equal(postLogoutMe.status, 401);
    });

    it("returns safe JSON errors for unknown routes, validation failures, and malformed JSON", async () => {
        const client = createHttpClient({ baseUrl: serverHandle.baseUrl });

        const notFoundRes = await client.get("/api/v1/does-not-exist");
        assert.equal(notFoundRes.status, 404);
        assert.equal(notFoundRes.data?.success, false);

        await client.get("/api/v1/auth/csrf");
        const badJsonRes = await client.post("/api/v1/auth/login", "{bad-json", {
            includeOrigin: true,
            includeCsrf: true,
            headers: { "Content-Type": "application/json" }
        });
        assert.equal(badJsonRes.status, 400);
        assert.equal(badJsonRes.data?.success, false);

        const validationRes = await client.post(
            "/api/v1/auth/login",
            { email: "not-an-email", password: "" },
            { includeOrigin: true, includeCsrf: true }
        );
        assert.equal(validationRes.status, 400);
        assert.equal(validationRes.data?.success, false);
        assert.ok(Array.isArray(validationRes.data?.details));
    });

    it("enforces registration rate limiting with a fresh limiter state", async () => {
        // Restart server with fresh authRoutes module so registerLimiter starts at 0
        await serverHandle.stop();
        delete require.cache[require.resolve("../../routes/authRoutes")];
        serverHandle = await startTestServer();

        const client = createHttpClient({ baseUrl: serverHandle.baseUrl });
        await client.get("/api/v1/auth/csrf");

        // Request 1 within limit: valid registration -> 201 and tracked for cleanup
        const userData = buildUniqueUserData();
        const firstRes = await client.post("/api/v1/auth/register", userData, {
            includeOrigin: true,
            includeCsrf: true
        });
        assert.equal(firstRes.status, 201);
        if (firstRes.data?.data?.user?._id) {
            cleanupRegistry.trackUser(firstRes.data.data.user._id);
        }

        // Requests 2..10 within limit: processed normally (400 validation, not 429)
        for (let i = 2; i <= 10; i += 1) {
            const res = await client.post(
                "/api/v1/auth/register",
                { username: "", email: "bad", password: "123" },
                { includeOrigin: true, includeCsrf: true }
            );
            assert.equal(res.status, 400);
        }

        // Request 11 exceeds max=10 -> 429 with Retry-After
        const blockedRes = await client.post(
            "/api/v1/auth/register",
            { username: "", email: "bad", password: "123" },
            { includeOrigin: true, includeCsrf: true }
        );
        assert.equal(blockedRes.status, 429);
        assert.equal(blockedRes.data?.success, false);
        assert.ok(Number(blockedRes.headers.get("retry-after")) >= 1);
    });

    it("enforces login rate limiting after repeated failed attempts", async () => {
        const client = createHttpClient({ baseUrl: serverHandle.baseUrl });
        await client.get("/api/v1/auth/csrf");

        let rateLimitedRes = null;
        for (let i = 0; i < 12; i += 1) {
            const res = await client.post(
                "/api/v1/auth/login",
                { email: "ratelimit@cosmic-test.local", password: "WrongPassword123!" },
                { includeOrigin: true, includeCsrf: true }
            );
            if (res.status === 429) {
                rateLimitedRes = res;
                break;
            }
        }

        assert.ok(rateLimitedRes, "Expected 429 Too Many Requests from loginLimiter");
        assert.equal(rateLimitedRes.data?.success, false);
        assert.ok(rateLimitedRes.headers.get("retry-after"));
    });
});
