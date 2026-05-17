import { Component, OnInit, OnDestroy, ViewChild, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MapComponent } from '../../shared/map/map';
import { VehicleLocationDTO } from '../../shared/models/vehicle.model';
import { VehicleService } from '../../shared/services/vehicle.service';
import { Subscription } from 'rxjs';
import { AlarmService } from '../../shared/alarm/alarm.service';
import { LocationWebSocketService } from '../../shared/services/location-websocket.service';

@Component({
  selector: 'app-admin-home',
  standalone: true,
  imports: [CommonModule, MapComponent],
  templateUrl: './admin-home.component.html',
  styleUrl: './admin-home.component.css',
  encapsulation: ViewEncapsulation.None
})
export class AdminHomeComponent implements OnInit, OnDestroy {
  @ViewChild(MapComponent) mapComponent!: MapComponent;

  vehicles: VehicleLocationDTO[] = [];
  private fleetSub?: Subscription;

  constructor(
    private vehicleService: VehicleService,
    private locationWs: LocationWebSocketService,
    private alarmService: AlarmService
  ) {}

  ngOnInit(): void {
    this.vehicleService.getActiveVehicles().subscribe({
      next: (locations) => {
        this.vehicles = locations;
        this.checkPanicStatus(locations);
        this.subscribeToFleetUpdates();
      },
      error: (err) => console.error('Error fetching vehicle locations:', err),
    });
  }

  private subscribeToFleetUpdates(): void {
    this.locationWs
      .connect()
      .then(() => {
        this.fleetSub = this.locationWs.subscribeToFleet().subscribe({
          next: (update) => {
            this.vehicles = this.mergeVehicleUpdate(update);
            this.checkPanicStatus(this.vehicles);
          },
          error: (err) => console.error('Fleet location subscription error:', err),
        });
      })
      .catch((err) => console.error('Location WebSocket connect failed:', err));
  }

  private mergeVehicleUpdate(update: VehicleLocationDTO): VehicleLocationDTO[] {
    const idx = this.vehicles.findIndex((v) => v.vehicleId === update.vehicleId);
    if (idx >= 0) {
      const merged = [...this.vehicles];
      merged[idx] = { ...merged[idx], ...update };
      return merged;
    }
    return [...this.vehicles, update];
  }

  private checkPanicStatus(locations: VehicleLocationDTO[]): void {
    const isAnyPanicActive = locations.some(v => v.panicActivated);

      if (isAnyPanicActive) {
        this.alarmService.start();
      } else {
        this.alarmService.stop();
      }
    }

  ngOnDestroy(): void {
    this.fleetSub?.unsubscribe();
    this.locationWs.unsubscribeFleet();
    this.locationWs.disconnect();
  }

  handleMapClick(event: {address: string, lat: number, lng: number}): void {
    console.log('Admin clicked map at:', event.address);
  }
}
