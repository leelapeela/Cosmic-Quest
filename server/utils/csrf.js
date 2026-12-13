const crypto = require("node:crypto");

const CSRF_DOMAIN_PREFIX = "csrf:";
const CSRF_NONCE_BYTES = 32;
const HEX_64_REGEX = /^[0-9a-f]{64}$/;

/**
 * Resolves and validates the signing secret used for CSRF HMAC signatures.
 *
 * @param {string} [secret]
 * @returns {string}
 */
const resolveSecret = (secret = process.env.JWT_SECRET) => {
    if (typeof secret !== "string" || secret.trim().length === 0) {
        throw new Error("CSRF signing secret is required.");
    }
    return secret.trim();
};

/**
 * Computes an HMAC-SHA256 hex signature for a CSRF nonce with domain separation.
 *
 * @param {string} nonce
 * @param {string} secret
 * @returns {string}
 */
const signCsrfNonce = (nonce, secret) => {
    return crypto
        .createHmac("sha256", secret)
        .update(`${CSRF_DOMAIN_PREFIX}${nonce}`)
        .digest("hex");
};

/**
 * Timing-safe string equality check for equal-length UTF-8 strings.
 *
 * @param {string} valueA
 * @param {string} valueB
 * @returns {boolean}
 */
const timingSafeStringEqual = (valueA, valueB) => {
    if (typeof valueA !== "string" || typeof valueB !== "string") {
        return false;
    }

    const bufA = Buffer.from(valueA, "utf8");
    const bufB = Buffer.from(valueB, "utf8");

    if (bufA.length === 0 || bufA.length !== bufB.length) {
        return false;
    }

    return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Generates a cryptographically random, HMAC-signed CSRF token (`nonce.signature`).
 *
 * @param {string} [secret]
 * @returns {string}
 */
const createCsrfToken = (secret = process.env.JWT_SECRET) => {
    const signingSecret = resolveSecret(secret);
    const nonce = crypto.randomBytes(CSRF_NONCE_BYTES).toString("hex");
    const signature = signCsrfNonce(nonce, signingSecret);
    return `${nonce}.${signature}`;
};

/**
 * Validates CSRF token format and verifies its HMAC signature in constant time.
 *
 * @param {string} token
 * @param {string} [secret]
 * @returns {boolean}
 */
const verifyCsrfToken = (token, secret = process.env.JWT_SECRET) => {
    if (typeof token !== "string") {
        return false;
    }

    const parts = token.split(".");
    if (parts.length !== 2) {
        return false;
    }

    const [nonce, signature] = parts;
    if (!HEX_64_REGEX.test(nonce) || !HEX_64_REGEX.test(signature)) {
        return false;
    }

    const signingSecret = resolveSecret(secret);
    const expectedSignature = signCsrfNonce(nonce, signingSecret);

    return timingSafeStringEqual(signature, expectedSignature);
};

module.exports = {
    CSRF_DOMAIN_PREFIX,
    CSRF_NONCE_BYTES,
    createCsrfToken,
    verifyCsrfToken,
    timingSafeStringEqual
};
