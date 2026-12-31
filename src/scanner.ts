import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

// Use the copy inside the app. The package would otherwise fetch it from the internet, which fails offline.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

export async function startScanner(video: HTMLVideoElement, found: (code: string) => void, failed: (message: string) => void): Promise<() => void> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("The camera only works when the app is opened from a secure (https) address. You can still type barcodes.");
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    throw new Error(name === "NotAllowedError" ? "The camera is blocked. Allow it in your browser settings, or type the barcode."
      : name === "NotFoundError" ? "No camera was found. You can type the barcode instead." : "The camera could not start. Close other apps that use it, or type the barcode.");
  }
  let running = true;
  const lock = await navigator.wakeLock?.request("screen").catch(() => null);
  const stop = () => {
    running = false;
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    void lock?.release();
  };
  video.srcObject = stream;
  await video.play().catch(() => {});

  const canvas = document.createElement("canvas"), draw = canvas.getContext("2d", { willReadFrequently: true })!;
  void (async () => {
    while (running) {
      if (video.videoWidth && !document.hidden) {
        const scale = Math.min(1, 960 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        draw.drawImage(video, 0, 0, canvas.width, canvas.height);
        try {
          const results = await readBarcodes(draw.getImageData(0, 0, canvas.width, canvas.height),
            { formats: ["EAN13", "EAN8", "UPCA", "Code128", "Code39", "ITF"], maxNumberOfSymbols: 1 });
          if (running && results[0]?.isValid) found(results[0].text);
        } catch {
          if (running) failed("The barcode reader could not start. You can type barcodes instead.");
          stop();
        }
      }
      await new Promise((next) => setTimeout(next, 120));
    }
  })();
  return stop;
}

let audio: AudioContext | undefined;
/** Must be called from a tap first, because phones only allow sound after one. */
export const allowSound = () => { audio ??= new AudioContext(); void audio.resume(); };
export function signal(good: boolean) {
  navigator.vibrate?.(good ? 60 : [80, 60, 80]);
  if (!audio) return;
  const tone = audio.createOscillator(), volume = audio.createGain();
  tone.frequency.value = good ? 1200 : 320;
  volume.gain.setValueAtTime(0.15, audio.currentTime);
  volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.16);
  tone.connect(volume).connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.17);
}
