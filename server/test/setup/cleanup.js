const mongoose = require("mongoose");
const User = require("../../models/User");

/**
 * Creates a scoped cleanup registry that deletes only explicitly tracked test user IDs.
 */
const createCleanupRegistry = () => {
    /** @type {Set<string>} */
    const trackedUserIds = new Set();

    /**
     * Tracks a created test user ID for safe targeted cleanup.
     *
     * @param {string | import("mongoose").Types.ObjectId | { _id?: unknown }} userOrId
     * @returns {string}
     */
    const trackUser = (userOrId) => {
        const rawId =
            userOrId && typeof userOrId === "object" && "_id" in userOrId
                ? userOrId._id
                : userOrId;

        const idString = rawId ? String(rawId) : "";
        if (!mongoose.isValidObjectId(idString)) {
            throw new Error("Cannot track invalid user ID for cleanup.");
        }

        trackedUserIds.add(idString);
        return idString;
    };

    /**
     * Deletes only tracked test users from the active isolated test database.
     *
     * @returns {Promise<{ deletedCount: number }>}
     */
    const cleanupTrackedUsers = async () => {
        if (trackedUserIds.size === 0) {
            return { deletedCount: 0 };
        }

        if (process.env.NODE_ENV !== "test") {
            throw new Error("Refusing test cleanup outside NODE_ENV=\"test\".");
        }

        if (mongoose.connection.readyState !== 1) {
            throw new Error("Cannot clean up tracked users without an active database connection.");
        }

        const dbName = (mongoose.connection.name || "").toLowerCase();
        if (!dbName.includes("test")) {
            throw new Error(`Refusing cleanup against non-test database "${mongoose.connection.name}".`);
        }

        const idsToDelete = Array.from(trackedUserIds);
        const result = await User.deleteMany({ _id: { $in: idsToDelete } });
        trackedUserIds.clear();

        return { deletedCount: result.deletedCount || 0 };
    };

    /**
     * Returns a snapshot of currently tracked test user IDs.
     *
     * @returns {string[]}
     */
    const getTrackedUserIds = () => Array.from(trackedUserIds);

    return {
        trackUser,
        cleanupTrackedUsers,
        getTrackedUserIds
    };
};

module.exports = {
    createCleanupRegistry
};
