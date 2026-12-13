// Shared settings for the server and the client.

export const HOST = "127.0.0.1";
export const PORT = 5050;

// Directory where the server saves uploaded files
export const STORAGE_DIR = "storage";

// Simple text protocol: "fileName: <name>-------<file bytes...>"
export const HEADER_PREFIX = "fileName: ";
export const HEADER_DELIMITER = "-------";

// The header must arrive within this many bytes, otherwise the connection is dropped
export const MAX_HEADER_SIZE = 4096;

// Response the server sends after the file is fully written to disk
export const SUCCESS_RESPONSE = "OK\n";
