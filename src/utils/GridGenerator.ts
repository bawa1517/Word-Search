import { Cell, Grid, WordPlacement } from '../types';
import { wordsData } from '../data/Words';
import { getLevelConfig, LevelConfig } from './LevelConfig';

class SeededRandom {
    private seed: number;
    constructor(seed: number) { this.seed = seed; }
    next(): number {
        this.seed = (this.seed * 1664525 + 1013904223) % 4294967296;
        return this.seed / 4294967296;
    }
    nextInt(min: number, max: number): number {
        return Math.floor(this.next() * (max - min)) + min;
    }
    shuffle<T>(array: T[]): T[] {
        const arr = [...array];
        for (let i = arr.length - 1; i > 0; i--) {
            const j = this.nextInt(0, i + 1);
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
        return arr;
    }
    pick<T>(array: T[]): T {
        return array[this.nextInt(0, array.length)];
    }
}

const COLORS = [
    '#F56565', '#ED8936', '#ECC94B', '#48BB78', '#38B2AC',
    '#4299E1', '#667EEA', '#9F7AEA', '#ED64A6'
];

// All 8 directions (used by custom mode)
const ALL_VECTORS: [number, number][] = [
    [0, 1], [0, -1], [1, 0], [-1, 0],
    [1, 1], [1, -1], [-1, 1], [-1, -1],
];

export class GridGenerator {
    private size: number;
    private categoryWords: string[] = [];

    constructor(size: number) {
        this.size = size;
    }

    private initCategoryWords(categoryId: string) {
        const cat = wordsData.find(c => c.category.toUpperCase() === categoryId.toUpperCase());
        this.categoryWords = cat ? cat.words.map(w => w.toUpperCase()) : [];
    }

    private canPlaceAt(grid: Grid, word: string, r: number, c: number, vr: number, vc: number): boolean {
        for (let i = 0; i < word.length; i++) {
            const cr = r + i * vr;
            const cc = c + i * vc;
            if (cr < 0 || cr >= this.size || cc < 0 || cc >= this.size) return false;
            const existing = grid[cr][cc].letter;
            if (existing !== '' && existing !== word[i]) return false;
        }
        return true;
    }

    /** Check if placement overlaps at least one existing letter */
    private countOverlaps(grid: Grid, word: string, r: number, c: number, vr: number, vc: number): number {
        let overlaps = 0;
        for (let i = 0; i < word.length; i++) {
            const cr = r + i * vr;
            const cc = c + i * vc;
            if (cr >= 0 && cr < this.size && cc >= 0 && cc < this.size) {
                if (grid[cr][cc].letter === word[i]) overlaps++;
            }
        }
        return overlaps;
    }

    private doPlace(grid: Grid, word: string, r: number, c: number, vr: number, vc: number, color: string): WordPlacement {
        for (let i = 0; i < word.length; i++) {
            grid[r + i * vr][c + i * vc].letter = word[i];
        }
        return {
            id: word, word,
            start: { row: r, col: c },
            end: { row: r + (word.length - 1) * vr, col: c + (word.length - 1) * vc },
            color
        };
    }

    private makeEmptyGrid(): Grid {
        return Array.from({ length: this.size }, (_, r) =>
            Array.from({ length: this.size }, (_, c) => ({
                row: r, col: c, letter: '', foundWordIds: []
            }))
        );
    }

    private fillEmptySafe(grid: Grid, random: SeededRandom, fakeNearMatches: boolean, targetWords: string[]) {
        const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split('');

        // Collect common letters from target words for fake near-matches
        let biasedLetters: string[] = [];
        if (fakeNearMatches && targetWords.length > 0) {
            const allLetters = targetWords.join('').split('');
            // Create a biased pool: 60% from word letters, 40% random
            biasedLetters = [...allLetters, ...allLetters, ...alphabet];
        }

        const pool = biasedLetters.length > 0 ? biasedLetters : alphabet;

        for (let r = 0; r < this.size; r++) {
            for (let c = 0; c < this.size; c++) {
                if (grid[r][c].letter !== '') continue;
                grid[r][c].letter = pool[Math.floor(random.next() * pool.length)];
            }
        }
    }

    /**
     * Select words for a category level, respecting min/max word length.
     * Uses deterministic seeded shuffling so each level gets different words.
     * For boss level, always includes the longest available word.
     */
    /**
     * Select words for a category level, respecting min/max word length and avoiding repetition.
     * Uses deterministic seeded shuffling based on category name.
     */
    private getWordsForLevel(categoryId: string, level: number, config: LevelConfig): string[] {
        const catSeed = Array.from(categoryId).reduce((a, ch) => a + ch.charCodeAt(0), 0);
        const randomPool = new SeededRandom(catSeed);

        // Shuffle ALL available category words once
        const allShuffled = randomPool.shuffle(this.categoryWords);

        let levelWords: string[] = [];
        let totalUsed = 0;

        // Deterministically consume words for all levels up to the current level
        for (let l = 1; l <= level; l++) {
            const lConfig = getLevelConfig(l);
            const lWords: string[] = [];

            // From the remaining pool, pick words that fit this level's tier requirements
            // We iterate from 'totalUsed' to maintain progression through the pool
            for (let i = totalUsed; i < allShuffled.length && lWords.length < lConfig.wordCount; i++) {
                const w = allShuffled[i];
                if (w.length >= lConfig.minWordLen && w.length <= lConfig.maxWordLen && w.length <= lConfig.gridSize) {
                    lWords.push(w);
                }
            }

            // Fallback: If we didn't find enough words in the remaining pool, 
            // look through previously skipped words that might fit this tier or just any words that fit.
            if (lWords.length < lConfig.wordCount) {
                for (let i = 0; i < allShuffled.length && lWords.length < lConfig.wordCount; i++) {
                    const w = allShuffled[i];
                    if (!lWords.includes(w) && w.length <= lConfig.gridSize) {
                        lWords.push(w);
                    }
                }
            }

            // Only update totalUsed with the "newly consumed" unique words index logic?
            // Actually, simpler: just track how many we've "skipped past" to ensure uniqueness
            // But since tiers have different filters, we should mark words as used globally.
            // Let's refine this to use a Set.
        }

        // --- Simplified and Robust version ---
        const usedGlobal = new Set<string>();
        for (let l = 1; l <= level; l++) {
            const lConfig = getLevelConfig(l);
            const currentLevelBatch: string[] = [];

            for (const w of allShuffled) {
                if (currentLevelBatch.length >= lConfig.wordCount) break;
                if (!usedGlobal.has(w) && w.length >= lConfig.minWordLen && w.length <= lConfig.maxWordLen && w.length <= lConfig.gridSize) {
                    currentLevelBatch.push(w);
                    usedGlobal.add(w);
                }
            }

            // Fallback if tier is too restrictive
            if (currentLevelBatch.length < lConfig.wordCount) {
                for (const w of allShuffled) {
                    if (currentLevelBatch.length >= lConfig.wordCount) break;
                    if (!usedGlobal.has(w) && w.length <= lConfig.gridSize) {
                        currentLevelBatch.push(w);
                        usedGlobal.add(w);
                    }
                }
            }

            if (l === level) {
                levelWords = currentLevelBatch;
            }
        }

        // Boss level: ensure longest word is included
        if (config.isBossLevel && levelWords.length > 0) {
            const longestInCat = this.categoryWords
                .filter(w => w.length <= config.gridSize)
                .sort((a, b) => b.length - a.length)[0];
            if (longestInCat && !levelWords.includes(longestInCat)) {
                levelWords[0] = longestInCat;
            }
        }

        return levelWords;
    }

    private verifyGrid(grid: Grid, placements: WordPlacement[]): boolean {
        for (const placement of placements) {
            const { word, start, end } = placement;
            const dr = end.row - start.row;
            const dc = end.col - start.col;
            const len = word.length;

            if (len <= 1) {
                if (grid[start.row]?.[start.col]?.letter !== word) return false;
                continue;
            }

            const vr = Math.round(dr / (len - 1));
            const vc = Math.round(dc / (len - 1));

            for (let i = 0; i < len; i++) {
                const r = start.row + i * vr;
                const c = start.col + i * vc;
                if (!grid[r] || !grid[r][c] || grid[r][c].letter !== word[i]) {
                    return false;
                }
            }
        }
        return true;
    }

    /**
     * Place a word using only allowed directions.
     * Supports edge placement preference and overlap-seeking.
     */
    private placeWordRestricted(
        grid: Grid, word: string, color: string, random: SeededRandom,
        allowedDirs: [number, number][],
        preferEdge: boolean,
        overlapDensity: number
    ): WordPlacement | null {
        const dirs = random.shuffle([...allowedDirs]);

        for (const dir of dirs) {
            const [vr, vc] = dir;
            const len = word.length;

            let rMin = 0, rMax = this.size - 1;
            let cMin = 0, cMax = this.size - 1;

            if (vr > 0) rMax = this.size - len;
            else if (vr < 0) rMin = len - 1;

            if (vc > 0) cMax = this.size - len;
            else if (vc < 0) cMin = len - 1;

            if (rMin > rMax || cMin > cMax) continue;

            const starts: { r: number, c: number }[] = [];
            for (let r = rMin; r <= rMax; r++) {
                for (let c = cMin; c <= cMax; c++) {
                    starts.push({ r, c });
                }
            }

            let shuffled = random.shuffle(starts);

            // Edge preference: sort edge positions first
            if (preferEdge) {
                shuffled.sort((a, b) => {
                    const aEdge = (a.r === 0 || a.r === this.size - 1 || a.c === 0 || a.c === this.size - 1) ? 0 : 1;
                    const bEdge = (b.r === 0 || b.r === this.size - 1 || b.c === 0 || b.c === this.size - 1) ? 0 : 1;
                    return aEdge - bEdge;
                });
            }

            // Try positions, prefer overlap if density target is high
            let bestPlacement: { r: number, c: number, overlaps: number } | null = null;

            for (const s of shuffled) {
                if (this.canPlaceAt(grid, word, s.r, s.c, vr, vc)) {
                    const overlaps = this.countOverlaps(grid, word, s.r, s.c, vr, vc);

                    if (overlapDensity > 0.3 && overlaps > 0) {
                        // High overlap mode: immediately use overlapping position
                        return this.doPlace(grid, word, s.r, s.c, vr, vc, color);
                    }

                    if (!bestPlacement || overlaps > bestPlacement.overlaps) {
                        bestPlacement = { r: s.r, c: s.c, overlaps };
                    }

                    // For low overlap density, take first valid
                    if (overlapDensity < 0.2) {
                        return this.doPlace(grid, word, s.r, s.c, vr, vc, color);
                    }
                }
            }

            if (bestPlacement) {
                return this.doPlace(grid, word, bestPlacement.r, bestPlacement.c, vr, vc, color);
            }
        }

        return null;
    }

    /**
     * Legacy placement method used by custom grids (all 8 directions).
     */
    private placeWord(
        grid: Grid, word: string, color: string, random: SeededRandom
    ): WordPlacement | null {
        return this.placeWordRestricted(grid, word, color, random, ALL_VECTORS, false, 0.1);
    }

    /**
     * Generate a grid for a category level using the structured 20-level config.
     */
    public generateGrid(categoryId: string, level: number, _wordCount?: number): {
        grid: Grid, placements: WordPlacement[], words: string[], size: number
    } {
        const config = getLevelConfig(level);
        this.size = config.gridSize;
        this.initCategoryWords(categoryId);

        const levelWords = this.getWordsForLevel(categoryId, level, config);
        const baseSeed = Array.from(categoryId).reduce((a, ch) => a + ch.charCodeAt(0), 0) + level;

        if (levelWords.length === 0) {
            const grid = this.makeEmptyGrid();
            const random = new SeededRandom(baseSeed);
            this.fillEmptySafe(grid, random, false, []);
            return { grid, placements: [], words: [], size: this.size };
        }

        // Apply reverse words based on config probability, but keep displayWords forward
        const random0 = new SeededRandom(baseSeed);
        const wordPairs = levelWords.map(w => {
            let placed = w;
            if (config.allowReverse && random0.next() < config.reverseProbability) {
                placed = w.split('').reverse().join('');
            }
            return { display: w, placed };
        });

        // Sort words longest first for better placement
        const sortedPairs = [...wordPairs].sort((a, b) => b.placed.length - a.placed.length);

        const MAX_ATTEMPTS = 100;

        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            const random = new SeededRandom(baseSeed + attempt * 997);
            const grid = this.makeEmptyGrid();
            const placements: WordPlacement[] = [];
            let allPlaced = true;

            for (let i = 0; i < sortedPairs.length; i++) {
                const { placed } = sortedPairs[i];
                const color = COLORS[i % COLORS.length];

                // Boss word: prefer diagonal directions
                let dirs = config.allowedDirections;
                if (config.isBossLevel && i === 0) {
                    const diagonals = dirs.filter(([r, c]) => Math.abs(r) === 1 && Math.abs(c) === 1);
                    if (diagonals.length > 0) {
                        dirs = [...diagonals, ...dirs];
                    }
                }

                const placement = this.placeWordRestricted(
                    grid, placed, color, random,
                    dirs,
                    config.edgePlacement && i > 0,
                    config.overlapDensity
                );

                if (placement) {
                    placements.push(placement);
                } else {
                    allPlaced = false;
                    break;
                }
            }

            if (!allPlaced) continue;

            const placedStrings = sortedPairs.map(p => p.placed);
            this.fillEmptySafe(grid, random, config.fakeNearMatches, placedStrings);

            if (this.verifyGrid(grid, placements)) {
                return {
                    grid,
                    placements,
                    words: sortedPairs.map(p => p.display), // IMPORTANT: Always return forward words for display
                    size: this.size
                };
            }
        }

        // Fallback: place words row-by-row horizontally
        const randomFB = new SeededRandom(baseSeed);
        const fbGrid = this.makeEmptyGrid();
        const fbPlacements: WordPlacement[] = [];
        const fbWords: string[] = [];

        for (let i = 0; i < sortedPairs.length; i++) {
            const { display, placed } = sortedPairs[i];
            const color = COLORS[i % COLORS.length];
            let successfullyPlaced = false;

            for (let r = 0; r < this.size && !successfullyPlaced; r++) {
                if (this.canPlaceAt(fbGrid, placed, r, 0, 0, 1)) {
                    fbPlacements.push(this.doPlace(fbGrid, placed, r, 0, 0, 1, color));
                    fbWords.push(display);
                    successfullyPlaced = true;
                }
            }
            if (!successfullyPlaced) {
                for (let c = 0; c < this.size && !successfullyPlaced; c++) {
                    if (this.canPlaceAt(fbGrid, placed, 0, c, 1, 0)) {
                        fbPlacements.push(this.doPlace(fbGrid, placed, 0, c, 1, 0, color));
                        fbWords.push(display);
                        successfullyPlaced = true;
                    }
                }
            }
        }

        this.fillEmptySafe(fbGrid, randomFB, false, []);
        return { grid: fbGrid, placements: fbPlacements, words: fbWords, size: this.size };
    }


    /**
     * Generate a grid from user-provided words (Custom Word Search mode).
     * No category lookup — uses supplied words directly. Throws on total failure.
     */
    public generateCustomGrid(words: string[], size: number): {
        grid: Grid, placements: WordPlacement[], words: string[], size: number
    } {
        this.size = size;
        const sortedWords = [...words].map(w => w.toUpperCase()).sort((a, b) => b.length - a.length);

        const MAX_ATTEMPTS = 100;

        for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            const random = new SeededRandom(Date.now() + attempt * 997);
            const grid = this.makeEmptyGrid();
            const placements: WordPlacement[] = [];
            let allPlaced = true;

            for (let i = 0; i < sortedWords.length; i++) {
                const word = sortedWords[i];
                const color = COLORS[i % COLORS.length];
                const placement = this.placeWord(grid, word, color, random);

                if (placement) {
                    placements.push(placement);
                } else {
                    allPlaced = false;
                    break;
                }
            }

            if (!allPlaced) continue;

            this.fillEmptySafe(grid, random, false, []);

            if (this.verifyGrid(grid, placements)) {
                return { grid, placements, words: sortedWords, size: this.size };
            }
        }

        // Fallback
        const randomFB = new SeededRandom(Date.now());
        const fbGrid = this.makeEmptyGrid();
        const fbPlacements: WordPlacement[] = [];
        const fbWords: string[] = [];

        for (let i = 0; i < sortedWords.length; i++) {
            const word = sortedWords[i];
            const color = COLORS[i % COLORS.length];
            let placed = false;

            for (let r = 0; r < this.size && !placed; r++) {
                if (this.canPlaceAt(fbGrid, word, r, 0, 0, 1)) {
                    fbPlacements.push(this.doPlace(fbGrid, word, r, 0, 0, 1, color));
                    fbWords.push(word);
                    placed = true;
                }
            }
            if (!placed) {
                for (let c = 0; c < this.size && !placed; c++) {
                    if (this.canPlaceAt(fbGrid, word, 0, c, 1, 0)) {
                        fbPlacements.push(this.doPlace(fbGrid, word, 0, c, 1, 0, color));
                        fbWords.push(word);
                        placed = true;
                    }
                }
            }

            if (!placed) {
                throw new Error(`Could not place word: ${word}`);
            }
        }

        this.fillEmptySafe(fbGrid, randomFB, false, []);
        return { grid: fbGrid, placements: fbPlacements, words: fbWords, size: this.size };
    }
}
