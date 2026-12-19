// 2台を直接つなぐ(WebRTC)。相手を見つける仲介には PeerJS の公開サーバーを使う
import type { DataConnection, Peer } from 'peerjs';
import { parseMessage, type Message } from '../chef/versus';

const PREFIX = 'codecook-';
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 読み間違えやすい字は使わない
const TIMEOUT_MS = 15000;

type Handlers = {
  onOpen: () => void;
  onMessage: (message: Message) => void;
  onClose: (reason: string) => void;
};

export class Room {
  private peer?: Peer;
  private connection?: DataConnection;
  private closed = false;
  private timer?: number;

  constructor(private readonly handlers: Handlers) {}

  /** 部屋を作り、合言葉を返す */
  async host(): Promise<string> {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => LETTERS[n % LETTERS.length]).join('');
    const peer = await this.open(PREFIX + code);
    peer.on('connection', (connection) => {
      // 相手は1人だけ
      if (this.connection) connection.on('open', () => connection.close());
      else this.bind(connection);
    });
    return code;
  }

  async join(code: string) {
    const peer = await this.open();
    this.timer = window.setTimeout(() => this.fail('つながりませんでした。合言葉とネットワークを確認してください'), TIMEOUT_MS);
    this.bind(peer.connect(PREFIX + code.trim().toUpperCase(), { reliable: true }));
  }

  send(message: Message) {
    if (this.connection?.open) this.connection.send(message);
  }

  close() {
    if (this.closed) return;
    this.send({ t: 'bye' });
    this.closed = true;
    clearTimeout(this.timer);
    const { peer } = this;
    // 別れのあいさつが届いてから切る
    setTimeout(() => peer?.destroy(), 200);
  }

  private async open(id?: string): Promise<Peer> {
    const { Peer } = await import('peerjs');
    const peer = id ? new Peer(id) : new Peer();
    this.peer = peer;
    if (this.closed) peer.destroy();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('仲介サーバーにつながりません')), TIMEOUT_MS);
      peer.on('open', () => {
        clearTimeout(timer);
        resolve(peer);
      });
      peer.on('error', (error) => {
        clearTimeout(timer);
        const reason = error.type === 'peer-unavailable' ? 'その合言葉の部屋がありません' : `通信エラー(${error.type})`;
        reject(new Error(reason));
        // つながった後の仲介サーバーの不調は、対戦に影響しない
        if (!this.connection?.open) this.fail(reason);
      });
    });
  }

  private bind(connection: DataConnection) {
    this.connection = connection;
    connection.on('open', () => {
      clearTimeout(this.timer);
      this.handlers.onOpen();
    });
    connection.on('data', (data) => {
      const message = parseMessage(data);
      if (message?.t === 'bye') this.fail('相手が部屋を出ました');
      else if (message && !this.closed) this.handlers.onMessage(message);
    });
    connection.on('close', () => this.fail('相手との接続が切れました'));
    connection.on('error', () => this.fail('相手との接続が切れました'));
  }

  private fail(reason: string) {
    if (this.closed) return;
    this.close();
    this.handlers.onClose(reason);
  }
}
