const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");

const User = require("../../models/User");

describe("User model", () => {
    it("validates username rules (required, length, characters, trim)", async () => {
        const missing = new User({ email: "a@b.com", password: "Password123!" });
        await assert.rejects(() => missing.validate(), (err) => Boolean(err.errors?.username));

        const tooShort = new User({ username: "ab", email: "a@b.com", password: "Password123!" });
        await assert.rejects(() => tooShort.validate(), (err) => Boolean(err.errors?.username));

        const tooLong = new User({
            username: "a".repeat(25),
            email: "a@b.com",
            password: "Password123!"
        });
        await assert.rejects(() => tooLong.validate(), (err) => Boolean(err.errors?.username));

        const badChars = new User({
            username: "bad-user!",
            email: "a@b.com",
            password: "Password123!"
        });
        await assert.rejects(() => badChars.validate(), (err) => Boolean(err.errors?.username));

        const valid = new User({
            username: "  Cosmic_Hero_1  ",
            email: "hero@example.com",
            password: "Password123!"
        });
        await valid.validate();
        assert.equal(valid.username, "Cosmic_Hero_1");
    });

    it("validates email format, trimming, and lowercase normalization", async () => {
        const missing = new User({ username: "Hero_1", password: "Password123!" });
        await assert.rejects(() => missing.validate(), (err) => Boolean(err.errors?.email));

        const invalid = new User({
            username: "Hero_1",
            email: "not-an-email",
            password: "Password123!"
        });
        await assert.rejects(() => invalid.validate(), (err) => Boolean(err.errors?.email));

        const valid = new User({
            username: "Hero_1",
            email: "  HERO@Example.COM ",
            password: "Password123!"
        });
        await valid.validate();
        assert.equal(valid.email, "hero@example.com");
    });

    it("validates password min length and 72 UTF-8 byte limit", async () => {
        const tooShort = new User({
            username: "Hero_1",
            email: "hero@example.com",
            password: "short"
        });
        await assert.rejects(() => tooShort.validate(), (err) => Boolean(err.errors?.password));

        // 19 * 4-byte emojis = 76 UTF-8 bytes (> 72 bytes)
        const over72Bytes = new User({
            username: "Hero_1",
            email: "hero@example.com",
            password: "\u{1F680}".repeat(19)
        });
        await assert.rejects(() => over72Bytes.validate(), (err) => Boolean(err.errors?.password));

        const exact72Bytes = new User({
            username: "Hero_1",
            email: "hero@example.com",
            password: "a".repeat(72)
        });
        await exact72Bytes.validate();
    });

    it("validates XP constraints and computes dynamic level virtual", async () => {
        const negativeXp = new User({
            username: "Hero_1",
            email: "hero@example.com",
            password: "Password123!",
            xp: -10
        });
        await assert.rejects(() => negativeXp.validate(), (err) => Boolean(err.errors?.xp));

        const floatXp = new User({
            username: "Hero_1",
            email: "hero@example.com",
            password: "Password123!",
            xp: 12.5
        });
        await assert.rejects(() => floatXp.validate(), (err) => Boolean(err.errors?.xp));

        const validUser = new User({
            username: "Hero_1",
            email: "hero@example.com",
            password: "Password123!",
            xp: 400
        });
        await validUser.validate();
        assert.equal(validUser.level, 3);
    });

    it("excludes password from default schema selection and serialized JSON/Object", () => {
        assert.equal(User.schema.path("password").options.select, false);

        const user = new User({
            username: "Hero_1",
            email: "hero@example.com",
            password: "Password123!",
            xp: 100
        });

        const json = user.toJSON();
        const obj = user.toObject();

        assert.equal("password" in json, false);
        assert.equal("__v" in json, false);
        assert.equal(json.level, 2);

        assert.equal("password" in obj, false);
        assert.equal("__v" in obj, false);
        assert.equal(obj.level, 2);
    });

    it("hashes modified passwords on save, preserves unchanged passwords, and compares hashes", async () => {
        const user = new User({
            username: "Hero_1",
            email: "hero@example.com",
            password: "PlainPassword123!"
        });

        // Stub collection write methods to run Mongoose pre-save hooks without a DB connection
        const origInsertOne = user.collection.insertOne;
        const origUpdateOne = user.collection.updateOne;
        user.collection.insertOne = async () => ({ acknowledged: true, insertedId: user._id });
        user.collection.updateOne = async () => ({ acknowledged: true, modifiedCount: 1 });

        try {
            await user.save();
            const firstHash = user.password;

            assert.notEqual(firstHash, "PlainPassword123!");
            assert.ok(firstHash.startsWith("$2"));
            assert.equal(await user.comparePassword("PlainPassword123!"), true);
            assert.equal(await user.comparePassword("WrongPassword123!"), false);
            assert.equal(await user.comparePassword(""), false);
            assert.equal(await user.comparePassword(null), false);

            // Modify an unrelated field and save again: password hash must remain identical
            user.xp = 150;
            await user.save();
            assert.equal(user.password, firstHash);
            assert.equal(await bcrypt.compare("PlainPassword123!", user.password), true);
        } finally {
            user.collection.insertOne = origInsertOne;
            user.collection.updateOne = origUpdateOne;
        }
    });
});
