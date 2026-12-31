// Use only the submitted turn. Matching both sides prevents a stray keyword
// in a missed or unrelated answer from launching a chain of suggestions.
export function nextQuestion(question, answer) {
  if (!answer) return null;
  if (/\bwater\b/i.test(question) && /\b(bottle|containers?)\b/i.test(answer)
      && !/\bcloudy\b/i.test(question)) {
    return "What should I do with cloudy water before I drink it?";
  }
  if (/\bwater\b/i.test(question) && /clarity alone/i.test(answer)
      && !/\b(cloudy|carry|store|containers?|bottle)\b/i.test(question)) {
    return "How do I carry drinking water?";
  }
  if (/\b(compass|bearing)\b/i.test(question) && /\b(needle|magnetic)\b/i.test(answer)
      && !/\bdeclination\b/i.test(question)) {
    return "What is magnetic declination?";
  }
  return null;
}
