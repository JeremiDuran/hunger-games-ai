import type { Enums } from "@/types/database";

export interface Credits {
  /** Monthly and extra credits together. */
  available: number;
  /** Used first. They do not add up from month to month. */
  monthly: number;
  /** They do not expire. */
  extra: number;
  /** The monthly credits of the player's plan. */
  monthlyAllowance: number;
  /** The day (UTC) the monthly credits are filled up again, as "2027-01-01". */
  renewsOn: string;
}

/** What the browser may know about the signed-in visitor: only what the interface shows. */
export interface Viewer {
  /** Null when the profile could not be loaded. */
  username: string | null;
  role: Enums<"user_role">;
  /** Null when they could not be loaded. */
  credits: Credits | null;
}
