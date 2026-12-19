// WebSocket LAN Multiplayer Client for 魔法学院决斗
class LanMultiplayer {
  constructor() {
    this.ws = null;
    this.roomCode = null;
    this.role = null; // 'host' | 'guest'
    this.handlers = {};
  }

  on(type, fn) {
    this.handlers[type] = fn;
  }

  connect() {
    return new Promise((resolve, reject) => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        resolve();
        return;
      }
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error('无法连接到局域网联机服务，请确认使用 http://IP:8765 打开游戏。'));
      ws.onclose = () => {
        if (this.handlers.close) this.handlers.close();
      };
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'room_created') {
            this.roomCode = msg.code;
            this.role = 'host';
          } else if (msg.type === 'match_start') {
            this.roomCode = msg.code;
            this.role = msg.role;
          }
          if (this.handlers[msg.type]) this.handlers[msg.type](msg);
        } catch (_) {}
      };
    });
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(obj));
    }
  }

  async createRoom(faction) {
    await this.connect();
    this.send({ type: 'create_room', faction });
  }

  async joinRoom(code) {
    await this.connect();
    this.send({ type: 'join_room', code });
  }

  sendAction(action, payload = {}) {
    this.send({ type: 'action', action, payload });
  }

  sendRematch() {
    this.send({ type: 'rematch' });
  }

  disconnect() {
    this.roomCode = null;
    this.role = null;
    if (this.ws) {
      try { this.ws.close(); } catch (_) {}
      this.ws = null;
    }
  }
}

window.LanMultiplayer = LanMultiplayer;
