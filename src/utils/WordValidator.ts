import { wordsData } from '../data/Words';

/**
 * WordValidator — validates drag selections against target words.
 * 
 * The old "unintended word" Trie scanning has been removed entirely.
 * In a standard word search game, accidental words formed by random fill
 * letters are normal and expected. The drag validation already ensures
 * only the level's target words can be scored.
 */
class WordValidator {
    private currentCategory: string | null = null;

    /**
     * Initialize for a category. Lightweight — just stores the name.
     */
    public initializeCategory(categoryName: string) {
        if (this.currentCategory === categoryName) return;
        this.currentCategory = categoryName;
    }

    /**
     * Validate if a selected string exactly matches one of the target words.
     * Checks both forward and backward to support reversed drag selections.
     */
    public isValidSelection(selectedString: string, targetWords: string[], foundWords: string[]): string | null {
        const upper = selectedString.toUpperCase();
        const reversed = upper.split('').reverse().join('');

        const match = targetWords.find(w => w === upper || w === reversed);
        if (match && !foundWords.includes(match)) {
            return match;
        }
        return null;
    }
}

export const wordValidator = new WordValidator();
