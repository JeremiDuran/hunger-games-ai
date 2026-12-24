"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Viewer } from "./viewer";

const ViewerContext = createContext<Viewer | null | undefined>(undefined);

/** `viewer` comes from the server, which renders this again whenever an action changes the session. */
export function AuthProvider({ viewer, children }: { viewer: Viewer | null; children: ReactNode }) {
  return <ViewerContext value={viewer}>{children}</ViewerContext>;
}

/** Who is signed in, for what the interface shows. It grants nothing: the server checks every request itself. */
export function useAuth() {
  const viewer = useContext(ViewerContext);
  if (viewer === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return { viewer, isPermanent: viewer?.isGuest === false };
}
