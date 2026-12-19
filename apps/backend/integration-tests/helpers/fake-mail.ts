import { createServer as createHttpServer, type Server } from "node:http"
import { createServer as createTcpServer, type Socket } from "node:net"

export type ApiCall = {
  key?: string
  to: string
  subject: string
  html: string
}

/** 假的 Resend API。`mode` 決定怎麼回應，收到的信都記在 `calls`。 */
export function fakeResendApi() {
  const calls: ApiCall[] = []
  const state = {
    mode: "ok" as "ok" | "reject" | "hang-up" | "duplicate" | "in-progress",
  }
  let server: Server

  return {
    calls,
    state,
    start: (port = 0) =>
      new Promise<number>((resolve) => {
        server = createHttpServer((req, res) => {
          let body = ""
          req.on("data", (chunk) => (body += chunk))
          req.on("end", () => {
            const { to, subject, html } = JSON.parse(body)
            calls.push({
              key: req.headers["idempotency-key"] as string | undefined,
              to: to[0],
              subject,
              html,
            })

            if (state.mode === "hang-up") {
              req.socket.destroy()
              return
            }

            if (state.mode === "duplicate" || state.mode === "in-progress") {
              res.statusCode = 409
              res.end(
                JSON.stringify({
                  statusCode: 409,
                  name:
                    state.mode === "duplicate"
                      ? "invalid_idempotent_request"
                      : "concurrent_idempotent_requests",
                  message:
                    state.mode === "duplicate"
                      ? "Same idempotency key used with a different request payload. Change your idempotency key or payload."
                      : "Same idempotency key used while original request is still in progress.",
                })
              )
              return
            }

            res.statusCode = state.mode === "ok" ? 200 : 422
            res.end(
              JSON.stringify(
                state.mode === "ok"
                  ? { id: `re_${calls.length}` }
                  : { message: "Invalid `to` field" }
              )
            )
          })
        }).listen(port, "127.0.0.1", () =>
          resolve((server.address() as { port: number }).port)
        )
      }),
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  }
}

/** 假的 SMTP 伺服器，只支援寄信需要的指令；收到的原始信件記在 `messages`。 */
export function fakeSmtp() {
  const messages: string[] = []
  const state = { mode: "ok" as "ok" | "duplicate" }
  const sockets = new Set<Socket>()
  const server = createTcpServer((socket) => {
    sockets.add(socket)
    socket.on("close", () => sockets.delete(socket))
    socket.on("error", () => undefined)
    let buffer = ""
    let inData = false
    socket.write("220 fake\r\n")
    socket.on("data", (chunk) => {
      buffer += chunk.toString()
      while (true) {
        if (inData) {
          const end = buffer.indexOf("\r\n.\r\n")
          if (end < 0) return
          messages.push(buffer.slice(0, end))
          buffer = buffer.slice(end + 5)
          inData = false
          if (state.mode === "duplicate") {
            socket.write(
              "550 This idempotency key has been used with this HTTP method and endpoint within the last 24 hours, but the request body was modified and doesn't match the original request.\r\n"
            )
          } else {
            socket.write(`250 re_smtp_${messages.length}\r\n`)
          }
          continue
        }
        const end = buffer.indexOf("\r\n")
        if (end < 0) return
        const command = buffer.slice(0, end).toUpperCase()
        buffer = buffer.slice(end + 2)
        if (command.startsWith("EHLO")) {
          socket.write("250-fake\r\n250 AUTH PLAIN\r\n")
        } else if (command.startsWith("AUTH")) {
          socket.write("235 ok\r\n")
        } else if (command === "DATA") {
          inData = true
          socket.write("354 go\r\n")
        } else if (command === "QUIT") {
          socket.end("221 bye\r\n")
        } else {
          socket.write("250 ok\r\n")
        }
      }
    })
  })

  return {
    messages,
    state,
    start: (port = 0) =>
      new Promise<number>((resolve) =>
        server.listen(port, "127.0.0.1", () =>
          resolve((server.address() as { port: number }).port)
        )
      ),
    stop: () =>
      new Promise<void>((resolve) => {
        sockets.forEach((socket) => socket.destroy())
        server.close(() => resolve())
      }),
  }
}
