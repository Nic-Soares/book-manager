import { BrowserMultiFormatReader } from "@zxing/browser"
import { BarcodeFormat, DecodeHintType } from "@zxing/library"

export interface ScannerHandle {
  stop: () => void
}

interface NativeBarcodeDetector {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue: string }>>
}

interface BarcodeDetectorCtor {
  new (options: { formats: string[] }): NativeBarcodeDetector
  getSupportedFormats: () => Promise<string[]>
}

function getNativeDetectorCtor(): BarcodeDetectorCtor | null {
  const w = window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  return w.BarcodeDetector ?? null
}

export async function nativeDetectorAvailable(): Promise<boolean> {
  const Ctor = getNativeDetectorCtor()
  if (!Ctor) return false
  try {
    const formats = await Ctor.getSupportedFormats()
    return formats.includes("ean_13")
  } catch {
    return false
  }
}

/**
 * Starts scanning a <video> element for EAN-13 / ISBN barcodes.
 * Prefers the browser-native BarcodeDetector (backed by the OS vision
 * engine); falls back to @zxing/browser when unavailable.
 */
export async function startScanner(
  video: HTMLVideoElement,
  onDetect: (rawValue: string) => void,
): Promise<ScannerHandle> {
  if (await nativeDetectorAvailable()) {
    return startNativeScanner(video, onDetect)
  }
  return startZxingScanner(video, onDetect)
}

function startNativeScanner(
  video: HTMLVideoElement,
  onDetect: (rawValue: string) => void,
): ScannerHandle {
  const Ctor = getNativeDetectorCtor()!
  const detector = new Ctor({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] })
  let stopped = false
  let rafId = 0

  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d", { willReadFrequently: true })

  async function tick() {
    if (stopped) return
    if (video.readyState >= video.HAVE_CURRENT_DATA && ctx) {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      ctx.drawImage(video, 0, 0)
      try {
        const results = await detector.detect(canvas)
        if (results.length > 0 && !stopped) {
          onDetect(results[0].rawValue)
        }
      } catch {
        // transient decode error, ignore and keep scanning
      }
    }
    if (!stopped) rafId = requestAnimationFrame(tick)
  }

  rafId = requestAnimationFrame(tick)

  return {
    stop: () => {
      stopped = true
      cancelAnimationFrame(rafId)
    },
  }
}

async function startZxingScanner(
  video: HTMLVideoElement,
  onDetect: (rawValue: string) => void,
): Promise<ScannerHandle> {
  const hints = new Map()
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
  ])
  const reader = new BrowserMultiFormatReader(hints)
  let stopped = false

  const controls = await reader.decodeFromStream(
    video.srcObject as MediaStream,
    video,
    (result) => {
      if (result && !stopped) {
        onDetect(result.getText())
      }
    },
  )

  return {
    stop: () => {
      stopped = true
      controls.stop()
    },
  }
}

/** Validates the check digit of an ISBN-13 / EAN-13 code. */
export function isValidEAN13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false
  const digits = code.split("").map(Number)
  const sum = digits
    .slice(0, 12)
    .reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 1 : 3), 0)
  const check = (10 - (sum % 10)) % 10
  return check === digits[12]
}

/** Validates the check digit of an ISBN-10 code. */
export function isValidISBN10(code: string): boolean {
  if (!/^\d{9}[\dX]$/i.test(code)) return false
  const chars = code.toUpperCase().split("")
  const sum = chars.reduce((acc, ch, i) => {
    const value = ch === "X" ? 10 : Number(ch)
    return acc + value * (10 - i)
  }, 0)
  return sum % 11 === 0
}

/** Converts an ISBN-10 to its ISBN-13 equivalent (without re-validating input). */
export function isbn10ToIsbn13(isbn10: string): string {
  const core = "978" + isbn10.slice(0, 9)
  const digits = core.split("").map(Number)
  const sum = digits.reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 1 : 3), 0)
  const check = (10 - (sum % 10)) % 10
  return core + check
}

/** Normalizes and validates a scanned/typed code as a book identifier. */
export function normalizeBookCode(raw: string): string | null {
  const cleaned = raw.replace(/[\s-]/g, "").toUpperCase()
  if (isValidISBN10(cleaned)) return isbn10ToIsbn13(cleaned)
  if (isValidEAN13(cleaned)) return cleaned
  return null
}
