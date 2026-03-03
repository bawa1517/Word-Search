export type RootStackParamList = {
    Home: undefined;
    Game: { categoryId: string; categoryName: string; backgroundColor: string; resumeSaved?: boolean };
    CustomPuzzle: {
        prefillWords?: string[];
        prefillTimerEnabled?: boolean;
        prefillTimerSeconds?: number;
        prefillHintsEnabled?: boolean;
    } | undefined;
    CustomGame: {
        words: string[];
        gridSize: number;
        timerEnabled: boolean;
        timerSeconds: number;
        hintsEnabled: boolean;
        resumeSaved?: boolean;
    };
};
