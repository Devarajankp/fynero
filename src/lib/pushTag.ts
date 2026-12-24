/** Reminders that should stay on screen until you dismiss them: overdue bills, and bills due in 2 days or less.
 *  The server names every reminder like "due:<card>:<statement date>:<days left>" or "overdue:<card>:...". */
export function isUrgentReminder(tag?: string): boolean {
  if (!tag) return false;
  if (tag.startsWith('overdue:')) return true;
  const m = /^due:.+:(\d+)$/.exec(tag);
  return !!m && Number(m[1]) <= 2;
}
