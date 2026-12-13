/**
 * Custom operational error class with HTTP status metadata.
 */
class AppError extends Error {
    /**
     * @param {string} message - Human-readable error message.
     * @param {number} [statusCode=500] - HTTP status code.
     * @param {unknown} [details=null] - Optional structured validation or error details.
     */
    constructor(message, statusCode = 500, details = null) {
        super(message);
        this.name = "AppError";
        this.statusCode = statusCode;
        this.status = String(statusCode).startsWith("4") ? "fail" : "error";
        this.isOperational = true;

        if (details !== null) {
            this.details = details;
        }

        if (Error.captureStackTrace) {
            Error.captureStackTrace(this, this.constructor);
        }
    }
}

module.exports = AppError;
