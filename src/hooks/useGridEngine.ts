import { useState, useCallback } from 'react';
import { Grid, WordPlacement, Coordinate, FoundWord } from '../types';
import { GridGenerator } from '../utils/GridGenerator';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SAVE_KEY_PREFIX = '@WordSearch_SavedGame_';
const LAST_CATEGORY_ID_KEY = '@WordSearch_LastActiveCat';
export const LAST_MODE_KEY = '@WordSearch_LastActiveMode';

export function useGridEngine(categoryId: string, level: number) {
    const [grid, setGrid] = useState<Grid>([]);
    const [placements, setPlacements] = useState<WordPlacement[]>([]);
    const [targetWords, setTargetWords] = useState<string[]>([]);
    const [foundWords, setFoundWords] = useState<string[]>([]);
    const [foundPaths, setFoundPaths] = useState<FoundWord[]>([]);
    const [gridSize, setGridSize] = useState<number>(4);
    const [isGenerating, setIsGenerating] = useState<boolean>(true);

    const saveKey = `${SAVE_KEY_PREFIX}${categoryId}`;

    const generateNewGrid = useCallback((opts: { size: number, count: number, resume?: boolean }) => {
        setIsGenerating(true);
        try {
            const generator = new GridGenerator(opts.size);
            const data = generator.generateGrid(categoryId, level, opts.count);

            setGrid(data.grid);
            setPlacements(data.placements);
            setTargetWords(data.words);
            setGridSize(data.size);

            if (opts.resume) {
                setFoundWords([]);
                setFoundPaths([]);
                // Update timestamp even when resuming to mark as most recent
                AsyncStorage.getItem(saveKey).then(raw => {
                    if (raw) {
                        const data = JSON.parse(raw);
                        AsyncStorage.setItem(saveKey, JSON.stringify({ ...data, timestamp: Date.now() })).catch(() => { });
                    }
                }).catch(() => { });
            } else {
                setFoundWords([]);
                setFoundPaths([]);
                // Save fresh record for level
                AsyncStorage.setItem(saveKey, JSON.stringify({ level, foundWords: [], timestamp: Date.now() })).catch(() => { });
            }
            // Always set this as the last active category
            AsyncStorage.setItem(LAST_CATEGORY_ID_KEY, categoryId).catch(() => { });
            AsyncStorage.setItem(LAST_MODE_KEY, 'category').catch(() => { });
        } catch (e) {
            console.error("Failed to generate grid:", e);
        } finally {
            setIsGenerating(false);
        }
    }, [categoryId, level, saveKey]);

    const restoreSavedProgress = useCallback(async () => {
        try {
            const saved = await AsyncStorage.getItem(saveKey);
            if (!saved) return false;
            const data = JSON.parse(saved);
            if (data.level !== level) {
                await AsyncStorage.removeItem(saveKey);
                return false;
            }
            if (data.foundWords && data.foundWords.length > 0) {
                const restoredWords: string[] = [];
                const restoredPaths: FoundWord[] = [];
                for (const fw of data.foundWords) {
                    const placement = placements.find(p => p.word === fw);
                    if (placement) {
                        restoredWords.push(fw);
                        const path: Coordinate[] = [];
                        const dr = placement.end.row - placement.start.row;
                        const dc = placement.end.col - placement.start.col;
                        const len = Math.max(Math.abs(dr), Math.abs(dc)) + 1;
                        const vr = dr === 0 ? 0 : dr / Math.abs(dr);
                        const vc = dc === 0 ? 0 : dc / Math.abs(dc);
                        for (let i = 0; i < len; i++) {
                            path.push({ row: placement.start.row + i * vr, col: placement.start.col + i * vc });
                        }
                        restoredPaths.push({ word: fw, path, color: placement.color });
                    }
                }
                setFoundWords(restoredWords);
                setFoundPaths(restoredPaths);
                AsyncStorage.setItem(LAST_MODE_KEY, 'category').catch(() => { });
                return restoredWords.length > 0;
            }
            AsyncStorage.setItem(LAST_MODE_KEY, 'category').catch(() => { });
            return false;
        } catch {
            return false;
        }
    }, [saveKey, level, placements]);

    const markWordAsFound = useCallback((word: string) => {
        setFoundWords(prev => {
            // Ensure we use the forward (canonical) word from targetWords
            const canonical = targetWords.find(tw => tw === word || tw === word.split('').reverse().join(''));
            const toAdd = canonical || word;

            if (prev.includes(toAdd)) return prev;
            const next = [...prev, toAdd];
            AsyncStorage.setItem(saveKey, JSON.stringify({ level, foundWords: next, timestamp: Date.now() })).catch(() => { });
            return next;
        });
    }, [saveKey, level, targetWords]);

    const clearSave = useCallback(async () => {
        await AsyncStorage.removeItem(saveKey).catch(() => { });
    }, [saveKey]);

    const rotateGrid = useCallback(() => {
        setGrid(prev => {
            const S = prev.length;
            const newGrid: Grid = Array.from({ length: S }, () => Array(S));
            for (let r = 0; r < S; r++) {
                for (let c = 0; c < S; c++) {
                    newGrid[c][S - 1 - r] = { ...prev[r][c], row: c, col: S - 1 - r };
                }
            }
            return newGrid;
        });

        const S = gridSize;
        setPlacements(prev => prev.map(p => ({
            ...p,
            start: { row: p.start.col, col: S - 1 - p.start.row },
            end: { row: p.end.col, col: S - 1 - p.end.row }
        })));

        setFoundPaths(prev => prev.map(fp => ({
            ...fp,
            path: fp.path.map(coord => ({
                row: coord.col,
                col: S - 1 - coord.row
            }))
        })));
    }, [gridSize]);

    const hintWord = useCallback((): boolean => {
        // Correctly find words not yet in our (canonical) foundWords list
        const unfound = placements.filter(p => {
            const canonical = targetWords.find(tw => tw === p.word || tw === p.word.split('').reverse().join(''));
            return !foundWords.includes(canonical || p.word);
        });
        if (unfound.length === 0) return false;
        const target = unfound[Math.floor(Math.random() * unfound.length)];
        setFoundPaths(prev => [...prev, { word: '__hint__', path: [target.start], color: target.color }]);
        return true;
    }, [placements, foundWords, targetWords]);

    const addFoundPath = useCallback((word: string, path: Coordinate[]) => {
        const placement = placements.find(p => p.word === word || p.word === word.split('').reverse().join(''));
        const color = placement ? placement.color : '#48BB78';
        setFoundPaths(prev => [...prev, { word, path, color }]);
    }, [placements]);

    return {
        grid, gridSize, targetWords, foundWords, foundPaths, isGenerating,
        generateNewGrid, markWordAsFound, addFoundPath, rotateGrid, hintWord, restoreSavedProgress, clearSave
    };
}
