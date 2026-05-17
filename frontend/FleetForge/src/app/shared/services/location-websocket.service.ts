import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, Observable, Subject } from 'rxjs';
import { Client, IFrame, IMessage, StompSubscription } from '@stomp/stompjs';
import { AuthService } from '../../auth/service/auth.service';
import {
  DriverLocationUpdateMessage,
  RideLocationUpdate,
  VehicleLocationDTO,
} from '../dtos/location.dtos';

@Injectable({
  providedIn: 'root',
})
export class LocationWebSocketService implements OnDestroy {
  private client: Client;
  private isConnected$ = new BehaviorSubject<boolean>(false);

  private rideSubjects = new Map<number, Subject<RideLocationUpdate>>();
  private rideStompSubs = new Map<number, StompSubscription>();

  private fleetSubject$ = new Subject<VehicleLocationDTO>();
  private fleetStompSub?: StompSubscription;

  private connectionResolve?: () => void;
  private connectionTimeout?: number;

  constructor(private authService: AuthService) {
    this.client = new Client({
      brokerURL: 'ws://localhost:8080/ws/websocket',
      reconnectDelay: 5000,
      heartbeatIncoming: 4000,
      heartbeatOutgoing: 4000,
    });

    this.setupClientHandlers();
  }

  private setupClientHandlers(): void {
    this.client.onConnect = (frame: IFrame) => {
      console.log('Location WebSocket connected:', frame);
      this.isConnected$.next(true);
      if (this.connectionResolve) {
        this.connectionResolve();
        this.connectionResolve = undefined;
      }
      if (this.connectionTimeout) {
        clearTimeout(this.connectionTimeout);
      }
    };

    this.client.onDisconnect = (frame: IFrame) => {
      console.log('Location WebSocket disconnected:', frame);
      this.isConnected$.next(false);
    };

    this.client.onStompError = (frame: IFrame) => {
      console.error('Location STOMP error:', frame);
      this.isConnected$.next(false);
    };
  }

  /**
   * Connect with JWT when authenticated; otherwise anonymous (fleet map).
   */
  connect(requireAuth = true): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.client.active && this.isConnected$.value) {
        resolve();
        return;
      }

      if (requireAuth) {
        const token = this.authService.getToken();
        if (!token) {
          reject(new Error('No authentication token available'));
          return;
        }
        this.client.connectHeaders = {
          Authorization: `Bearer ${token}`,
        };
      } else {
        this.client.connectHeaders = {};
      }

      this.connectionResolve = resolve;
      this.connectionTimeout = window.setTimeout(() => {
        this.connectionResolve = undefined;
        reject(new Error('Location WebSocket connection timeout'));
      }, 15000);

      this.client.activate();
    });
  }

  disconnect(): Promise<void> {
    return new Promise((resolve) => {
      if (!this.client.active) {
        resolve();
        return;
      }

      this.rideStompSubs.forEach((sub) => sub.unsubscribe());
      this.rideStompSubs.clear();
      this.rideSubjects.clear();

      if (this.fleetStompSub) {
        this.fleetStompSub.unsubscribe();
        this.fleetStompSub = undefined;
      }

      this.client.deactivate().then(() => {
        console.log('Location WebSocket disconnected');
        resolve();
      });
    });
  }

  sendDriverLocation(update: DriverLocationUpdateMessage): void {
    if (!this.client.active || !this.isConnected$.value) {
      console.warn('Cannot send driver location: STOMP connection is not active');
      return;
    }

    this.client.publish({
      destination: '/app/location/driver-update',
      body: JSON.stringify(update),
    });
  }

  subscribeToRide(rideId: number): Observable<RideLocationUpdate> {
    if (!this.client.active || !this.isConnected$.value) {
      throw new Error('Location WebSocket is not connected. Call connect() first.');
    }

    if (!this.rideSubjects.has(rideId)) {
      const subject = new Subject<RideLocationUpdate>();
      this.rideSubjects.set(rideId, subject);

      const stompSub = this.client.subscribe(
        `/topic/rides/${rideId}/location`,
        (message: IMessage) => {
          const update = JSON.parse(message.body) as RideLocationUpdate;
          subject.next(update);
          message.ack();
        }
      );
      this.rideStompSubs.set(rideId, stompSub);
    }

    return this.rideSubjects.get(rideId)!.asObservable();
  }

  unsubscribeRide(rideId: number): void {
    const stompSub = this.rideStompSubs.get(rideId);
    if (stompSub) {
      stompSub.unsubscribe();
      this.rideStompSubs.delete(rideId);
    }
    const subject = this.rideSubjects.get(rideId);
    if (subject) {
      subject.complete();
      this.rideSubjects.delete(rideId);
    }
  }

  subscribeToFleet(): Observable<VehicleLocationDTO> {
    if (!this.client.active || !this.isConnected$.value) {
      throw new Error('Location WebSocket is not connected. Call connect() first.');
    }

    if (!this.fleetStompSub) {
      this.fleetStompSub = this.client.subscribe(
        '/topic/fleet/vehicles',
        (message: IMessage) => {
          const update = JSON.parse(message.body) as VehicleLocationDTO;
          this.fleetSubject$.next(update);
          message.ack();
        }
      );
    }

    return this.fleetSubject$.asObservable();
  }

  unsubscribeFleet(): void {
    if (this.fleetStompSub) {
      this.fleetStompSub.unsubscribe();
      this.fleetStompSub = undefined;
    }
  }

  isConnected(): Observable<boolean> {
    return this.isConnected$.asObservable();
  }

  isConnectedValue(): boolean {
    return this.isConnected$.value;
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
