import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Search, X, AlertCircle } from 'lucide-react';
import Dialog from '../ui/Dialog';
import { API_BASE_URL } from '../../config/api';
import { NETWORK_ERROR, getApiErrorMessage } from '../../lib/apiErrors';

export default function AddFoodModal({ isOpen, onClose, mealType, selectedDate, onFoodAdded, onSessionExpired }) {
  const [mode, setMode] = useState('search');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchStatus, setSearchStatus] = useState('idle');
  const [searchError, setSearchError] = useState(null);
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [selectedFood, setSelectedFood] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [newFood, setNewFood] = useState({ name: '', calories: '', protein: '', carbs: '', fat: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const resetForm = () => {
    setSearchQuery('');
    setSearchResults([]);
    setSelectedFood(null);
    setMode('search');
    setError(null);
    setQuantity('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : 'unset';
    return () => { document.body.style.overflow = 'unset'; };
  }, [isOpen]);

  const getHeaders = () => ({
    "Authorization": `Bearer ${localStorage.getItem('access_token')}`,
    "Content-Type": "application/json"
  });

  useEffect(() => {
    setSearchResults([]);
    setSearchError(null);

    if (mode !== 'search' || searchQuery.length <= 2) {
      setSearchStatus('idle');
      return;
    }

    let cancelled = false;
    setSearchStatus('loading');

    const delay = setTimeout(async () => {
      try {
        const res = await fetch(
          `${API_BASE_URL}/foods?query=${encodeURIComponent(searchQuery)}&limit=20`,
          { headers: getHeaders() }
        );
        const data = res.ok ? await res.json() : null;
        const message = res.ok ? null : await getApiErrorMessage(res);
        if (cancelled) return;

        if (res.ok) {
          setSearchResults(Array.isArray(data) ? data : (data.items || data.data || []));
          setSearchStatus('done');
        } else {
          setSearchError(message);
          setSearchStatus('error');
        }
      } catch (err) {
        if (cancelled) return;
        console.error("Search error:", err);
        setSearchError(NETWORK_ERROR);
        setSearchStatus('error');
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(delay);
    };
  }, [searchQuery, mode, searchAttempt]);

  const handleSubmitEntry = async () => {
    if (!quantity || quantity <= 0) {
      setError("Please enter a valid quantity in grams.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/users/me/food-entries`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          food_id: selectedFood.id,
          meal_type: mealType,
          quantity_g: parseFloat(quantity),
          consumed_at: `${selectedDate}T12:00:00.000Z`
        })
      });
      if (res.ok) {
        onFoodAdded();
        handleClose();
      } else if (res.status === 401) {
        onSessionExpired();
      } else { setError(await getApiErrorMessage(res)); }
    } catch (err) { 
      console.error(err);
      setError(NETWORK_ERROR); 
    }
    finally { setLoading(false); }
  };

  const handleCreateFood = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/foods`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          name: newFood.name,
          calories_100g: parseFloat(newFood.calories),
          protein_100g: parseFloat(newFood.protein),
          carbs_100g: parseFloat(newFood.carbs),
          fat_100g: parseFloat(newFood.fat)
        })
      });
      if (res.ok) {
        const createdFood = await res.json();
        setSelectedFood(createdFood);
        setMode('search');
        setNewFood({ name: '', calories: '', protein: '', carbs: '', fat: '' });
      } else if (res.status === 401) {
        onSessionExpired();
      } else { setError(await getApiErrorMessage(res)); }
    } catch { setError(NETWORK_ERROR); }
    finally { setLoading(false); }
  };

  if (!isOpen) return null;

  return (
    <Dialog label={`Add to ${mealType}`} onClose={handleClose}>
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20, scale: 0.95 }} 
          animate={{ opacity: 1, y: 0, scale: 1 }} 
          exit={{ opacity: 0, y: 20, scale: 0.95 }}
          className="bg-white border border-line rounded-2xl w-full max-w-lg max-h-full overflow-y-auto p-6 md:p-8 shadow-2xl relative font-sans text-text"
        >
          <button onClick={handleClose} aria-label="Close" className="absolute top-4 right-4 text-text-muted hover:text-text transition-colors cursor-pointer bg-background p-3 rounded-full">
            <X className="h-5 w-5" />
          </button>
  
          <h2 className="text-xl font-bold mb-6 capitalize">Add to {mealType}</h2>
  
          {error && (
            <div role="alert" className="mb-4 text-danger-text bg-danger-soft border border-danger/30 p-3 rounded-xl text-sm flex items-center gap-2">
              <AlertCircle className="h-4 w-4"/>{error}
            </div>
          )}
  
          {mode === 'search' ? (
            <div className="space-y-5">
              {!selectedFood ? (
                <>
                  <div className="relative">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-text-muted" />
                    <input 
                      type="text" 
                      aria-label="Search foods"
                      autoFocus
                      data-autofocus
                      placeholder="Search foods (e.g. Banana)..." 
                      value={searchQuery} 
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        if (e.target.value.trim().length <= 2) setSearchResults([]);
                      }} 
                      className="w-full bg-white border border-control rounded-xl py-3 pl-11 pr-4 text-sm text-text outline-none focus:border-accent focus:ring-1 focus:ring-accent transition-all shadow-sm" 
                    />
                  </div>
                  
                  <p role="status" className="sr-only">
                  
                    {searchStatus === 'loading' && 'Searching...'}
                  
                    {searchStatus === 'done' && `${searchResults.length || 'No'} foods found.`}
                  
                  </p>
                  
                  <div className="max-h-64 overflow-y-auto space-y-2 pr-2 custom-scrollbar">
                    {searchResults.map(food => (
                      <button key={food.id} onClick={() => setSelectedFood(food)} className="w-full text-left p-4 rounded-2xl bg-white border border-line hover:border-accent hover:shadow-sm transition-all cursor-pointer flex justify-between items-center group">
                        <span className="text-sm font-medium group-hover:text-accent-text transition-colors">{food.name}</span>
                        <span className="text-text-muted text-xs bg-background px-2 py-1 rounded-lg">{food.calories_100g} kcal / 100g</span>
                      </button>
                    ))}
                    {searchStatus === 'loading' && (
                      <div className="text-center py-6 text-text-muted text-sm">Searching...</div>
                    )}
                    {searchStatus === 'error' && (
                      <div role="alert" className="text-center py-6 text-sm text-danger-text">
                        <p>{searchError}</p>
                        <button type="button" onClick={() => setSearchAttempt((attempt) => attempt + 1)} className="mt-2 min-h-6 font-semibold text-text underline cursor-pointer">Try again</button>
                      </div>
                    )}
                    {searchStatus === 'done' && searchResults.length === 0 && (
                      <div className="text-center py-6 text-text-muted text-sm">No foods found.</div>
                    )}
                  </div>
  
                  <div className="text-center pt-4 border-t border-line">
                    <p className="text-xs text-text-muted mb-2">Can't find your food?</p>
                    <button onClick={() => setMode('create')} className="min-h-11 px-3 text-sm text-accent-text font-semibold hover:text-text transition-colors cursor-pointer">Create it manually</button>
                  </div>
                </>
              ) : (
                <div className="space-y-5">
                  <div className="p-5 bg-success-soft rounded-2xl border border-accent/20 text-center">
                    <h3 className="text-accent-text text-xl font-bold">{selectedFood.name}</h3>
                    <p className="text-accent-text text-sm mt-1">{selectedFood.calories_100g} kcal per 100g</p>
                  </div>
                  
                  <div>
                    <label htmlFor="food-quantity" className="text-xs text-text-muted font-semibold uppercase tracking-wider ml-1">Quantity (grams)</label>
                    <input id="food-quantity" type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="e.g. 150" autoFocus className="w-full mt-2 bg-white border border-control rounded-xl py-3 px-4 outline-none focus:border-accent focus:ring-1 focus:ring-accent text-center text-lg font-bold shadow-sm" />
                  </div>
  
                  <div className="flex gap-3 mt-8">
                    <button onClick={() => setSelectedFood(null)} className="flex-1 py-3 rounded-xl border border-line text-text hover:bg-background cursor-pointer text-sm font-medium transition-colors">Back</button>
                    <button onClick={handleSubmitEntry} disabled={loading} className="flex-1 py-3 rounded-xl bg-accent text-text font-bold hover:bg-accent-light cursor-pointer text-sm disabled:opacity-50 transition-colors shadow-sm">
                      {loading ? 'Adding...' : 'Add Food'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleCreateFood} className="space-y-4">
               <div>
                <label htmlFor="food-name" className="text-xs text-text-muted font-medium">Food Name</label>
                <input id="food-name" autoFocus type="text" required value={newFood.name} onChange={(e) => setNewFood({...newFood, name: e.target.value})} className="w-full mt-1 bg-white border border-control rounded-xl py-2.5 px-4 text-sm focus:border-accent focus:ring-1 focus:ring-accent outline-none shadow-sm" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="food-calories" className="text-xs text-text-muted font-medium">Calories (/100g)</label>
                  <input id="food-calories" type="number" required value={newFood.calories} onChange={(e) => setNewFood({...newFood, calories: e.target.value})} className="w-full mt-1 bg-white border border-control rounded-xl py-2.5 px-4 text-sm focus:border-accent focus:ring-1 focus:ring-accent outline-none shadow-sm" />
                </div>
                <div>
                  <label htmlFor="food-protein" className="text-xs text-text-muted font-medium">Protein (g)</label>
                  <input id="food-protein" type="number" step="0.1" required value={newFood.protein} onChange={(e) => setNewFood({...newFood, protein: e.target.value})} className="w-full mt-1 bg-white border border-control rounded-xl py-2.5 px-4 text-sm focus:border-accent focus:ring-1 focus:ring-accent outline-none shadow-sm" />
                </div>
                <div>
                  <label htmlFor="food-carbs" className="text-xs text-text-muted font-medium">Carbs (g)</label>
                  <input id="food-carbs" type="number" step="0.1" required value={newFood.carbs} onChange={(e) => setNewFood({...newFood, carbs: e.target.value})} className="w-full mt-1 bg-white border border-control rounded-xl py-2.5 px-4 text-sm focus:border-accent focus:ring-1 focus:ring-accent outline-none shadow-sm" />
                </div>
                <div>
                  <label htmlFor="food-fat" className="text-xs text-text-muted font-medium">Fat (g)</label>
                  <input id="food-fat" type="number" step="0.1" required value={newFood.fat} onChange={(e) => setNewFood({...newFood, fat: e.target.value})} className="w-full mt-1 bg-white border border-control rounded-xl py-2.5 px-4 text-sm focus:border-accent focus:ring-1 focus:ring-accent outline-none shadow-sm" />
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button type="button" onClick={() => setMode('search')} className="flex-1 py-3 rounded-xl border border-line text-text hover:bg-background cursor-pointer text-sm font-medium">Cancel</button>
                <button type="submit" disabled={loading} className="flex-1 py-3 rounded-xl bg-accent text-text font-bold hover:bg-accent-light cursor-pointer text-sm disabled:opacity-50 shadow-sm">
                  {loading ? 'Creating...' : 'Create Food'}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </Dialog>
  );
}