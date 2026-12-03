import crypto from "node:crypto"

// Server-only Web Push (RFC 8030 / 8291 aes128gcm / 8292 VAPID) with Node's
// own crypto, so no extra package is needed. Never import from client code.

export interface PushTarget {
  endpoint: string
  p256dh: string
  auth: string
}

export interface PushMessage {
  title: string
  body: string
  url: string
  tag?: string
}

const b64u = (buf: Buffer) => buf.toString("base64url")
const fromB64u = (s: string) => Buffer.from(s, "base64url")

function hmac(key: Buffer, data: Buffer) {
  return crypto.createHmac("sha256", key).update(data).digest()
}

// HKDF with a single output block (all lengths here are ≤ 32 bytes).
function hkdf(salt: Buffer, ikm: Buffer, info: Buffer, length: number) {
  const prk = hmac(salt, ikm)
  return hmac(prk, Buffer.concat([info, Buffer.from([1])])).subarray(0, length)
}

function vapidKeys() {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const d = process.env.VAPID_PRIVATE_KEY
  if (!pub || !d) return null
  const raw = fromB64u(pub)
  const key = crypto.createPrivateKey({
    key: { kty: "EC", crv: "P-256", d, x: b64u(raw.subarray(1, 33)), y: b64u(raw.subarray(33, 65)) },
    format: "jwk",
  })
  return { pub, key }
}

function vapidHeader(endpoint: string, keys: { pub: string; key: crypto.KeyObject }) {
  const aud = new URL(endpoint).origin
  const header = b64u(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })))
  const claims = b64u(
    Buffer.from(
      JSON.stringify({
        aud,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: process.env.VAPID_SUBJECT ?? "mailto:support@onecart360.com",
      }),
    ),
  )
  const unsigned = `${header}.${claims}`
  const sig = crypto.sign("sha256", Buffer.from(unsigned), { key: keys.key, dsaEncoding: "ieee-p1363" })
  return `vapid t=${unsigned}.${b64u(sig)}, k=${keys.pub}`
}

function encrypt(target: PushTarget, payload: Buffer) {
  const uaPublic = fromB64u(target.p256dh)
  const authSecret = fromB64u(target.auth)
  const ecdh = crypto.createECDH("prime256v1")
  const asPublic = ecdh.generateKeys()
  const shared = ecdh.computeSecret(uaPublic)

  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic])
  const ikm = hkdf(authSecret, shared, keyInfo, 32)
  const salt = crypto.randomBytes(16)
  const cek = hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16)
  const nonce = hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12)

  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce)
  const body = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()])

  const rs = Buffer.alloc(4)
  rs.writeUInt32BE(4096)
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, body])
}

/** Whether the server has push keys configured. */
export function pushConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)
}

/**
 * Send one message to one device. Returns "gone" when the device has turned
 * alerts off (the subscription should be deleted).
 */
export async function sendPush(target: PushTarget, message: PushMessage): Promise<"sent" | "gone" | "failed"> {
  const keys = vapidKeys()
  if (!keys) return "failed"
  try {
    const res = await fetch(target.endpoint, {
      method: "POST",
      headers: {
        "Content-Encoding": "aes128gcm",
        "Content-Type": "application/octet-stream",
        TTL: String(24 * 3600),
        Urgency: "high",
        Authorization: vapidHeader(target.endpoint, keys),
      },
      body: new Uint8Array(encrypt(target, Buffer.from(JSON.stringify(message)))),
    })
    if (res.status === 404 || res.status === 410) return "gone"
    return res.ok ? "sent" : "failed"
  } catch {
    return "failed"
  }
}
