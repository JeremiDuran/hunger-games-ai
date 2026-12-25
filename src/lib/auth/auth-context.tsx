"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Viewer } from "./viewer";

interface AuthContextValue {
  viewer: Viewer | null;
  /** Shows a new balance right away. The server keeps the real one. */
  showCreditsLeft: (available: number) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** `viewer` comes from the server, which renders this again whenever an action changes the session. */
export function AuthProvider({ viewer: serverViewer, children }: { viewer: Viewer | null; children: ReactNode }) {
  const [update, setUpdate] = useState<{ basedOn: Viewer | null; available: number } | null>(null);

  const viewer = useMemo(() => {
    // A newer answer of the server replaces the update.
    if (!serverViewer?.credits || update?.basedOn !== serverViewer) return serverViewer;
    return { ...serverViewer, credits: { ...serverViewer.credits, available: update.available } };
  }, [serverViewer, update]);

  const showCreditsLeft = useCallback(
    (available: number) => setUpdate({ basedOn: serverViewer, available }),
    [serverViewer]
  );

  const value = useMemo(() => ({ viewer, showCreditsLeft }), [viewer, showCreditsLeft]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

/** Who is signed in, for what the interface shows. It grants nothing: the server checks every request itself. */
export function useAuth() {
  const value = useContext(AuthContext);
  if (value === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return value;
}
