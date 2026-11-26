// Makes the two keys the room needs for phone notifications (web push).
// Run it once on your own computer:  node scripts/make-push-keys.mjs
// It prints two lines. Save each one as a secret with wrangler (see SETUP.md). Nothing is sent anywhere.
const { subtle } = globalThis.crypto;
const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const raw = Buffer.from(await subtle.exportKey("raw", pair.publicKey));
const jwk = await subtle.exportKey("jwk", pair.privateKey);
console.log("VAPID_PUBLIC_KEY:");
console.log(raw.toString("base64url"));
console.log("");
console.log("VAPID_PRIVATE_JWK:");
console.log(JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }));
