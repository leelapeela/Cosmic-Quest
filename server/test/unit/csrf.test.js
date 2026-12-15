const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
    CSRF_NONCE_BYTES,
    createCsrfToken,
    verifyCsrfToken,
    timingSafeStringEqual
} = require("../../utils/csrf");

const SECRET_A = "test-csrf-secret-alpha-32-bytes-minimum";
const SECRET_B = "test-csrf-secret-bravo-32-bytes-minimum";

describe("csrf utility", () => {
    it("creates and verifies a valid signed CSRF token", () => {
        const token = createCsrfToken(SECRET_A);
        const [nonce, signature] = token.split(".");

        assert.equal(nonce.length, CSRF_NONCE_BYTES * 2);
        assert.equal(signature.length, 64);
        assert.equal(verifyCsrfToken(token, SECRET_A), true);
    });

    it("rejects tampered tokens", () => {
        const token = createCsrfToken(SECRET_A);
        const [nonce, signature] = token.split(".");

        const flippedSigChar = signature[0] === "a" ? "b" : "a";
        const tamperedSig = `${flippedSigChar}${signature.slice(1)}`;
        assert.equal(verifyCsrfToken(`${nonce}.${tamperedSig}`, SECRET_A), false);

        const flippedNonceChar = nonce[0] === "0" ? "1" : "0";
        const tamperedNonce = `${flippedNonceChar}${nonce.slice(1)}`;
        assert.equal(verifyCsrfToken(`${tamperedNonce}.${signature}`, SECRET_A), false);
    });

    it("rejects malformed tokens", () => {
        const validHex64 = crypto.randomBytes(32).toString("hex");
        const malformedInputs = [
            null,
            undefined,
            12345,
            "",
            "no-dot-separator",
            `${validHex64}.${validHex64}.extra`,
            `short.${validHex64}`,
            `${validHex64}.zzzz${"0".repeat(60)}`,
            `${validHex64.toUpperCase()}.${validHex64}`
        ];

        for (const input of malformedInputs) {
            assert.equal(verifyCsrfToken(input, SECRET_A), false);
        }
    });

    it("rejects tokens signed with a different secret", () => {
        const token = createCsrfToken(SECRET_A);
        assert.equal(verifyCsrfToken(token, SECRET_B), false);
    });

    it("throws when signing or verifying without a configured secret", () => {
        const prevSecret = process.env.JWT_SECRET;
        delete process.env.JWT_SECRET;

        try {
            assert.throws(() => createCsrfToken(), /CSRF signing secret is required/);
            const validFormat = `${"a".repeat(64)}.${"b".repeat(64)}`;
            assert.throws(() => verifyCsrfToken(validFormat), /CSRF signing secret is required/);
        } finally {
            if (prevSecret !== undefined) {
                process.env.JWT_SECRET = prevSecret;
            }
        }
    });

    it("compares strings in timing-safe manner with strict type/length checks", () => {
        assert.equal(timingSafeStringEqual("abc", "abc"), true);
        assert.equal(timingSafeStringEqual("abc", "abd"), false);
        assert.equal(timingSafeStringEqual("abc", "abcd"), false);
        assert.equal(timingSafeStringEqual("", ""), false);
        assert.equal(timingSafeStringEqual(null, "abc"), false);
    });
});
