const express = require("express");
const { body } = require("express-validator");
const authController = require("../controllers/authController");
const { protect } = require("../middleware/authMiddleware");
const { verifyCsrf } = require("../middleware/csrfMiddleware");
const { validateRequest } = require("../middleware/validateMiddleware");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");

const USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;
const MAX_PASSWORD_BYTES = 72;

const registerValidation = [
    body("username")
        .trim()
        .notEmpty()
        .withMessage("Username is required.")
        .isLength({ min: 3, max: 24 })
        .withMessage("Username must be between 3 and 24 characters.")
        .matches(USERNAME_REGEX)
        .withMessage("Username may only contain letters, numbers, and underscores."),
    body("email")
        .trim()
        .notEmpty()
        .withMessage("Email is required.")
        .isEmail()
        .withMessage("Please provide a valid email address.")
        .toLowerCase(),
    body("password")
        .isString()
        .withMessage("Password is required.")
        .isLength({ min: 8 })
        .withMessage("Password must be at least 8 characters.")
        .custom((value) => {
            if (Buffer.byteLength(value, "utf8") > MAX_PASSWORD_BYTES) {
                throw new Error(`Password must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes.`);
            }
            return true;
        })
];

const loginValidation = [
    body("email")
        .trim()
        .notEmpty()
        .withMessage("Email is required.")
        .isEmail()
        .withMessage("Please provide a valid email address.")
        .toLowerCase(),
    body("password")
        .isString()
        .withMessage("Password is required.")
        .notEmpty()
        .withMessage("Password is required.")
];

const registerLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "Too many registration attempts. Please try again later."
});

const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: "Too many login attempts. Please try again later."
});

const router = express.Router();

router.get("/csrf", authController.getCsrfToken);

router.post(
    "/register",
    registerLimiter,
    verifyCsrf,
    registerValidation,
    validateRequest,
    authController.register
);

router.post(
    "/login",
    loginLimiter,
    verifyCsrf,
    loginValidation,
    validateRequest,
    authController.login
);

router.post("/logout", verifyCsrf, authController.logout);

router.get("/me", protect, authController.getMe);

module.exports = router;
