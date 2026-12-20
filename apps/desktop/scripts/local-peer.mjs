import { readFile } from 'node:fs/promises';

// Check the client side of the established loopback connection, not our listener.
export function ownsSocket(table, clientPort, serverPort, uid) {
  const address = port => '0100007F:' + port.toString(16).toUpperCase().padStart(4, '0');
  return table.split('\n').some(line => {
    const fields = line.trim().split(/\s+/);
    return fields[1] === address(clientPort) && fields[2] === address(serverPort) &&
      fields[3] === '01' && fields[7] === String(uid);
  });
}

export async function localPeer(socket) {
  if (process.platform !== 'linux' || socket.remoteAddress !== '127.0.0.1') return false;
  const {remotePort, localPort} = socket;
  if (!remotePort || !localPort) return false;
  return ownsSocket(await readFile('/proc/net/tcp','utf8'), remotePort, localPort, process.getuid());
}
