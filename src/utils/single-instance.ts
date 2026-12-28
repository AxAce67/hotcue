import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Two bots with one token would answer every command twice. Returns a function that gives the lock back. */
export function acquireSingleInstance(name: string, runtimeDir = path.resolve(".runtime")): () => void {
  mkdirSync(runtimeDir, { recursive: true });
  const lockPath = path.join(runtimeDir, `${name}.lock`);

  try {
    writeFileSync(lockPath, String(process.pid), { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }

    const lockedPid = Number.parseInt(readFileSync(lockPath, "utf8"), 10);
    // A restarted container gets the same pid again, so our own pid means a stale lock.
    if (lockedPid !== process.pid && isProcessRunning(lockedPid)) {
      throw new Error(`${name} is already running (pid: ${lockedPid})`);
    }
    writeFileSync(lockPath, String(process.pid));
  }

  return () => rmSync(lockPath, { force: true });
}

function isProcessRunning(pid: number): boolean {
  if (!Number.isInteger(pid)) {
    return false;
  }

  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}
