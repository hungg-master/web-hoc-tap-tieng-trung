export function average(
  marks: { category: string; score: number | null }[],
  weights: Record<string, number>,
) {
  const groups = Object.entries(weights).filter(([, v]) => v > 0);
  let sum = 0,
    total = 0,
    final = marks.length > 0;
  if (!groups.length) {
    const values = marks.flatMap((m) => (m.score === null ? [] : [m.score]));
    return {
      score: values.length
        ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(2))
        : null,
      final: final && values.length === marks.length,
    };
  }
  for (const [category, w] of groups) {
    const rows = marks.filter((m) => m.category === category);
    const values = rows.flatMap((m) => (m.score === null ? [] : [m.score]));
    if (!values.length || values.length !== rows.length) final = false;
    if (!values.length) continue;
    sum += (w * values.reduce((a, b) => a + b, 0)) / values.length;
    total += w;
  }
  return { score: total ? Number((sum / total).toFixed(2)) : null, final };
}
