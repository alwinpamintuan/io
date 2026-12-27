export const LEGEND_STYLES = ['Neutral', 'Xbox', 'PlayStation'] as const;
export type LegendStyle = (typeof LEGEND_STYLES)[number];
export const CONTROLLER_LEGENDS: Record<LegendStyle, readonly string[]> = {
  Neutral: ['0', '1', '2', '3', 'L1', 'R1', 'L2', 'R2', '−', '+', 'L', 'R', '↑', '↓', '←', '→', '○'],
  Xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', '▱', '≡', 'LS', 'RS', '↑', '↓', '←', '→', '⌂'],
  PlayStation: ['×', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', '−', '≡', 'L3', 'R3', '↑', '↓', '←', '→', '⌂'],
};
