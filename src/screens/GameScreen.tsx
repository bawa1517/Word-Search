import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import {
    StyleSheet, Text, View, SafeAreaView, Dimensions,
    PanResponder, Animated, TouchableOpacity, Modal,
    Platform, StatusBar, Vibration, BackHandler, AppState, Alert
} from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { useRoute, useNavigation } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { RootStackParamList } from '../types/navigation';
import { useProgressEngine } from '../hooks/useProgressEngine';
import { useCoins } from '../context/CoinsContext';
import { useGridEngine } from '../hooks/useGridEngine';
import { useDragEngine } from '../hooks/useDragEngine';
import { Cell, Coordinate } from '../types';
import { getLevelConfig } from '../utils/LevelConfig';

type GameRouteProp = RouteProp<RootStackParamList, 'Game'>;
type GameNavigationProp = NativeStackNavigationProp<RootStackParamList, 'Game'>;

const COMPLIMENTS = ['Great! 🎯', 'Excellent! ⭐', 'Well Done! 👏', 'Amazing! 🔥', 'Perfect! 💎', 'Superb! 🌟', 'Fantastic! ✨', 'Awesome! 🏅'];

const CellComponent = React.memo(({ cell, size }: { cell: Cell, size: number }) => (
    <View style={[styles.cell, { width: size, height: size }]}>
        <Text style={[styles.cellText, { fontSize: Math.max(10, size * 0.4) }]}>{cell.letter}</Text>
    </View>
));

const WordLine = React.memo(({
    path, color, cellSize, strokeWidth
}: {
    path: Coordinate[], color: string, cellSize: number, strokeWidth: number
}) => {
    if (path.length < 1) return null;
    const first = path[0];
    const last = path[path.length - 1];
    const x1 = first.col * cellSize + cellSize / 2;
    const y1 = first.row * cellSize + cellSize / 2;
    const x2 = path.length === 1 ? x1 + 0.1 : last.col * cellSize + cellSize / 2;
    const y2 = path.length === 1 ? y1 + 0.1 : last.row * cellSize + cellSize / 2;
    return (
        <Line x1={x1} y1={y1} x2={x2} y2={y2}
            stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" opacity={0.7} />
    );
});

const ConfettiParticle = ({ delay }: { delay: number }) => {
    const anim = useRef(new Animated.Value(0)).current;
    const rotate = useRef(new Animated.Value(Math.random())).current;

    useEffect(() => {
        Animated.loop(
            Animated.sequence([
                Animated.delay(delay),
                Animated.timing(anim, { toValue: 1, duration: 2000 + Math.random() * 1000, useNativeDriver: true }),
                Animated.timing(anim, { toValue: 0, duration: 0, useNativeDriver: true })
            ])
        ).start();
    }, []);

    const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [-20, 300] });
    const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [0, (Math.random() - 0.5) * 200] });
    const spin = rotate.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
    const opacity = anim.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] });
    const colors = ['#F56565', '#ED8936', '#ECC94B', '#48BB78', '#4299E1', '#9F7AEA'];
    const color = colors[Math.floor(Math.random() * colors.length)];

    return (
        <Animated.View style={{
            position: 'absolute', width: 8, height: 8, backgroundColor: color, borderRadius: 2,
            transform: [{ translateY }, { translateX }, { rotate: spin }],
            opacity, left: `${Math.random() * 100}%`, top: -20
        }} />
    );
};

export default function GameScreen() {
    const route = useRoute<GameRouteProp>();
    const navigation = useNavigation<GameNavigationProp>();
    const { categoryId, categoryName, resumeSaved } = route.params;

    const { level, totalLevels, completeLevelAndAdvance, isLoaded } = useProgressEngine(categoryId);
    const { coins, spendCoins, addCoins } = useCoins();
    const {
        grid, gridSize, targetWords, foundWords, foundPaths, isGenerating,
        generateNewGrid, markWordAsFound, addFoundPath, rotateGrid, hintWord, restoreSavedProgress, clearSave
    } = useGridEngine(categoryId, level);

    const [containerWidth, setContainerWidth] = useState(0);
    const [isLevelComplete, setIsLevelComplete] = useState(false);
    const [rewardShow, setRewardShow] = useState(0);
    const [baseCoinsShow, setBaseCoinsShow] = useState(0);
    const [bonusCoinsShow, setBonusCoinsShow] = useState(0);
    const [completedLevel, setCompletedLevel] = useState(0);
    const [isMilestoneLevel, setIsMilestoneLevel] = useState(false);
    const [isCategoryDone, setIsCategoryDone] = useState(false);
    const [compliment, setCompliment] = useState('');
    const [showQuitConfirm, setShowQuitConfirm] = useState(false);
    const [showInsufficientCoins, setShowInsufficientCoins] = useState(false);
    const complimentAnim = useRef(new Animated.Value(0)).current;
    const didResumeRef = useRef(false);

    const config = useMemo(() => getLevelConfig(level), [level]);

    useEffect(() => {
        if (isLoaded) {
            const shouldResume = resumeSaved && !didResumeRef.current;
            generateNewGrid({ size: config.gridSize, count: config.wordCount, resume: shouldResume });
            setIsLevelComplete(false);
            setHasHintedLastWord(false);
            if (shouldResume) {
                didResumeRef.current = true;
            }
        }
    }, [isLoaded, level, config]);

    useEffect(() => {
        if (resumeSaved && didResumeRef.current && grid.length > 0 && targetWords.length > 0) {
            restoreSavedProgress();
            didResumeRef.current = false;
        }
    }, [grid, targetWords]);

    useEffect(() => {
        if (targetWords.length > 0 && foundWords.length === targetWords.length) {
            handleLevelComplete();
        }
    }, [foundWords, targetWords]);

    // Hardware back press
    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (!showQuitConfirm && !isLevelComplete) {
                setShowQuitConfirm(true);
                return true;
            }
            return false;
        });
        return () => sub.remove();
    }, [showQuitConfirm, isLevelComplete]);

    // App background pause
    useEffect(() => {
        const sub = AppState.addEventListener('change', nextAppState => {
            if (nextAppState.match(/inactive|background/) && !showQuitConfirm && !isLevelComplete) {
                setShowQuitConfirm(true);
            }
        });
        return () => sub.remove();
    }, [showQuitConfirm, isLevelComplete]);

    const handleLevelComplete = async () => {
        setCompletedLevel(level);
        const oldCoins = coins;
        const { coinsAwarded, baseCoins, bonusCoins, isMilestone, isCategoryComplete } = await completeLevelAndAdvance(addCoins);

        setRewardShow(coinsAwarded);
        setBaseCoinsShow(baseCoins);
        setBonusCoinsShow(bonusCoins);
        setIsMilestoneLevel(isMilestone);
        setIsCategoryDone(isCategoryComplete);
        setPrevCoinsTotal(oldCoins);
        setAnimatedCoins(oldCoins);
        setIsLevelComplete(true);

        // Haptic Feedback
        if (Platform.OS !== 'web') {
            Vibration.vibrate(isMilestone ? 200 : 60);
        }

        // Entrance & Count-up Animation
        lcScaleAnim.setValue(0);
        Animated.spring(lcScaleAnim, { toValue: 1, tension: 40, friction: 6, useNativeDriver: true }).start();

        let current = oldCoins;
        const target = oldCoins + coinsAwarded;
        const step = Math.max(1, Math.floor(coinsAwarded / 20));
        const interval = setInterval(() => {
            current += step;
            if (current >= target) {
                setAnimatedCoins(target);
                clearInterval(interval);
            } else {
                setAnimatedCoins(current);
            }
        }, 80);

    };




    const showCompliment = useCallback(() => {
        const msg = COMPLIMENTS[Math.floor(Math.random() * COMPLIMENTS.length)];
        setCompliment(msg);
        complimentAnim.setValue(0);
        Animated.sequence([
            Animated.spring(complimentAnim, { toValue: 1, friction: 4, tension: 50, useNativeDriver: true }),
            Animated.timing(complimentAnim, { toValue: 0, duration: 800, delay: 600, useNativeDriver: true })
        ]).start();
    }, [complimentAnim]);

    const shakeAnim = useRef(new Animated.Value(0)).current;
    const triggerShake = useCallback(() => {
        Animated.sequence([
            Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: -10, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
            Animated.timing(shakeAnim, { toValue: 0, duration: 50, useNativeDriver: true })
        ]).start();
    }, [shakeAnim]);

    const gridScaleAnim = useRef(new Animated.Value(1)).current;
    const gridSpinAnim = useRef(new Animated.Value(0)).current;
    const [isRotating, setIsRotating] = useState(false);

    const [hasHintedLastWord, setHasHintedLastWord] = useState(false);
    const [animatedCoins, setAnimatedCoins] = useState(0);
    const [prevCoinsTotal, setPrevCoinsTotal] = useState(0);
    const lcScaleAnim = useRef(new Animated.Value(0)).current;

    const wordRefs = useRef<{ [key: string]: React.ElementRef<typeof Text> | null }>({}).current;
    const wordDests = useRef<{ [key: string]: { x: number, y: number } }>({}).current;
    const [flyingWordsState, setFlyingWordsState] = useState<{ id: string, word: string, startX: number, startY: number, destX: number, destY: number, anim: Animated.Value }[]>([]);

    const remeasureGrid = useCallback(() => {
        setTimeout(() => {
            gridRef.current?.measure((_x, _y, w, h, px, py) => {
                if (w > 0) gridLayoutRef.current = { x: px, y: py, width: w, height: h };
            });
        }, 150);
    }, []);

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
                remeasureGrid();
            });
        });
    }, [rotateGrid, gridScaleAnim, gridSpinAnim, isRotating, remeasureGrid]);

    const gridSpinInterpolate = gridSpinAnim.interpolate({
        inputRange: [0, 1], outputRange: ['0deg', '90deg']
    });

    const handleWordFound = useCallback((word: string, path: Coordinate[]) => {
        if (!path || path.length === 0) return;
        addFoundPath(word, path);

        const dest = wordDests[word];
        const gridL = gridLayoutRef.current;
        const cs = (containerWidth > 0 && gridSize > 0) ? Math.floor(containerWidth / gridSize) : 0;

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
        showCompliment();
    }, [markWordAsFound, addFoundPath, showCompliment, containerWidth, gridSize]);

    const getCellLetterSafe = useCallback((r: number, c: number) => {
        if (!grid || !grid[r] || !grid[r][c]) return '';
        return grid[r][c].letter;
    }, [grid]);

    const { dragPath, isDragging, handleDragStart, updatePath, handleDragEnd } = useDragEngine(
        gridSize, gridSize, handleWordFound, triggerShake, targetWords, foundWords, getCellLetterSafe
    );

    // Clear compliment when user starts a new move
    useEffect(() => {
        if (isDragging) {
            setCompliment('');
            complimentAnim.setValue(0);
        }
    }, [isDragging]);

    const gridRef = useRef<View>(null);
    const gridLayoutRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
    const gridSizeRef = useRef(gridSize);
    const isLevelCompleteRef = useRef(isLevelComplete);
    const isDraggingRef = useRef(isDragging);
    const dragPathRef = useRef(dragPath);
    const handleDragStartRef = useRef(handleDragStart);
    const updatePathRef = useRef(updatePath);
    const handleDragEndRef = useRef(handleDragEnd);

    useEffect(() => { gridSizeRef.current = gridSize; }, [gridSize]);
    useEffect(() => { isLevelCompleteRef.current = isLevelComplete; }, [isLevelComplete]);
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
                if (l.width === 0 || isLevelCompleteRef.current) return;
                const cs = l.width / gridSizeRef.current;
                const c = Math.floor((evt.nativeEvent.pageX - l.x) / cs);
                const r = Math.floor((evt.nativeEvent.pageY - l.y) / cs);
                if (r >= 0 && r < gridSizeRef.current && c >= 0 && c < gridSizeRef.current) {
                    handleDragStartRef.current(r, c);
                }
            },
            onPanResponderMove: (evt) => {
                const l = gridLayoutRef.current;
                if (l.width === 0 || isLevelCompleteRef.current || !isDraggingRef.current) return;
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

    // Hint handler — atomic
    const handleHint = () => {
        const remaining = targetWords.length - foundWords.length;
        if (remaining === 0) return;
        if (remaining === 1 && hasHintedLastWord) return;

        const success = spendCoins(100);
        if (!success) {
            setShowInsufficientCoins(true);
            return;
        }

        if (remaining === 1) setHasHintedLastWord(true);
        hintWord();
    };

    const handleBackPress = () => setShowQuitConfirm(true);
    const handleConfirmQuit = () => {
        Alert.alert(
            'Quit Game?',
            'Are you sure you want to quit?',
            [
                { text: 'Stay', style: 'cancel' },
                {
                    text: 'Quit',
                    style: 'destructive',
                    onPress: () => {
                        setShowQuitConfirm(false);
                        navigation.goBack();
                    }
                }
            ]
        );
    };

    const handleResetLevel = () => {
        Alert.alert(
            'Reset Level?',
            'Are you sure you want to restart this level? All progress for this level will be lost.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Restart',
                    style: 'destructive',
                    onPress: () => {
                        clearSave();
                        generateNewGrid({ size: config.gridSize, count: config.wordCount, resume: false });
                        setShowQuitConfirm(false);
                    }
                }
            ]
        );
    };

    const dragText = dragPath.map(p => getCellLetterSafe(p.row, p.col)).join('');
    const progressPct = Math.round((level / totalLevels) * 100);

    if (!isLoaded || isGenerating) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.loadingContainer}>
                    <Text style={styles.loadingText}>Loading...</Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <View style={styles.topRow}>
                <View style={styles.leftHeader}>
                    <TouchableOpacity onPress={handleBackPress} style={styles.backBtn}>
                        <Text style={styles.backIcon}>‹</Text>
                    </TouchableOpacity>
                    <Text style={styles.categoryTitle}>{categoryName}</Text>
                </View>
                <View style={styles.topActions}>
                    <View style={styles.coinPill}>
                        <Text style={styles.coinEmojiOverlap}>🪙</Text>
                        <Text style={styles.coinText}>{coins}</Text>
                    </View>
                </View>
            </View>

            <View style={[styles.levelRow, { marginTop: gridSize <= 6 ? 12 : 2 }]}>
                <Text style={styles.levelLabel}>LEVEL {level}</Text>
                <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${Math.min(progressPct, 100)}%` }]} />
                </View>
                <Text style={styles.pctLabel}>{level}/{totalLevels}</Text>
            </View>

            <View style={[styles.wordListCard, {
                marginHorizontal: gridSize <= 6 ? 30 : 14,
                paddingVertical: gridSize <= 6 ? 16 : 10
            }]}>
                <View style={[styles.wordListInner, { gap: gridSize <= 6 ? 14 : 10 }]}>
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

            <View style={[styles.dragArea, {
                height: 45,
                marginTop: 12,
                marginBottom: 12
            }]}>
                {dragText.length > 0 ? (
                    <View style={styles.dragPill}>
                        <Text style={styles.dragPillText}>{dragText}</Text>
                    </View>
                ) : (compliment.length > 0 && !isDragging) ? (
                    <Animated.Text style={[styles.complimentText, {
                        opacity: complimentAnim,
                        transform: [{
                            scale: complimentAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.5, 1.2]
                            })
                        }]
                    }]}>
                        {compliment}
                    </Animated.Text>
                ) : null}
            </View>

            <View style={styles.gridWrapper}>
                <View style={[styles.gridActions, { width: containerWidth || '100%', paddingRight: 0, gap: 10 }]}>
                    {/* Hint button with bulb + badge */}
                    <View style={[styles.hintWrapper, {
                        width: level > 20 ? Math.max(cellSize * 1.1, 44) : (containerWidth / gridSize),
                        height: level > 20 ? Math.max(cellSize * 1.1, 44) : (containerWidth / gridSize)
                    }]}>
                        <TouchableOpacity
                            onPress={handleHint}
                            style={[styles.actionCircle, {
                                width: level > 20 ? Math.max(cellSize * 0.95, 40) : (containerWidth / gridSize) * 0.7,
                                height: level > 20 ? Math.max(cellSize * 0.95, 40) : (containerWidth / gridSize) * 0.7,
                                borderRadius: (level > 20 ? Math.max(cellSize * 0.95, 40) : (containerWidth / gridSize) * 0.7) / 2,
                                backgroundColor: '#ECC94B'
                            }]}
                        >
                            <Text style={{ fontSize: level > 20 ? Math.max(cellSize * 0.45, 20) : (containerWidth / gridSize) * 0.35 }}>💡</Text>
                        </TouchableOpacity>
                        <View style={[styles.hintBadge, { bottom: 0 }]}>
                            <Text style={[styles.hintBadgeText, { fontSize: level > 20 ? Math.max(cellSize * 0.135, 7.2) : (containerWidth / gridSize) * 0.135 }]}>🪙100</Text>
                        </View>
                    </View>
                    <TouchableOpacity
                        onPress={handleRotate}
                        style={[styles.actionCircle, {
                            width: level > 20 ? Math.max(cellSize * 0.95, 40) : (containerWidth / gridSize) * 0.7,
                            height: level > 20 ? Math.max(cellSize * 0.95, 40) : (containerWidth / gridSize) * 0.7,
                            borderRadius: (level > 20 ? Math.max(cellSize * 0.95, 40) : (containerWidth / gridSize) * 0.7) / 2,
                            backgroundColor: '#ED8936',
                            marginLeft: level > 20 ? 5 : 0
                        }]}
                    >
                        <Text style={{ fontSize: level > 20 ? Math.max(cellSize * 0.45, 20) : (containerWidth / gridSize) * 0.35 }}>↻</Text>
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
                            const cs = Math.floor(width / gridSize);
                            setContainerWidth(cs * gridSize);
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

            <View style={{ height: 12 }} />

            <Modal transparent visible={isLevelComplete} animationType="none">
                <View style={[styles.overlayBg, { backgroundColor: 'rgba(26, 32, 44, 0.85)' }]}>
                    <Animated.View style={[styles.lcCard, { transform: [{ scale: lcScaleAnim }] }]}>
                        {/* Celebration Graphics (Confetti Particles) */}
                        <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', borderRadius: 28 }]}>
                            {isLevelComplete && [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(i => (
                                <ConfettiParticle key={i} delay={i * 150} />
                            ))}
                        </View>

                        <View style={styles.confettiContainer}>
                            <Text style={{ fontSize: 48 }}>
                                {isCategoryDone ? '🏆' : isMilestoneLevel ? '🎉' : '⭐'}
                            </Text>
                        </View>

                        {/* Milestone / Boss Title */}
                        {isCategoryDone ? (
                            <Text style={[styles.lcRewardHero, { fontSize: 22, color: '#ECC94B' }]}>
                                🔥 Category Complete! 🔥
                            </Text>
                        ) : isMilestoneLevel ? (
                            <Text style={[styles.lcRewardHero, { fontSize: 20, color: '#48BB78' }]}>
                                ✨ Stage Complete! ✨
                            </Text>
                        ) : null}

                        <Text style={styles.lcRewardHero}>+{rewardShow} Coins Earned!</Text>

                        {/* Bonus breakdown for milestones */}
                        {bonusCoinsShow > 0 && (
                            <Text style={{ fontSize: 13, color: '#A0AEC0', marginTop: -4, marginBottom: 8 }}>
                                ({baseCoinsShow} base + {bonusCoinsShow} {isCategoryDone ? 'completion' : 'milestone'} bonus)
                            </Text>
                        )}

                        <View style={styles.lcCoinTrack}>
                            <Text style={styles.lcCoinAnim}>{animatedCoins}</Text>
                            <Text style={{ fontSize: 24, marginLeft: 8 }}>🪙</Text>
                        </View>

                        <Text style={styles.lcStatsMini}>
                            {targetWords.length} Words • {gridSize}×{gridSize} Grid • Level {completedLevel}/20
                        </Text>

                        <View style={{ width: '100%' }}>
                            {!isCategoryDone && (
                                <TouchableOpacity
                                    style={[styles.lcBtn, { height: 58, borderRadius: 18 }]}
                                    onPress={() => setIsLevelComplete(false)}
                                >
                                    <Text style={styles.lcBtnText}>Play Level {level}</Text>
                                </TouchableOpacity>
                            )}

                            <TouchableOpacity
                                style={isCategoryDone ? [styles.lcBtn, { height: 58, borderRadius: 18 }] : styles.lcSecondaryExit}
                                onPress={() => navigation.goBack()}
                            >
                                <Text style={isCategoryDone ? styles.lcBtnText : styles.lcExitText}>Back to Home</Text>
                            </TouchableOpacity>
                        </View>
                    </Animated.View>
                </View>
            </Modal>

            <Modal transparent visible={showQuitConfirm} animationType="fade">
                <View style={styles.overlayBg}>
                    <View style={styles.quitCard}>
                        <View style={styles.pauseIconLarge}>
                            <View style={styles.pauseBarLarge} />
                            <View style={styles.pauseBarLarge} />
                        </View>
                        <Text style={styles.quitTitle}>Game Paused</Text>
                        <Text style={styles.quitSub}>Your progress is auto-saved.</Text>

                        <TouchableOpacity style={[styles.qBtn, { backgroundColor: '#48BB78' }]} onPress={() => setShowQuitConfirm(false)}>
                            <Text style={styles.qBtnText}>CONTINUE</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={[styles.qBtn, { backgroundColor: '#ED8936' }]} onPress={handleResetLevel}>
                            <Text style={styles.qBtnText}>RESET LEVEL</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={[styles.qBtn, { backgroundColor: '#E53E3E' }]} onPress={handleConfirmQuit}>
                            <Text style={styles.qBtnText}>QUIT </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>

            {/* Insufficient Coins Modal */}
            <Modal transparent visible={showInsufficientCoins} animationType="fade">
                <View style={styles.overlayBg}>
                    <View style={styles.quitCard}>
                        <Text style={{ fontSize: 48, marginBottom: 8 }}>🪙</Text>
                        <Text style={styles.quitTitle}>Get More Coins!</Text>
                        <Text style={styles.quitSub}>Watch a short ad to earn{'\n'}extra coins for hints.</Text>
                        <TouchableOpacity
                            style={[styles.qBtn, { backgroundColor: '#4299E1' }]}
                            onPress={() => {
                                addCoins(50);
                                setShowInsufficientCoins(false);
                            }}
                        >
                            <Text style={styles.qBtnText}>Watch Ad (+50 🪙)</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.qBtn, { backgroundColor: '#A0AEC0' }]}
                            onPress={() => setShowInsufficientCoins(false)}
                        >
                            <Text style={styles.qBtnText}>Close</Text>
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
    safeArea: { flex: 1, backgroundColor: '#F5F7FA', paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    loadingText: { fontFamily: 'Cartoonish', fontSize: 24, color: '#2D3748' },

    topRow: {
        flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
        paddingHorizontal: 12, paddingTop: 6, paddingBottom: 4,
    },
    leftHeader: { flexDirection: 'row', alignItems: 'center' },
    backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.06)', justifyContent: 'center', alignItems: 'center', marginRight: 8 },
    backIcon: { fontSize: 32, fontWeight: '700', color: '#2D3748', marginTop: -4 },
    categoryTitle: { fontFamily: 'Cartoonish', fontSize: 24, color: '#1A202C' },
    topActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    actionCircle: { justifyContent: 'center', alignItems: 'center' },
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

    // Hint button with badge
    hintWrapper: {
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative'
    },
    hintBadge: {
        position: 'absolute',
        bottom: 2,
        backgroundColor: '#FFF',
        borderRadius: 5,
        paddingHorizontal: 3.5,
        paddingVertical: 1,
        borderWidth: 1.2,
        borderColor: '#FEF3C7',
        zIndex: 10,
    },
    hintBadgeText: { fontSize: 6.3, fontWeight: '900', color: '#D69E2E' },

    levelRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, marginBottom: 8, marginTop: 2 },
    levelLabel: { fontFamily: 'Cartoonish', fontSize: 12, color: '#2D3748', marginRight: 6, textTransform: 'uppercase' },
    progressTrack: { flex: 1, height: 12, backgroundColor: '#E2E8F0', borderRadius: 6, overflow: 'hidden' },
    progressFill: { height: '100%', backgroundColor: '#48BB78', borderRadius: 6 },
    pctLabel: { fontWeight: '800', fontSize: 10, color: '#718096', marginLeft: 6, minWidth: 40, textAlign: 'right' },

    wordListCard: {
        marginHorizontal: 14, backgroundColor: '#FFF', borderRadius: 18,
        paddingHorizontal: 14, paddingVertical: 12,
    },
    wordListInner: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
    wordText: { fontWeight: '700', fontSize: 14, color: '#1A202C', letterSpacing: 0.5 },
    wordTextFound: { textDecorationLine: 'line-through', color: '#CBD5E0' },

    dragArea: { height: 40, justifyContent: 'center', alignItems: 'center' },
    dragPill: { backgroundColor: '#9F7AEA', paddingHorizontal: 18, paddingVertical: 4, borderRadius: 16 },
    dragPillText: { fontFamily: 'Cartoonish', fontSize: 20, color: '#FFF', letterSpacing: 2 },
    complimentText: { fontFamily: 'Cartoonish', fontSize: 20, color: '#48BB78' },

    gridWrapper: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
    gridActions: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 15,
        marginBottom: 12,
        width: '100%',
        paddingRight: 20,
    },
    gridContainer: {
        backgroundColor: '#FFF', borderRadius: 16, overflow: 'hidden',
        flexDirection: 'row', flexWrap: 'wrap',
    },
    cell: { justifyContent: 'center', alignItems: 'center' },
    cellText: { fontWeight: '900', color: '#1A202C' },

    overlayBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', alignItems: 'center' },

    lcCard: {
        backgroundColor: '#FFF', padding: 20, borderRadius: 28, alignItems: 'center', width: '85%',
    },
    confettiContainer: { marginBottom: 10, marginTop: -10 },
    lcRewardHero: { fontFamily: 'Cartoonish', fontSize: 26, color: '#48BB78', textAlign: 'center' },
    lcCoinTrack: { flexDirection: 'row', alignItems: 'center', marginVertical: 12 },
    lcCoinAnim: { fontFamily: 'Cartoonish', fontSize: 36, color: '#2D3748' },
    lcStatsMini: { fontSize: 13, fontWeight: '700', color: '#718096', marginBottom: 24, letterSpacing: 0.5 },
    lcBtn: {
        width: '100%', paddingVertical: 12, backgroundColor: '#48BB78',
        justifyContent: 'center', alignItems: 'center',
    },
    lcBtnText: { fontFamily: 'Cartoonish', fontSize: 20, color: '#FFF' },
    lcSecondaryExit: {
        marginTop: 6,
        alignItems: 'center',
        paddingVertical: 10,
    },
    lcExitText: {
        fontFamily: 'Cartoonish',
        fontSize: 14,
        color: '#A0AEC0',
        textDecorationLine: 'underline'
    },

    quitCard: {
        backgroundColor: '#FFF', padding: 20, borderRadius: 26, alignItems: 'center', width: '82%',
    },
    quitTitle: { fontFamily: 'Cartoonish', fontSize: 20, color: '#1A202C', marginBottom: 4 },
    quitSub: { fontSize: 13, fontWeight: '600', color: '#718096', marginBottom: 16, textAlign: 'center' },
    qBtn: { paddingVertical: 12, borderRadius: 14, alignItems: 'center', width: '100%', marginBottom: 10 },
    qBtnText: { fontFamily: 'Cartoonish', fontSize: 14, color: '#FFF' },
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
        // Subtle glow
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
    flyingWord: {
        position: 'absolute', top: 0, left: 0,
        fontFamily: 'Cartoonish', fontSize: 20, color: '#48BB78',
        textShadowColor: 'rgba(255,255,255,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
        elevation: 5, zIndex: 9999,
        textAlign: 'center', width: 120, marginLeft: -60,
    }
});
