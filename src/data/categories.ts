import { Category } from '../types';
import { TOTAL_LEVELS } from '../utils/LevelConfig';

const categoryColors = [
    '#FFE5E5', // Soft Red
    '#E5F0FF', // Soft Blue
    '#E5FFE5', // Soft Green
    '#FFF0E5', // Soft Orange
    '#F5E5FF', // Soft Purple
    '#E5FFFF', // Soft Cyan
];

const categoryTemplates = [
    { id: 'Summer', name: "Summer", emoji: "☀️" },
    { id: 'Animals', name: "Animals", emoji: "🐾" },
    { id: 'Countries', name: "Countries", emoji: "🌍" },
    { id: 'Food', name: "Food", emoji: "🍔" },
    { id: 'Science', name: "Science", emoji: "🔬" },
    { id: 'Sports', name: "Sports", emoji: "⚽" },
    { id: 'Movies', name: "Movies", emoji: "🎬" },
    { id: 'Nature', name: "Nature", emoji: "🌲" },
];

const LOCKED_CATEGORIES = ['Countries', 'Science', 'Movies', 'Nature'];

export const defaultCategories: Category[] = categoryTemplates.map((template, index) => ({
    ...template,
    backgroundColor: categoryColors[index % categoryColors.length],
    currentLevel: 1,
    totalLevels: TOTAL_LEVELS,
    isCompleted: false,
    isUnlocked: !LOCKED_CATEGORIES.includes(template.id),
}));
