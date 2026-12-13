const { validationResult } = require("express-validator");
const AppError = require("../utils/AppError");

/**
 * Formats express-validator failures into a safe 400 AppError without echoing input values.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} _res
 * @param {import("express").NextFunction} next
 */
const validateRequest = (req, _res, next) => {
    const result = validationResult(req);

    if (result.isEmpty()) {
        return next();
    }

    const details = result.array({ onlyFirstError: true }).map((err) => ({
        field: err.path || err.param || "request",
        message: err.msg
    }));

    return next(new AppError("Validation failed.", 400, details));
};

module.exports = {
    validateRequest
};
