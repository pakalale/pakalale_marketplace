"use client";

import { create } from "zustand";

export interface SignInPrompt {
  /** "Sign in to add to cart" */
  title: string;
  /** "You'll come straight back to the classic double-breasted suit." */
  description?: string;
  /**
   * Runs once the person is signed in, so the tap they made still happens.
   * Return a path to land there (a post's comments) instead of their home.
   */
  onSignedIn?: () => void | string | Promise<void | string>;
}

interface SignInPromptState {
  prompt: SignInPrompt | null;
  open: (prompt: SignInPrompt) => void;
  close: () => void;
}

/**
 * Logged-out taps on Add, Like, Save, Follow or Comment open one sign-in sheet
 * instead of leaving the page. Only one prompt is open at a time.
 */
export const useSignInPrompt = create<SignInPromptState>()((set) => ({
  prompt: null,
  open: (prompt) => set({ prompt }),
  close: () => set({ prompt: null }),
}));
