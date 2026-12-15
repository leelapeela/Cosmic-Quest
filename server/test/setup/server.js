const { configureTestEnv } = require("./testEnv");
const { connectTestDatabase, disconnectTestDatabase } = require("./database");

const SERVER_MODULE_PATH = require.resolve("../../server");

/**
 * Clears the cached Express/Socket.IO server module so repeated start/stop cycles
 * instantiate fresh HTTP and Socket.IO server instances without modifying server.js.
 */
const clearCachedServerModule = () => {
    delete require.cache[SERVER_MODULE_PATH];
};

/**
 * Safely closes Socket.IO, the HTTP server, and the isolated MongoDB connection.
 *
 * @param {{ server?: import("http").Server, io?: import("socket.io").Server }} [refs]
 * @returns {Promise<void>}
 */
const stopTestServer = async (refs = {}) => {
    const { server, io } = refs;

    try {
        if (io && typeof io.close === "function") {
            if (typeof io.disconnectSockets === "function") {
                io.disconnectSockets(true);
            }
            await new Promise((resolve) => {
                try {
                    io.close(() => resolve());
                } catch {
                    resolve();
                }
            });
        }

        if (server && server.listening) {
            if (typeof server.closeIdleConnections === "function") {
                server.closeIdleConnections();
            }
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
    } finally {
        clearCachedServerModule();
        await disconnectTestDatabase();
    }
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

    let app;
    let server;
    let io;

    try {
        // Import a fresh backend instance only after test env and DB guard are verified
        clearCachedServerModule();
        ({ app, server, io } = require("../../server"));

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
            throw new Error("Failed to resolve ephemeral test server port.");
        }

        const baseUrl = `http://127.0.0.1:${address.port}`;
        let stopPromise = null;

        return {
            app,
            server,
            io,
            baseUrl,
            stop: () => {
                if (!stopPromise) {
                    stopPromise = stopTestServer({ server, io });
                }
                return stopPromise;
            }
        };
    } catch (err) {
        await stopTestServer({ server, io });
        throw err;
    }
};

module.exports = {
    startTestServer,
    stopTestServer
};
