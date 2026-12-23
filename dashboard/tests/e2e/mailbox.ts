import { createServer } from 'node:net'

/** A mail server that keeps what it gets. `port` is the SMTP_PORT in playwright.config.ts. */
export function openMailbox(port = 3125) {
  const mails: string[] = []
  const server = createServer((socket) => {
    let mail: string | null = null
    let rest = ''
    socket.write('220 test\r\n')
    socket.on('error', () => {})
    socket.on('data', (chunk) => {
      const lines = (rest + chunk).split('\r\n')
      rest = lines.pop()!
      for (const line of lines) {
        if (mail === null) {
          if (/^DATA/i.test(line)) mail = ''
          socket.write(/^DATA/i.test(line) ? '354 go on\r\n' : '250 ok\r\n')
          if (/^QUIT/i.test(line)) socket.end()
        } else if (line === '.') {
          // Quoted-printable: long lines are cut with "=", and "=3D" is an equals sign.
          mails.push(mail.replace(/=\n/g, '').replace(/=3D/g, '='))
          mail = null
          socket.write('250 ok\r\n')
        } else mail += `${line}\n`
      }
    })
  })
  server.listen(port, '127.0.0.1')
  return { mails, close: () => server.close() }
}
