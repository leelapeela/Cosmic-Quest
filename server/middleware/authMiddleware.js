const mongoose = require("mongoose");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const { AUTH_COOKIE_NAME, verifyAuthToken } = require("../utils/generateToken");

/**
 * Protects private routes by verifying the HTTP-only JWT cookie and loading the user.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} _res
 * @param {import("express").NextFunction} next
 */
const protect = async (req, _res, next) => {
    const token = req.cookies?.[AUTH_COOKIE_NAME];

    if (typeof token !== "string" || token.trim().length === 0) {
        return next(new AppError("Authentication required.", 401));
    }

    let decoded;
    try {
        decoded = verifyAuthToken(token);
    } catch {
        return next(new AppError("Invalid or expired authentication token.", 401));
    }

    const userId = decoded?.sub;
    if (typeof userId !== "string" || !mongoose.isValidObjectId(userId)) {
        return next(new AppError("Invalid authentication token.", 401));
    }

    const user = await User.findById(userId);
    if (!user) {
        return next(new AppError("User account no longer exists.", 401));
    }

    req.user = user;
    return next();
};

module.exports = {
    protect
};
