const AppError = require("../utils/AppError");

/**
 * Handles unmatched routes and forwards a 404 AppError to errorHandler.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} _res
 * @param {import("express").NextFunction} next
 */
const notFoundHandler = (_req, _res, next) => {
    next(new AppError("Route not found.", 404));
};

const SAFE_VALIDATION_MESSAGES = {
    required: "This field is required.",
    minlength: "Value is shorter than the minimum allowed length.",
    maxlength: "Value exceeds the maximum allowed length.",
    min: "Value is below the minimum allowed value.",
    max: "Value exceeds the maximum allowed value."
};

/**
 * Normalizes known Mongoose, MongoDB, and JWT errors into safe AppError instances.
 *
 * @param {unknown} err
 * @returns {AppError}
 */
const normalizeError = (err) => {
    if (err instanceof AppError) {
        return err;
    }

    if (err && typeof err === "object") {
        if (err.name === "ValidationError" && err.errors) {
            const details = Object.values(err.errors).map((fieldErr) => ({
                field: fieldErr.path || "field",
                message: SAFE_VALIDATION_MESSAGES[fieldErr.kind] || "Invalid value."
            }));
            return new AppError("Validation failed.", 400, details);
        }

        if (err.name === "CastError") {
            return new AppError(`Invalid ${err.path || "identifier"} format.`, 400);
        }

        const mongoCode = err.code ?? err.cause?.code;
        if (mongoCode === 11000) {
            const duplicatedField = Object.keys(err.keyPattern || {})[0];
            const message = duplicatedField
                ? `${duplicatedField} is already in use.`
                : "Duplicate value conflicts with an existing record.";
            return new AppError(message, 409);
        }

        if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
            return new AppError("Invalid or expired authentication token.", 401);
        }

        if (err.type === "entity.parse.failed" || err instanceof SyntaxError) {
            return new AppError("Malformed JSON request body.", 400);
        }
    }

    return new AppError("Internal server error.", 500);
};

/**
 * Centralized Express 5 error handler returning consistent, leak-safe JSON responses.
 *
 * @param {unknown} err
 * @param {import("express").Request} _req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} _next
 */
const errorHandler = (err, _req, res, _next) => {
    const isProduction = process.env.NODE_ENV === "production";
    const normalized = normalizeError(err);
    const isUnexpectedServerError =
        !(err instanceof AppError) && normalized.statusCode >= 500;

    if (isUnexpectedServerError && !isProduction) {
        console.error("Unhandled server error:", err?.name || "Error", err?.message || "");
    } else if (isUnexpectedServerError && isProduction) {
        console.error("Unhandled server error:", err?.name || "Error");
    }

    const payload = {
        success: false,
        status: normalized.status,
        message: isUnexpectedServerError && isProduction
            ? "Internal server error."
            : normalized.message
    };

    if (Array.isArray(normalized.details) && normalized.details.length > 0) {
        payload.details = normalized.details;
    }

    if (!isProduction && err && typeof err === "object" && err.stack) {
        payload.stack = err.stack;
    }

    res.status(normalized.statusCode).json(payload);
};

module.exports = {
    notFoundHandler,
    errorHandler
};
