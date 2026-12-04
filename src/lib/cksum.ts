// POSIX cksum (CRC-32 with the MSB-first polynomial 0x04C11DB7, the length appended),
// the one checksum GNU, BSD and Git for Windows all print the same.

const TABLE: number[] = (() => {
  const t: number[] = [];
  for (let i = 0; i < 256; i++) {
    let c = i << 24;
    for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1;
    t.push(c >>> 0);
  }
  return t;
})();

/** [crc, size] as `cksum` prints them. */
export function cksum(data: Uint8Array): [number, number] {
  let crc = 0;
  const step = (b: number) => {
    crc = (((crc << 8) >>> 0) ^ TABLE[((crc >>> 24) ^ b) & 0xff]!) >>> 0;
  };
  for (const b of data) step(b);
  for (let n = data.length; n > 0; n = Math.floor(n / 256)) step(n % 256);
  return [~crc >>> 0, data.length];
}
