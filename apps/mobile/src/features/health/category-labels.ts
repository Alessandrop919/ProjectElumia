// Readable names for the Samsung Health category IDs: US-0034 AC-5.

const readable = (segments: string[]) => {
  const words = segments.join(' ').replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * The last segment of each ID, preceded by the segment before it when two names would be equal:
 * `com.samsung.shealth.sleep` reads `Sleep`.
 */
export function categoryLabels(categories: readonly string[]): Record<string, string> {
  const names = categories.map((category) => readable(category.split('.').slice(-1)));
  return Object.fromEntries(
    categories.map((category, index) => [
      category,
      names.indexOf(names[index]) === names.lastIndexOf(names[index])
        ? names[index]
        : readable(category.split('.').slice(-2)),
    ]),
  );
}
