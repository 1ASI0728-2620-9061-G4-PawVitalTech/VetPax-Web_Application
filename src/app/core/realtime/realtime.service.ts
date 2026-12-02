import { Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';
import { AuthService } from '../../auth/auth.service';
import { environment } from '../../../environments/environment';

export interface RealtimeEvent {
  eventId: string;
  eventType: 'appointment.updated' | 'clinical.attention.created' | string;
  occurredAtUtc: string;
}

@Injectable({ providedIn: 'root' })
export class RealtimeService {
  private readonly auth = inject(AuthService);
  private readonly messages = new Subject<RealtimeEvent>();
  private socket?: WebSocket;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private reconnectAttempt = 0;
  private shouldReconnect = false;

  readonly events$ = this.messages.asObservable();

  connect(): void {
    this.shouldReconnect = true;
    if (this.socket?.readyState === WebSocket.OPEN ||
        this.socket?.readyState === WebSocket.CONNECTING) return;

    const token = this.auth.accessToken;
    if (!token) return;

    const separator = environment.realtimeUrl.includes('?') ? '&' : '?';
    this.socket = new WebSocket(
      `${environment.realtimeUrl}${separator}access_token=${encodeURIComponent(token)}`,
    );

    this.socket.onopen = () => {
      this.reconnectAttempt = 0;
    };
    this.socket.onmessage = event => this.handleMessage(event.data);
    this.socket.onerror = () => this.socket?.close();
    this.socket.onclose = () => {
      this.socket = undefined;
      if (this.shouldReconnect) this.scheduleReconnect();
    };
  }

  disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = undefined;
    this.socket?.close(1000, 'Session ended.');
    this.socket = undefined;
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== 'string') return;
    try {
      const event = JSON.parse(raw) as Partial<RealtimeEvent>;
      if (typeof event.eventId === 'string' &&
          typeof event.eventType === 'string' &&
          typeof event.occurredAtUtc === 'string') {
        this.messages.next(event as RealtimeEvent);
      }
    } catch {
      // Ignore malformed messages and keep the connection alive.
    }
  }

  private scheduleReconnect(): void {
    const delays = [1000, 2000, 5000, 10000, 30000];
    const delay = delays[Math.min(this.reconnectAttempt, delays.length - 1)];
    this.reconnectAttempt++;
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }
}
