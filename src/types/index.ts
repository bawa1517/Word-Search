export type Coordinate = {
    row: number;
    col: number;
};

export type Cell = {
    row: number;
    col: number;
    letter: string;
    foundWordIds: string[]; // Allows overlapping word highlight coloring
};

export type Grid = Cell[][];

export type WordPlacement = {
    id: string; // The word itself can be the ID, or a unique string
    word: string;
    start: Coordinate;
    end: Coordinate;
    color: string;
};

// Simplified category structure without arbitrary Stages
export type Category = {
    id: string;
    name: string;
    emoji: string;
    backgroundColor: string;
    currentLevel: number;
    totalLevels: number;
    isCompleted: boolean;
    isUnlocked: boolean;
};

// Removed old ActiveGame complex type, as navigation is direct now
export type GameState = {
    coins: number;
    categories: Category[];
};

export type FoundWord = {
    word: string;
    path: Coordinate[];
    color: string;
};

export type Vector = [number, number];

// 4 base normalized vectors (forward). Backward is implicit via negative steps or reverse selection.
export const VECTORS: Vector[] = [
    [0, 1],   // Horizontal (right)
    [1, 0],   // Vertical (down)
    [1, 1],   // Diagonal down-right
    [1, -1]   // Diagonal down-left
];
