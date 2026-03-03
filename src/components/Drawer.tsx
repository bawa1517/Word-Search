import React, { useState, useEffect, useRef } from 'react';
import {
    StyleSheet,
    View,
    Text,
    TouchableOpacity,
    Animated,
    Dimensions,
    Modal,
    BackHandler,
    Platform,
    Alert,
    ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { defaultCategories } from '../data/categories';
import { Ionicons } from '@expo/vector-icons'; // We have expo/vector-icons

const { width, height } = Dimensions.get('window');
const DRAWER_WIDTH = Math.min(width * 0.75, 320); // Max width of 320
const SAVE_KEY_PREFIX = '@WordSearch_SavedGame_';
const PROGRESS_KEY_PREFIX = '@WordSearch_CatProgress_';
const LAST_CATEGORY_ID_KEY = '@WordSearch_LastActiveCat';

interface DrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onProgressReset: () => void;
}

export default function Drawer({ isOpen, onClose, onProgressReset }: DrawerProps) {
    const slideAnim = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [selectedCatId, setSelectedCatId] = useState<string | null>(null); // null means 'All Categories'

    useEffect(() => {
        if (isOpen) {
            Animated.timing(slideAnim, {
                toValue: 0,
                duration: 250,
                useNativeDriver: true,
            }).start();
        } else {
            Animated.timing(slideAnim, {
                toValue: -DRAWER_WIDTH,
                duration: 200,
                useNativeDriver: true,
            }).start();
            setTimeout(() => setDropdownOpen(false), 200); // Close dropdown when drawer closes
        }
    }, [isOpen, slideAnim]);

    const handleResetConfirm = async () => {
        try {
            if (selectedCatId === null) {
                // Reset everything
                const keysToRemove = [LAST_CATEGORY_ID_KEY];
                for (const cat of defaultCategories) {
                    keysToRemove.push(`${SAVE_KEY_PREFIX}${cat.id}`);
                    keysToRemove.push(`${PROGRESS_KEY_PREFIX}${cat.id}`);
                }
                await AsyncStorage.multiRemove(keysToRemove);
            } else {
                // Reset single category
                await AsyncStorage.multiRemove([
                    `${SAVE_KEY_PREFIX}${selectedCatId}`,
                    `${PROGRESS_KEY_PREFIX}${selectedCatId}`
                ]);

                // If it was the last active category, clear that too so the Continue banner disappears
                const lastActive = await AsyncStorage.getItem(LAST_CATEGORY_ID_KEY);
                if (lastActive === selectedCatId) {
                    await AsyncStorage.removeItem(LAST_CATEGORY_ID_KEY);
                }
            }

            onProgressReset();

            Alert.alert(
                "Progress Reset",
                selectedCatId === null ? "All categories have been reset." : "Category progress has been reset."
            );

        } catch (e) {
            console.error("Failed to reset progress", e);
        }
    };

    const handleResetPress = () => {
        Alert.alert(
            "Confirm Reset",
            `Are you sure you want to reset progress for ${selectedCatId === null ? 'All Categories' : defaultCategories.find(c => c.id === selectedCatId)?.name}? This cannot be undone.`,
            [
                { text: "Cancel", style: "cancel" },
                { text: "Reset", style: "destructive", onPress: handleResetConfirm }
            ]
        );
    };



    if (!isOpen) {
        return null;
    }

    const selectedName = selectedCatId === null
        ? "All Categories"
        : defaultCategories.find(c => c.id === selectedCatId)?.name || 'Unknown';

    return (
        <Modal visible={isOpen} transparent animationType="none" onRequestClose={onClose}>
            <View style={styles.overlayContainer}>
                {/* Backdrop */}
                <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

                {/* Slide-out Drawer */}
                <Animated.View style={[styles.drawer, { transform: [{ translateX: slideAnim }] }]}>
                    <View style={styles.drawerHeader}>
                        <Text style={styles.drawerTitle}>SETTINGS</Text>
                        <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                            <Text style={styles.closeBtnText}>✕</Text>
                        </TouchableOpacity>
                    </View>

                    <ScrollView style={styles.drawerContent} showsVerticalScrollIndicator={false}>
                        {/* Reset Progress Section */}
                        <View style={styles.section}>
                            <Text style={styles.sectionTitle}>Reset Progress</Text>

                            {/* Custom Dropdown */}
                            <TouchableOpacity
                                style={styles.dropdownBtn}
                                onPress={() => setDropdownOpen(!dropdownOpen)}
                                activeOpacity={0.8}
                            >
                                <Text style={styles.dropdownValue}>{selectedName}</Text>
                                <Text style={styles.dropdownIcon}>{dropdownOpen ? '▲' : '▼'}</Text>
                            </TouchableOpacity>

                            {dropdownOpen && (
                                <View style={styles.dropdownList}>
                                    <ScrollView nestedScrollEnabled style={{ maxHeight: 180 }}>
                                        <TouchableOpacity
                                            style={[styles.dropdownItem, selectedCatId === null && styles.dropdownItemActive]}
                                            onPress={() => { setSelectedCatId(null); setDropdownOpen(false); }}
                                        >
                                            <Text style={selectedCatId === null ? styles.dropdownItemTextActive : styles.dropdownItemText}>All Categories</Text>
                                        </TouchableOpacity>
                                        {defaultCategories.map(cat => (
                                            <TouchableOpacity
                                                key={cat.id}
                                                style={[styles.dropdownItem, selectedCatId === cat.id && styles.dropdownItemActive]}
                                                onPress={() => { setSelectedCatId(cat.id); setDropdownOpen(false); }}
                                            >
                                                <Text style={selectedCatId === cat.id ? styles.dropdownItemTextActive : styles.dropdownItemText}>{cat.emoji}  {cat.name}</Text>
                                            </TouchableOpacity>
                                        ))}
                                    </ScrollView>
                                </View>
                            )}

                            <TouchableOpacity
                                style={[styles.actionBtn, styles.dangerBtn]}
                                onPress={handleResetPress}
                                activeOpacity={0.8}
                            >
                                <Text style={styles.dangerBtnText}>WIPE PROGRESS</Text>
                            </TouchableOpacity>
                        </View>
                    </ScrollView>

                </Animated.View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlayContainer: { flex: 1, flexDirection: 'row' },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
    drawer: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        width: DRAWER_WIDTH,
        backgroundColor: '#F7FAFC',
        borderTopRightRadius: 20,
        borderBottomRightRadius: 20,
        shadowColor: '#000',
        shadowOffset: { width: 5, height: 0 },
        shadowOpacity: 0.15,
        shadowRadius: 10,
        elevation: 10,
        display: 'flex',
        flexDirection: 'column',
    },
    drawerHeader: {
        paddingTop: Platform.OS === 'android' ? 40 : 50,
        paddingBottom: 20,
        paddingHorizontal: 20,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottomWidth: 1,
        borderBottomColor: '#E2E8F0',
        backgroundColor: '#FFF',
        borderTopRightRadius: 20,
    },
    drawerTitle: { fontFamily: 'Cartoonish', fontSize: 24, color: '#2D3748' },
    closeBtn: { padding: 4 },
    closeBtnText: { fontSize: 22, fontWeight: '700', color: '#A0AEC0' },
    drawerContent: { flex: 1, paddingHorizontal: 20, paddingTop: 20 },
    section: {
        marginBottom: 30,
        backgroundColor: '#FFF',
        padding: 16,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2,
        elevation: 1,
    },
    sectionTitle: { fontFamily: 'Cartoonish', fontSize: 18, color: '#4A5568', marginBottom: 12 },
    dropdownBtn: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        backgroundColor: '#EDF2F7',
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderRadius: 12,
        marginBottom: 12,
    },
    dropdownValue: { fontSize: 16, fontWeight: '600', color: '#2D3748' },
    dropdownIcon: { fontSize: 14, color: '#718096' },
    dropdownList: {
        backgroundColor: '#FFF',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#E2E8F0',
        marginBottom: 16,
        overflow: 'hidden',
    },
    dropdownItem: {
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: '#EDF2F7',
    },
    dropdownItemActive: { backgroundColor: '#EBF4FF' },
    dropdownItemText: { fontSize: 15, fontWeight: '500', color: '#4A5568' },
    dropdownItemTextActive: { fontSize: 15, fontWeight: '700', color: '#3182CE' },
    actionBtn: {
        paddingVertical: 14,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dangerBtn: { backgroundColor: '#FFF5F5', borderWidth: 1.5, borderColor: '#FEB2B2' },
    dangerBtnText: { fontFamily: 'Cartoonish', fontSize: 16, color: '#E53E3E', letterSpacing: 1 },
});
