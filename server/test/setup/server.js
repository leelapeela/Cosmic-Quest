const { configureTestEnv } = require("./testEnv");
const { connectTestDatabase, disconnectTestDatabase } = require("./database");

/**
 * Safely closes Socket.IO, the HTTP server, and the isolated MongoDB connection.
 *
 * @param {{ server?: import("http").Server, io?: import("socket.io").Server }} [refs]
 * @returns {Promise<void>}
 */
const stopTestServer = async (refs = {}) => {
    const { server, io } = refs;

    if (io && typeof io.close === "function") {
        await new Promise((resolve) => {
            try {
                io.close(() => resolve());
            } catch {
                resolve();
            }
        });
    }

    if (server && server.listening) {
        if (typeof server.closeAllConnections === "function") {
            server.closeAllConnections();
        }
        await new Promise((resolve, reject) => {
            server.close((err) => {
                if (err) {
                    return reject(err);
                }
                return resolve();
            });
        });
    }

    await disconnectTestDatabase();
};

/**
 * Configures test environment, connects to the isolated test DB, imports the
 * backend app without invoking production startup, and listens on an ephemeral port.
 *
 * @param {{ dbName?: string }} [options]
 * @returns {Promise<{
 *   app: import("express").Express,
 *   server: import("http").Server,
 *   io: import("socket.io").Server,
 *   baseUrl: string,
 *   stop: () => Promise<void>
 * }>}
 */
const startTestServer = async (options = {}) => {
    configureTestEnv();
    await connectTestDatabase({ dbName: options.dbName });

    // Import backend only after test env and DB guard are verified
    const { app, server, io } = require("../../server");

    if (!server.listening) {
        await new Promise((resolve, reject) => {
            const onError = (err) => {
                server.off("listening", onListening);
                reject(err);
            };
            const onListening = () => {
                server.off("error", onError);
                resolve();
            };

            server.once("error", onError);
            server.once("listening", onListening);
            server.listen(0, "127.0.0.1");
        });
    }

    const address = server.address();
    if (!address || typeof address === "string") {
        await stopTestServer({ server, io });
        throw new Error("Failed to resolve ephemeral test server port.");
    }

    const baseUrl = `http://127.0.0.1:${address.port}`;

    return {
        app,
        server,
        io,
        baseUrl,
        stop: () => stopTestServer({ server, io })
    };
};

module.exports = {
    startTestServer,
    stopTestServer
};
