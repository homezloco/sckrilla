const enc = new TextEncoder();

/**
 * Constant-time compare — a mismatch must cost the same as a match.
 * workerd has no node:crypto timingSafeEqual worth importing here; the
 * byte loop is the portable answer. Shared by the admin key check, the
 * livegraph webhook secret, and the stripe signature verify.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ba.length; i++) diff |= ba[i] ^ bb[i];
  return diff === 0;
}
