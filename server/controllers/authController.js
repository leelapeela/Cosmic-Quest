const User = require("../models/User");
const AppError = require("../utils/AppError");
const { createCsrfToken } = require("../utils/csrf");
const {
    generateAuthToken,
    setAuthCookie,
    setCsrfCookie,
    clearAuthCookies
} = require("../utils/generateToken");
const { getProgressionSummary } = require("../services/progressionService");

/**
 * Normalizes email input consistently with the User schema.
 *
 * @param {unknown} email
 * @returns {string}
 */
const normalizeEmailInput = (email) => {
    return typeof email === "string" ? email.trim().toLowerCase() : "";
};

/**
 * Builds a safe user + progression payload, explicitly omitting password data.
 *
 * @param {import("mongoose").Document} user
 * @param {string | null} [csrfToken=null]
 * @returns {{ user: Record<string, unknown>, progression: ReturnType<typeof getProgressionSummary>, csrfToken?: string }}
 */
const buildAuthPayload = (user, csrfToken = null) => {
    const safeUser = typeof user.toJSON === "function" ? user.toJSON() : { ...user };
    delete safeUser.password;

    const payload = {
        user: safeUser,
        progression: getProgressionSummary(safeUser.xp)
    };

    if (csrfToken) {
        payload.csrfToken = csrfToken;
    }

    return payload;
};

/**
 * Issues a fresh JWT auth cookie and rotates the CSRF cookie.
 *
 * @param {import("express").Response} res
 * @param {import("mongoose").Document} user
 * @returns {string}
 */
const issueSessionCookies = (res, user) => {
    const authToken = generateAuthToken(user._id);
    const csrfToken = createCsrfToken();

    setAuthCookie(res, authToken);
    setCsrfCookie(res, csrfToken);

    return csrfToken;
};

/**
 * GET /api/v1/auth/csrf
 * Generates a fresh signed CSRF token, sets the CSRF cookie, and returns it in JSON.
 *
 * @param {import("express").Request} _req
 * @param {import("express").Response} res
 */
const getCsrfToken = (_req, res) => {
    const csrfToken = createCsrfToken();
    setCsrfCookie(res, csrfToken);

    res.status(200).json({
        success: true,
        message: "CSRF token generated.",
        data: { csrfToken }
    });
};

/**
 * POST /api/v1/auth/register
 * Registers a new player with server-initialized XP/level and issues auth + CSRF cookies.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
const register = async (req, res) => {
    const username = typeof req.body.username === "string" ? req.body.username.trim() : "";
    const email = normalizeEmailInput(req.body.email);
    const password = req.body.password;

    const existingUser = await User.findOne({
        $or: [{ email }, { username }]
    }).select("_id");

    if (existingUser) {
        throw new AppError("An account with that email or username already exists.", 409);
    }

    // Explicitly pick allowed registration fields so client cannot supply xp/level
    const user = await User.create({
        username,
        email,
        password
    });

    const csrfToken = issueSessionCookies(res, user);

    res.status(201).json({
        success: true,
        message: "Registration successful.",
        data: buildAuthPayload(user, csrfToken)
    });
};

/**
 * POST /api/v1/auth/login
 * Authenticates a user by email and password, issuing a fresh JWT and rotating CSRF token.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
const login = async (req, res) => {
    const email = normalizeEmailInput(req.body.email);
    const password = req.body.password;

    const user = await User.findOne({ email }).select("+password");

    if (!user || !(await user.comparePassword(password))) {
        throw new AppError("Invalid email or password.", 401);
    }

    const csrfToken = issueSessionCookies(res, user);

    res.status(200).json({
        success: true,
        message: "Login successful.",
        data: buildAuthPayload(user, csrfToken)
    });
};

/**
 * POST /api/v1/auth/logout
 * Clears both JWT and CSRF cookies.
 *
 * @param {import("express").Request} _req
 * @param {import("express").Response} res
 */
const logout = (_req, res) => {
    clearAuthCookies(res);

    res.status(200).json({
        success: true,
        message: "Logged out successfully.",
        data: null
    });
};

/**
 * GET /api/v1/auth/me
 * Returns the authenticated user's safe profile and progression summary.
 *
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
const getMe = (req, res) => {
    if (!req.user) {
        throw new AppError("Authentication required.", 401);
    }

    res.status(200).json({
        success: true,
        message: "Authenticated user retrieved.",
        data: buildAuthPayload(req.user)
    });
};

module.exports = {
    getCsrfToken,
    register,
    login,
    logout,
    getMe
};
