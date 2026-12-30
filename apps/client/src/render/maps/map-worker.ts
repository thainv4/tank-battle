import { MAPS, type MapId } from "./index.ts";
import { paintMap, type Order } from "./painting.ts";
import type { Light } from "./types.ts";

/** What `Workshop` sends to this worker, and what it gets back. */
export type WorkerOrder = Order & { map: MapId };
export interface WorkerPainting {
  floor: ImageBitmap;
  solids: ImageBitmap;
  ground: ImageBitmap;
  lights: readonly Light[];
}

addEventListener("message", ({ data }: MessageEvent<WorkerOrder>) => {
  const { floor, solids, ground } = paintMap(MAPS[data.map], data);
  // In a worker, `createSheet` makes canvases of this kind.
  const [a, b, c] = [floor.canvas, solids.canvas, ground.canvas].map((canvas) =>
    (canvas as unknown as OffscreenCanvas).transferToImageBitmap(),
  ) as [ImageBitmap, ImageBitmap, ImageBitmap];
  const painting: WorkerPainting = { floor: a, solids: b, ground: c, lights: ground.lights };
  postMessage(painting, { transfer: [a, b, c] });
});
