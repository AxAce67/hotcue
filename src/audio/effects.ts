import type { FilterOptions } from "shoukaku";
import type { Effect } from "../types/music.js";

interface EffectSettings {
  speed: number;
  filters: FilterOptions;
}

/** Bass needs some headroom, or loud tracks distort. */
const BASS_GAINS = [0.2, 0.25, 0.2, 0.12, 0.05];
const NONE: FilterOptions = { volume: 1, equalizer: [], timescale: null };

const atSpeed = (rate: number): EffectSettings => ({ speed: rate, filters: { ...NONE, timescale: { rate } } });

export const EFFECTS: Record<Effect, EffectSettings> = {
  off: { speed: 1, filters: NONE },
  bass: {
    speed: 1,
    filters: { ...NONE, volume: 0.85, equalizer: BASS_GAINS.map((gain, band) => ({ band, gain })) }
  },
  nightcore: atSpeed(1.2),
  slow: atSpeed(0.85)
};
