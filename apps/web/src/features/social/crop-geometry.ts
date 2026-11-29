export type ContainedCropInput = {
  frameWidth: number;
  frameHeight: number;
  naturalWidth: number;
  naturalHeight: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  targetWidth: number;
  targetHeight: number;
};

export type ContainedCropDrawRect = {
  drawX: number;
  drawY: number;
  drawW: number;
  drawH: number;
};

export function computeContainedCropDrawRect(
  input: ContainedCropInput,
): ContainedCropDrawRect | null {
  const {
    frameWidth,
    frameHeight,
    naturalWidth,
    naturalHeight,
    zoom,
    offsetX,
    offsetY,
    targetWidth,
    targetHeight,
  } = input;

  if (
    frameWidth <= 0 ||
    frameHeight <= 0 ||
    naturalWidth <= 0 ||
    naturalHeight <= 0 ||
    zoom <= 0 ||
    targetWidth <= 0 ||
    targetHeight <= 0
  ) {
    return null;
  }

  const containerAspect = frameWidth / frameHeight;
  const naturalAspect = naturalWidth / naturalHeight;

  // Match CSS `size-full object-contain` base dimensions before zoom is applied.
  const baseDisplayWidth =
    naturalAspect > containerAspect ? frameWidth : frameHeight * naturalAspect;
  const baseDisplayHeight =
    naturalAspect > containerAspect ? frameWidth / naturalAspect : frameHeight;

  const imgDisplayWidth = baseDisplayWidth * zoom;
  const imgDisplayHeight = baseDisplayHeight * zoom;

  const scaleX = targetWidth / frameWidth;
  const scaleY = targetHeight / frameHeight;

  const imgCenterX = frameWidth / 2 + offsetX;
  const imgCenterY = frameHeight / 2 + offsetY;

  return {
    drawX: (imgCenterX - imgDisplayWidth / 2) * scaleX,
    drawY: (imgCenterY - imgDisplayHeight / 2) * scaleY,
    drawW: imgDisplayWidth * scaleX,
    drawH: imgDisplayHeight * scaleY,
  };
}
