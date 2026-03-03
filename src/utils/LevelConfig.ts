/**
 * Centralized 20-level progression system.
 * Each category reuses this same structured difficulty logic.
 * 
 * Key design: ALL levels allow multiple directions for variety.
 * Difficulty scales via grid size, word count, word length, reverse words, and overlap.
 */

// Direction sets
const BASIC: [number, number][] = [[0, 1], [1, 0], [1, 1], [1, -1]]; // H, V, Diag (4 forward dirs)
const ALL: [number, number][] = [
    [0, 1], [0, -1], [1, 0], [-1, 0],
    [1, 1], [1, -1], [-1, 1], [-1, -1]
]; // All 8 directions (includes reverse)

export interface LevelConfig {
    gridSize: number;
    wordCount: number;
    minWordLen: number;
    maxWordLen: number;
    allowedDirections: [number, number][];
    allowReverse: boolean;
    reverseProbability: number;     // 0–1, how likely each word is reversed
    overlapDensity: number;         // 0–1, target overlap ratio
    edgePlacement: boolean;         // Force some words near edges
    fakeNearMatches: boolean;       // Inject fake near-match fill letters
    isBossLevel: boolean;
    difficultyScore: number;        // Computed monotonic score
}

// Internal tier table
const TIER_TABLE: {
    levels: [number, number];
    gridSize: number | ((l: number) => number);
    wordCount: number | ((l: number) => number);
    minWordLen: number;
    maxWordLen: number;
    dirs: [number, number][];
    allowReverse: boolean | ((l: number) => boolean);
    reverseProbability: number | ((l: number) => number);
    overlapDensity: number | ((l: number) => number);
    edgePlacement: boolean;
    fakeNearMatches: boolean;
    isBoss: boolean;
}[] = [
        // 🟢 Beginner: Levels 1–3 — Small grid, few short words, 4 forward directions
        {
            levels: [1, 3],
            gridSize: (l) => l <= 1 ? 5 : 6,
            wordCount: (l) => l <= 1 ? 3 : 4,
            minWordLen: 3, maxWordLen: 5,
            dirs: BASIC, allowReverse: false, reverseProbability: 0,
            overlapDensity: 0.05, edgePlacement: false, fakeNearMatches: false, isBoss: false,
        },
        // 🟢 Beginner+: Levels 4–7 — Bigger grid, more words, still 4 forward dirs
        {
            levels: [4, 7],
            gridSize: (l) => l <= 5 ? 7 : 8,
            wordCount: (l) => 4 + Math.floor((l - 4) / 2), // 4,4,5,5
            minWordLen: 3, maxWordLen: 6,
            dirs: BASIC, allowReverse: false, reverseProbability: 0,
            overlapDensity: (l) => 0.1 + (l - 4) * 0.03,
            edgePlacement: false, fakeNearMatches: false, isBoss: false,
        },
        // 🟡 Easy: Levels 8–12 — Reverse words introduced, all 8 directions
        {
            levels: [8, 12],
            gridSize: (l) => l <= 9 ? 8 : 9,
            wordCount: (l) => 5 + Math.floor((l - 8) / 2), // 5,5,6,6,7
            minWordLen: 4, maxWordLen: 7,
            dirs: ALL, allowReverse: true,
            reverseProbability: (l) => 0.1 + (l - 8) * 0.05, // 10%→30%
            overlapDensity: (l) => 0.2 + (l - 8) * 0.03,
            edgePlacement: false, fakeNearMatches: false, isBoss: false,
        },
        // 🟠 Medium: Levels 13–16 — Bigger words, higher overlap
        {
            levels: [13, 16],
            gridSize: (l) => l <= 14 ? 9 : 10,
            wordCount: (l) => 6 + Math.floor((l - 13) / 2), // 6,6,7,7
            minWordLen: 4, maxWordLen: 8,
            dirs: ALL, allowReverse: true,
            reverseProbability: (l) => 0.3 + (l - 13) * 0.05, // 30%→45%
            overlapDensity: (l) => 0.3 + (l - 13) * 0.04,
            edgePlacement: false, fakeNearMatches: false, isBoss: false,
        },
        // 🔴 Hard: Levels 17–19 — Edge placement, fake near-matches
        {
            levels: [17, 19],
            gridSize: 10,
            wordCount: (l) => 7 + (l - 17), // 7, 8, 9
            minWordLen: 5, maxWordLen: 9,
            dirs: ALL, allowReverse: true,
            reverseProbability: (l) => 0.4 + (l - 17) * 0.05, // 40%→50%
            overlapDensity: 0.45,
            edgePlacement: true, fakeNearMatches: true, isBoss: false,
        },
        // 🔥 Boss: Level 20
        {
            levels: [20, 20],
            gridSize: 11,
            wordCount: 10,
            minWordLen: 5, maxWordLen: 10,
            dirs: ALL, allowReverse: true,
            reverseProbability: 0.5,
            overlapDensity: 0.6,
            edgePlacement: true, fakeNearMatches: true, isBoss: true,
        },
    ];

/**
 * Compute a difficulty score for smooth monotonic progression.
 * Spike only at Level 20 (boss).
 */
function computeDifficultyScore(
    gridSize: number, wordCount: number, avgWordLen: number,
    dirCount: number, overlapDensity: number, isBoss: boolean
): number {
    const directionWeight = dirCount <= 4 ? 2 : 8;
    const overlapWeight = overlapDensity * 10;

    let score = (gridSize * 2)
        + (wordCount * 2)
        + (avgWordLen * 1.5)
        + directionWeight
        + overlapWeight;

    if (isBoss) score += 15;

    return Math.round(score * 10) / 10;
}

/**
 * Get the full configuration for a specific level (1–20).
 */
export function getLevelConfig(level: number): LevelConfig {
    const clamped = Math.max(1, Math.min(level, 20));

    for (const tier of TIER_TABLE) {
        if (clamped >= tier.levels[0] && clamped <= tier.levels[1]) {
            const gridSize = typeof tier.gridSize === 'function' ? tier.gridSize(clamped) : tier.gridSize;
            const wordCount = typeof tier.wordCount === 'function' ? tier.wordCount(clamped) : tier.wordCount;
            const allowReverse = typeof tier.allowReverse === 'function'
                ? tier.allowReverse(clamped) : tier.allowReverse;
            const reverseProbability = typeof tier.reverseProbability === 'function'
                ? tier.reverseProbability(clamped) : tier.reverseProbability;
            const overlapDensity = typeof tier.overlapDensity === 'function'
                ? tier.overlapDensity(clamped) : tier.overlapDensity;

            const avgWordLen = (tier.minWordLen + tier.maxWordLen) / 2;

            const difficultyScore = computeDifficultyScore(
                gridSize, wordCount, avgWordLen,
                tier.dirs.length, overlapDensity, tier.isBoss
            );

            return {
                gridSize,
                wordCount,
                minWordLen: tier.minWordLen,
                maxWordLen: tier.maxWordLen,
                allowedDirections: tier.dirs,
                allowReverse,
                reverseProbability,
                overlapDensity,
                edgePlacement: tier.edgePlacement,
                fakeNearMatches: tier.fakeNearMatches,
                isBossLevel: tier.isBoss,
                difficultyScore,
            };
        }
    }

    // Fallback (should never reach)
    return getLevelConfig(20);
}

export const TOTAL_LEVELS = 20;
