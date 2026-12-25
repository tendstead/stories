// Offsets are UTF-16 indices, matching textarea.selectionStart and selectionEnd.
function spans(line, marker) {
  const ranges = [];
  const opens = [];
  for (const match of line.matchAll(/\*+|\+\+|==|::/g)) {
    const run = match[0];
    let at = match.index;
    if (run.startsWith("*")) {
      if (!marker.startsWith("*") || run.length > 3) continue;
      if (run.length !== 3 && run !== marker) continue;
      // Triple stars combine italic and bold. Keep the other style intact.
      if (run.length === 3 && opens.length) at += 3 - marker.length;
    } else if (run !== marker) continue;
    if (line[at - 1] === "\\") continue;
    const after = at + marker.length;
    if (opens.length && !/\s/.test(line[at - 1])) {
      ranges.push([opens.pop(), after]);
    } else if (after < line.length && !/\s/.test(line[after])) opens.push(at);
  }
  return ranges.sort((a, b) => a[0] - b[0]);
}

function inline(line, start, end, marker) {
  const n = marker.length;
  const ranges = spans(line, marker);
  const touched = ranges.filter(([a, b]) =>
    start === end ? start >= a + n && start <= b - n : a < end && b > start,
  );
  let left = start,
    right = end;
  for (const [a, b] of touched) {
    left = Math.min(left, a);
    right = Math.max(right, b);
  }
  const active = touched.some(([a, b]) => start >= a && end <= b);
  // Strip every matching pair in the affected span, including old nested pairs.
  const edges = ranges
    .filter(([a, b]) => a >= left && b <= right)
    .flatMap(([a, b]) => [a, b - n])
    .sort((a, b) => a - b);
  let plain = "",
    cursor = left;
  let from = start - left,
    to = end - left;
  for (const edge of edges) {
    plain += line.slice(cursor, edge);
    cursor = edge + n;
    from -= Math.min(n, Math.max(0, start - edge));
    to -= Math.min(n, Math.max(0, end - edge));
  }
  plain += line.slice(cursor, right);
  const before = line.slice(0, left),
    after = line.slice(right);
  const other = marker === "*" ? "**" : marker === "**" ? "*" : "";
  const combined =
    other &&
    plain.startsWith(other) &&
    plain.endsWith(other) &&
    from === other.length &&
    to === plain.length - other.length;
  if (
    active &&
    (combined || (from === 0 && to === plain.length) || start === end)
  ) {
    return {
      text: before + plain + after,
      start: left + from,
      end: left + to,
      active: true,
    };
  }
  const selected = plain.slice(from, to);

  if (active) {
    // Leave whitespace outside the delimiters on both sides of a partial toggle.
    const wrap = (s) =>
      s.replace(
        /^(\s*)(\S(?:.*\S)?)(\s*)$/,
        (_, a, t, b) => a + marker + t + marker + b,
      );
    const prefix = before + wrap(plain.slice(0, from));
    return {
      text: prefix + selected + wrap(plain.slice(to)) + after,
      start: prefix.length,
      end: prefix.length + selected.length,
      active: true,
    };
  }
  const value = plain || "text";
  const prefix = before + marker;
  return {
    text: prefix + value + marker + after,
    start: prefix.length + from,
    end: prefix.length + (plain ? to : value.length),
    active: false,
  };
}

export function toggleFormat(body, start, end, marker) {
  if (marker === ":::kink") {
    // Only unwrap an explicitly selected block, never a cursor inside one.
    for (const match of body.matchAll(/^:::kink [^\n]+\n([\s\S]*?)\n:::$/gm)) {
      const left = match.index,
        right = left + match[0].length;
      if (
        (start === left && end === right) ||
        (end === right - 4 && start === end - match[1].length)
      )
        return {
          body: body.slice(0, left) + match[1] + body.slice(right),
          start: left,
          end: left + match[1].length,
        };
    }
    return null;
  }
  const first = body.slice(0, start).lastIndexOf("\n") + 1;
  const last = body.indexOf("\n", Math.max(start, end - 1));
  const stop = last < 0 ? body.length : last;
  let pos = first;
  const lines = body
    .slice(first, stop)
    .split("\n")
    .map((line) => {
      const a = Math.max(0, start - pos),
        b = Math.min(line.length, end - pos);
      pos += line.length + 1;
      const unchanged = { text: line, start: a, end: b };
      if (/^:::(?:kink\b|\s*$)/.test(line)) return { unchanged };
      if (a === b && start !== end) return { unchanged };
      if (marker === "## ") {
        const active = line.startsWith(marker);
        const text = active
          ? line.slice(3)
          : marker + (line || "Chapter title");

        return {
          unchanged,
          edit: {
            text,
            active,
            start: active ? Math.max(0, a - 3) : a + 3,
            end: active ? Math.max(0, b - 3) : line ? b + 3 : text.length,
          },
        };
      }
      let from = a,
        to = b;
      if (a !== b) {
        if (a === 0) from = line.match(/^#{1,6} /)?.[0].length ?? 0;
        while (from < to && /\s/.test(line[from])) from++;
        while (to > from && /\s/.test(line[to - 1])) to--;
        if (from >= to) return { unchanged };
      }
      return { unchanged, edit: inline(line, from, to, marker) };
    });
  const remove = lines.every(({ edit }) => !edit || edit.active);
  const result = lines.map(({ unchanged, edit }) =>
    edit && edit.active === remove ? edit : unchanged,
  );
  const replacement = result.map((r) => r.text).join("\n");
  const tail = result.at(-1);
  return {
    body: body.slice(0, first) + replacement + body.slice(stop),
    start: first + result[0].start,
    end: first + replacement.length - tail.text.length + tail.end,
  };
}
