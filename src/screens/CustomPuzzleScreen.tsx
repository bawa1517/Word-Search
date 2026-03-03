import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
    StyleSheet, Text, View, SafeAreaView, TextInput, TouchableOpacity,
    ScrollView, Switch, Platform, StatusBar, Alert, Modal, BackHandler
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';
import { sanitizeWord, validateWord, validateAll, calculateGridConstraints } from '../utils/CustomWordValidator';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'CustomPuzzle'>;
type RoutePropType = RouteProp<RootStackParamList, 'CustomPuzzle'>;

const MIN_WORDS = 3;
const MAX_WORDS = 10;
const MIN_TIME = 15;
const MAX_TIME = 300;
const TIME_STEP = 15;

export default function CustomPuzzleScreen() {
    const navigation = useNavigation<NavProp>();
    const route = useRoute<RoutePropType>();
    const prefill = route.params?.prefillWords;

    const [words, setWords] = useState<string[]>(
        prefill && prefill.length >= MIN_WORDS
            ? prefill.slice(0, MAX_WORDS)
            : ['', '', '']
    );
    const [userGridSize, setUserGridSize] = useState<number | null>(null);
    const [hintsEnabled, setHintsEnabled] = useState(true);
    const [touched, setTouched] = useState<Set<number>>(new Set());
    const [timerEnabled, setTimerEnabled] = useState(route.params?.prefillTimerEnabled ?? false);
    const [timerSeconds, setTimerSeconds] = useState(route.params?.prefillTimerSeconds ?? 60);
    const [showTimerModal, setShowTimerModal] = useState(false);
    const [errors, setErrors] = useState<Map<number, string>>(new Map());
    const isCreatingRef = useRef(false);

    const handleGoBack = useCallback(() => {
        Alert.alert(
            'Discard Changes?',
            'Do you really want to exit and return to the home screen?',
            [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Exit', style: 'destructive', onPress: () => navigation.navigate('Home') }
            ]
        );
        return true;
    }, [navigation]);

    useEffect(() => {
        const backHandler = BackHandler.addEventListener('hardwareBackPress', handleGoBack);
        return () => backHandler.remove();
    }, [handleGoBack]);

    // Revalidate on every change
    const updateAndValidate = useCallback((newWords: string[]) => {
        setWords(newWords);
        const result = validateAll(newWords);
        setErrors(result.errors);

        // Auto-adjust grid size if valid
        const validWords = newWords.map(sanitizeWord).filter(w => w.length > 0 && !result.errors.has(newWords.indexOf(w)));
        if (validWords.length >= MIN_WORDS) {
            const { size } = calculateGridConstraints(validWords);
            if (userGridSize !== null && userGridSize < size) {
                setUserGridSize(null); // Reset if current selection becomes invalid
            }
        }
    }, [userGridSize]);

    const handleWordChange = (index: number, text: string) => {
        // Automatically convert to uppercase as typing
        const cleaned = text.replace(/[^A-Za-z]/g, '').toUpperCase();
        const newWords = [...words];
        newWords[index] = cleaned;

        // Update words but don't show validation error immediately while typing
        setWords(newWords);

        // Quietly validate in background for the 'Create' button state
        const result = validateAll(newWords);
        setErrors(result.errors);
    };

    const handleWordBlur = (index: number) => {
        // Once typing is done, trigger a full validation update to show error if any
        setTouched(prev => {
            const next = new Set(prev);
            next.add(index);
            return next;
        });

        // Trim word on blur
        if (words[index]) {
            const newWords = [...words];
            newWords[index] = words[index].trim();
            setWords(newWords);

            const result = validateAll(newWords);
            setErrors(result.errors);
        }
    };

    const addField = () => {
        if (words.length >= MAX_WORDS) return;
        const newWords = [...words, ''];
        setTouched(new Set());
        updateAndValidate(newWords);
    };

    const removeField = (index: number) => {
        if (words.length <= MIN_WORDS) return;
        const newWords = words.filter((_, i) => i !== index);
        setTouched(new Set());
        updateAndValidate(newWords);
    };

    const canCreate = () => {
        const result = validateAll(words);
        return result.valid;
    };

    const getGridConstraints = () => {
        const validWords = words.map(sanitizeWord).filter(w => w.length > 0 && !errors.has(words.indexOf(w)));
        return calculateGridConstraints(validWords);
    };

    const gridConstraints = getGridConstraints();
    const minGridSize = gridConstraints.size;
    const isGlobalError = validateAll(words).globalError;

    const handleCreate = () => {
        if (isCreatingRef.current) return; // Double-tap guard
        isCreatingRef.current = true;

        const sanitized = words.map(sanitizeWord).filter(w => w.length > 0);
        const finalGridSize = userGridSize !== null ? Math.max(userGridSize, minGridSize) : minGridSize;

        try {
            navigation.navigate('CustomGame', {
                words: sanitized,
                gridSize: finalGridSize,
                timerEnabled,
                timerSeconds: timerEnabled ? timerSeconds : 0,
                hintsEnabled,
            });
        } catch (e) {
            Alert.alert('Error', 'Failed to create puzzle. Please try again.');
        } finally {
            setTimeout(() => { isCreatingRef.current = false; }, 500);
        }
    };

    const decreaseTime = () => setTimerSeconds(prev => Math.max(MIN_TIME, prev - TIME_STEP));
    const increaseTime = () => setTimerSeconds(prev => Math.min(MAX_TIME, prev + TIME_STEP));

    const formatTime = (s: number) => {
        const m = Math.floor(s / 60);
        const sec = s % 60;
        return m > 0 ? `${m}m ${sec > 0 ? sec + 's' : ''}`.trim() : `${sec}s`;
    };

    return (
        <SafeAreaView style={styles.safe}>
            <View style={{ flex: 1 }}>
                <ScrollView style={styles.container} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                    {/* Header */}
                    <View style={styles.header}>
                        <TouchableOpacity onPress={handleGoBack} style={styles.backBtn}>
                            <Text style={styles.backIcon}>‹</Text>
                        </TouchableOpacity>
                        <Text style={styles.title}>CREATE PUZZLE</Text>
                    </View>

                    {/* Word Inputs */}
                    <View style={styles.section}>
                        <Text style={styles.sectionTitle}>ENTER WORDS</Text>

                        {words.map((word, i) => (
                            <View key={i} style={styles.inputRow}>
                                <View style={[styles.inputWrapper, (errors.has(i) && touched.has(i)) && styles.inputError]}>
                                    <TextInput
                                        style={styles.input}
                                        value={word}
                                        onChangeText={(t) => handleWordChange(i, t)}
                                        onBlur={() => handleWordBlur(i)}
                                        placeholder="Enter a word..."
                                        placeholderTextColor="#A0AEC0"
                                        autoCapitalize="characters"
                                        autoCorrect={false}
                                        maxLength={10}
                                    />
                                    {words.length > MIN_WORDS && (
                                        <TouchableOpacity onPress={() => removeField(i)} style={styles.removeBtn}>
                                            <Text style={styles.removeTxt}>✕</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                                {(errors.has(i) && touched.has(i)) && (
                                    <Text style={styles.errorText}>{errors.get(i)}</Text>
                                )}
                            </View>
                        ))}

                        {words.length < MAX_WORDS && (
                            <TouchableOpacity style={styles.addBtn} onPress={addField} activeOpacity={0.8}>
                                <Text style={styles.addBtnText}>+ Add Word</Text>
                            </TouchableOpacity>
                        )}

                        {isGlobalError && (
                            <View style={styles.globalErrorBox}>
                                <Text style={styles.globalErrorText}>{isGlobalError}</Text>
                            </View>
                        )}
                    </View>

                    {/* Grid Size Selection */}
                    <View style={styles.section}>
                        <View style={styles.gridHeaderRow}>
                            <Text style={styles.sectionTitle}>GRID SIZE</Text>
                            <Text style={styles.gridMinText}>Min: {minGridSize}x{minGridSize}</Text>
                        </View>

                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.gridScroll}>
                            {[...Array(13 - minGridSize)].map((_, i) => {
                                const size = minGridSize + i;
                                if (size > 12) return null;
                                const isSelected = (userGridSize === null && size === minGridSize) || userGridSize === size;

                                return (
                                    <TouchableOpacity
                                        key={size}
                                        style={[styles.gridSizeBtn, isSelected && styles.gridSizeBtnActive]}
                                        onPress={() => setUserGridSize(size)}
                                    >
                                        <Text style={[styles.gridSizeText, isSelected && styles.gridSizeTextActive]}>
                                            {size}x{size}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </ScrollView>
                    </View>

                    {/* Timer Config */}
                    <View style={styles.section}>
                        <View style={styles.timerHeader}>
                            <View>
                                <Text style={styles.sectionTitle}>TIMER</Text>
                                {timerEnabled && (
                                    <TouchableOpacity onPress={() => setShowTimerModal(true)}>
                                        <Text style={styles.timerSubtitle}>Set to {formatTime(timerSeconds)} ›</Text>
                                    </TouchableOpacity>
                                )}
                            </View>
                            <Switch
                                style={{ transform: [{ scale: 0.8 }] }}
                                value={timerEnabled}
                                onValueChange={(val) => {
                                    setTimerEnabled(val);
                                    if (val) setShowTimerModal(true);
                                }}
                                trackColor={{ false: '#E2E8F0', true: '#C6F6D5' }}
                                thumbColor={timerEnabled ? '#48BB78' : '#A0AEC0'}
                            />
                        </View>
                    </View>

                    {/* Hints Config */}
                    <View style={styles.section}>
                        <View style={styles.rowItem}>
                            <View>
                                <Text style={styles.sectionTitle}>HINTS</Text>
                            </View>
                            <Switch
                                style={{ transform: [{ scale: 0.8 }] }}
                                value={hintsEnabled}
                                onValueChange={setHintsEnabled}
                                trackColor={{ false: '#E2E8F0', true: '#C6F6D5' }}
                                thumbColor={hintsEnabled ? '#48BB78' : '#A0AEC0'}
                            />
                        </View>
                    </View>

                    <View style={{ height: 100 }} />
                </ScrollView>

                {/* Timer Settings Modal */}
                <Modal transparent visible={showTimerModal} animationType="fade">
                    <View style={styles.modalBg}>
                        <View style={styles.timerModalCompact}>
                            <Text style={styles.modalTitleCompact}>Adjust Timer</Text>
                            <View style={styles.timerControlsStack}>
                                <TouchableOpacity
                                    style={[styles.timerBtnSquare, timerSeconds <= MIN_TIME && styles.timerBtnDisabled]}
                                    onPress={decreaseTime}
                                    disabled={timerSeconds <= MIN_TIME}
                                >
                                    <Text style={styles.timerBtnText}>−</Text>
                                </TouchableOpacity>
                                <Text style={styles.timerValueCompact}>{formatTime(timerSeconds)}</Text>
                                <TouchableOpacity
                                    style={[styles.timerBtnSquare, timerSeconds >= MAX_TIME && styles.timerBtnDisabled]}
                                    onPress={increaseTime}
                                    disabled={timerSeconds >= MAX_TIME}
                                >
                                    <Text style={styles.timerBtnText}>+</Text>
                                </TouchableOpacity>
                            </View>
                            <TouchableOpacity style={styles.doneBtnLink} onPress={() => setShowTimerModal(false)}>
                                <Text style={styles.doneBtnTextLink}>DONE</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Modal>

                {/* Fixed Create Button Footer */}
                <View style={styles.footer}>
                    <TouchableOpacity
                        style={[styles.createBtn, !canCreate() && styles.createBtnDisabled]}
                        onPress={handleCreate}
                        disabled={!canCreate()}
                        activeOpacity={0.85}
                    >
                        <Text style={styles.createBtnText}>CREATE PUZZLE</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1, backgroundColor: '#F7FAFC',
        paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
    },
    container: { flex: 1, paddingHorizontal: 16, paddingTop: 8 },
    header: {
        flexDirection: 'row', alignItems: 'center', marginBottom: 24, height: 44,
    },
    backBtn: {
        width: 36, height: 36, borderRadius: 18,
        backgroundColor: 'rgba(72, 187, 120, 0.1)', justifyContent: 'center', alignItems: 'center',
    },
    backIcon: { fontSize: 28, fontWeight: '700', color: '#2F855A', marginTop: -2 },
    title: { fontFamily: 'Cartoonish', fontSize: 24, color: '#2D3748', marginLeft: 12 },
    section: {
        backgroundColor: '#FFF', borderRadius: 16, padding: 16, marginBottom: 16,
        borderWidth: 1, borderColor: '#E2E8F0',
    },
    sectionTitle: { fontFamily: 'Cartoonish', fontSize: 16, color: '#2D3748', marginBottom: 12 },
    inputRow: { marginBottom: 10 },
    inputWrapper: {
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: '#F7FAFC', borderRadius: 12, paddingHorizontal: 16, height: 50,
        borderWidth: 1.5, borderColor: '#E2E8F0',
    },
    inputError: { borderColor: '#FC8181', backgroundColor: '#FFF5F5' },
    input: { flex: 1, fontSize: 16, fontWeight: '600', color: '#2D3748', letterSpacing: 1 },
    removeBtn: { padding: 6 },
    removeTxt: { fontSize: 16, fontWeight: '700', color: '#A0AEC0' },
    errorText: { fontSize: 12, color: '#E53E3E', marginTop: 4, marginLeft: 4 },
    addBtn: {
        borderRadius: 12, borderWidth: 1.5, borderColor: '#48BB78', borderStyle: 'dashed',
        paddingVertical: 14, alignItems: 'center', marginTop: 4, backgroundColor: 'rgba(72, 187, 120, 0.05)'
    },
    addBtnText: { fontFamily: 'Cartoonish', fontSize: 16, color: '#38A169' },
    globalErrorBox: {
        marginTop: 12, backgroundColor: '#FFF5F5', padding: 12, borderRadius: 12,
        borderWidth: 1, borderColor: '#FC8181', alignItems: 'center'
    },
    globalErrorText: { fontSize: 13, color: '#E53E3E', fontWeight: '600', textAlign: 'center' },
    gridHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
    gridMinText: { fontSize: 12, color: '#A0AEC0', fontWeight: '700', marginBottom: 12 },
    gridScroll: { paddingBottom: 4 },
    gridSizeBtn: {
        paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20,
        backgroundColor: '#F7FAFC', borderWidth: 1, borderColor: '#E2E8F0',
        marginRight: 10,
    },
    gridSizeBtnActive: {
        backgroundColor: '#4299E1', borderColor: '#3182CE',
    },
    gridSizeText: { fontSize: 14, fontWeight: '700', color: '#718096' },
    gridSizeTextActive: { color: '#FFF' },
    timerHeader: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    },
    rowItem: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    },
    timerControls: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12,
    },
    timerBtn: {
        width: 32, height: 32, borderRadius: 16,
        backgroundColor: '#48BB78', justifyContent: 'center', alignItems: 'center',
    },
    timerBtnDisabled: { backgroundColor: '#CBD5E0' },
    timerBtnText: { fontSize: 20, fontWeight: '700', color: '#FFF', marginTop: -2 },
    timerValue: {
        fontFamily: 'Cartoonish', fontSize: 16, color: '#2D3748',
        marginHorizontal: 8, minWidth: 50, textAlign: 'center',
    },
    previewRow: {
        flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginBottom: 16,
    },
    previewLabel: { fontSize: 14, color: '#718096', marginRight: 6 },
    previewValue: { fontFamily: 'Cartoonish', fontSize: 18, color: '#2D3748' },
    createBtn: {
        backgroundColor: '#48BB78', borderRadius: 16, paddingVertical: 18, alignItems: 'center',
    },
    createBtnDisabled: { backgroundColor: '#A0AEC0' },
    createBtnText: { fontFamily: 'Cartoonish', fontSize: 20, color: '#FFF', letterSpacing: 1 },
    footer: {
        backgroundColor: '#F7FAFC',
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: Platform.OS === 'ios' ? 20 : 16,
        borderTopWidth: 1,
        borderColor: '#E2E8F0',
    },
    timerSubtitle: { fontSize: 13, color: '#48BB78', fontWeight: '700', marginTop: -8 },
    modalBg: { flex: 1, backgroundColor: 'rgba(26,32,44,0.8)', justifyContent: 'center', alignItems: 'center' },
    timerModalCompact: { backgroundColor: '#FFF', width: '60%', borderRadius: 16, padding: 16, alignItems: 'center' },
    modalTitleCompact: { fontFamily: 'Cartoonish', fontSize: 16, color: '#2D3748', marginBottom: 20 },
    timerControlsStack: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
    timerBtnSquare: {
        width: 32, height: 32, borderRadius: 6,
        backgroundColor: '#48BB78', justifyContent: 'center', alignItems: 'center',
    },
    doneBtnLink: { marginTop: 24, paddingHorizontal: 20 },
    doneBtnTextLink: { fontFamily: 'Cartoonish', fontSize: 16, color: '#48BB78', letterSpacing: 1 },
    timerValueCompact: {
        fontFamily: 'Cartoonish', fontSize: 16, color: '#2D3748',
        marginHorizontal: 12, minWidth: 60, textAlign: 'center',
    },
});
