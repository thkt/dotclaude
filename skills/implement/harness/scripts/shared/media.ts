export const MEDIA_FILE = /\.(png|jpe?g|webp|mp4|webm)$/i;

export function isCaptureMedia(name: string, bytes: Buffer): boolean {
  if (bytes.length <= 12) return false;
  switch (MEDIA_FILE.exec(name)?.[1].toLowerCase()) {
    case "png":
      return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
    case "jpg":
    case "jpeg":
      return bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
    case "webp":
      return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    case "mp4":
      return bytes.toString("ascii", 4, 8) === "ftyp";
    case "webm":
      return bytes.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex"));
    default:
      return false;
  }
}
