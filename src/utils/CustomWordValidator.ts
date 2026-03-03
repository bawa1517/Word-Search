/**
 * CustomWordValidator — validates and sanitizes user-entered words for Custom Word Search mode.
 */

/**
 * Strip non-alpha for the FINAL grid payload, but keep spaces 
 * around during validation so we can correctly reject them.
 */
export function sanitizeWord(raw: string): string {
    return raw.trim().toUpperCase();
}

/** 
 * Calculate grid size from word list based on length and density constraints.
 * Formula:
 * longest = max(word.length)
 * totalLetters = sum(word.length)
 * minByLength = longest
 * minByDensity = ceil(sqrt(totalLetters / 0.55))
 * minSize = max(minByLength, minByDensity, 4)
 * minSize = min(minSize, 12)
 * 
 * Returns { size: number, exceedsDensity: boolean }
 */
export function calculateGridConstraints(words: string[]): { size: number; exceedsDensity: boolean } {
    if (words.length === 0) return { size: 4, exceedsDensity: false };

    const longest = Math.max(...words.map(w => w.length));
    const totalLetters = words.reduce((acc, w) => acc + w.length, 0);

    const minByLength = longest;
    const minByDensity = Math.ceil(Math.sqrt(totalLetters / 0.55));

    let minSize = Math.max(minByLength, minByDensity, 4);

    const exceedsDensity = minByDensity > 12;

    minSize = Math.min(minSize, 12);

    return { size: minSize, exceedsDensity };
}

/** Validate a single word in context of the full list. Returns error message or null. */
export function validateWord(word: string, index: number, allWords: string[]): string | null {
    if (word.length === 0) return 'Word cannot be empty';
    if (word.includes(' ')) return 'Words cannot contain spaces';
    if (word.length < 3) return 'Must be at least 3 letters';
    if (word.length > 10) return 'Word is too long (max 10)';
    if (/[^A-Z]/.test(word)) return 'Only letters A-Z allowed';

    // Duplicate check (case-insensitive, skip self)
    for (let i = 0; i < allWords.length; i++) {
        if (i !== index && allWords[i] === word) {
            return 'Duplicate word';
        }
    }

    return null;
}

/** Validate all sanitized words. Returns validity flag and per-index error map, plus a global form error if any. */
export function validateAll(words: string[]): { valid: boolean; errors: Map<number, string>, globalError: string | null } {
    const sanitized = words.map(sanitizeWord);
    const errors = new Map<number, string>();
    let globalError: string | null = null;

    for (let i = 0; i < sanitized.length; i++) {
        // Only validate non-empty so we don't spam errors on fresh inputs immediately
        if (sanitized[i].length > 0) {
            const err = validateWord(sanitized[i], i, sanitized);
            if (err) errors.set(i, err);
        } else {
            // Empty fields are always errors if we're trying to validate
            errors.set(i, 'Word cannot be empty');
        }
    }

    // Check density
    const nonErrorWords = sanitized.filter((w, i) => w.length > 0 && !errors.has(i));
    if (nonErrorWords.length >= 3) {
        const { exceedsDensity } = calculateGridConstraints(nonErrorWords);
        if (exceedsDensity) {
            globalError = "Too many letters for max grid size (12x12). Remove some words.";
        }
    }

    // Valid only if no errors, no global error, and at least 3 words
    const isValid = errors.size === 0 && !globalError && nonErrorWords.length >= 3;
    return { valid: isValid, errors, globalError };
}
