// Persistence in two plain files under data/:
//   state.json      settings, today's total and everyone currently here
//   sessions.jsonl  one finished session per line, oldest first
// Finished sessions are appended as they end. When the file grows to twice the
// limit it is rewritten with only the newest ones, so it cannot grow forever.

import fs from 'node:fs';
import path from 'node:path';

export class Store {
  constructor(dir, maxSessions) {
    this.stateFile = path.join(dir, 'state.json');
    this.logFile = path.join(dir, 'sessions.jsonl');
    this.maxSessions = maxSessions;
    this.lines = 0;
    fs.mkdirSync(dir, { recursive: true });
  }

  loadState() {
    if (!fs.existsSync(this.stateFile)) return null;
    try {
      return JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
    } catch (error) {
      // Keep the unreadable file for inspection and start fresh.
      fs.renameSync(this.stateFile, `${this.stateFile}.unreadable`);
      console.warn(`Could not read state.json (${error.message}). Starting fresh; the old file is state.json.unreadable.`);
      return null;
    }
  }

  loadLog() {
    if (!fs.existsSync(this.logFile)) return [];
    const text = fs.readFileSync(this.logFile, 'utf8');
    // Close off a line cut short by a crash, so the next append starts clean.
    if (text && !text.endsWith('\n')) fs.appendFileSync(this.logFile, '\n');
    const lines = text.split('\n').filter(Boolean);
    this.lines = lines.length;
    const sessions = [];
    for (const line of lines.slice(-this.maxSessions)) {
      try {
        sessions.push(JSON.parse(line));
      } catch {
        // A line cut short by a crash. Skip it.
      }
    }
    return sessions;
  }

  /** Write to a temporary file and swap it in, so a crash cannot truncate. */
  #replace(file, text) {
    const temporary = `${file}.tmp`;
    fs.writeFileSync(temporary, text);
    fs.renameSync(temporary, file);
  }

  saveState(state) {
    this.#replace(this.stateFile, JSON.stringify(state));
  }

  append(sessions, fullLog) {
    if (sessions.length === 0) return;
    const text = (list) => list.map((session) => `${JSON.stringify(session)}\n`).join('');
    this.lines += sessions.length;
    if (this.lines > this.maxSessions * 2) {
      this.#replace(this.logFile, text(fullLog));
      this.lines = fullLog.length;
    } else {
      fs.appendFileSync(this.logFile, text(sessions));
    }
  }
}
