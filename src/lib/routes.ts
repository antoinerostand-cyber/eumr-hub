/** Validation route of a question (D44): how it moves from "Candidate solutions" to "Under validation". */
export const ROUTES: [string, string][] = [
  ["to_confirm", "Pilot or test (route to confirm)"],
  ["pilot_test", "Pilot or test"],
  ["commission_act", "Commission act"],
  ["commission_guidance", "Commission guidance"],
  ["authority_decision", "Authority decision"],
  ["standard", "Standard or methodology"],
  ["other", "Other route"],
];
export const routeLabel = (r: string) => ROUTES.find(([c]) => c === r)?.[1] ?? r;
