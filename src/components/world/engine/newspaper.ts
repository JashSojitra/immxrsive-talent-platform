import { formatPaperDate, type NewsPaper } from "@/updates/world-content";

const WIDTH = 512;
const HEIGHT = 704;
const MARGIN = 28;

export function drawNewspaper(ctx: CanvasRenderingContext2D, paper?: NewsPaper, image?: HTMLImageElement) {
  ctx.fillStyle = "#f4f0e8";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "#241c25";
  if (!paper) {
    ctx.font = "bold 30px Georgia, serif";
    ctx.fillText("MORE NEWS SOON", MARGIN, 90);
    ctx.fillStyle = "#d7d0c8";
    ctx.fillRect(0, 393, WIDTH, 3);
    return;
  }

  const contentWidth = WIDTH - MARGIN * 2;
  ctx.font = "bold 61px Georgia, serif";
  ctx.fillText("THE XR TIMES", MARGIN, 73, contentWidth);
  ctx.fillStyle = "#e31c79";
  ctx.fillRect(MARGIN, 87, contentWidth, 6);
  ctx.fillStyle = "#582c83";
  ctx.font = "22px Arial, sans-serif";
  ctx.fillText(formatPaperDate(paper.date), MARGIN, 125, 320);
  ctx.fillRect(390, 101, 94, 34);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 18px Arial, sans-serif";
  ctx.fillText(paper.category.toUpperCase(), 401, 124, 72);

  ctx.fillStyle = "#241c25";
  ctx.font = "bold 38px Georgia, serif";
  const lines: string[] = [];
  for (const word of paper.title.trim().split(/\s+/)) {
    const last = lines.at(-1);
    if (last && ctx.measureText(`${last} ${word}`).width <= contentWidth) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  lines.slice(0, 3).forEach((line, i) => {
    ctx.fillText(i === 2 && lines.length > 3 ? `${line}…` : line, MARGIN, 178 + i * 40, contentWidth);
  });

  const photoTop = 194 + (Math.max(1, Math.min(3, lines.length)) - 1) * 40;
  const photoHeight = HEIGHT / 2 - photoTop;
  if (image && image.naturalWidth && image.naturalHeight) {
    const scale = Math.max(contentWidth / image.naturalWidth, photoHeight / image.naturalHeight);
    const w = contentWidth / scale, h = photoHeight / scale;
    ctx.drawImage(image, (image.naturalWidth - w) / 2, (image.naturalHeight - h) / 2,
      w, h, MARGIN, photoTop, contentWidth, photoHeight);
  }

  ctx.fillStyle = "#aaa4a3";
  const columnTop = image ? photoTop + photoHeight + 24 : photoTop + 12;
  for (let column = 0; column < 3; column++) {
    for (let y = columnTop, row = 0; y < HEIGHT - MARGIN; y += 17, row++) {
      ctx.fillRect(MARGIN + column * 153, y, row % 5 === 4 ? 99 : 137, 3);
    }
  }
}
