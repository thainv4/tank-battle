import { createSheet, type Sheet } from "./bake.ts";
import { MAPS, type MapId } from "./index.ts";
import type { WorkerOrder, WorkerPainting } from "./map-worker.ts";
import { paintMap, type Order, type Painting } from "./painting.ts";

type Task = { map: MapId; order: Order; done: (painting: Painting) => void };

const startWorker = () =>
  new Worker(new URL("./map-worker.ts", import.meta.url), { type: "module" });

/**
 * Has maps painted in a worker, so that the page does not stand still meanwhile. One at a time, and
 * of those that wait only the latest: nobody needs the others any more. Without workers that can
 * paint, it is done right here.
 */
export class Workshop {
  private worker: Worker | null = null;
  private current: Task | null = null;
  private next: Task | null = null;

  constructor(start: () => Worker = startWorker) {
    if (typeof OffscreenCanvas === "undefined") return;
    try {
      this.worker = start();
    } catch {
      return; // not allowed here
    }
    this.worker.addEventListener("message", ({ data }: MessageEvent<WorkerPainting>) => {
      this.finish(() => unpack(data));
    });
    this.worker.addEventListener("error", (e) => {
      e.preventDefault();
      this.worker = null;
      if (this.current) this.finish(paintHere(this.current));
    });
  }

  order(map: MapId, order: Order, done: Task["done"]): void {
    this.next = { map, order, done };
    // Later in the same frame the layout may change once more.
    setTimeout(() => {
      this.begin();
    });
  }

  private begin(): void {
    if (this.current || !this.next) return;
    const task = (this.current = this.next);
    this.next = null;
    if (this.worker)
      this.worker.postMessage({ map: task.map, ...task.order } satisfies WorkerOrder);
    else this.finish(paintHere(task));
  }

  private finish(result: () => Painting): void {
    const task = this.current;
    this.current = null;
    task?.done(result());
    this.begin();
  }
}

const paintHere =
  ({ map, order }: Task) =>
  () =>
    paintMap(MAPS[map], order);

/** Pictures from the worker, on canvases that can be painted on. */
function unpack({ floor, solids, ground, lights }: WorkerPainting): Painting {
  const sheetOf = (picture: ImageBitmap): Sheet => {
    const sheet = createSheet(picture.width, picture.height);
    sheet.g.drawImage(picture, 0, 0);
    picture.close();
    return sheet;
  };
  return { floor: sheetOf(floor), solids: sheetOf(solids), ground: { canvas: ground, lights } };
}
