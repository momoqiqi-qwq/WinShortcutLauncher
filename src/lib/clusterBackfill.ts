interface CardSize {
  id: string;
  width: number;
  height: number;
  cluster?: string;
}

interface Column {
  left: number;
  right: number;
  bottom: number;
}

interface Band {
  columns: Column[];
  bottom: number;
}

// Each band is the part of a flex line occupied by this run of same-color cards.
// Its skyline records how much of each column is already occupied, including backfills.
function fillBand(band: Band, card: CardSize, gap: number) {
  const columns = band.columns;
  for (let i = 0; i < columns.length; i++) {
    const left = columns[i].left;
    const right = left + card.width;
    if (right > columns[columns.length - 1].right) break;
    let end = i;
    let top = columns[i].bottom + gap;
    while (end + 1 < columns.length && columns[end + 1].left < right + gap) {
      end++;
      top = Math.max(top, columns[end].bottom + gap);
    }
    if (top + card.height > band.bottom) continue;
    const last = columns[end];
    const replacement = [{ left, right, bottom: top + card.height }];
    if (right + gap < last.right) replacement.push({ ...last, left: right + gap });
    columns.splice(i, end - i + 1, ...replacement);
    return { left, top };
  }
}

/** Only backfilled cards leave flex flow. Normal rows and scroll height are owned by the browser. */
export function findClusterBackfills(cards: CardSize[], width: number, gap: number) {
  const placements = new Map<string, { left: number; top: number }>();
  let x = 0, rowTop = 0, rowHeight = 0;
  let cluster: string | undefined;
  let bands: Band[] = [];
  let activeBand: Band | undefined;
  for (const card of cards) {
    if (card.cluster !== cluster) {
      cluster = card.cluster;
      bands = [];
      activeBand = undefined;
    }
    if (cluster) {
      for (const band of bands) {
        const spot = fillBand(band, card, gap);
        if (!spot) continue;
        placements.set(card.id, spot);
        break;
      }
      if (placements.has(card.id)) continue;
    }

    if (x && x + card.width > width) {
      rowTop += rowHeight + gap;
      x = rowHeight = 0;
      activeBand = undefined;
    }
    if (cluster) {
      if (!activeBand) {
        activeBand = { columns: [], bottom: rowTop };
        bands.push(activeBand);
      }
      const bottom = rowTop + card.height;
      activeBand.columns.push({ left: x, right: x + card.width, bottom });
      activeBand.bottom = Math.max(activeBand.bottom, bottom);
    }
    rowHeight = Math.max(rowHeight, card.height);
    x += card.width + gap;
  }
  return placements;
}
