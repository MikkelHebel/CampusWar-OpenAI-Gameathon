// A batch keeps its identity across reconnects until the server acknowledges it.
export class MatchSocket {
  constructor(path, edition, onFrame, onStatus) {
    const url = new URL(path, location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.url = url;
    this.edition = edition;
    this.onFrame = onFrame;
    this.onStatus = onStatus;
    this.session = crypto.randomUUID();
    this.seq = 0;
    this.queue = [];
    this.retryDelay = 250;
    this.connect();
  }

  connect() {
    if (this.stopped) return;
    this.ready = false;
    this.sent = false;
    this.revision = -1;
    const socket = this.socket = new WebSocket(this.url);
    this.lastFrame = Date.now();
    let lastSync = this.lastFrame;
    this.heartbeat = setInterval(() => {
      if (Date.now() - this.lastFrame > 15000) {
        socket.close();
      } else if (socket.readyState === WebSocket.OPEN &&
                 Date.now() - lastSync >= (this.expanding ? 400 : 2000)) {
        lastSync = Date.now();
        socket.send(JSON.stringify({type: 'sync'}));
      }
    }, 400);
    socket.onmessage = ({data}) => {
      if (this.socket !== socket || this.stopped) return;
      this.lastFrame = Date.now();
      let frame;
      try { frame = JSON.parse(data); } catch { socket.close(); return; }
      this.receive(frame);
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      clearInterval(this.heartbeat);
      this.ready = false;
      if (this.stopped) return;
      this.onStatus('Reconnecting');
      this.retryTimer = setTimeout(() => this.connect(), this.retryDelay);
      this.retryDelay = Math.min(this.retryDelay * 2, 4000);
    };
  }

  submit(action) {
    if (!this.ready || this.stopped || this.queue.length >= 200) return false;
    this.queue.push(action);
    this.flush();
    return true;
  }

  flush() {
    if (!this.ready || this.stopped || this.sent || this.socket.readyState !== WebSocket.OPEN) return;
    if (!this.pending && this.queue.length) {
      this.pending = {
        session: this.session, seq: ++this.seq, edition: this.edition,
        actions: this.queue.splice(0, 100)
      };
    }
    if (!this.pending) return;
    this.sent = true;
    this.socket.send(JSON.stringify(this.pending));
  }

  receive(frame) {
    const ack = frame.ack ?? (frame.type === 'error' ? frame : null);
    const acknowledged = !!this.pending && ack?.session === this.session && ack.seq === this.pending.seq;
    if (frame.type === 'error' && (!acknowledged || frame.status >= 500)) {
      this.onStatus(frame.error || 'Reconnecting');
      this.socket.close();
      return;
    }
    const settled = acknowledged ? this.pending.actions : [];
    if (acknowledged) { this.pending = null; this.sent = false; }
    if (frame.type === 'error') {
      this.onFrame(null, settled, frame.error);
      this.flush();
      return;
    }
    if (this.edition && (frame.type === 'snapshot' || frame.edition !== undefined) && frame.edition !== this.edition) {
      this.stop();
      this.onStatus('Map updated. Reload to enter.');
      return;
    }
    if (!['snapshot', 'delta'].includes(frame.type) || !Number.isSafeInteger(frame.revision)) {
      this.socket.close();
      return;
    }
    if (frame.revision < this.revision) {
      if (settled.length) this.onFrame(null, settled);
    } else if (frame.type === 'delta' && (!this.ready || frame.baseRevision !== this.revision)) {
      if (settled.length) this.onFrame(null, settled);
      // Reopening requests a fresh snapshot without discarding the in-flight batch.
      this.socket.close();
      return;
    } else {
      this.revision = frame.revision;
      this.expanding = frame.expanding ?? this.expanding;
      this.ready = true;
      this.retryDelay = 250;
      if (frame.closed || frame.me === null) {
        if (this.pending) settled.push(...this.pending.actions);
        settled.push(...this.queue);
        this.pending = null;
        this.sent = false;
        this.queue.length = 0;
      }
      this.onFrame(frame, settled, frame.error);
      if (frame.closed) { this.stop(); return; }
    }
    this.flush();
  }

  stop() {
    this.stopped = true;
    this.ready = false;
    clearTimeout(this.retryTimer);
    clearInterval(this.heartbeat);
    this.socket.close();
  }
}
