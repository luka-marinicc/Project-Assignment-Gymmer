import { router, useLocalSearchParams, useNavigation } from 'expo-router';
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
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [searchAttempt, setSearchAttempt] = useState(0);

  const foodError = selectedFood ? null : 'Select a food first.';
  const quantityError = getQuantityError(quantityG);
  const manualFoodErrors = getManualFoodErrors(manualFood);

  const navigation = useNavigation();
  const { mealType } = useLocalSearchParams<{
    mealType: MealType;
  }>();

  async function submit(action: () => Promise<void>, errorMessage: string) {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      await action();
    } catch {
      setSubmitError(errorMessage);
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
      setPhotoError(null);

      const recognition = await recognizeFoodImage(imageUri);

      if (recognition.predictions.length === 0) {
        setPhotoError('No food was recognized in the photo. Try another photo or search by name.');
        return;
      }

      const candidates = recognition.predictions.flatMap((prediction) => prediction.candidates);

      setFoods(candidates.slice(0, 8));
      setSelectedFood(null);
      setIsRecognitionResult(true);
      setQuery(recognition.predictions.map((prediction) => prediction.label).join(', '));
      setSearchError(null);
    } catch {
      setPhotoError('Could not recognize the photo. Try again or search by name.');
    } finally {
      setIsRecognizingFood(false);
    }
  }

  async function pickImage(launch: () => Promise<ImagePicker.ImagePickerResult>) {
    let result;
    try {
      result = await launch();
    } catch {
      setPhotoError('Could not open the photo. Try again or search by name.');
      return;
    }

    if (result.canceled) return;

    await recognizeFoodFromImageUri(result.assets[0].uri);
  }

  async function handlePickFoodImage() {
    await pickImage(() =>
      ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      })
    );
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

    // The Android back button can close this screen while the request runs.
    if (navigation.isFocused()) router.back();
  }

  async function handleTakeFoodPhoto() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      setPhotoError('Allow camera access in your phone settings to take a photo.');
      return;
    }

    await pickImage(() =>
      ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.8,
      })
    );
  }

  useEffect(() => {
    setSearchError(null);

    if (selectedFood || isRecognitionResult) {
      setIsSearching(false);
      return;
    }

    if (query.trim().length < 2) {
      setFoods([]);
      setIsSearching(false);
      return;
    }

    let isOutdated = false; // a slow response must not replace the results of a newer search
    setIsSearching(true);

    const timeout = setTimeout(async () => {
      try {
        const results = await searchFoods({
          query: query.trim(),
          limit: 8,
          skip: 0,
        });

        if (!isOutdated) setFoods(results);
      } catch {
        if (isOutdated) return;
        setFoods([]);
        setSearchError('Could not search foods. Check your connection.');
      } finally {
        if (!isOutdated) setIsSearching(false);
      }
    }, 400);

    return () => {
      isOutdated = true;
      clearTimeout(timeout);
    };
  }, [query, selectedFood, isRecognitionResult, searchAttempt]);

  const showFallbackActions =
    query.trim().length >= 2 &&
    !isSearching &&
    !isRecognizingFood &&
    !searchError &&
    foods.length === 0 &&
    !selectedFood;

  return (
    <View className="flex-1 justify-center bg-black/40 px-4 pb-8">
      <TouchableOpacity
        activeOpacity={1}
        onPress={() => router.back()}
        disabled={isSubmitting}
        accessibilityRole="button"
        accessibilityLabel="Close food entry"
        className="absolute inset-0"
      />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {/* Not accessible itself, so that screen readers can reach the form inside. */}
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View className="rounded-3xl bg-white p-6 shadow-lg">
            {isCreatingFood ? (
              <ManualFoodForm
                values={manualFood}
                onChange={setManualFood}
                onBack={() => {
                  setSubmitError(null);
                  setIsCreatingFood(false);
                }}
                errors={showManualFoodErrors ? manualFoodErrors : {}}
                isSubmitting={isSubmitting}
                submitError={submitError}
                onCreate={() =>
                  submit(handleCreateManualFood, 'Could not create the food. Try again.')
                }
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
                searchError={searchError}
                photoError={photoError}
                submitError={submitError}
                onRetrySearch={() => setSearchAttempt((attempt) => attempt + 1)}
                onQueryChange={(value) => {
                  setPhotoError(null);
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
                onCreateFoodManually={() => {
                  setSubmitError(null);
                  setIsCreatingFood(true);
                }}
                onCreateEntry={() =>
                  submit(handleCreateEntry, 'Could not save the entry. Try again.')
                }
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
