import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import {
    StyleSheet, Text, View, SafeAreaView, Dimensions,
    PanResponder, Animated, TouchableOpacity, Modal,
    Platform, StatusBar, Vibration, Alert, BackHandler, AppState
} from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';
import { useCustomGridEngine } from '../hooks/useCustomGridEngine';
import { useDragEngine } from '../hooks/useDragEngine';
import { useTimer } from '../hooks/useTimer';
import { useCoins } from '../context/CoinsContext';
import { Cell, Coordinate } from '../types';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'CustomGame'>;
type GameRoute = RouteProp<RootStackParamList, 'CustomGame'>;

// --- Reusable sub-components (mirrored from GameScreen) ---
const CellComponent = React.memo(({ cell, size }: { cell: Cell, size: number }) => (
    <View style={[cellStyles.cell, { width: size, height: size }]}>
        <Text style={[cellStyles.text, { fontSize: Math.max(10, size * 0.4) }]}>{cell.letter}</Text>
    </View>
));
const cellStyles = StyleSheet.create({
    cell: { justifyContent: 'center', alignItems: 'center' },
    text: { fontWeight: '900', color: '#1A202C', textAlign: 'center' },
});

const WordLine = React.memo(({ path, color, cellSize, strokeWidth }: {
    path: Coordinate[], color: string, cellSize: number, strokeWidth: number
}) => {
    if (path.length === 0) return null;
    const first = path[0]; const last = path[path.length - 1];
    const x1 = first.col * cellSize + cellSize / 2;
    const y1 = first.row * cellSize + cellSize / 2;
    const x2 = path.length === 1 ? x1 + 0.1 : last.col * cellSize + cellSize / 2;
    const y2 = path.length === 1 ? y1 + 0.1 : last.row * cellSize + cellSize / 2;
    return <Line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" opacity={0.7} />;
});

// Modal state enum — prevents stacking
type ModalState = 'none' | 'complete' | 'timeUp' | 'quit';

export default function CustomGameScreen() {
    const route = useRoute<GameRoute>();
    const navigation = useNavigation<NavProp>();
    const { words, gridSize: paramGridSize, timerEnabled, timerSeconds, hintsEnabled: paramHintsEnabled, resumeSaved } = route.params;
    const { coins, spendCoins } = useCoins();

    // Validate params defensively
    const safeWords = useMemo(() => (Array.isArray(words) && words.length >= 3 ? words : []), [words]);
    const safeGridSize = useMemo(() => {
        const s = typeof paramGridSize === 'number' ? paramGridSize : 4;
        return Math.min(Math.max(s, 4), 12);
    }, [paramGridSize]);
    const safeTimerSeconds = useMemo(() => {
        if (!timerEnabled) return 0;
        const t = typeof timerSeconds === 'number' ? timerSeconds : 60;
        return Math.min(Math.max(t, 15), 300);
    }, [timerEnabled, timerSeconds]);

    const [hintsEnabled, setHintsEnabled] = useState(paramHintsEnabled ?? true);

    const {
        grid, gridSize, targetWords, foundWords, foundPaths, isGenerating,
        generateGrid, markWordAsFound, addFoundPath, rotateGrid, hintWord, resetState,
        saveCustomProgress, loadCustomProgress, clearCustomSave
    } = useCustomGridEngine();

    const timer = useTimer(safeTimerSeconds, timerEnabled);

    const [containerWidth, setContainerWidth] = useState(0);
    const [modalState, setModalState] = useState<ModalState>('none');
    const [compliment, setCompliment] = useState('');
    const [showInsufficientCoins, setShowInsufficientCoins] = useState(false);
    const [hasHintedLastWord, setHasHintedLastWord] = useState(false);

    const complimentAnim = useRef(new Animated.Value(0)).current;
    const shakeAnim = useRef(new Animated.Value(0)).current;

    const gridRef = useRef<View>(null);
    const gridLayoutRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
    const gridSizeRef = useRef(gridSize);
    const isCompleteRef = useRef(false);
    const isTimerExpiredRef = useRef(false);

    // HURRY! flashing animation
    const hurryAnim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        if (timer.isHurry && !isCompleteRef.current) {
            Animated.loop(
                Animated.sequence([
                    Animated.timing(hurryAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
                    Animated.timing(hurryAnim, { toValue: 0, duration: 500, useNativeDriver: true }),
                ])
            ).start();
        } else {
            hurryAnim.stopAnimation();
            hurryAnim.setValue(0);
        }
    }, [timer.isHurry]);

    const wordRefs = useRef<{ [key: string]: React.ElementRef<typeof Text> | null }>({}).current;
    const wordDests = useRef<{ [key: string]: { x: number, y: number } }>({}).current;
    const [flyingWordsState, setFlyingWordsState] = useState<{ id: string, word: string, startX: number, startY: number, destX: number, destY: number, anim: Animated.Value }[]>([]);

    const COMPLIMENTS = ['Great! 🎯', 'Excellent! ⭐', 'Well Done! 👏', 'Amazing! 🔥', 'Perfect! 💎', 'Superb! 🌟'];

    // Generate grid on mount or when params change
    useEffect(() => {
        const init = async () => {
            // We NO LONGER use a hasStartedGen guard here because we WANT to re-init 
            // if route params change (e.g. returning from CustomPuzzle with new words)

            if (resumeSaved) {
                const data = await loadCustomProgress();
                if (data) {
                    if (typeof data.hintsEnabled === 'boolean') {
                        setHintsEnabled(data.hintsEnabled);
                    }
                    if (typeof data.timerRemaining === 'number') {
                        timer.setTime(data.timerRemaining);
                        setTimeout(() => {
                            if (!isCompleteRef.current && !isTimerExpiredRef.current) {
                                timer.resume();
                            }
                        }, 500);
                    }
                    return;
                }
            }

            if (safeWords.length > 0) {
                const ok = generateGrid(safeWords, safeGridSize);
                if (ok) {
                    timer.reset();
                    setTimeout(() => timer.resume(), 300);
                } else {
                    const ok2 = generateGrid(safeWords, safeGridSize);
                    if (!ok2) {
                        Alert.alert('Generation Failed', 'Could not create puzzle. Please try different words.', [
                            { text: 'Edit Words', onPress: handleEditWords }
                        ]);
                    } else {
                        timer.reset();
                        setTimeout(() => timer.resume(), 300);
                    }
                }
            }
        };
        init();
    }, [safeWords, safeGridSize, timerEnabled, safeTimerSeconds, resumeSaved]);

    // Periodic Save / Save on Change
    useEffect(() => {
        if (!isCompleteRef.current && !isTimerExpiredRef.current && targetWords.length > 0) {
            saveCustomProgress({
                timerEnabled,
                timerSeconds: safeTimerSeconds,
                timerRemaining: timer.timeRemaining,
                hintsEnabled
            });
        }
    }, [foundWords, timer.timeRemaining, targetWords, hintsEnabled]);

    // Watch for completion
    useEffect(() => {
        if (targetWords.length > 0 && foundWords.length === targetWords.length && !isCompleteRef.current) {
            isCompleteRef.current = true;
            timer.pause();
            clearCustomSave(); // Remove save on completion
            Vibration.vibrate(200);
            setModalState('complete');
        }
    }, [foundWords, targetWords]);

    // Watch for timer expiry
    useEffect(() => {
        if (timer.isExpired && !isCompleteRef.current && !isTimerExpiredRef.current) {
            isTimerExpiredRef.current = true;
            clearCustomSave(); // Clear so home doesn't show expired game
            Vibration.vibrate(100);
            setModalState('timeUp');
        }
    }, [timer.isExpired]);

    // Hardware back
    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (modalState === 'none') {
                timer.pause();
                setModalState('quit');
                return true;
            }
            return false;
        });
        return () => sub.remove();
    }, [modalState, timer]);

    // App background pause
    useEffect(() => {
        const sub = AppState.addEventListener('change', nextAppState => {
            if (nextAppState.match(/inactive|background/) && modalState === 'none') {
                timer.pause();
                setModalState('quit');
            }
        });
        return () => sub.remove();
    }, [modalState, timer]);

    // Update refs
    useEffect(() => { gridSizeRef.current = gridSize; }, [gridSize]);

    // Word found handler
    const onWordFound = useCallback((word: string, path: Coordinate[]) => {
        if (isCompleteRef.current || isTimerExpiredRef.current) return;

        const dest = wordDests[word];
        const gridL = gridLayoutRef.current;
        const cs = (containerWidth > 0 && gridSize > 0) ? Math.floor(containerWidth / gridSize) : 0;

        addFoundPath(word, path);

        if (dest && gridL.width > 0 && cs > 0) {
            const startX = gridL.x + path[0].col * cs + cs / 2;
            const startY = gridL.y + path[0].row * cs + cs / 2;
            const anim = new Animated.Value(0);
            const id = Math.random().toString();

            setFlyingWordsState(prev => [...prev, { id, word, startX, startY, destX: dest.x, destY: dest.y, anim }]);

            Animated.timing(anim, { toValue: 1, duration: 550, useNativeDriver: true }).start(() => {
                setFlyingWordsState(prev => prev.filter(f => f.id !== id));
                markWordAsFound(word);
            });
        } else {
            markWordAsFound(word);
        }

        // Show compliment
        const c = COMPLIMENTS[Math.floor(Math.random() * COMPLIMENTS.length)];
        setCompliment(c);
        complimentAnim.setValue(0);
        Animated.sequence([
            Animated.timing(complimentAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
            Animated.delay(600),
            Animated.timing(complimentAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
        ]).start(() => setCompliment(''));
    }, [markWordAsFound, addFoundPath, containerWidth, gridSize]);

    const onInvalidShake = useCallback(() => {
        Animated.sequence([
            Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: -10, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
        ]).start();
    }, [shakeAnim]);

    const getCellLetter = useCallback((r: number, c: number) => {
        if (grid[r] && grid[r][c]) return grid[r][c].letter;
        return '';
    }, [grid]);

    const { dragPath, isDragging, handleDragStart, updatePath, handleDragEnd, resetDrag } = useDragEngine(
        gridSize, gridSize, onWordFound, onInvalidShake, targetWords, foundWords, getCellLetter
    );

    // Clear compliment when user starts a new move
    useEffect(() => {
        if (isDragging) {
            setCompliment('');
            complimentAnim.setValue(0);
        }
    }, [isDragging]);

    // PanResponder refs
    const isDraggingRef = useRef(isDragging);
    const dragPathRef = useRef(dragPath);
    const handleDragStartRef = useRef(handleDragStart);
    const updatePathRef = useRef(updatePath);
    const handleDragEndRef = useRef(handleDragEnd);

    useEffect(() => { isDraggingRef.current = isDragging; }, [isDragging]);
    useEffect(() => { dragPathRef.current = dragPath; }, [dragPath]);
    useEffect(() => { handleDragStartRef.current = handleDragStart; }, [handleDragStart]);
    useEffect(() => { updatePathRef.current = updatePath; }, [updatePath]);
    useEffect(() => { handleDragEndRef.current = handleDragEnd; }, [handleDragEnd]);

    const cellSize = containerWidth > 0 && gridSize > 0 ? Math.floor(containerWidth / gridSize) : 0;
    const gridPixelSize = cellSize * gridSize;

    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onStartShouldSetPanResponderCapture: () => true,
            onMoveShouldSetPanResponderCapture: () => true,
            onPanResponderGrant: (evt) => {
                const l = gridLayoutRef.current;
                if (l.width === 0 || isCompleteRef.current || isTimerExpiredRef.current) return;
                const cs = l.width / gridSizeRef.current;
                const c = Math.floor((evt.nativeEvent.pageX - l.x) / cs);
                const r = Math.floor((evt.nativeEvent.pageY - l.y) / cs);
                if (r >= 0 && r < gridSizeRef.current && c >= 0 && c < gridSizeRef.current) {
                    handleDragStartRef.current(r, c);
                }
            },
            onPanResponderMove: (evt) => {
                const l = gridLayoutRef.current;
                if (l.width === 0 || isCompleteRef.current || isTimerExpiredRef.current || !isDraggingRef.current) return;
                if (dragPathRef.current.length === 0) return;
                const start = dragPathRef.current[0];
                const cs = l.width / gridSizeRef.current;
                const tX = evt.nativeEvent.pageX - l.x;
                const tY = evt.nativeEvent.pageY - l.y;
                const c = Math.floor(tX / cs);
                const r = Math.floor(tY / cs);
                if (r >= 0 && r < gridSizeRef.current && c >= 0 && c < gridSizeRef.current) {
                    updatePathRef.current(start, { row: r, col: c }, tX - (start.col * cs + cs / 2), tY - (start.row * cs + cs / 2));
                }
            },
            onPanResponderRelease: () => { handleDragEndRef.current(); }
        })
    ).current;

    const [gridScaleAnim] = useState(new Animated.Value(1));
    const [gridSpinAnim] = useState(new Animated.Value(0));
    const [isRotating, setIsRotating] = useState(false);

    const handleRotate = useCallback(() => {
        if (isRotating) return;
        setIsRotating(true);
        Animated.parallel([
            Animated.timing(gridScaleAnim, { toValue: 0.75, duration: 200, useNativeDriver: true }),
            Animated.timing(gridSpinAnim, { toValue: 1, duration: 250, useNativeDriver: true }),
        ]).start(() => {
            rotateGrid();
            gridSpinAnim.setValue(0);
            Animated.timing(gridScaleAnim, { toValue: 1, duration: 200, useNativeDriver: true }).start(() => {
                setIsRotating(false);
            });
        });
    }, [rotateGrid, isRotating, gridScaleAnim, gridSpinAnim]);

    const gridSpinInterpolate = gridSpinAnim.interpolate({
        inputRange: [0, 1], outputRange: ['0deg', '90deg']
    });
    // Hint handler
    const handleHint = () => {
        if (!hintsEnabled) return;
        const remaining = targetWords.length - foundWords.length;
        if (remaining === 0) return;
        if (remaining === 1 && hasHintedLastWord) return;

        // Custom games have free hints
        if (remaining === 1) setHasHintedLastWord(true);
        hintWord();
    };
    // --- Actions ---
    const handlePlayAgain = () => {
        isCompleteRef.current = false;
        isTimerExpiredRef.current = false;
        setModalState('none');
        setCompliment('');
        generateGrid(safeWords, safeGridSize);
        resetDrag();
        timer.reset();
        setTimeout(() => timer.resume(), 300);
    };

    const handleEditWords = () => {
        setModalState('none');
        timer.pause();
        resetDrag();
        clearCustomSave(); // Ensure home doesn't show continue custom after editing/abandoning
        navigation.navigate('CustomPuzzle', {
            prefillWords: safeWords,
            prefillTimerEnabled: timerEnabled,
            prefillTimerSeconds: safeTimerSeconds,
            prefillHintsEnabled: hintsEnabled
        });
    };

    const handleGoHome = () => {
        Alert.alert(
            'Leave Puzzle?',
            'Are you sure you want to leave?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Leave', style: 'destructive', onPress: () => {
                        setModalState('none');
                        timer.pause();
                        navigation.navigate('Home');
                    }
                }
            ]
        );
    };

    const handleRetry = () => {
        isTimerExpiredRef.current = false;
        isCompleteRef.current = false;
        setModalState('none');
        generateGrid(safeWords, safeGridSize);
        resetDrag();
        timer.reset();
        setTimeout(() => timer.resume(), 300);
    };

    const dragText = dragPath.map(p => getCellLetter(p.row, p.col)).join('');

    // Timer bar
    const timerPct = timerEnabled && safeTimerSeconds > 0 ? Math.max(timer.timeRemaining / safeTimerSeconds, 0) : 1;
    const timerColor = timerPct > 0.33 ? '#48BB78' : timerPct > 0.15 ? '#ED8936' : '#E53E3E';

    const formatTime = (s: number) => {
        const m = Math.floor(s / 60);
        const sec = s % 60;
        return `${m}:${sec.toString().padStart(2, '0')}`;
    };

    if (isGenerating && grid.length === 0) {
        return (
            <SafeAreaView style={styles.safe}>
                <View style={styles.loadingBox}>
                    <Text style={styles.loadingText}>Generating quiz...</Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safe}>
            {/* Header */}
            <View style={styles.topRow}>
                <View style={styles.leftHeader}>
                    <TouchableOpacity onPress={() => { timer.pause(); setModalState('quit'); }} style={[styles.backBtn, timerEnabled && { backgroundColor: '#4299E1' }]}>
                        {timerEnabled ? (
                            <View style={styles.pauseIconContainer}>
                                <View style={[styles.pauseBar, { backgroundColor: '#FFF' }]} />
                                <View style={[styles.pauseBar, { backgroundColor: '#FFF' }]} />
                            </View>
                        ) : (
                            <Text style={[styles.backIcon, styles.backIconArrow]}>‹</Text>
                        )}
                    </TouchableOpacity>
                    <Text style={styles.categoryTitle}>Custom</Text>
                </View>
                <View style={styles.topActions} />
            </View>

            {/* Timer Bar */}
            {timerEnabled && (
                <View style={styles.timerBarOuter}>
                    <View style={[styles.timerBarInner, { width: `${timerPct * 100}%`, backgroundColor: timerColor }]} />
                    <Text style={styles.timerText}>{formatTime(timer.timeRemaining)}</Text>
                </View>
            )}

            {/* Word List */}
            <View style={styles.wordListCard}>
                <View style={styles.wordListInner}>
                    {targetWords.map(w => {
                        const isFound = foundWords.includes(w);
                        return (
                            <Text
                                key={w}
                                ref={el => { wordRefs[w] = el; }}
                                onLayout={() => {
                                    setTimeout(() => {
                                        wordRefs[w]?.measure((_x, _y, width, _h, px, py) => {
                                            if (width > 0) wordDests[w] = { x: px + width / 2, y: py };
                                        });
                                    }, 200);
                                }}
                                style={[styles.wordText, isFound && styles.wordTextFound]}
                            >
                                {w}
                            </Text>
                        );
                    })}
                </View>
            </View>

            {/* Drag pill / Compliment */}
            <View style={styles.dragArea}>
                {dragText.length > 0 ? (
                    <View style={styles.dragPill}>
                        <Text style={styles.dragPillText}>{dragText}</Text>
                    </View>
                ) : (compliment.length > 0 && !isDragging) ? (
                    <Animated.Text style={[styles.complimentText, {
                        opacity: complimentAnim,
                        transform: [{ scale: complimentAnim.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.2] }) }]
                    }]}>{compliment}</Animated.Text>
                ) : null}
            </View>

            {/* Hurry Flash Alert - Below Drag Area */}
            <View style={styles.hurryContainer}>
                {timerEnabled && timer.isHurry && !isCompleteRef.current && (
                    <Animated.Text style={[styles.hurryFlashText, { opacity: hurryAnim }]}>
                        ⚡ HURRY! ⚡
                    </Animated.Text>
                )}
            </View>

            {/* Grid */}
            <View style={styles.gridWrapper}>
                <View style={[styles.gridActions, { width: containerWidth || '100%', paddingRight: 0, gap: 10, justifyContent: hintsEnabled ? 'space-between' : 'flex-end' }]}>
                    {hintsEnabled && (
                        <View style={[styles.hintWrapper, {
                            width: Math.max(cellSize * 1.1, 44),
                            height: Math.max(cellSize * 1.1, 44)
                        }]}>
                            <TouchableOpacity
                                onPress={handleHint}
                                style={[styles.actionCircle, {
                                    width: Math.max(cellSize * 0.95, 40),
                                    height: Math.max(cellSize * 0.95, 40),
                                    borderRadius: Math.max(cellSize * 0.95, 40) / 2,
                                    backgroundColor: '#ECC94B'
                                }]}
                            >
                                <Text style={{ fontSize: Math.max(cellSize * 0.45, 20) }}>💡</Text>
                            </TouchableOpacity>
                            <View style={[styles.hintBadge, { bottom: 0 }]}>
                                <Text style={[styles.hintBadgeText, { fontSize: Math.max(cellSize * 0.135, 7.2) }]}>FREE</Text>
                            </View>
                        </View>
                    )}
                    <TouchableOpacity
                        onPress={handleRotate}
                        style={[styles.actionCircle, {
                            width: Math.max(cellSize * 0.95, 40),
                            height: Math.max(cellSize * 0.95, 40),
                            borderRadius: Math.max(cellSize * 0.95, 40) / 2,
                            backgroundColor: '#ED8936',
                            marginLeft: 5
                        }]}
                    >
                        <Text style={{ fontSize: Math.max(cellSize * 0.45, 20) }}>↻</Text>
                    </TouchableOpacity>
                </View>

                <Animated.View
                    ref={gridRef}
                    style={[styles.gridContainer, {
                        width: gridPixelSize || '100%',
                        height: gridPixelSize || undefined,
                        aspectRatio: 1,
                        transform: [
                            { translateX: shakeAnim },
                            { scale: gridScaleAnim },
                            { rotate: gridSpinInterpolate }
                        ]
                    }]}
                    onLayout={(e) => {
                        const { width } = e.nativeEvent.layout;
                        if (width > 0 && gridSize > 0) {
                            setContainerWidth(Math.floor(width / gridSize) * gridSize);
                        }
                        setTimeout(() => {
                            gridRef.current?.measure((_x, _y, w, h, px, py) => {
                                if (w > 0) gridLayoutRef.current = { x: px, y: py, width: w, height: h };
                            });
                        }, 100);
                    }}
                    {...panResponder.panHandlers}
                >
                    {cellSize > 0 && gridPixelSize > 0 && (
                        <View style={StyleSheet.absoluteFill} pointerEvents="none">
                            <Svg width={gridPixelSize} height={gridPixelSize}>
                                {foundPaths.map((fp, i) => (
                                    <WordLine key={`f-${i}`} path={fp.path} color={fp.color}
                                        cellSize={cellSize} strokeWidth={cellSize * 0.75} />
                                ))}
                                {isDragging && dragPath.length > 0 && (
                                    <WordLine path={dragPath} color="#B794F4"
                                        cellSize={cellSize} strokeWidth={cellSize * 0.75} />
                                )}
                            </Svg>
                        </View>
                    )}
                    {grid.length > 0 && cellSize > 0 && grid.map((row, r) => (
                        row.map((cell, c) => (
                            <CellComponent key={`${r}-${c}`} cell={cell} size={cellSize} />
                        ))
                    ))}
                </Animated.View>
            </View>

            {/* ====== MODALS ====== */}

            {/* Completion Modal */}
            <Modal transparent visible={modalState === 'complete'} animationType="fade">
                <View style={styles.modalBg}>
                    <View style={styles.modalCard}>
                        <Text style={{ fontSize: 48 }}>🎉</Text>
                        <Text style={styles.modalTitle}>PUZZLE COMPLETE!</Text>
                        <Text style={styles.modalSub}>
                            {targetWords.length} words found{timerEnabled ? ` • ${formatTime(safeTimerSeconds - timer.timeRemaining)} elapsed` : ''}
                        </Text>
                        <TouchableOpacity style={styles.modalBtnPrimary} onPress={handlePlayAgain}>
                            <Text style={styles.modalBtnPrimaryText}>PLAY AGAIN</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.modalBtnSecondary} onPress={handleEditWords}>
                            <Text style={styles.modalBtnSecText}>EDIT WORDS</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={handleGoHome}>
                            <Text style={styles.modalLink}>Go Home</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Time's Up Modal */}
            <Modal transparent visible={modalState === 'timeUp'} animationType="fade">
                <View style={styles.modalBg}>
                    <View style={styles.modalCard}>
                        <Text style={{ fontSize: 48 }}>⏰</Text>
                        <Text style={styles.modalTitle}>TIME'S UP!</Text>
                        <Text style={styles.modalSub}>
                            {foundWords.length}/{targetWords.length} words found
                        </Text>
                        <TouchableOpacity style={styles.modalBtnPrimary} onPress={handleRetry}>
                            <Text style={styles.modalBtnPrimaryText}>RETRY</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.modalBtnSecondary} onPress={handleEditWords}>
                            <Text style={styles.modalBtnSecText}>EDIT WORDS</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={handleGoHome}>
                            <Text style={styles.modalLink}>Go Home</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Quit Confirmation Modal */}
            <Modal transparent visible={modalState === 'quit'} animationType="fade" onShow={() => timer.pause()}>
                <View style={styles.modalBg}>
                    <View style={styles.modalCard}>
                        <View style={styles.pauseIconLarge}>
                            <View style={styles.pauseBarLarge} />
                            <View style={styles.pauseBarLarge} />
                        </View>
                        <Text style={styles.modalTitle}>Game Paused</Text>
                        {timerEnabled && (
                            <Text style={[styles.modalSub, { color: '#E53E3E', fontWeight: '900', fontSize: 18, marginBottom: 12 }]}>
                                {formatTime(timer.timeRemaining)}
                            </Text>
                        )}

                        <TouchableOpacity
                            style={[styles.modalBtnPrimary, { backgroundColor: '#48BB78' }]}
                            onPress={() => {
                                setModalState('none');
                                timer.resume();
                            }}
                        >
                            <Text style={styles.modalBtnPrimaryText}>CONTINUE</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[styles.modalBtnPrimary, { backgroundColor: '#ECC94B' }]}
                            onPress={() => {
                                Alert.alert(
                                    'Restart Puzzle',
                                    'How would you like to restart?',
                                    [
                                        { text: 'Edit Words', onPress: handleEditWords },
                                        { text: 'Restart Now', onPress: handlePlayAgain },
                                        { text: 'Cancel', style: 'cancel' },
                                    ]
                                );
                            }}
                        >
                            <Text style={styles.modalBtnPrimaryText}>RESTART</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[styles.modalBtnPrimary, { backgroundColor: '#F56565', marginBottom: 0 }]}
                            onPress={() => {
                                Alert.alert(
                                    "Confirm Quit",
                                    "Do you really want to quit this custom puzzle?",
                                    [
                                        { text: "Cancel", style: "cancel" },
                                        {
                                            text: "Quit",
                                            style: "destructive",
                                            onPress: () => {
                                                setModalState('none');
                                                timer.pause();
                                                navigation.navigate('Home');
                                            }
                                        }
                                    ]
                                );
                            }}
                        >
                            <Text style={styles.modalBtnPrimaryText}>QUIT</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Flying Words Overlay */}
            {flyingWordsState.map(fw => {
                const transX = fw.anim.interpolate({ inputRange: [0, 1], outputRange: [fw.startX, fw.destX] });
                const transY = fw.anim.interpolate({ inputRange: [0, 1], outputRange: [fw.startY, fw.destY] });
                const sc = fw.anim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.5, 1] });
                const op = fw.anim.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] });
                return (
                    <Animated.Text
                        key={fw.id}
                        style={[
                            styles.flyingWord,
                            {
                                transform: [{ translateX: transX }, { translateY: transY }, { scale: sc }],
                                opacity: op
                            }
                        ]}
                    >
                        {fw.word}
                    </Animated.Text>
                );
            })}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: {
        flex: 1, backgroundColor: '#F5F7FA', // Match GameScreen safeArea background
        paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
    },
    loadingBox: { flex: 1, justifyContent: 'center', alignItems: 'center' }, // Match GameScreen loadingContainer
    loadingText: { fontFamily: 'Cartoonish', fontSize: 24, color: '#2D3748' }, // Match GameScreen loadingText

    // Header matching GameScreen
    topRow: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingHorizontal: 12, paddingTop: 6, paddingBottom: 4,
    },
    leftHeader: {
        flexDirection: 'row', alignItems: 'center'
    },
    backBtn: {
        width: 40, height: 40, borderRadius: 20,
        backgroundColor: '#F1F5F9', justifyContent: 'center', alignItems: 'center',
    },
    backIcon: { fontSize: 20, color: '#2D3748' },
    backIconArrow: { fontSize: 32, fontWeight: '700', marginTop: -4 },
    pauseIconContainer: {
        flexDirection: 'row',
        gap: 4,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pauseBar: {
        width: 4,
        height: 15,
        backgroundColor: '#2D3748',
        borderRadius: 2,
    },
    pauseIconLarge: {
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 16,
        backgroundColor: '#4299E1',
        width: 80,
        height: 80,
        borderRadius: 40,
        // Subtle glow for that premium feel
        shadowColor: '#4299E1',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.3,
        shadowRadius: 8,
        elevation: 5,
    },
    pauseBarLarge: {
        width: 8,
        height: 32,
        backgroundColor: '#FFF',
        borderRadius: 4,
    },
    categoryTitle: { fontFamily: 'Cartoonish', fontSize: 24, color: '#1A202C', marginLeft: 8 },
    topActions: {
        flexDirection: 'row', alignItems: 'center',
    },
    coinPill: {
        flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFF',
        borderRadius: 10, paddingLeft: 14, paddingRight: 8, height: 20,
        position: 'relative', minWidth: 45, marginLeft: 15,
        borderWidth: 1, borderColor: '#E2E8F0',
    },
    coinEmojiOverlap: {
        position: 'absolute',
        left: -8,
        fontSize: 20,
        zIndex: 5,
    },
    coinText: { fontFamily: 'Cartoonish', fontSize: 11, color: '#2D3748', marginLeft: 4 },

    // Timer
    timerBarOuter: {
        marginHorizontal: 16, marginTop: 8, height: 24, borderRadius: 12,
        backgroundColor: '#E2E8F0', overflow: 'hidden', justifyContent: 'center',
    },
    timerBarInner: {
        position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 12,
    },
    timerText: {
        fontFamily: 'Cartoonish', fontSize: 13, color: '#2D3748',
        textAlign: 'center', zIndex: 2,
    },
    hurryText: {
        position: 'absolute', right: 12, fontFamily: 'Cartoonish',
        fontSize: 12, color: '#E53E3E', fontWeight: '700',
    },

    // Word list
    wordListCard: {
        marginHorizontal: 14, backgroundColor: '#FFF', borderRadius: 18,
        paddingHorizontal: 14, paddingVertical: 12, marginTop: 12,
    },
    wordListInner: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
    wordText: { fontWeight: '700', fontSize: 14, color: '#1A202C', letterSpacing: 0.5 },
    wordTextFound: { textDecorationLine: 'line-through', color: '#CBD5E0' },

    // Drag area
    dragArea: { height: 40, justifyContent: 'center', alignItems: 'center', marginTop: 4, marginBottom: 8 },
    dragPill: {
        backgroundColor: '#9F7AEA', paddingHorizontal: 18, paddingVertical: 4,
        borderRadius: 16,
    },
    dragPillText: { fontFamily: 'Cartoonish', fontSize: 20, color: '#FFF', letterSpacing: 2 },
    complimentText: { fontFamily: 'Cartoonish', fontSize: 22, color: '#48BB78' },
    hurryContainer: { height: 36, justifyContent: 'center', alignItems: 'center', marginBottom: 4 },
    hurryFlashText: { fontFamily: 'Cartoonish', fontSize: 24, color: '#E53E3E', fontWeight: '900' },

    // Grid
    gridWrapper: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 }, // Match GameScreen gridWrapper padding
    gridActions: {
        flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center',
        marginBottom: 12
    },
    hintWrapper: { position: 'relative', justifyContent: 'center', alignItems: 'center' },
    actionCircle: {
        justifyContent: 'center', alignItems: 'center',
    },
    hintBadge: {
        position: 'absolute', right: -5, backgroundColor: '#E53E3E',
        paddingHorizontal: 5, paddingVertical: 2, borderRadius: 10,
        borderWidth: 1.5, borderColor: '#FFF'
    },
    hintBadgeText: { fontFamily: 'Cartoonish', color: '#FFF' },
    gridContainer: {
        backgroundColor: '#FFF', borderRadius: 16, overflow: 'hidden',
        flexDirection: 'row', flexWrap: 'wrap', position: 'relative',
    },

    // Modals
    modalBg: {
        flex: 1, backgroundColor: 'rgba(26,32,44,0.85)',
        justifyContent: 'center', alignItems: 'center',
    },
    modalCard: {
        width: '80%', backgroundColor: '#FFF', borderRadius: 24,
        alignItems: 'center', paddingVertical: 20, paddingHorizontal: 20,
    },
    modalTitle: { fontFamily: 'Cartoonish', fontSize: 26, color: '#2D3748', marginTop: 12, textAlign: 'center' },
    modalSub: { fontSize: 15, color: '#718096', marginTop: 8, marginBottom: 24, textAlign: 'center', lineHeight: 22, fontWeight: '600' },
    modalBtnPrimary: {
        width: '100%', backgroundColor: '#48BB78', borderRadius: 14,
        paddingVertical: 12, alignItems: 'center', marginBottom: 10,
    },
    modalBtnPrimaryText: { fontFamily: 'Cartoonish', fontSize: 16, color: '#FFF', letterSpacing: 1 },
    modalBtnSecondary: {
        width: '100%', backgroundColor: '#F8FAFC', borderRadius: 16,
        paddingVertical: 14, alignItems: 'center', marginBottom: 12,
        borderWidth: 1.5, borderColor: '#E2E8F0',
    },
    modalBtnSecText: { fontFamily: 'Cartoonish', fontSize: 16, color: '#64748B' },
    modalLink: { fontFamily: 'Cartoonish', fontSize: 15, color: '#A0AEC0', marginTop: 8, paddingVertical: 4 },
    flyingWord: {
        position: 'absolute', top: 0, left: 0,
        fontFamily: 'Cartoonish', fontSize: 20, color: '#48BB78',
        textShadowColor: 'rgba(255,255,255,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
        elevation: 5, zIndex: 9999,
        textAlign: 'center', width: 120, marginLeft: -60,
    }
});
