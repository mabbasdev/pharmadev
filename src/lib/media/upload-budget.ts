// Reserve space for the Server Action envelope and the non-file form fields.
const maxCombinedFileBytes = 4 * 1024 * 1024;

export const uploadBudgetHint = "New images must total 4 MB or less per save. To add more, save the first batch and reopen the record.";

export function exceedsUploadBudget(form: FormData) {
  let bytes = 0;
  for (const value of form.values()) {
    if (typeof value !== "string") bytes += value.size;
    if (bytes > maxCombinedFileBytes) return true;
  }
  return false;
}
