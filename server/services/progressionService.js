/**
 * Centralized XP and level progression formula.
 * Adjusting XP_PER_LEVEL_BASE changes the difficulty curve across the entire app.
 */
const XP_PER_LEVEL_BASE = 100;

/**
 * Normalizes raw XP input into a safe non-negative integer.
 *
 * @param {number} xp
 * @returns {number}
 */
const normalizeXp = (xp) => {
    const numericXp = Number(xp);
    if (!Number.isFinite(numericXp) || numericXp < 0) {
        return 0;
    }
    return Math.floor(numericXp);
};

/**
 * Calculates player level from total XP.
 * Curve: Level 1 = 0-99 XP, Level 2 = 100-399 XP, Level 3 = 400-899 XP, etc.
 *
 * @param {number} xp
 * @returns {number}
 */
const calculateLevelFromXp = (xp) => {
    const safeXp = normalizeXp(xp);
    return Math.floor(Math.sqrt(safeXp / XP_PER_LEVEL_BASE)) + 1;
};

/**
 * Returns the minimum total XP required to reach a given level.
 *
 * @param {number} level
 * @returns {number}
 */
const getXpForLevel = (level) => {
    const safeLevel = Math.max(1, Math.floor(Number(level) || 1));
    return XP_PER_LEVEL_BASE * Math.pow(safeLevel - 1, 2);
};

/**
 * Computes full progression metrics for dashboards and profiles from a single XP value.
 *
 * @param {number} xp
 * @returns {{
 *   xp: number,
 *   level: number,
 *   currentLevelXp: number,
 *   nextLevelXp: number,
 *   xpIntoCurrentLevel: number,
 *   xpRequiredForNextLevel: number,
 *   progressPercent: number
 * }}
 */
const getProgressionSummary = (xp) => {
    const safeXp = normalizeXp(xp);
    const level = calculateLevelFromXp(safeXp);
    const currentLevelXp = getXpForLevel(level);
    const nextLevelXp = getXpForLevel(level + 1);
    const xpIntoCurrentLevel = safeXp - currentLevelXp;
    const xpRequiredForNextLevel = nextLevelXp - currentLevelXp;
    const progressPercent = xpRequiredForNextLevel > 0
        ? Math.min(100, Math.round((xpIntoCurrentLevel / xpRequiredForNextLevel) * 100))
        : 0;

    return {
        xp: safeXp,
        level,
        currentLevelXp,
        nextLevelXp,
        xpIntoCurrentLevel,
        xpRequiredForNextLevel,
        progressPercent
    };
};

module.exports = {
    XP_PER_LEVEL_BASE,
    normalizeXp,
    calculateLevelFromXp,
    getXpForLevel,
    getProgressionSummary
};
