import * as net from "node:net";
import * as fs from "node:fs/promises";
import * as path from "node:path";

import {
  HOST,
  PORT,
  HEADER_PREFIX,
  HEADER_DELIMITER,
  SUCCESS_RESPONSE,
} from "./config";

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

  // The server would cut the name at the delimiter, so refuse such names early
  if (fileName.includes(HEADER_DELIMITER)) {
    throw new Error(`File name must not contain "${HEADER_DELIMITER}".`);
  }

  const fileHandle = await fs.open(filePath, "r");

  let fileSize: number;
  try {
    const stats = await fileHandle.stat();

    if (!stats.isFile()) {
      throw new Error(`"${filePath}" is not a file.`);
    }

    fileSize = stats.size;
  } catch (error) {
    await fileHandle.close();
    throw error;
  }

  const fileReadStream = fileHandle.createReadStream();

  let bytesSent = 0;
  let lastPercent = -1;
  let serverResponse = "";
  let failed = false;

  const fail = (message: string): void => {
    failed = true;
    process.exitCode = 1;
    console.error(message);
  };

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

    // 3. No more data: close our side and wait for the server's answer
    fileReadStream.on("end", () => {
      socket.end();
    });
  });

  socket.setEncoding("utf-8");

  socket.on("drain", () => fileReadStream.resume());

  socket.on("data", (data: string) => {
    serverResponse += data;
  });

  fileReadStream.on("error", (error) => {
    fail(`File read error: ${error.message}`);
    socket.destroy();
  });

  socket.on("error", (error) => {
    fail(`Connection error: ${error.message}`);
  });

  socket.on("close", () => {
    fileReadStream.destroy();

    if (failed) return;

    if (serverResponse === SUCCESS_RESPONSE) {
      console.log(`Done! "${fileName}" was uploaded to the server.`);
    } else {
      fail("The server did not confirm the upload.");
    }
  });
};

const filePath = process.argv[2];

if (!filePath) {
  console.error("Usage: npm run dev:client -- <path-to-file>");
  process.exitCode = 1;
} else {
  upload(filePath).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Upload failed:", message);
    process.exitCode = 1;
  });
}
