export type Point = { x: number; y: number };

export type AshField = {
  image: string;
  at: (x: number, y: number) => number;
};

/** A shared threshold field keeps each particle's release aligned with the page erosion. */
export function createAshField(width: number, height: number, origin: Point): AshField {
  const scale = 2;
  const columns = Math.ceil(width / scale);
  const rows = Math.ceil(height / scale);
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable');
  const pixels = context.createImageData(columns, rows);
  const thresholds = new Uint8Array(columns * rows);
  const reach = Math.max(
    Math.hypot(origin.x, origin.y),
    Math.hypot(width - origin.x, origin.y),
    Math.hypot(origin.x, height - origin.y),
    Math.hypot(width - origin.x, height - origin.y),
    1,
  );
  const seed = Math.random() * 80;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const px = x * scale;
      const py = y * scale;
      const distance = Math.hypot(px - origin.x, (py - origin.y) * 0.94) / reach;
      const eddy =
        Math.sin(px * 0.018 + seed + Math.sin(py * 0.014)) * 0.035 +
        Math.sin(py * 0.047 - px * 0.013 + seed) * 0.021;
      const threshold = Math.min(
        0.96,
        Math.max(0.035, 0.065 + distance * 0.71 + eddy + Math.random() * 0.12),
      );
      const value = Math.round(threshold * 255);
      const index = y * columns + x;
      thresholds[index] = value;
      pixels.data[index * 4] = value;
      pixels.data[index * 4 + 1] = value;
      pixels.data[index * 4 + 2] = value;
      pixels.data[index * 4 + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  const image = canvas.toDataURL('image/png');
  canvas.width = canvas.height = 0;
  return {
    image,
    at: (x, y) => {
      const column = Math.max(0, Math.min(columns - 1, Math.floor(x / scale)));
      const row = Math.max(0, Math.min(rows - 1, Math.floor(y / scale)));
      return thresholds[row * columns + column] / 255;
    },
  };
}
