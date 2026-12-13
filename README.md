# node-js-uploader-app

A small command-line tool that sends a file from a client to a server over a raw TCP connection.
It is written in TypeScript on top of Node.js core modules only, with no frameworks and no HTTP.

The goal of the project is to practise the low-level parts of Node.js:

| Module / concept | Where it is used |
| --- | --- |
| `node:net` | TCP server (`server.ts`) and TCP client (`client.ts`) |
| `node:fs` / `node:fs/promises` | Opening the source file, writing the received file |
| Readable / Writable streams | The file is moved in chunks and never loaded into memory whole |
| `Buffer` | Collecting and parsing the header from raw bytes |
| Backpressure | `write()` → `pause()` → `drain` → `resume()` on both sides |

## Project structure

```
src/
  config.ts   shared settings: host, port, protocol constants
  server.ts   receives files and saves them to storage/
  client.ts   reads a file from disk and uploads it
storage/      uploaded files end up here (ignored by git)
testing.txt   sample file for a quick try
```

## Requirements

- Node.js 20 or newer
- npm

## Quick start

```bash
npm install
```

Terminal 1, start the server:

```bash
npm run dev:server
```

Terminal 2, upload a file:

```bash
npm run dev:client -- testing.txt
```

Example client output:

```
Uploading... 100%
Done! "testing.txt" was uploaded to the server.
```

The file is now in `storage/testing.txt`. Any relative or absolute path works:

```bash
npm run dev:client -- "C:/Users/me/Pictures/photo.jpg"
```

## Protocol

Every connection carries exactly one file:

```
fileName: <name>-------<raw file bytes...>
└─ prefix ┘└ name ┘└ delimiter ┘
```

1. The client connects and sends the header, then streams the file content.
2. When the file has been read to the end, the client half-closes the socket.
3. The server writes everything after the delimiter into `storage/<name>`.
4. When the write stream has flushed all data to disk, the server replies `OK\n` and closes the connection.
5. The client reports success only if it received exactly `OK\n`.

Settings such as host, port and delimiter live in [`src/config.ts`](src/config.ts).

## Safety checks

The server drops the connection when:

- the header is larger than 4 KB or has no delimiter;
- the header does not start with `fileName: `;
- the file name is empty, `.` or `..`, or contains `/ \ : * ? " < > |` or control characters, which prevents writing outside `storage/`.

The client refuses to upload when the path is not a regular file or the file name contains the delimiter `-------`.

If the connection breaks in the middle of an upload, the server closes the partially written file and the client exits with code `1`.

Note: uploading a file with an existing name overwrites the old file.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev:server` | Run the server from TypeScript sources (tsx) |
| `npm run dev:client -- <file>` | Upload a file using the TypeScript sources |
| `npm run typecheck` | Type-check without emitting files |
| `npm run build` | Compile to `dist/` |
| `npm run start:server` | Run the compiled server |
| `npm run start:client -- <file>` | Run the compiled client |
