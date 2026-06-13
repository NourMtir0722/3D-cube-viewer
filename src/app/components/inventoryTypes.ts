export interface CubeEntry {
  id: string;
  name: string;
  colors: string[];        // 6 dominant face colors (for quick preview)
  faceGrid: string[][][];  // [matIdx 0-5][row 0-8][col 0-8] — full painted data
  createdAt: string;
  starred: boolean;
  tag: string;
}

