export function checkEditRevision(body, current, RequestError) {
  if (!current) return;
  const revision = body.editRevision === undefined ? '0' : body.editRevision;
  const valid = typeof revision === 'number' && Number.isSafeInteger(revision) ||
    typeof revision === 'string' && /^\d+$/.test(revision);
  if (!valid || Number(revision) !== current.edit_revision) {
    throw new RequestError('This record changed while you were editing it. Reopen the record and try again.', 409);
  }
}
