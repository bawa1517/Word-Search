import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Countdown timer hook for Custom Word Search mode.
 * Returns timeRemaining, isHurry (<=33% left), isExpired, and control functions.
 */
export function useTimer(totalSeconds: number, enabled: boolean) {
    const [timeRemaining, setTimeRemaining] = useState(totalSeconds);
    const [isRunning, setIsRunning] = useState(false);
    const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const hurryTriggeredRef = useRef(false);

    const isHurry = enabled && timeRemaining > 0 && timeRemaining <= totalSeconds * 0.33;
    const isExpired = enabled && timeRemaining <= 0;

    // Clear any existing interval safely
    const clearTimer = useCallback(() => {
        if (intervalRef.current !== null) {
            clearInterval(intervalRef.current);
            intervalRef.current = null;
        }
    }, []);

    // Start or resume the timer
    const resume = useCallback(() => {
        if (!enabled) return;
        clearTimer();
        setIsRunning(true);
        intervalRef.current = setInterval(() => {
            setTimeRemaining(prev => {
                const next = prev - 1;
                if (next <= 0) {
                    clearTimer();
                    setIsRunning(false);
                    return 0;
                }
                return next;
            });
        }, 1000);
    }, [enabled, clearTimer]);

    // Pause the timer
    const pause = useCallback(() => {
        clearTimer();
        setIsRunning(false);
    }, [clearTimer]);

    // Reset timer to full duration
    const reset = useCallback(() => {
        clearTimer();
        hurryTriggeredRef.current = false;
        setTimeRemaining(totalSeconds);
        setIsRunning(false);
    }, [totalSeconds, clearTimer]);

    // Cleanup on unmount
    useEffect(() => {
        return () => clearTimer();
    }, [clearTimer]);

    // Set time manually (for resume)
    const setTime = useCallback((seconds: number) => {
        setTimeRemaining(seconds);
    }, []);

    return {
        timeRemaining: Math.max(timeRemaining, 0), // Clamp to 0
        isHurry,
        isExpired,
        isRunning,
        resume,
        pause,
        reset,
        setTime,
    };
}
