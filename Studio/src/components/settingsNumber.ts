export function isSettingsNumberValid(text: string, min?: number | string, max?: number | string, allowEmpty = false): boolean {
  if (text.trim() === "") return allowEmpty;
  const number = Number(text);
  return Number.isSafeInteger(number) && (min === undefined || number >= Number(min)) &&
    (max === undefined || number <= Number(max));
}
