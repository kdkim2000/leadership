// Pure formatters for the exports; no DB or HTTP access here.
const STATUS = { planned: '예정', done: '완료', skipped: '건너뜀' };
const OWNER = { member: '부서원', me: '나' };

export function toCsv(rows) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

export const meetingDate = (m) => (m.status === 'done' && m.heldOn ? m.heldOn : m.scheduledAt.slice(0, 10));
const typeLabel = (guidance, type) => guidance?.types?.[type]?.label ?? type;

function actionText(a) {
  return `[${OWNER[a.owner] ?? a.owner}] ${a.what}${a.dueOn ? ` (~${a.dueOn})` : ''}${a.status === 'done' ? ' ✓' : ''}`;
}

export const CSV_HEADER = ['일시', '종류', '상태', '들은 핵심', '새롭게 알게 된 점', '다음에 바꿔 볼 말', '약속', '태그'];

// timeline: newest-first meetings (see views.memberTimeline).
export function meetingsToCsv(timeline, guidance) {
  const rows = [...timeline].reverse().map((m) => [
    meetingDate(m), typeLabel(guidance, m.type), STATUS[m.status] ?? m.status,
    m.heardCore, m.newInsight, m.nextTweak,
    m.actions.map(actionText).join(' / '), m.tags.join(', '),
  ]);
  return '\uFEFF' + toCsv([CSV_HEADER, ...rows]);
}

export function meetingsToMarkdown(name, timeline, guidance) {
  const out = [`# ${name} 면담 기록`];
  for (const m of timeline) {
    const r = m.recognition;
    const rec = r ? [['사실', r.fact], ['영향', r.impact], ['강점', r.strength]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' / ') : '';
    const lines = [
      ['들은 핵심', m.heardCore], ['인정', rec], ['약속', m.actions.map(actionText).join(' / ')],
      ['새롭게 알게 된 점', m.newInsight], ['다음에 바꿔 볼 말', m.nextTweak], ['태그', m.tags.join(', ')],
    ].filter(([, v]) => v && String(v).trim() !== '').map(([k, v]) => `- ${k}: ${v}`);
    out.push(`## ${meetingDate(m)} ${typeLabel(guidance, m.type)} (${STATUS[m.status] ?? m.status})`
      + (lines.length ? `\n\n${lines.join('\n')}` : ''));
  }
  return out.join('\n\n') + '\n';
}
