const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const {
    XP_PER_LEVEL_BASE,
    normalizeXp,
    calculateLevelFromXp,
    getXpForLevel,
    getProgressionSummary
} = require("../../services/progressionService");

describe("progressionService", () => {
    describe("normalizeXp", () => {
        it("keeps non-negative integers unchanged", () => {
            assert.equal(normalizeXp(0), 0);
            assert.equal(normalizeXp(150), 150);
        });

        it("floors positive floats", () => {
            assert.equal(normalizeXp(99.9), 99);
            assert.equal(normalizeXp(400.7), 400);
        });

        it("normalizes negative, NaN, Infinity, and non-numeric inputs to 0", () => {
            assert.equal(normalizeXp(-1), 0);
            assert.equal(normalizeXp(-500), 0);
            assert.equal(normalizeXp(Number.NaN), 0);
            assert.equal(normalizeXp(Number.POSITIVE_INFINITY), 0);
            assert.equal(normalizeXp(Number.NEGATIVE_INFINITY), 0);
            assert.equal(normalizeXp("invalid"), 0);
            assert.equal(normalizeXp(undefined), 0);
            assert.equal(normalizeXp(null), 0);
        });
    });

    describe("calculateLevelFromXp", () => {
        it("calculates expected levels across exact thresholds", () => {
            assert.equal(XP_PER_LEVEL_BASE, 100);
            assert.equal(calculateLevelFromXp(0), 1);
            assert.equal(calculateLevelFromXp(99), 1);
            assert.equal(calculateLevelFromXp(100), 2);
            assert.equal(calculateLevelFromXp(399), 2);
            assert.equal(calculateLevelFromXp(400), 3);
            assert.equal(calculateLevelFromXp(899), 3);
            assert.equal(calculateLevelFromXp(900), 4);
        });

        it("returns level 1 for invalid or negative XP inputs", () => {
            assert.equal(calculateLevelFromXp(-50), 1);
            assert.equal(calculateLevelFromXp(Number.NaN), 1);
            assert.equal(calculateLevelFromXp("abc"), 1);
        });
    });

    describe("getXpForLevel", () => {
        it("returns minimum total XP for valid levels", () => {
            assert.equal(getXpForLevel(1), 0);
            assert.equal(getXpForLevel(2), 100);
            assert.equal(getXpForLevel(3), 400);
            assert.equal(getXpForLevel(4), 900);
        });

        it("clamps invalid or below-1 levels to level 1 (0 XP)", () => {
            assert.equal(getXpForLevel(0), 0);
            assert.equal(getXpForLevel(-3), 0);
            assert.equal(getXpForLevel(Number.NaN), 0);
            assert.equal(getXpForLevel("bad"), 0);
            assert.equal(getXpForLevel(2.8), 100);
        });
    });

    describe("getProgressionSummary", () => {
        it("computes full progression metrics at level boundary and mid-level", () => {
            assert.deepEqual(getProgressionSummary(0), {
                xp: 0,
                level: 1,
                currentLevelXp: 0,
                nextLevelXp: 100,
                xpIntoCurrentLevel: 0,
                xpRequiredForNextLevel: 100,
                progressPercent: 0
            });

            assert.deepEqual(getProgressionSummary(250), {
                xp: 250,
                level: 2,
                currentLevelXp: 100,
                nextLevelXp: 400,
                xpIntoCurrentLevel: 150,
                xpRequiredForNextLevel: 300,
                progressPercent: 50
            });
        });

        it("sanitizes invalid XP inputs in progression summary", () => {
            const summary = getProgressionSummary(-100);
            assert.equal(summary.xp, 0);
            assert.equal(summary.level, 1);
            assert.equal(summary.progressPercent, 0);
        });
    });
});
