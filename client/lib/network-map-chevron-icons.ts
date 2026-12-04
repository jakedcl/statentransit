/** White-on-transparent SDF strokes for MapLibre icon-color tinting. */
export function chevronSdfImageData(
  mode: "oneway" | "twoway",
): ImageData {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const drawOne = (flip: boolean) => {
    ctx.beginPath();
    if (flip) {
      ctx.moveTo(18, 6);
      ctx.lineTo(7, 12);
      ctx.lineTo(18, 18);
    } else {
      ctx.moveTo(6, 6);
      ctx.lineTo(17, 12);
      ctx.lineTo(6, 18);
    }
    ctx.stroke();
  };

  drawOne(false);
  if (mode === "twoway") drawOne(true);

  return ctx.getImageData(0, 0, size, size);
}