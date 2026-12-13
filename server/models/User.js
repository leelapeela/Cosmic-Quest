const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const { calculateLevelFromXp } = require("../services/progressionService");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;
const MAX_PASSWORD_BYTES = 72;
const SALT_ROUNDS = 10;

const sanitizeSerializedUser = (_doc, ret) => {
    delete ret.password;
    delete ret.__v;
    return ret;
};

const userSchema = new mongoose.Schema(
    {
        username: {
            type: String,
            required: [true, "Username is required"],
            unique: true,
            trim: true,
            minlength: [3, "Username must be at least 3 characters"],
            maxlength: [24, "Username must be at most 24 characters"],
            match: [
                USERNAME_REGEX,
                "Username may only contain letters, numbers, and underscores"
            ]
        },
        email: {
            type: String,
            required: [true, "Email is required"],
            unique: true,
            trim: true,
            lowercase: true,
            match: [EMAIL_REGEX, "Please provide a valid email address"]
        },
        password: {
            type: String,
            required: [true, "Password is required"],
            minlength: [8, "Password must be at least 8 characters"],
            validate: {
                validator: (value) =>
                    typeof value === "string" &&
                    Buffer.byteLength(value, "utf8") <= MAX_PASSWORD_BYTES,
                message: `Password must not exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes`
            },
            select: false
        },
        xp: {
            type: Number,
            default: 0,
            min: [0, "XP cannot be negative"],
            validate: {
                validator: Number.isInteger,
                message: "XP must be an integer"
            }
        }
    },
    {
        timestamps: true,
        id: false,
        toJSON: {
            virtuals: true,
            transform: sanitizeSerializedUser
        },
        toObject: {
            virtuals: true,
            transform: sanitizeSerializedUser
        }
    }
);

// Derive level dynamically from the single source of truth (xp)
userSchema.virtual("level").get(function () {
    return calculateLevelFromXp(this.xp);
});

// Hash newly assigned passwords before saving
userSchema.pre("save", async function () {
    if (!this.isModified("password")) {
        return;
    }

    const salt = await bcrypt.genSalt(SALT_ROUNDS);
    this.password = await bcrypt.hash(this.password, salt);
});

/**
 * Safely compares a plaintext candidate password against the stored bcrypt hash.
 *
 * @param {string} candidatePassword
 * @returns {Promise<boolean>}
 */
userSchema.methods.comparePassword = async function (candidatePassword) {
    if (typeof candidatePassword !== "string" || !candidatePassword || !this.password) {
        return false;
    }
    return bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model("User", userSchema);

module.exports = User;
