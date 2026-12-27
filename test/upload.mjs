/* The cap is enforced while reading because a chunked upload declares no length. */
import { declaredTooLarge, readCapped, shrunk } from "../lib/upload.ts";

let PASS = 0;
const FAILED = [];
const check = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) PASS += 1;
  else FAILED.push(`  FAIL ${name}\n        got  ${g}\n        want ${w}`);
};

function body(chunks, size) {
  const pulled = { n: 0 };
  const stream = new ReadableStream({
    pull(ctl) {
      if (pulled.n >= chunks) return ctl.close();
      pulled.n += 1;
      ctl.enqueue(new Uint8Array(size).fill(7));
    },
  });
  return { stream, pulled };
}

const small = body(3, 100);
const got = await readCapped(small.stream, 1000);
check("a body under the cap arrives whole", [got?.byteLength, got?.[299]], [300, 7]);

const endless = body(20_000, 1000);
check("a body past the cap is refused", (await readCapped(endless.stream, 4096)) === null, true);
// 4096 bytes is five 1000-byte chunks: the fifth crosses it, nothing after
check("...and reading stops at the chunk that crossed it", endless.pulled.n, 5);
check("an absent body is empty, not refused", (await readCapped(null, 10))?.byteLength, 0);

check("a declared length over the cap is refused before reading",
  [declaredTooLarge("5000", 4096), declaredTooLarge("4096", 4096), declaredTooLarge(null, 4096)],
  [true, false, false]);
check("a declared length that is not a number is refused",
  declaredTooLarge("lots", 4096), true);

check("a picture's long edge comes down to the send size, aspect kept",
  [shrunk(4000, 3000), shrunk(1080, 1920), shrunk(640, 360)],
  [{ width: 1280, height: 960 }, { width: 720, height: 1280 }, { width: 640, height: 360 }]);

for (const f of FAILED) console.log(f);
console.log(`\n${PASS} passed, ${FAILED.length} failed`);
process.exit(FAILED.length ? 1 : 0);
