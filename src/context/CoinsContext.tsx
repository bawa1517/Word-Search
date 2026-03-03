import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY_COINS = '@WordSearch_Coins';

type CoinsContextType = {
    coins: number;
    isLoaded: boolean;
    addCoins: (amount: number) => void;
    spendCoins: (amount: number) => boolean;
};

const CoinsContext = createContext<CoinsContextType>({
    coins: 0,
    isLoaded: false,
    addCoins: () => { },
    spendCoins: () => false,
});

export function CoinsProvider({ children }: { children: React.ReactNode }) {
    const [coins, setCoins] = useState(0);
    const [isLoaded, setIsLoaded] = useState(false);

    useEffect(() => {
        AsyncStorage.getItem(STORAGE_KEY_COINS)
            .then(val => {
                if (val !== null) setCoins(parseInt(val, 10));
            })
            .catch(() => { })
            .finally(() => setIsLoaded(true));
    }, []);

    const persist = useCallback((newTotal: number) => {
        AsyncStorage.setItem(STORAGE_KEY_COINS, newTotal.toString()).catch(() => { });
    }, []);

    const addCoins = useCallback((amount: number) => {
        setCoins(prev => {
            const next = prev + amount;
            persist(next);
            return next;
        });
    }, [persist]);

    const spendCoins = useCallback((amount: number): boolean => {
        let success = false;
        setCoins(prev => {
            if (prev < amount) return prev;
            const next = prev - amount;
            persist(next);
            success = true;
            return next;
        });
        return success;
    }, [persist]);

    return (
        <CoinsContext.Provider value={{ coins, isLoaded, addCoins, spendCoins }}>
            {children}
        </CoinsContext.Provider>
    );
}

export function useCoins() {
    return useContext(CoinsContext);
}
