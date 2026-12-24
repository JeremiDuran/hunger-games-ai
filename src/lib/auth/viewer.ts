import type { Enums } from "@/types/database";

/** What the browser may know about the signed-in visitor: only what the interface shows. */
export interface Viewer {
  isGuest: boolean;
  /** Null when the profile could not be loaded. */
  username: string | null;
  role: Enums<"user_role">;
  tokensBalance: number;
  /** Address a guest is registering with, until they open the confirmation email. */
  pendingEmail: string | null;
}
