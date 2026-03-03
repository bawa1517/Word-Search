import { useState, useCallback, useEffect } from 'react';
import { Grid, WordPlacement, Coordinate, FoundWord } from '../types';
import { GridGenerator } from '../utils/GridGenerator';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LAST_MODE_KEY } from './useGridEngine';

export const CUSTOM_SAVE_KEY = '@WordSearch_CustomSave';

/**
 * Persistence-enabled grid engine for Custom Word Search mode.
 */
export function useCustomGridEngine() {
    const [grid, setGrid] = useState<Grid>([]);
    const [placements, setPlacements] = useState<WordPlacement[]>([]);
    const [targetWords, setTargetWords] = useState<string[]>([]);
    const [foundWords, setFoundWords] = useState<string[]>([]);
    const [foundPaths, setFoundPaths] = useState<FoundWord[]>([]);
    const [gridSize, setGridSize] = useState<number>(8);
    const [isGenerating, setIsGenerating] = useState<boolean>(false);

    const saveCustomProgress = useCallback(async (data: {
        timerEnabled: boolean,
        timerSeconds: number,
        timerRemaining: number,
        hintsEnabled: boolean
    }) => {
        if (grid.length === 0) return;
        try {
            const payload = {
                grid,
                placements,
                targetWords,
                foundWords,
                gridSize,
                timerEnabled: data.timerEnabled,
                timerSeconds: data.timerSeconds,
                timerRemaining: data.timerRemaining,
                hintsEnabled: data.hintsEnabled,
                timestamp: Date.now()
            };
            await AsyncStorage.setItem(CUSTOM_SAVE_KEY, JSON.stringify(payload));
        } catch (e) {
            console.error("Failed to save custom progress:", e);
        }
    }, [grid, placements, targetWords, foundWords, gridSize]);

    const loadCustomProgress = useCallback(async () => {
        try {
            const raw = await AsyncStorage.getItem(CUSTOM_SAVE_KEY);
            if (!raw) return null;
            const data = JSON.parse(raw);

            // Restore engine state
            setGrid(data.grid);
            setPlacements(data.placements);
            setTargetWords(data.targetWords);
            setFoundWords(data.foundWords);
            setGridSize(data.gridSize);

            // Reconstruct found paths from foundWords and placements
            const restoredPaths: FoundWord[] = [];
            for (const fw of data.foundWords) {
                const p = data.placements.find((pl: WordPlacement) => pl.word === fw);
                if (p) {
                    const path: Coordinate[] = [];
                    const dr = p.end.row - p.start.row;
                    const dc = p.end.col - p.start.col;
                    const len = Math.max(Math.abs(dr), Math.abs(dc)) + 1;
                    const vr = dr === 0 ? 0 : dr / Math.abs(dr);
                    const vc = dc === 0 ? 0 : dc / Math.abs(dc);
                    for (let i = 0; i < len; i++) {
                        path.push({ row: p.start.row + i * vr, col: p.start.col + i * vc });
                    }
                    restoredPaths.push({ word: fw, path, color: p.color });
                }
            }
            setFoundPaths(restoredPaths);
            AsyncStorage.setItem(LAST_MODE_KEY, 'custom').catch(() => { });

            return data;
        } catch (e) {
            console.error("Failed to load custom progress:", e);
            return null;
        }
    }, []);

    const clearCustomSave = useCallback(async () => {
        await AsyncStorage.removeItem(CUSTOM_SAVE_KEY).catch(() => { });
    }, []);

    const generateGrid = useCallback((words: string[], initialSize: number): boolean => {
        if (isGenerating) return false; // Lock guard
        resetState(); // Clear previous session data before starting new one
        setIsGenerating(true);
        try {
            const generator = new GridGenerator(initialSize);
            const data = generator.generateCustomGrid(words, initialSize);

            setGrid(data.grid);
            setPlacements(data.placements);
            setTargetWords(data.words);
            setGridSize(data.size);
            setFoundWords([]);
            setFoundPaths([]);

            AsyncStorage.setItem(LAST_MODE_KEY, 'custom').catch(() => { });
            setIsGenerating(false);
            return true;
        } catch (e) {
            console.error(`Custom grid generation failed for size ${initialSize}`, e);
        }

        setIsGenerating(false);
        return false;
    }, [isGenerating]);

    const markWordAsFound = useCallback((word: string) => {
        setFoundWords(prev => {
            if (prev.includes(word)) return prev; // Prevent duplicate
            return [...prev, word];
        });
    }, []);

    const addFoundPath = useCallback((word: string, path: Coordinate[]) => {
        const placement = placements.find(p => p.word === word || p.word === word.split('').reverse().join(''));
        const color = placement ? placement.color : '#48BB78';
        setFoundPaths(prev => [...prev, { word, path, color }]);
    }, [placements]);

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
        const unfound = placements.filter(p => !foundWords.includes(p.word));
        if (unfound.length === 0) return false;
        const target = unfound[Math.floor(Math.random() * unfound.length)];
        setFoundPaths(prev => [...prev, { word: '__hint__', path: [target.start], color: target.color }]);
        return true;
    }, [placements, foundWords]);

    const resetState = useCallback(() => {
        setGrid([]);
        setPlacements([]);
        setTargetWords([]);
        setFoundWords([]);
        setFoundPaths([]);
        setGridSize(8);
        setIsGenerating(false);
    }, []);

    return {
        grid, gridSize, targetWords, foundWords, foundPaths, isGenerating,
        generateGrid, markWordAsFound, addFoundPath, rotateGrid, hintWord, resetState,
        saveCustomProgress, loadCustomProgress, clearCustomSave
    };
}
