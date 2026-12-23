// src/react/redux/visibleslice.ts
import { createSlice } from '@reduxjs/toolkit';

interface VisibleState {
  isQuickVisible: boolean;
}

const loadFromStorage = (): boolean => {
  const stored = localStorage.getItem('isQuickVisible');
  return stored !== null ? stored === 'true' : false;
};

const initialState: VisibleState = {
  isQuickVisible: loadFromStorage(),
};

const visibleSlice = createSlice({
  name: 'visible',
  initialState,
  reducers: {
    toggleQuickVisible: (state) => {
      state.isQuickVisible = !state.isQuickVisible;
      localStorage.setItem('isQuickVisible', String(state.isQuickVisible));
    },
  },
});

export const { toggleQuickVisible } = visibleSlice.actions;
export default visibleSlice.reducer;
