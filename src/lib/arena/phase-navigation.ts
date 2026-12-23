/** The phases before and after the given one, by position in the list. Phase orders do not have to start at 0. */
export function getAdjacentPhases<Phase extends { id: string }>(phases: Phase[], phaseId: string | null) {
  const index = phases.findIndex((phase) => phase.id === phaseId);
  if (index === -1) return { previous: null, next: null };
  return { previous: phases[index - 1] ?? null, next: phases[index + 1] ?? null };
}
