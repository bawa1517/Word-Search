import { useState, useCallback, useRef } from 'react';
import { Coordinate } from '../types';
import { DragHandler } from '../utils/DragHandler';
import { wordValidator } from '../utils/WordValidator';

export function useDragEngine(
    gridRows: number,
    gridCols: number,
    onWordFound: (word: string, path: Coordinate[]) => void,
    onInvalidWordShake: () => void,
    targetWords: string[],
    foundWords: string[],
    getCellLetter: (row: number, col: number) => string
) {
    const [dragPath, setDragPath] = useState<Coordinate[]>([]);
    const [isDragging, setIsDragging] = useState(false);

    const isDraggingRef = useRef(false);
    const dragPathRef = useRef<Coordinate[]>([]);

    const handleDragStart = useCallback((row: number, col: number) => {
        const newPath = [{ row, col }];
        isDraggingRef.current = true;
        dragPathRef.current = newPath;
        setIsDragging(true);
        setDragPath(newPath);
    }, []);

    const updatePath = useCallback((startCell: Coordinate, currentCell: Coordinate, dx: number, dy: number) => {
        if (!isDraggingRef.current) return;

        const vector = DragHandler.getSnappedVector(dx, dy);
        if (!vector) {
            const singlePath = [startCell];
            dragPathRef.current = singlePath;
            setDragPath(singlePath);
            return;
        }

        const newPath = DragHandler.calculatePath(startCell, currentCell, gridRows, gridCols, vector);
        dragPathRef.current = newPath;
        setDragPath(newPath);
    }, [gridRows, gridCols]);

    const handleDragEnd = useCallback(() => {
        if (!isDraggingRef.current || dragPathRef.current.length === 0) return;

        const path = dragPathRef.current;
        const selectedString = path.map(p => getCellLetter(p.row, p.col)).join('');

        if (selectedString.length > 1) {
            const validMatch = wordValidator.isValidSelection(selectedString, targetWords, foundWords);
            if (validMatch) {
                onWordFound(validMatch, path);
            } else {
                onInvalidWordShake();
            }
        }

        isDraggingRef.current = false;
        dragPathRef.current = [];
        setIsDragging(false);
        setDragPath([]);
    }, [getCellLetter, targetWords, foundWords, onWordFound, onInvalidWordShake]);

    const resetDrag = useCallback(() => {
        isDraggingRef.current = false;
        dragPathRef.current = [];
        setIsDragging(false);
        setDragPath([]);
    }, []);

    return {
        dragPath,
        isDragging,
        handleDragStart,
        updatePath,
        handleDragEnd,
        resetDrag
    };
}
