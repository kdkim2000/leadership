// Pure helpers for the pre-meeting brief view (unit-tested under node).
export const PREP_FIELDS = [
  'prepMaterials', 'prepObservation', 'openPurpose', 'openNotEval', 'openExpected',
  'prepRecFact', 'prepRecImpact', 'prepRecStrength', 'growthQ1', 'growthQ2', 'expectedReaction',
];

// Form state from a planned meeting (or nothing): every field a string, avoidChecked an index list.
export function prepFormFrom(meeting) {
  const form = { avoidChecked: [...(meeting?.avoidChecked ?? [])] };
  for (const k of PREP_FIELDS) form[k] = typeof meeting?.[k] === 'string' ? meeting[k] : '';
  return form;
}

// Body for PUT /api/meetings/:id/prep.
export function prepPayload(form) {
  const body = { avoidChecked: [...new Set(form.avoidChecked)].sort((a, b) => a - b) };
  for (const k of PREP_FIELDS) body[k] = form[k] ?? '';
  return body;
}

export function toggleIndex(list, index, checked) {
  const rest = list.filter((n) => n !== index);
  return checked ? [...rest, index].sort((a, b) => a - b) : rest;
}

// "2026-12-10T14:30" or "2026-12-10" -> { date, time }
export function splitScheduled(value) {
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/.exec(value ?? '');
  return { date: m ? m[1] : '', time: m?.[2] ?? '' };
}

// Date is required; time is optional (the server accepts a bare date).
export function joinScheduled(date, time) {
  if (!date) return null;
  return time ? `${date}T${time}` : date;
}

// Rows I owe first, otherwise the server order is kept.
export function mineFirst(actions) {
  return [...actions].sort((a, b) => (b.owner === 'me') - (a.owner === 'me'));
}

export function recognitionLines(r) {
  return [['사실', r.fact], ['영향', r.impact], ['강점', r.strength]]
    .filter(([, text]) => typeof text === 'string' && text.trim() !== '')
    .map(([label, text]) => ({ label, text }));
}
