// Schlusseffekt beim Abziehen von Modul oder Leser: Das letzte Spielbild zerfällt in immer
// gröbere Pixel, dann verschwinden sie in zufälliger Reihenfolge, bis das Display dunkel ist.

const BLOCKS = [2, 4, 6, 8, 12, 16]; // Kantenlänge der Pixel in Spielpixeln
const BLOCK_MS = 90;
const VANISH_STEPS = 10;
const VANISH_MS = 45;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// png: letztes Spielbild; holder: Rahmen des Spielbilds. Fertig, sobald das Display dunkel ist.
// Die dunkle Fläche bleibt stehen, bis die Spielansicht geschlossen wird.
export async function pixelOut(holder, png) {
  if (!png || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const image = await createImageBitmap(new Blob([png], { type: 'image/png' }));
  const { width, height } = image;
  const canvas = document.createElement('canvas');
  // Gleiche Maße wie das Spiel-Canvas, damit dieselben Layout-Regeln (Spielrahmen) greifen
  canvas.width = width;
  canvas.height = height;
  canvas.className = 'pixel-out';
  const ctx = canvas.getContext('2d');
  const small = document.createElement('canvas');
  const smallCtx = small.getContext('2d');
  ctx.drawImage(image, 0, 0);
  holder.appendChild(canvas);

  for (const size of BLOCKS) {
    await wait(BLOCK_MS);
    small.width = Math.ceil(width / size);
    small.height = Math.ceil(height / size);
    smallCtx.drawImage(image, 0, 0, width / size, height / size);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, small.width * size, small.height * size);
  }

  const size = BLOCKS.at(-1);
  const cells = [];
  for (let y = 0; y < height; y += size) for (let x = 0; x < width; x += size) cells.push([x, y]);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  const perStep = Math.ceil(cells.length / VANISH_STEPS);
  ctx.fillStyle = '#000';
  while (cells.length) {
    await wait(VANISH_MS);
    for (const [x, y] of cells.splice(0, perStep)) ctx.fillRect(x, y, size, size);
  }
  await wait(150);
  image.close();
}
