/**
 * Tiny in-process realtime hub built on Server-Sent Events.
 * It only ever carries presence, reveal status and nudges — never sale data.
 */
export class RealtimeHub {
  constructor() {
    /** @type {Map<string, Map<string, Set<import('express').Response>>>} */
    this.duos = new Map();
    this.heartbeat = setInterval(() => {
      for (const users of this.duos.values()) {
        for (const streams of users.values()) {
          for (const res of streams) {
            try {
              res.write(": ping\n\n");
            } catch {
              /* stream will be cleaned up on close */
            }
          }
        }
      }
    }, 25_000);
    this.heartbeat.unref?.();
  }

  add(duoId, userId, res) {
    if (!this.duos.has(duoId)) this.duos.set(duoId, new Map());
    const users = this.duos.get(duoId);
    if (!users.has(userId)) users.set(userId, new Set());
    users.get(userId).add(res);
  }

  remove(duoId, userId, res) {
    const users = this.duos.get(duoId);
    if (!users) return;
    const streams = users.get(userId);
    if (!streams) return;
    streams.delete(res);
    if (streams.size === 0) users.delete(userId);
    if (users.size === 0) this.duos.delete(duoId);
  }

  onlineUserIds(duoId) {
    const users = this.duos.get(duoId);
    return new Set(users ? users.keys() : []);
  }

  isOnline(duoId, userId) {
    return Boolean(this.duos.get(duoId)?.get(userId)?.size);
  }

  sendToUser(duoId, userId, event, data) {
    const streams = this.duos.get(duoId)?.get(userId);
    if (!streams) return 0;
    let sent = 0;
    for (const res of streams) {
      try {
        writeEvent(res, event, data);
        sent += 1;
      } catch {
        /* ignore broken pipe */
      }
    }
    return sent;
  }

  broadcast(duoId, event, data, exceptUserId = null) {
    const users = this.duos.get(duoId);
    if (!users) return;
    for (const [userId, streams] of users) {
      if (userId === exceptUserId) continue;
      for (const res of streams) {
        try {
          writeEvent(res, event, data);
        } catch {
          /* ignore broken pipe */
        }
      }
    }
  }

  close() {
    clearInterval(this.heartbeat);
    for (const users of this.duos.values()) {
      for (const streams of users.values()) {
        for (const res of streams) {
          try {
            res.end();
          } catch {
            /* noop */
          }
        }
      }
    }
    this.duos.clear();
  }
}

export function writeEvent(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}
