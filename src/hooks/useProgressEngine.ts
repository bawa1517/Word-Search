import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOTAL_LEVELS } from '../utils/LevelConfig';

const STORAGE_KEY_PROGRESS_PREFIX = '@WordSearch_CatProgress_';
const SAVE_KEY_PREFIX = '@WordSearch_SavedGame_';
const LAST_CATEGORY_ID_KEY = '@WordSearch_LastActiveCat';
const COMPLETED_CATEGORIES_KEY = '@WordSearch_CompletedCategories';

export function useProgressEngine(categoryId: string) {
    const [level, setLevel] = useState<number>(1);
    const [isLoaded, setIsLoaded] = useState(false);

    useEffect(() => {
        loadProgress();
    }, [categoryId]);

    const loadProgress = async () => {
        try {
            const savedLevel = await AsyncStorage.getItem(`${STORAGE_KEY_PROGRESS_PREFIX}${categoryId}`);
            if (savedLevel !== null) {
                const parsed = parseInt(savedLevel, 10);
                // Cap at TOTAL_LEVELS + 1 (completed state)
                setLevel(Math.min(parsed, TOTAL_LEVELS + 1));
            }
        } catch (e) {
            console.error("Failed to load progress:", e);
        } finally {
            setIsLoaded(true);
        }
    };

    const completeLevelAndAdvance = async (addCoins: (amount: number) => void): Promise<{
        newLevel: number;
        coinsAwarded: number;
        baseCoins: number;
        bonusCoins: number;
        isMilestone: boolean;
        isCategoryComplete: boolean;
    }> => {
        // Prevent duplicate L20 rewards
        if (level > TOTAL_LEVELS) {
            return {
                newLevel: level,
                coinsAwarded: 0,
                baseCoins: 0,
                bonusCoins: 0,
                isMilestone: false,
                isCategoryComplete: true,
            };
        }

        const baseCoins = 20;
        let bonusCoins = 0;

        // Milestone rewards
        if (level === 10) {
            bonusCoins = 100;  // Level 10 milestone
        } else if (level === 20) {
            bonusCoins = 200;  // Level 20 completion
        }

        const totalReward = baseCoins + bonusCoins;
        if (totalReward > 0) addCoins(totalReward);

        const isMilestone = level === 10 || level === 20;
        const isCategoryComplete = level === 20;

        // Cap at level 21 (completed state — won't try to play L21)
        const nextLevel = Math.min(level + 1, TOTAL_LEVELS + 1);

        setLevel(nextLevel);
        await AsyncStorage.setItem(`${STORAGE_KEY_PROGRESS_PREFIX}${categoryId}`, nextLevel.toString());

        // Update save record for continue banner
        await AsyncStorage.setItem(`${SAVE_KEY_PREFIX}${categoryId}`, JSON.stringify({
            level: nextLevel,
            foundWords: [],
            timestamp: Date.now()
        })).catch(() => { });

        await AsyncStorage.setItem(LAST_CATEGORY_ID_KEY, categoryId).catch(() => { });

        // Mark category as completed
        if (isCategoryComplete) {
            try {
                const raw = await AsyncStorage.getItem(COMPLETED_CATEGORIES_KEY);
                const completed: string[] = raw ? JSON.parse(raw) : [];
                if (!completed.includes(categoryId)) {
                    completed.push(categoryId);
                    await AsyncStorage.setItem(COMPLETED_CATEGORIES_KEY, JSON.stringify(completed));
                }
            } catch { }
        }

        return {
            newLevel: nextLevel,
            coinsAwarded: totalReward,
            baseCoins,
            bonusCoins,
            isMilestone,
            isCategoryComplete,
        };
    };

    const hasSavedGame = useCallback(async (): Promise<boolean> => {
        try {
            const saved = await AsyncStorage.getItem(`${SAVE_KEY_PREFIX}${categoryId}`);
            if (!saved) return false;
            const data = JSON.parse(saved);
            return data.level === level && data.foundWords && data.foundWords.length > 0;
        } catch {
            return false;
        }
    }, [categoryId, level]);

    return {
        isLoaded, level,
        totalLevels: TOTAL_LEVELS,
        completeLevelAndAdvance, hasSavedGame
    };
}
