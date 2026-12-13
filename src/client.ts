import * as net from "node:net";
import * as fs from "node:fs/promises";
import * as path from "node:path";

import { HOST, PORT, HEADER_PREFIX, HEADER_DELIMITER } from "./config";

// Prints the upload progress on one line (or line by line when output is not a terminal)
const printProgress = (percent: number): void => {
  if (!process.stdout.isTTY) {
    console.log(`Uploading... ${percent}%`);
    return;
  }

  process.stdout.clearLine(0);
  process.stdout.cursorTo(0);
  process.stdout.write(`Uploading... ${percent}%`);

  if (percent === 100) process.stdout.write("\n");
};

const upload = async (filePath: string): Promise<void> => {
  const fileName = path.basename(filePath);

  const fileHandle = await fs.open(filePath, "r");
  const { size: fileSize } = await fileHandle.stat();

  const fileReadStream = fileHandle.createReadStream();

  let bytesSent = 0;
  let lastPercent = -1;

  const reportProgress = (): void => {
    const percent =
      fileSize === 0 ? 100 : Math.floor((bytesSent / fileSize) * 100);

    if (percent !== lastPercent) {
      lastPercent = percent;
      printProgress(percent);
    }
  };

  const socket = net.createConnection({ host: HOST, port: PORT }, () => {
    // 1. Header with the file name
    socket.write(`${HEADER_PREFIX}${fileName}${HEADER_DELIMITER}`);
    reportProgress();

    // 2. File content, chunk by chunk
    fileReadStream.on("data", (chunk: Buffer) => {
      // The socket buffer is full: stop reading until it drains
      if (!socket.write(chunk)) {
        fileReadStream.pause();
      }

      bytesSent += chunk.length;
      reportProgress();
    });

    // 3. No more data: close our side of the connection
    fileReadStream.on("end", () => {
      socket.end();
    });
  });

  socket.on("drain", () => fileReadStream.resume());

  socket.on("close", () => {
    console.log("Connection closed");
  });
};

const filePath = process.argv[2];

if (!filePath) {
  console.error("Usage: npm run dev:client -- <path-to-file>");
  process.exitCode = 1;
} else {
  upload(filePath).catch((error: unknown) => {
    console.error("Upload failed:", error);
    process.exitCode = 1;
  });
}
