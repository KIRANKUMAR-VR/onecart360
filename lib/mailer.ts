import tls from "node:tls"
import crypto from "node:crypto"

// Minimal SMTP sender for the Hostinger mailbox (implicit TLS, port 465).
// Server-only. Settings come from Vercel environment variables:
//   SMTP_HOST (smtp.hostinger.com), SMTP_PORT (465), SMTP_USER (support@onecart360.com),
//   SMTP_PASS (mailbox password, sensitive), SMTP_FROM (no_reply@onecart360.com)

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
}

export function mailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64")
const wrap76 = (s: string) => s.replace(/.{1,76}/g, "$&\r\n").trimEnd()
const cleanHeader = (s: string) => s.replace(/[\r\n]+/g, " ").trim()

function buildMessage(from: string, mail: Mail): string {
  const boundary = `oc360-${crypto.randomBytes(12).toString("hex")}`
  const domain = from.split("@")[1] ?? "onecart360.com"
  return [
    `From: OneCart360 <${from}>`,
    `To: <${cleanHeader(mail.to)}>`,
    `Reply-To: support@onecart360.com`,
    `Subject: =?UTF-8?B?${b64(cleanHeader(mail.subject))}?=`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(mail.text)),
    `--${boundary}`,
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(mail.html)),
    `--${boundary}--`,
    "",
  ].join("\r\n")
}

export async function sendMail(mail: Mail): Promise<void> {
  const host = process.env.SMTP_HOST!
  const port = Number(process.env.SMTP_PORT || 465)
  const user = process.env.SMTP_USER!.trim()
  const rawPass = process.env.SMTP_PASS!
  // A pasted password often carries a stray space or line break.
  const pass = rawPass.replace(/^[\s\u200b\ufeff]+|[\s\u200b\ufeff]+$/g, "")
  const from = process.env.SMTP_FROM || user
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(mail.to)) throw new Error("Invalid email address")

  const socket = tls.connect({ host, port, servername: host })
  socket.setEncoding("utf8")
  socket.setTimeout(15000, () => socket.destroy(new Error("SMTP timeout")))

  let buffer = ""
  const waiters: ((line: string) => void)[] = []
  const failures: ((err: Error) => void)[] = []
  socket.on("data", (chunk: string) => {
    buffer += chunk
    // A reply ends with a line "NNN text"; "NNN-text" lines continue it.
    let match: RegExpMatchArray | null
    while ((match = buffer.match(/^(?:\d{3}-[^\r\n]*\r\n)*(\d{3}) [^\r\n]*\r\n/))) {
      buffer = buffer.slice(match[0].length)
      waiters.shift()?.(match[0])
      failures.shift()
    }
  })
  socket.on("error", (err) => failures.splice(0).forEach((f) => f(err)))

  const reply = () =>
    new Promise<string>((resolve, reject) => {
      waiters.push(resolve)
      failures.push(reject)
    })
  const expect = async (pending: Promise<string>, code: string) => {
    const r = await pending
    if (!r.startsWith(code)) throw new Error(`SMTP error: ${r.trim().split("\r\n").pop()}`)
  }
  const cmd = (line: string, code: string) => {
    const pending = reply()
    socket.write(`${line}\r\n`)
    return expect(pending, code)
  }

  try {
    await expect(reply(), "220")
    await cmd(`EHLO onecart360.com`, "250")
    // Try AUTH PLAIN, then AUTH LOGIN; servers differ in which they accept.
    try {
      await cmd(`AUTH PLAIN ${b64(`\0${user}\0${pass}`)}`, "235")
    } catch (plainErr) {
      try {
        await cmd("AUTH LOGIN", "334")
        await cmd(b64(user), "334")
        await cmd(b64(pass), "235")
      } catch {
        // Never log the password itself: only its shape, to spot paste mistakes.
        console.error(
          `SMTP login refused for ${user}: password length ${pass.length}` +
            (rawPass.length !== pass.length ? ` (removed ${rawPass.length - pass.length} spaces/line breaks)` : ""),
        )
        throw plainErr
      }
    }
    await cmd(`MAIL FROM:<${from}>`, "250")
    await cmd(`RCPT TO:<${mail.to}>`, "25")
    await cmd("DATA", "354")
    const body = buildMessage(from, mail).replace(/^\./gm, "..")
    await cmd(`${body}\r\n.`, "250")
    socket.write("QUIT\r\n")
  } finally {
    socket.end()
  }
}
