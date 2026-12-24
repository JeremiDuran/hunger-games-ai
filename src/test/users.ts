import type { CurrentUser } from "@/lib/dal/session";

export const TEST_MEMBER: CurrentUser = {
  id: "user-1",
  isAnonymous: false,
  email: "member@capitol.example",
  pendingEmail: null,
};

export const TEST_GUEST: CurrentUser = { id: "guest-1", isAnonymous: true, email: null, pendingEmail: null };
