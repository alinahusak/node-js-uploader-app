import * as net from "node:net";
import * as path from "node:path";
import { createWriteStream } from "node:fs";
import type { WriteStream } from "node:fs";

import {
  HOST,
  PORT,
  STORAGE_DIR,
  HEADER_PREFIX,
  HEADER_DELIMITER,
} from "./config";

const server = net.createServer({
  // Keep the socket writable after the client ends its side,
  // so the server can still answer when the file is saved
  allowHalfOpen: true,
});

server.on("connection", (socket) => {
  console.log("Client connected:", socket.remoteAddress, socket.remotePort);

  let fileWriteStream: WriteStream | undefined;

  // Bytes collected until the whole header has arrived
  let headerBuffer = Buffer.alloc(0);

  // Writes a chunk of file content and pauses the socket on backpressure
  const writeChunk = (chunk: Buffer): void => {
    if (fileWriteStream && !fileWriteStream.write(chunk)) {
      socket.pause();
    }
  };

  socket.on("data", (chunk: Buffer) => {
    if (fileWriteStream) {
      writeChunk(chunk);
      return;
    }

    // The header may be split across several chunks
    headerBuffer = Buffer.concat([headerBuffer, chunk]);

    const delimiterIndex = headerBuffer.indexOf(HEADER_DELIMITER);
    if (delimiterIndex === -1) return;

    const fileName = headerBuffer
      .subarray(HEADER_PREFIX.length, delimiterIndex)
      .toString("utf-8");

    console.log(`Receiving file: ${fileName}`);

    fileWriteStream = createWriteStream(path.join(STORAGE_DIR, fileName));

    // The disk caught up: continue reading from the network
    fileWriteStream.on("drain", () => socket.resume());

    fileWriteStream.on("finish", () => {
      console.log(`File ${fileName} saved to ${STORAGE_DIR}/`);
    });

    // Everything after the delimiter is already file content
    writeChunk(headerBuffer.subarray(delimiterIndex + HEADER_DELIMITER.length));
    headerBuffer = Buffer.alloc(0);
  });

  socket.on("end", () => {
    fileWriteStream?.end();
    socket.end();
    console.log("Client disconnected");
  });
});

server.listen(PORT, HOST, () => {
  console.log("Uploader server is listening on", server.address());
});
