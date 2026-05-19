import { GeoPoint, VehicleLocationDTO } from '../models/vehicle.model';

export interface DriverLocationUpdateMessage {
  currentLocation: GeoPoint;
}

export interface RideLocationUpdate {
  rideId: number;
  currentLocation: GeoPoint;
  updatedAt: string;
}

export type { VehicleLocationDTO };
