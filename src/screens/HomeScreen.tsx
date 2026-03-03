import React, { useState, useEffect, useRef, useCallback } from 'react';
import { StyleSheet, Text, View, FlatList, SafeAreaView, Platform, StatusBar, TouchableOpacity, Modal, Animated, Alert } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { RootStackParamList } from '../types/navigation';
import { Category } from '../types';
import { defaultCategories } from '../data/categories';
import { useCoins } from '../context/CoinsContext';
import { useProgressEngine } from '../hooks/useProgressEngine';
import { TOTAL_LEVELS } from '../utils/LevelConfig';
import Drawer from '../components/Drawer';
import { CUSTOM_SAVE_KEY } from '../hooks/useCustomGridEngine';
import { LAST_MODE_KEY } from '../hooks/useGridEngine';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Home'>;

const SAVE_KEY_PREFIX = '@WordSearch_SavedGame_';
const PROGRESS_KEY_PREFIX = '@WordSearch_CatProgress_';
const UNLOCKED_CATS_KEY = '@WordSearch_UnlockedCategories';
const LAST_CATEGORY_ID_KEY = '@WordSearch_LastActiveCat';

const styles = StyleSheet.create({
  safeArea: {
    flex: 1, backgroundColor: '#F5F7FA',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  container: { flex: 1, paddingHorizontal: 16, paddingTop: 12 },
  headerRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    marginBottom: 20, position: 'relative', height: 40,
  },
  menuBtn: {
    position: 'absolute',
    left: -8,
    padding: 8,
    zIndex: 10,
  },
  menuIcon: {
    fontSize: 26,
    color: '#2D3748',
    fontWeight: 'bold',
  },
  title: { fontFamily: 'Cartoonish', fontSize: 25, color: '#2D3748', letterSpacing: 1 },
  coinPill: {
    position: 'absolute', right: -4,
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#FFF', paddingLeft: 14, paddingRight: 8, height: 20,
    borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0',
    minWidth: 45,
  },
  coinEmojiOverlap: {
    position: 'absolute',
    left: -8,
    fontSize: 20,
    zIndex: 5,
  },
  coinAmount: { fontFamily: 'Cartoonish', fontSize: 11, color: '#2D3748', marginLeft: 4 },
  plusOverlayBtn: {
    position: 'absolute',
    right: -8,
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#48BB78',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.2,
    borderColor: '#FFF',
  },
  plusIconText: { color: '#FFF', fontSize: 12, fontWeight: '900', marginTop: -1 },
  floatingBannerContainer: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 24 : 16,
    left: 16,
    right: 16,
    backgroundColor: '#E9F7EF',
    borderRadius: 20,
    borderWidth: 1.5,
    borderBottomWidth: 5,
    borderColor: '#48BB78',
    borderBottomColor: '#38A169',
    paddingHorizontal: 16,
    paddingVertical: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#48BB78',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 10,
  },
  floatingRightAction: { flexDirection: 'row', alignItems: 'center' },
  continueText: { fontFamily: 'Cartoonish', fontSize: 13, marginRight: 8, letterSpacing: 0.5 },
  floatingInfoLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  floatingEmojiContainer: {
    width: 44, height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(72, 187, 120, 0.15)',
    justifyContent: 'center', alignItems: 'center',
    marginRight: 14,
  },
  floatingEmoji: { fontSize: 24 },
  floatingTextCol: { flex: 1, marginRight: 16 },
  floatingTitle: { fontFamily: 'Cartoonish', fontSize: 16, color: '#1A202C', marginBottom: 2 },
  floatingLvlText: { fontSize: 10, color: '#718096', fontWeight: '800', marginBottom: 6 },
  floatingProgressBarBg: { height: 6, backgroundColor: 'rgba(0,0,0,0.06)', borderRadius: 3, overflow: 'hidden' },
  floatingProgressBarFill: { height: '100%', borderRadius: 3 },
  floatingPlayBtn: {
    width: 36, height: 36, borderRadius: 18,
    justifyContent: 'center', alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
  },
  floatingPlayIcon: { fontSize: 14, color: '#FFF', marginLeft: 2, fontWeight: '900' },
  gridSection: { flex: 1 },
  sectionLabel: {
    fontFamily: 'Cartoonish',
    fontSize: 18, color: '#718096', marginBottom: 16, letterSpacing: 1,
  },
  listContent: { paddingBottom: 110 },
  columnWrapper: { justifyContent: 'space-between', marginBottom: 16 },
  categoryCard: {
    width: '100%', borderRadius: 20, padding: 12,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#E2E8F0',
    minHeight: 156,
  },
  emojiText: { fontSize: 48, marginBottom: 4 },
  categoryName: {
    fontFamily: 'Cartoonish',
    fontSize: 18, color: '#2D3748', textAlign: 'center', marginBottom: 4,
    letterSpacing: 0.5,
  },
  progressBarWrapper: { width: '100%', alignItems: 'center', marginTop: 6 },
  progressBarBackground: {
    width: '85%', height: 10, backgroundColor: 'rgba(0,0,0,0.1)',
    borderRadius: 5, overflow: 'hidden',
  },
  progressBarFill: { height: '100%', backgroundColor: '#48BB78', borderRadius: 5 },
  progressText: { fontSize: 11, color: '#718096', fontWeight: '800', marginTop: 6, opacity: 0.8 },
  levelBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(255,255,255,0.6)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
  },
  levelBadgeText: {
    fontFamily: 'Cartoonish',
    fontSize: 9,
    color: '#2D3748',
  },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { backgroundColor: '#FFF', borderRadius: 24, padding: 24, width: '82%', alignItems: 'center' },
  modalEmoji: { fontSize: 52, marginBottom: 12 },
  modalTitle: { fontFamily: 'Cartoonish', fontSize: 22, color: '#2D3748', marginBottom: 8 },
  modalText: { fontSize: 15, fontWeight: '600', color: '#718096', textAlign: 'center', marginBottom: 20, lineHeight: 20 },
  watchAdButton: {
    backgroundColor: '#4299E1', paddingVertical: 14, paddingHorizontal: 20,
    borderRadius: 14, width: '100%', alignItems: 'center', marginBottom: 10,
  },
  watchAdButtonText: { fontFamily: 'Cartoonish', color: '#FFF', fontSize: 16 },
  closeButton: { paddingVertical: 10 },
  closeButtonText: { fontFamily: 'Cartoonish', fontSize: 14, color: '#A0AEC0' },
  customBtn: {
    backgroundColor: '#4299E1',
    borderRadius: 24,
    paddingVertical: 18,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#4299E1',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  customEmojiContainer: {
    width: 44, height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
    justifyContent: 'center', alignItems: 'center',
    marginRight: 16,
  },
  customEmoji: { fontSize: 26 },
  customBtnTextCol: { flex: 1 },
  customBtnTitle: { fontFamily: 'Cartoonish', fontSize: 17, color: '#FFF', letterSpacing: 0.5 },
  customBtnSub: { fontSize: 11, color: 'rgba(255,255,255,0.85)', marginTop: 2, fontWeight: '700' },
  customBtnSpark: { fontSize: 18, color: '#FFF', marginLeft: 10, opacity: 0.9 },
  categoryCardLocked: {
    opacity: 0.85,
    backgroundColor: '#E2E8F0',
    borderColor: '#CBD5E0',
  },
  lockIconContainer: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.1)',
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  lockEmoji: { fontSize: 14 },
  emojiTextLocked: { fontSize: 48, marginBottom: 4, opacity: 0.4 },
  categoryNameLocked: {
    fontFamily: 'Cartoonish',
    fontSize: 18, color: '#718096', textAlign: 'center', marginBottom: 4,
    letterSpacing: 0.5,
    opacity: 0.8,
  },
  unlockBadge: {
    backgroundColor: '#48BB78',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    marginTop: 8,
  },
  unlockBadgeText: {
    fontFamily: 'Cartoonish',
    fontSize: 12,
    color: '#FFF',
  },
  unlockCostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
    backgroundColor: '#F7FAFC',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  costLabel: { fontSize: 16, color: '#718096', marginRight: 8, fontWeight: '600' },
  costValue: { fontFamily: 'Cartoonish', fontSize: 20, color: '#2D3748' },
  unlockConfirmBtn: {
    backgroundColor: '#48BB78',
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: 16,
    width: '100%',
    alignItems: 'center',
    marginBottom: 8,
    shadowColor: '#48BB78',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  unlockConfirmBtnText: { fontFamily: 'Cartoonish', color: '#FFF', fontSize: 18, letterSpacing: 1 },
  lowCoinsText: { fontSize: 13, color: '#E53E3E', textAlign: 'center', marginBottom: 12, fontWeight: '700' },
});

// ─── Category Card ─────────────────
const CategoryCard = ({ item, onUnlock }: { item: Category, onUnlock: (cat: Category) => void }) => {
  const navigation = useNavigation<NavigationProp>();
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const isNavigating = useRef(false);

  const handlePress = () => {
    if (isNavigating.current) return;
    if (!item.isUnlocked) {
      onUnlock(item);
      return;
    }

    isNavigating.current = true;
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.95, duration: 120, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 1, duration: 120, useNativeDriver: true })
    ]).start(() => {
      navigation.navigate('Game', {
        categoryId: item.id,
        categoryName: item.name,
        backgroundColor: item.backgroundColor,
        resumeSaved: false
      });
      setTimeout(() => { isNavigating.current = false; }, 500);
    });
  };

  const progress = item.totalLevels > 0 ? Math.min((item.currentLevel || 1) / item.totalLevels, 1.0) : 0;

  return (
    <Animated.View style={{ width: '48%', transform: [{ scale: scaleAnim }] }}>
      <TouchableOpacity
        style={[styles.categoryCard, { backgroundColor: item.backgroundColor }, !item.isUnlocked && styles.categoryCardLocked]}
        onPress={handlePress}
        activeOpacity={1}
      >
        {!item.isUnlocked ? (
          <>
            <View style={styles.lockIconContainer}>
              <Text style={styles.lockEmoji}>🔒</Text>
            </View>
            <Text style={styles.emojiTextLocked}>{item.emoji}</Text>
            <Text style={styles.categoryNameLocked} numberOfLines={1}>{item.name}</Text>
            <View style={styles.unlockBadge}>
              <Text style={styles.unlockBadgeText}>2000 🪙</Text>
            </View>
          </>
        ) : (
          <>
            <View style={styles.levelBadge}>
              <Text style={styles.levelBadgeText}>{Math.min(item.currentLevel || 1, item.totalLevels)}/{item.totalLevels}</Text>
            </View>
            <Text style={styles.emojiText}>{item.emoji}</Text>
            <Text style={styles.categoryName} numberOfLines={1}>{item.name}</Text>
            <View style={styles.progressBarWrapper}>
              <View style={styles.progressBarBackground}>
                <View style={[styles.progressBarFill, { width: `${progress * 100}%` }]} />
              </View>
              <Text style={styles.progressText}>LEVEL {Math.min(item.currentLevel || 1, item.totalLevels)}</Text>
            </View>
          </>
        )}
      </TouchableOpacity>
    </Animated.View>
  );
};

// ─── Saved game info ─────────────────────────────────────────
type SavedGameInfo = {
  categoryId: string;
  categoryName: string;
  emoji: string;
  backgroundColor: string;
  level: number;
  timestamp: number;
};

type CustomGameInfo = {
  foundWords: string[];
  targetWords: string[];
  timerEnabled: boolean;
  timerSeconds: number;
  timerRemaining: number;
  hintsEnabled: boolean;
  timestamp: number;
};

export default function HomeScreen() {
  const navigation = useNavigation<NavigationProp>();
  const [isCoinModalVisible, setCoinModalVisible] = useState(false);
  const { coins, addCoins } = useCoins();
  const [savedGame, setSavedGame] = useState<SavedGameInfo | null>(null);
  const [savedCustom, setSavedCustom] = useState<CustomGameInfo | null>(null);
  const [sortedCategories, setSortedCategories] = useState<Category[]>(defaultCategories);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [unlockTarget, setUnlockTarget] = useState<Category | null>(null);

  // Check all categories for a saved game and pick the most recent
  // One-time Reset: Science to Level 1
  useEffect(() => {
    (async () => {
      // Science is now locked by default, but we keep this for consistency
      const raw = await AsyncStorage.getItem(`${PROGRESS_KEY_PREFIX}Science`);
      if (!raw) {
        await AsyncStorage.setItem(`${PROGRESS_KEY_PREFIX}Science`, '1');
      }
    })();
  }, []);

  const loadData = useCallback(async () => {
    // 0. Load unlocked categories
    const unlockedRaw = await AsyncStorage.getItem(UNLOCKED_CATS_KEY);
    const unlockedList: string[] = unlockedRaw ? JSON.parse(unlockedRaw) : [];

    // 1. Get progress for all categories to sort
    const categoriesWithProgress = await Promise.all(
      defaultCategories.map(async (cat) => {
        const lvlStr = await AsyncStorage.getItem(`${PROGRESS_KEY_PREFIX}${cat.id}`);
        const lvl = lvlStr ? parseInt(lvlStr, 10) : 1;
        const isUnlocked = cat.isUnlocked || unlockedList.includes(cat.id);
        return { ...cat, currentLevel: lvl, isUnlocked };
      })
    );

    // Sort: Unlocked first, then currentLevel descending, then Name ascending
    categoriesWithProgress.sort((a, b) => {
      if (a.isUnlocked !== b.isUnlocked) return a.isUnlocked ? -1 : 1;
      if (b.currentLevel !== a.currentLevel) return b.currentLevel - a.currentLevel;
      return a.name.localeCompare(b.name);
    });

    setSortedCategories(categoriesWithProgress);

    // 2. Robust Continue Logic: Prioritize LAST_CATEGORY_ID
    const lastCatId = await AsyncStorage.getItem(LAST_CATEGORY_ID_KEY);
    let prioritizedSave: SavedGameInfo | null = null;
    const allSaves: (SavedGameInfo & { timestamp: number })[] = [];

    for (const cat of defaultCategories) {
      try {
        const raw = await AsyncStorage.getItem(`${SAVE_KEY_PREFIX}${cat.id}`);
        const lvlIdx = categoriesWithProgress.findIndex(c => c.id === cat.id);
        const currentLevel = lvlIdx !== -1 ? categoriesWithProgress[lvlIdx].currentLevel : 1;

        let saveInfo: SavedGameInfo & { timestamp: number } | null = null;

        if (raw) {
          const data = JSON.parse(raw);
          if (data.level === currentLevel) {
            saveInfo = {
              categoryId: cat.id,
              categoryName: cat.name,
              emoji: cat.emoji,
              backgroundColor: cat.backgroundColor,
              level: currentLevel,
              timestamp: data.timestamp || 0
            };
          }
        }

        // If this is the last active category, we MUST show it
        if (cat.id === lastCatId) {
          prioritizedSave = saveInfo || {
            categoryId: cat.id,
            categoryName: cat.name,
            emoji: cat.emoji,
            backgroundColor: cat.backgroundColor,
            level: currentLevel,
            timestamp: 0 // Fallback if no real save exists
          };
        } else if (saveInfo) {
          allSaves.push(saveInfo);
        }
      } catch { }
    }

    // 3. Check for Custom Game Save
    let finalSavedCustom: CustomGameInfo | null = null;
    try {
      const customRaw = await AsyncStorage.getItem(CUSTOM_SAVE_KEY);
      if (customRaw) {
        finalSavedCustom = JSON.parse(customRaw);
      }
    } catch { }

    // 4. Determine which one to show based on last active mode
    const lastMode = await AsyncStorage.getItem(LAST_MODE_KEY);

    if (lastMode === 'custom' && finalSavedCustom) {
      setSavedCustom(finalSavedCustom);
      setSavedGame(null);
    } else {
      // Prioritize category if it was the last mode, or if no custom save exists
      setSavedCustom(null);
      if (prioritizedSave) {
        setSavedGame(prioritizedSave);
      } else if (allSaves.length > 0) {
        setSavedGame(allSaves[0]);
      } else {
        setSavedGame(null);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleContinue = () => {
    if (!savedGame) return;
    navigation.navigate('Game', {
      categoryId: savedGame.categoryId,
      categoryName: savedGame.categoryName,
      backgroundColor: savedGame.backgroundColor,
      resumeSaved: true,
    });
  };

  const handleContinueCustom = () => {
    if (!savedCustom) return;
    navigation.navigate('CustomGame', {
      words: [],
      gridSize: 8,
      timerEnabled: savedCustom.timerEnabled,
      timerSeconds: savedCustom.timerSeconds,
      hintsEnabled: savedCustom.hintsEnabled ?? true,
      resumeSaved: true,
    });
  };

  const handleUnlockCategory = (cat: Category) => {
    setUnlockTarget(cat);
  };

  const confirmUnlock = async () => {
    if (!unlockTarget) return;

    const success = spendCoins(2000);
    if (success) {
      const unlockedRaw = await AsyncStorage.getItem(UNLOCKED_CATS_KEY);
      const unlockedList: string[] = unlockedRaw ? JSON.parse(unlockedRaw) : [];
      if (!unlockedList.includes(unlockTarget.id)) {
        unlockedList.push(unlockTarget.id);
        await AsyncStorage.setItem(UNLOCKED_CATS_KEY, JSON.stringify(unlockedList));
        setUnlockTarget(null);
        loadData();
      }
    } else {
      setUnlockTarget(null);
      setCoinModalVisible(true);
    }
  };

  const { spendCoins } = useCoins();

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>

        {/* HEADER */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            style={styles.menuBtn}
            onPress={() => setIsDrawerOpen(true)}
            activeOpacity={0.7}
          >
            <Text style={styles.menuIcon}>☰</Text>
          </TouchableOpacity>
          <Text style={styles.title}>WORD SEARCH</Text>
          <View style={styles.coinPill}>
            <Text style={styles.coinEmojiOverlap}>🪙</Text>
            <Text style={styles.coinAmount}>{coins ?? 0}</Text>
            <TouchableOpacity
              style={styles.plusOverlayBtn}
              onPress={() => setCoinModalVisible(true)}
              activeOpacity={0.7}
            >
              <Text style={styles.plusIconText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* CUSTOM PUZZLE BUTTON */}
        <TouchableOpacity
          style={styles.customBtn}
          activeOpacity={0.88}
          onPress={() => navigation.navigate('CustomPuzzle')}
        >
          <View style={styles.customEmojiContainer}>
            <Text style={styles.customEmoji}>🧩</Text>
          </View>
          <View style={styles.customBtnTextCol}>
            <Text style={styles.customBtnTitle}>Create Custom Puzzle</Text>
            <Text style={styles.customBtnSub}>Build your own word search</Text>
          </View>
        </TouchableOpacity>

        {/* CATEGORIES */}
        <View style={styles.gridSection}>
          <Text style={styles.sectionLabel}>CHOOSE A CATEGORY</Text>
          <FlatList
            data={sortedCategories}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => <CategoryCard item={item} onUnlock={handleUnlockCategory} />}
            numColumns={2}
            scrollEnabled={true}
            columnWrapperStyle={styles.columnWrapper}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
          />
        </View>

        {/* Floating Bottom Sticky Module */}
        {savedGame && (() => {
          const catRef = defaultCategories.find(c => c.id === savedGame.categoryId);
          const totalLvl = catRef ? catRef.totalLevels : TOTAL_LEVELS;
          const progressPct = Math.min((savedGame.level / totalLvl) * 100, 100);

          return (
            <TouchableOpacity style={styles.floatingBannerContainer} onPress={handleContinue} activeOpacity={0.95}>
              <View style={styles.floatingInfoLeft}>
                <View style={styles.floatingEmojiContainer}>
                  <Text style={styles.floatingEmoji}>{savedGame.emoji}</Text>
                </View>
                <View style={styles.floatingTextCol}>
                  <Text style={styles.floatingTitle}>{savedGame.categoryName}</Text>
                  <Text style={styles.floatingLvlText}>{Math.min(savedGame.level, totalLvl)} / {totalLvl}</Text>
                  <View style={styles.floatingProgressBarBg}>
                    <View style={[styles.floatingProgressBarFill, { width: `${progressPct}%`, backgroundColor: '#48BB78' }]} />
                  </View>
                </View>
              </View>
              <View style={styles.floatingRightAction}>
                <Text style={[styles.continueText, { color: '#48BB78' }]}>CONTINUE</Text>
                <View style={[styles.floatingPlayBtn, { backgroundColor: '#48BB78' }]}>
                  <Text style={styles.floatingPlayIcon}>▶</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        })()}

        {savedCustom && (() => {
          const progressPct = savedCustom.targetWords.length > 0 ? (savedCustom.foundWords.length / savedCustom.targetWords.length) * 100 : 0;

          return (
            <TouchableOpacity
              style={[
                styles.floatingBannerContainer,
                {
                  backgroundColor: '#F0F7FA',
                  borderColor: '#478ed0',
                  borderBottomColor: '#3182CE',
                  shadowColor: '#478ed0'
                }
              ]}
              onPress={handleContinueCustom}
              activeOpacity={0.95}
            >
              <View style={styles.floatingInfoLeft}>
                <View style={[styles.floatingEmojiContainer, { backgroundColor: 'rgba(71, 142, 208, 0.15)' }]}>
                  <Text style={styles.floatingEmoji}>🧩</Text>
                </View>
                <View style={styles.floatingTextCol}>
                  <Text style={[styles.floatingTitle, { fontSize: 15 }]} numberOfLines={1}>Custom Game</Text>
                  <Text style={styles.floatingLvlText}>{savedCustom.foundWords.length} / {savedCustom.targetWords.length} Words</Text>
                  <View style={styles.floatingProgressBarBg}>
                    <View style={[styles.floatingProgressBarFill, { width: `${progressPct}%`, backgroundColor: '#478ed0' }]} />
                  </View>
                </View>
              </View>
              <View style={styles.floatingRightAction}>
                <Text style={[styles.continueText, { color: '#478ed0' }]}>CONTINUE</Text>
                <View style={[styles.floatingPlayBtn, { backgroundColor: '#478ed0' }]}>
                  <Text style={styles.floatingPlayIcon}>▶</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        })()}

        {/* COIN MODAL */}
        <Modal
          animationType="fade"
          transparent={true}
          visible={isCoinModalVisible}
          onRequestClose={() => setCoinModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalEmoji}>🪙</Text>
              <Text style={styles.modalTitle}>Get More Coins!</Text>
              <Text style={styles.modalText}>Watch a short ad to earn extra coins for hints or to unlock categories.</Text>
              <TouchableOpacity style={styles.watchAdButton} onPress={() => { addCoins(100); setCoinModalVisible(false); }}>
                <Text style={styles.watchAdButtonText}>Watch Ad (+100 🪙)</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.closeButton} onPress={() => setCoinModalVisible(false)}>
                <Text style={styles.closeButtonText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* UNLOCK MODAL */}
        <Modal
          animationType="fade"
          transparent={true}
          visible={!!unlockTarget}
          onRequestClose={() => setUnlockTarget(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalEmoji}>{unlockTarget?.emoji}</Text>
              <Text style={styles.modalTitle}>{unlockTarget?.name}</Text>
              <View style={{ height: 7 }} />

              <View style={styles.unlockCostRow}>
                <Text style={styles.costLabel}>Cost:</Text>
                <Text style={styles.costValue}>2000 🪙</Text>
              </View>

              {coins < 2000 && (
                <Text style={[styles.lowCoinsText, { marginTop: -10, marginBottom: 10 }]}>
                  Need {2000 - coins} 🪙 more
                </Text>
              )}

              {coins >= 2000 ? (
                <TouchableOpacity style={styles.unlockConfirmBtn} onPress={confirmUnlock}>
                  <Text style={styles.unlockConfirmBtnText}>UNLOCK NOW</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity style={styles.watchAdButton} onPress={() => { setUnlockTarget(null); setCoinModalVisible(true); }}>
                  <Text style={styles.watchAdButtonText}>GET MORE COINS</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity style={styles.closeButton} onPress={() => setUnlockTarget(null)}>
                <Text style={styles.closeButtonText}>Maybe Later</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* DRAWER */}
        <Drawer
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          onProgressReset={loadData}
        />
      </View>
    </SafeAreaView>
  );
}

