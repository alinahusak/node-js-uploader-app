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
  MAX_HEADER_SIZE,
  SUCCESS_RESPONSE,
} from "./config";

// Characters that are not allowed in file names (path separators, Windows-reserved, control chars)
const FORBIDDEN_NAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/;

const isSafeFileName = (name: string): boolean =>
  name.length > 0 &&
  name !== "." &&
  name !== ".." &&
  !FORBIDDEN_NAME_CHARS.test(name);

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

  const rejectClient = (reason: string): void => {
    console.error(`Rejected: ${reason}`);
    socket.destroy();
  };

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

    if (delimiterIndex === -1) {
      // Do not buffer forever if the client never sends the delimiter
      if (headerBuffer.length > MAX_HEADER_SIZE) {
        rejectClient("header is too large");
      }
      return;
    }

    if (delimiterIndex > MAX_HEADER_SIZE) {
      rejectClient("header is too large");
      return;
    }

    const prefix = headerBuffer.subarray(0, HEADER_PREFIX.length);
    if (!prefix.equals(Buffer.from(HEADER_PREFIX))) {
      rejectClient("invalid header format");
      return;
    }

    const fileName = headerBuffer
      .subarray(HEADER_PREFIX.length, delimiterIndex)
      .toString("utf-8");

    if (!isSafeFileName(fileName)) {
      rejectClient(`invalid file name "${fileName}"`);
      return;
    }

    console.log(`Receiving file: ${fileName}`);

    const stream = createWriteStream(path.join(STORAGE_DIR, fileName));
    fileWriteStream = stream;

    // The disk caught up: continue reading from the network
    stream.on("drain", () => socket.resume());

    stream.on("error", (error) => {
      console.error("File write error:", error.message);
      socket.destroy();
    });

    // The file is fully on disk: confirm and close the connection
    stream.on("finish", () => {
      console.log(`File ${fileName} saved to ${STORAGE_DIR}/`);
      socket.end(SUCCESS_RESPONSE);
    });

    // Everything after the delimiter is already file content
    writeChunk(headerBuffer.subarray(delimiterIndex + HEADER_DELIMITER.length));
    headerBuffer = Buffer.alloc(0);
  });

  socket.on("end", () => {
    // The client closed the connection without sending a valid header
    if (!fileWriteStream) {
      socket.destroy();
      return;
    }

    // Flush the rest; "finish" will send the confirmation
    fileWriteStream.end();
  });

  socket.on("error", (error) => {
    console.error("Socket error:", error.message);
  });

  socket.on("close", () => {
    // Connection dropped mid-upload: release the file handle
    if (fileWriteStream && !fileWriteStream.writableFinished) {
      fileWriteStream.destroy();
      console.error("Upload was interrupted");
    }

    console.log("Client disconnected");
  });
});

server.on("error", (error) => {
  console.error("Server error:", error.message);
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log("Uploader server is listening on", server.address());
});
