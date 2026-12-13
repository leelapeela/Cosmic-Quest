const crypto = require("node:crypto");
const User = require("../../models/User");

let userSequence = 0;

/**
 * Generates unique temporary user credentials without hardcoded production values.
 *
 * @param {{ username?: string, email?: string, password?: string, xp?: number }} [overrides]
 * @returns {{ username: string, email: string, password: string, xp?: number }}
 */
const buildUniqueUserData = (overrides = {}) => {
    userSequence += 1;
    const suffix = `${Date.now().toString(36)}_${userSequence}_${crypto.randomBytes(2).toString("hex")}`;

    return {
        username: `Test_${suffix}`.slice(0, 24),
        email: `test_${suffix}@cosmic-test.local`,
        password: `Test_${crypto.randomBytes(12).toString("base64url")}!9`,
        ...overrides
    };
};

/**
 * Creates a factory for generating and tracking temporary test users in the test DB.
 *
 * @param {ReturnType<import("../setup/cleanup").createCleanupRegistry>} cleanupRegistry
 */
const createTestUserFactory = (cleanupRegistry) => {
    if (!cleanupRegistry || typeof cleanupRegistry.trackUser !== "function") {
        throw new Error("createTestUserFactory requires a valid cleanupRegistry.");
    }

    /**
     * Inserts a unique test user directly into the test database and registers it for cleanup.
     *
     * @param {{ username?: string, email?: string, password?: string, xp?: number }} [overrides]
     * @returns {Promise<{ user: import("mongoose").Document, credentials: { username: string, email: string, password: string } }>}
     */
    const createUserInDb = async (overrides = {}) => {
        const userData = buildUniqueUserData(overrides);
        const user = await User.create(userData);
        cleanupRegistry.trackUser(user._id);

        return {
            user,
            credentials: {
                username: user.username,
                email: user.email,
                password: userData.password
            }
        };
    };

    const track = (userOrId) => cleanupRegistry.trackUser(userOrId);
    const cleanup = () => cleanupRegistry.cleanupTrackedUsers();

    return {
        buildUniqueUserData,
        createUserInDb,
        track,
        cleanup
    };
};

module.exports = {
    buildUniqueUserData,
    createTestUserFactory
};
