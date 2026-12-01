
export async function validateFileSignature(
  file: File,
  expectedMediaType: "image" | "video",
): Promise<boolean> {
  const buffer = await file.slice(0, 16).arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // JPEG: FF D8 FF
  const isJpeg =
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff;

  // PNG
  const isPng =
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a;

  // GIF
  const isGif =
    String.fromCharCode(...bytes.slice(0, 6)) === "GIF87a" ||
    String.fromCharCode(...bytes.slice(0, 6)) === "GIF89a";

  // WebP
  const isWebp =
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";

  // AVIF: ISO BMFF with avif/avis brand
  const isAvif =
    String.fromCharCode(...bytes.slice(4, 8)) === "ftyp" &&
    ["avif", "avis"].includes(
      String.fromCharCode(...bytes.slice(8, 12)),
    );

  // MP4: ISO BMFF with common MP4 brand
  const isMp4 =
    String.fromCharCode(...bytes.slice(4, 8)) === "ftyp" &&
    ["isom", "iso2", "mp41", "mp42", "M4V "].includes(
      String.fromCharCode(...bytes.slice(8, 12)),
    );

  // QuickTime MOV
  const isMov =
    String.fromCharCode(...bytes.slice(4, 8)) === "ftyp" &&
    ["qt  "].includes(String.fromCharCode(...bytes.slice(8, 12)));

  // WebM: EBML header
  const isWebm =
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3;

  if (expectedMediaType === "image") {
    return isJpeg || isPng || isGif || isWebp || isAvif;
  }

  return isMp4 || isMov || isWebm;
}
