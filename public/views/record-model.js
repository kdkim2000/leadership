// Pure helpers for the meeting record view (unit-tested under node).
import { TYPE_NAMES } from './member-model.js';

export const OWNER_LABELS = { member: '부서원', me: '나' };
const TYPES = Object.keys(TYPE_NAMES);
export const TAG_MAX = 20;

export const blankAction = () => ({ owner: 'member', what: '', dueOn: '' });

const str = (v) => (typeof v === 'string' ? v : '');

// A due date earlier than the meeting date would be rejected by the server, so it is not offered as a default.
export function defaultNextDate(nextDue, heldOn) {
  const d = nextDue?.dueOn;
  return typeof d === 'string' && d >= heldOn ? d : '';
}

export function defaultNextType(nextDue) {
  return TYPES.includes(nextDue?.type) ? nextDue.type : 'checkin';
}

// Form state. `meeting` is GET /api/meetings/:id (with actions/recognition/tags) or null;
// `followUp` is the planned meeting created from it (gives the next type), or null.
export function recordFormFrom({ meeting, followUp, nextDue, today, type }) {
  const done = meeting?.status === 'done';
  const heldOn = done && meeting.heldOn ? meeting.heldOn : today;
  const rec = meeting?.recognition;
  const existingNext = done ? str(meeting.nextMeetingOn) : '';
  return {
    type: TYPES.includes(meeting?.type) ? meeting.type : (TYPES.includes(type) ? type : 'checkin'),
    heldOn,
    heardCore: done ? str(meeting.heardCore) : '',
    nextMeetingOn: existingNext || defaultNextDate(nextDue, heldOn),
    nextType: TYPES.includes(followUp?.type) ? followUp.type : defaultNextType(nextDue),
    recFact: str(rec?.fact),
    recImpact: str(rec?.impact),
    recStrength: str(rec?.strength),
    actions: (meeting?.actions ?? []).map((a) => ({
      owner: a.owner === 'me' ? 'me' : 'member', what: str(a.what), dueOn: str(a.dueOn),
    })),
    newInsight: done ? str(meeting.newInsight) : '',
    nextTweak: done ? str(meeting.nextTweak) : '',
    tags: [...(meeting?.tags ?? [])],
  };
}

// Body for POST /api/records. Rows with neither text nor date are dropped; nothing else is judged here.
export function recordPayload(form, { memberId, meetingId }) {
  const body = {
    memberId: Number(memberId),
    type: form.type,
    heldOn: form.heldOn,
    heardCore: form.heardCore,
    nextMeetingOn: form.nextMeetingOn,
    nextType: form.nextType,
    newInsight: form.newInsight,
    nextTweak: form.nextTweak,
    recognition: { fact: form.recFact, impact: form.recImpact, strength: form.recStrength },
    actions: form.actions
      .filter((a) => a.what.trim() !== '' || a.dueOn !== '')
      .map((a) => ({ owner: a.owner, what: a.what, dueOn: a.dueOn || null })),
    tags: [...form.tags],
  };
  if (meetingId !== null && meetingId !== undefined) body.meetingId = Number(meetingId);
  return body;
}

// New list with the tag added (trimmed, no duplicates, no empty); same list if nothing to add.
export function addTag(tags, raw) {
  const tag = String(raw ?? '').trim();
  if (!tag || tags.includes(tag)) return tags;
  return [...tags, tag];
}

export function removeTag(tags, tag) {
  return tags.filter((t) => t !== tag);
}

// Known tags not yet chosen, usage order kept.
export function tagSuggestions(all, tags) {
  return (all ?? []).filter((t) => !tags.includes(t));
}

// Optional section starts open when it already holds something.
export function hasOptional(form) {
  return Boolean(form.recFact || form.recImpact || form.recStrength || form.newInsight || form.nextTweak
    || form.actions.length > 0 || form.tags.length > 0);
}
