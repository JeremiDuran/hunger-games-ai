"use client";

import React from "react";
import { ThemeProvider } from "@/lib/theme-context";
import { AuthProvider } from "@/lib/auth/auth-context";
import type { Viewer } from "@/lib/auth/viewer";
import { A11yProvider } from "@/lib/a11y/a11y-context";
import { KeyboardShortcutsModal } from "@/components/a11y/KeyboardShortcutsModal";
import { Toaster } from "@/components/ui/toast";

interface AppProvidersProps {
  viewer: Viewer | null;
  children: React.ReactNode;
}

export function AppProviders({ viewer, children }: AppProvidersProps) {
  return (
    <AuthProvider viewer={viewer}>
      <ThemeProvider>
        <A11yProvider>
          <Toaster>{children}</Toaster>
          <KeyboardShortcutsModal />
        </A11yProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}

