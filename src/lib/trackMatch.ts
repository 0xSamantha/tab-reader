interface TrackLike {
  title: string;
  musicTrack?: string;
}

const NOISE = /\b(remaster(ed)?|official|video|audio|lyrics?|visuali[sz]er|version|live)\b/gi;
const FEATURING = /\b(?:feat\.?|ft\.?|featuring)\b.*$/i;

export function normaliseTrackName(value: string): string {
  return value
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(FEATURING, ' ')
    .replace(NOISE, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function valuesMatch(a: string, b: string): boolean {
  const left = normaliseTrackName(a);
  const right = normaliseTrackName(b);
  if (!left || !right) {
    return false;
  }
  if (left === right) {
    return true;
  }
  const shorter = left.length <= right.length ? left : right;
  const longer = left.length <= right.length ? right : left;
  return shorter.length >= 6 && longer.includes(shorter);
}

/** True when the tab declares (or is titled) the currently playing track. */
export function tabMatchesMusic(tab: TrackLike, trackName: string | undefined | null): boolean {
  if (!trackName || !trackName.trim()) {
    return false;
  }
  if (tab.musicTrack && valuesMatch(tab.musicTrack, trackName)) {
    return true;
  }
  return valuesMatch(tab.title, trackName);
}
