import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import FoodEntrySearchForm from 'components/food-entry/FoodEntrySearchForm';
import ManualFoodForm from 'components/food-entry/ManualFoodForm';
import { createFood, searchFoods } from 'lib/food';
import { Food } from 'types/food';
import { MealType } from 'types/food-entry';
import { createFoodEntry } from 'lib/food-entry';
import { recognizeFoodImage } from 'lib/food-recognition';
import { getManualFoodErrors, getQuantityError, parseDecimal } from 'utils/food-input';

export default function FoodEntryModal() {
  const [query, setQuery] = useState('');
  const [foods, setFoods] = useState<Food[]>([]);
  const [selectedFood, setSelectedFood] = useState<Food | null>(null);
  const [quantityG, setQuantityG] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isCreatingFood, setIsCreatingFood] = useState(false);
  const [isRecognizingFood, setIsRecognizingFood] = useState(false);
  const [isRecognitionResult, setIsRecognitionResult] = useState(false);
  const [manualFood, setManualFood] = useState({
    name: '',
    brand: '',
    calories_per_100g: '',
    protein_g_per_100g: '',
    carbs_g_per_100g: '',
    fat_g_per_100g: '',
  });

  const [showEntryErrors, setShowEntryErrors] = useState(false);
  const [showManualFoodErrors, setShowManualFoodErrors] = useState(false);
  const isSubmittingRef = useRef(false); // blocks a second tap before the button is disabled
  const [isSubmitting, setIsSubmitting] = useState(false);

  const foodError = selectedFood ? null : 'Select a food first.';
  const quantityError = getQuantityError(quantityG);
  const manualFoodErrors = getManualFoodErrors(manualFood);

  const { mealType } = useLocalSearchParams<{
    mealType: MealType;
  }>();

  async function submit(action: () => Promise<void>) {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      await action();
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleCreateManualFood() {
    if (Object.keys(manualFoodErrors).length > 0) {
      setShowManualFoodErrors(true);
      return;
    }

    const createdFood = await createFood({
      name: manualFood.name.trim(),
      brand: manualFood.brand.trim() || undefined,
      calories_per_100g: parseDecimal(manualFood.calories_per_100g),
      protein_g_per_100g: parseDecimal(manualFood.protein_g_per_100g),
      carbs_g_per_100g: parseDecimal(manualFood.carbs_g_per_100g),
      fat_g_per_100g: parseDecimal(manualFood.fat_g_per_100g),
    });

    setSelectedFood(createdFood);
    setQuery(createdFood.name);
    setIsCreatingFood(false);
  }

  async function recognizeFoodFromImageUri(imageUri: string) {
    try {
      setIsRecognizingFood(true);

      const recognition = await recognizeFoodImage(imageUri);

      const candidates = recognition.predictions.flatMap((prediction) => prediction.candidates);

      setFoods(candidates.slice(0, 8));
      setSelectedFood(null);
      setIsRecognitionResult(true);
      setQuery(recognition.predictions.map((prediction) => prediction.label).join(', '));
    } catch {
      setFoods([]);
    } finally {
      setIsRecognizingFood(false);
    }
  }

  async function handlePickFoodImage() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (result.canceled) return;

    await recognizeFoodFromImageUri(result.assets[0].uri);
  }

  async function handleCreateEntry() {
    if (!selectedFood || quantityError) {
      setShowEntryErrors(true);
      return;
    }

    await createFoodEntry({
      food_id: selectedFood.id,
      quantity_g: parseDecimal(quantityG),
      meal_type: mealType ?? 'unspecified',
      consumed_at: new Date().toISOString(),
    });

    router.back();
  }

  async function handleTakeFoodPhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });

    if (result.canceled) return;

    await recognizeFoodFromImageUri(result.assets[0].uri);
  }

  useEffect(() => {
    if (selectedFood || isRecognitionResult) {
      return;
    }

    if (query.trim().length < 2) {
      setFoods([]);
      return;
    }

    const timeout = setTimeout(async () => {
      try {
        setIsSearching(true);

        const results = await searchFoods({
          query: query.trim(),
          limit: 8,
          skip: 0,
        });

        setFoods(results);
      } catch {
        setFoods([]);
      } finally {
        setIsSearching(false);
      }
    }, 400);

    return () => clearTimeout(timeout);
  }, [query, selectedFood, isRecognitionResult]);

  const showFallbackActions =
    query.trim().length >= 2 && !isSearching && foods.length === 0 && !selectedFood;

  return (
    <View className="flex-1 justify-center bg-black/40 px-4 pb-8">
      <TouchableOpacity
        activeOpacity={1}
        onPress={() => router.back()}
        className="absolute inset-0"
      />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View className="rounded-3xl bg-white p-6 shadow-lg">
            {isCreatingFood ? (
              <ManualFoodForm
                values={manualFood}
                onChange={setManualFood}
                onBack={() => setIsCreatingFood(false)}
                errors={showManualFoodErrors ? manualFoodErrors : {}}
                isSubmitting={isSubmitting}
                onCreate={() => submit(handleCreateManualFood)}
              />
            ) : (
              <FoodEntrySearchForm
                mealType={mealType ?? 'unspecified'}
                query={query}
                foods={foods}
                selectedFood={selectedFood}
                quantityG={quantityG}
                foodError={showEntryErrors ? foodError : null}
                quantityError={showEntryErrors && selectedFood ? quantityError : null}
                isSubmitting={isSubmitting}
                isSearching={isSearching}
                isRecognizingFood={isRecognizingFood}
                showFallbackActions={showFallbackActions}
                onQueryChange={(value) => {
                  setIsRecognitionResult(false);
                  setQuery(value);
                  setSelectedFood(null);
                }}
                onSelectFood={(food) => {
                  setIsRecognitionResult(false);
                  setSelectedFood(food);
                  setQuery(food.name);
                  setFoods([]);
                }}
                onQuantityChange={setQuantityG}
                onCreateFoodManually={() => setIsCreatingFood(true)}
                onCreateEntry={() => submit(handleCreateEntry)}
                onPickFoodImage={handlePickFoodImage}
                onTakeFoodPhoto={handleTakeFoodPhoto}
              />
            )}
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </View>
  );
}
