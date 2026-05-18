import { Component, AfterViewInit, Input, EventEmitter, Output, OnDestroy } from '@angular/core';
import * as L from 'leaflet';
import 'leaflet-routing-machine';
import { VehicleLocationDTO } from '../models/vehicle.model';
import { NominatimService } from '../services/nominatim';
import { RideTrackingDTO } from '../dtos/ride-tracking.dtos';
import { environment } from '../../../environments/environment';
import { RoutingService } from './service/routing.service';
import { Observable } from 'rxjs';
import { RideService } from '../services/ride.service';
import { GeoPoint } from '../models/geopoint.model';

interface TaxiMarkerMeta {
  iconUrl: string;
  size: number;
  azimuth: number;
}

@Component({
  selector: 'app-map',
  templateUrl: './map.html',
  styleUrls: ['./map.css'],
  standalone: true
})
export class MapComponent implements AfterViewInit, OnDestroy {
  private static readonly YELLOW_TAXI_ICON = '/yellow-taxi-icon.png';
  private static readonly WHITE_TAXI_ICON = '/white-taxi-icon.png';
  private static readonly DEFAULT_TAXI_SIZE = 40;

  private _vehicles: VehicleLocationDTO[] = [];
  private _currentRide: RideTrackingDTO | null = null;
  private _staticRoute: { pickup: [number, number]; dropoff: [number, number]; waypoints?: [number, number][] } | null = null;
  private markers: L.Marker[] = [];

  private routeControl: L.Routing.Control | null = null;
  private locationMarkers: Map<string, L.Marker> = new Map();
  private currentLocationMarker: L.Marker | null = null;
  private trackingInterval: any;

  @Output() mapClick = new EventEmitter<{address:string, lat:number, lng:number}>();
  @Output() routeCalculated = new EventEmitter<{distanceKm: number, estimatedMinutes: number}>();
  @Output() routeCoordinatesAvailable = new EventEmitter<Array<{latitude: number, longitude: number}>>();
  @Output() routeSummary = new EventEmitter<{ distanceKm: number; durationMin: number; cost: number }>();
  @Input() set staticRoute(value: { pickup: [number, number]; dropoff: [number, number]; waypoints?: [number, number][] } | null) {
    this._staticRoute = value;
    this.applyStaticRoute();
  }
  @Input() set vehicles(value: VehicleLocationDTO[]) {
    this._vehicles = value;
    if (this.map) {
      this.displayVehicles();
    }
  }

  @Input() set currentRide(value: RideTrackingDTO | null) {
    this._currentRide = value;
    if (this.map && value) {
      this.displayCurrentRide();
    } else {
    }
  }

  get vehicles(): VehicleLocationDTO[] {
    return this._vehicles;
  }

  clearRoute(): void {
    if (this.routeControl) {
      this.map.removeControl(this.routeControl);
      this.routeControl = null;
    }
  }

  public map!: L.Map;
  private vehicleMarkers: L.Marker[] = [];

  constructor(
    private nominatimService: NominatimService,
    private routingService: RoutingService,
    private rideService: RideService
  ) {}

  private initMap(): void {
    this.map = L.map('map', {
      center: [45.2396, 19.8227],
      zoom: 13,
    });

    this.map.attributionControl.setPrefix(`Leaflet`);

    const tiles = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        maxZoom: 18,
        minZoom: 3,
        attribution:
          '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }
    );
    tiles.addTo(this.map);

    this.map.on('zoom', () => {
      this.updateMarkerSizes();
    });

    this.registerOnClick();

    if (this._currentRide) {
      this.displayCurrentRide();
    }

    if (this._staticRoute) {
      this.applyStaticRoute();
    }
  }

  private getTaxiIconSize(): number {
    if (!this.map) {
      return MapComponent.DEFAULT_TAXI_SIZE;
    }
    const zoom = this.map.getZoom();
    return 30 + (zoom - 10) * 3;
  }

  private buildTaxiIconHtml(iconUrl: string, size: number, azimuth = 0): string {
    return `
      <div class="taxi-marker" style="width: ${size}px; height: ${size}px;">
        <img class="taxi-marker-img" src="${iconUrl}" alt="taxi"
          style="width: ${size}px; height: ${size}px; transform: rotate(${azimuth}deg);" />
      </div>
    `;
  }

  private createTaxiDivIcon(
    iconUrl: string,
    size: number,
    azimuth = 0,
    className = 'car-marker-icon'
  ): L.DivIcon {
    return L.divIcon({
      html: this.buildTaxiIconHtml(iconUrl, size, azimuth),
      className,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
      popupAnchor: [0, -size / 2],
    });
  }

  private setTaxiMarkerMeta(marker: L.Marker, meta: TaxiMarkerMeta): void {
    (marker as L.Marker & { taxiMeta?: TaxiMarkerMeta }).taxiMeta = meta;
  }

  private getTaxiMarkerMeta(marker: L.Marker): TaxiMarkerMeta | undefined {
    return (marker as L.Marker & { taxiMeta?: TaxiMarkerMeta }).taxiMeta;
  }

  private applyTaxiMarkerIcon(
    marker: L.Marker,
    iconUrl: string,
    size: number,
    azimuth: number,
    className = 'car-marker-icon'
  ): void {
    this.setTaxiMarkerMeta(marker, { iconUrl, size, azimuth });
    marker.setIcon(this.createTaxiDivIcon(iconUrl, size, azimuth, className));
  }

  private updateMarkerSizes(): void {
    const iconSize = this.getTaxiIconSize();

    this.vehicleMarkers.forEach(marker => {
      const meta = this.getTaxiMarkerMeta(marker);
      if (meta) {
        this.applyTaxiMarkerIcon(marker, meta.iconUrl, iconSize, meta.azimuth);
      }
    });

    if (this.currentLocationMarker) {
      const meta = this.getTaxiMarkerMeta(this.currentLocationMarker);
      if (meta) {
        this.applyTaxiMarkerIcon(
          this.currentLocationMarker,
          meta.iconUrl,
          iconSize,
          meta.azimuth,
          'current-location-marker'
        );
      }
    }
  }

  ngAfterViewInit(): void {
    const DefaultIcon = L.icon({
      iconUrl: 'https://unpkg.com/leaflet@1.6.0/dist/images/marker-icon.png',
      shadowUrl: 'https://unpkg.com/leaflet@1.6.0/dist/images/marker-shadow.png',
      iconSize: [25, 41],
      iconAnchor: [12, 41],
      popupAnchor: [1, -34],
      shadowSize: [41, 41]
    });

    L.Marker.prototype.options.icon = DefaultIcon;
    this.initMap();

    if (this.vehicles.length > 0) {
      this.displayVehicles();
    }

    this.routingService.routeSummary$.subscribe(summary => {
      this.routeSummary.emit(summary);
    });

    if (this._staticRoute) {
      this.applyStaticRoute();
    }

  }

  ngOnDestroy(): void {
    if (this.trackingInterval) {
      clearInterval(this.trackingInterval);
    }
  }

  registerOnClick(): void {
    this.map.on('click', (e: any) => {
      const coord = e.latlng;
      const lat = coord.lat;
      const lng = coord.lng;
      this.nominatimService.reverseSearch(lat, lng).subscribe((data) => {
        if(data.address.house_number==undefined){
          this.mapClick.emit({address: data.address.road, lat: lat, lng: lng});
        }else{
          this.mapClick.emit({address: data.address.road + ' ' + data.address.house_number, lat: lat, lng: lng});
        }
      });
    });
  }


  private displayCurrentRide(): void {
    if (!this._currentRide || !this.map) {
      return;
    }

    // Remove previous route if exists
    if (this.routeControl) {
      this.map.removeControl(this.routeControl);
      this.routeControl = null;
    }

    this.markers.forEach(marker => this.map.removeLayer(marker));
    this.markers = [];

    const route = this._currentRide.route;
    const vehicleType = this._currentRide.vehicleType as any;

    const remainingWaypoints = route.waypoints
    .filter(wp => !wp.isCompleted)
    .sort((a, b) => a.order - b.order)
    .map(wp => L.latLng(wp.location.latitude, wp.location.longitude));

    const waypoints: L.LatLng[] = [
      L.latLng(this._currentRide.currentLocation.latitude, this._currentRide.currentLocation.longitude),
      ...remainingWaypoints,
      L.latLng(route.endLocation.latitude, route.endLocation.longitude)
    ];

    this.routeControl = L.Routing.control({
      waypoints: waypoints,
      router: L.Routing.mapbox(environment.MAPBOX_API_KEY, {
        profile: 'mapbox/driving'
      }),
      routeWhileDragging: false,
      addWaypoints: false,
      lineOptions: {
        styles: [{ color: '#FF9900', weight: 4, opacity: 0.8 }],
        extendToWaypoints: true,
        missingRouteTolerance: 0
      },
      show: false,
      createMarker: function() { return null; }
    } as any).addTo(this.map);

    this.routeControl.on('routesfound', (e: any) => {
      const routes = e.routes;
      const summary = routes[0].summary;
      const distanceKm = summary.totalDistance / 1000;
      const estimatedMinutes = Math.round(summary.totalTime / 60);

      const coordinates = routes[0].coordinates.map((coord: any) => ({
        latitude: coord.lat,
        longitude: coord.lng
      }));

      this.routeCalculated.emit({ distanceKm, estimatedMinutes });
      this.routeCoordinatesAvailable.emit(coordinates);

      this.routingService.estimateRidePrice(distanceKm, estimatedMinutes, vehicleType);
    });



    this.addRouteMarkers(route.startLocation, route.startAddress, 'start');

    route.waypoints.forEach((wp, index) => {
      this.addRouteMarkers(wp.location, wp.address, 'waypoint', index + 1);
    });

    this.addRouteMarkers(route.endLocation, route.endAddress, 'end');
    this.updateCurrentLocationMarker(this._currentRide.currentLocation);

    const bounds = L.latLngBounds(waypoints);
  }

  private addRouteMarkers(location: {latitude: number, longitude: number}, address: string, type: 'start' | 'waypoint' | 'end', order?: number): void {
    let iconHtml = '';

    if (type === 'start') {
      iconHtml = '<img src="/map-pointer.svg" style="width: 28px; height: 28px; filter: invert(65%) sepia(74%) saturate(1200%) hue-rotate(65deg);" />';
    } else if (type === 'end') {
      iconHtml = '<img src="/map-pointer.svg" style="width: 28px; height: 28px; filter: invert(35%) sepia(74%) saturate(1200%) hue-rotate(340deg);" />';
    } else {
      iconHtml = '<img src="/waypoint-circle.svg" style="width: 28px; height: 28px;" />';
    }

    const icon = L.divIcon({
      html: iconHtml,
      className: 'custom-marker-icon',
      iconSize: [28, 28],
      iconAnchor: [14, 28]
    });

    const marker = L.marker([location.latitude, location.longitude], { icon })
      .addTo(this.map)
      .bindPopup(address);

    this.markers.push(marker);
  }

  private updateCurrentLocationMarker(location: GeoPoint): void {
    const azimuth = location.azimuth ?? 0;
    const size = this.getTaxiIconSize();

    if (this.currentLocationMarker) {
      this.currentLocationMarker.setLatLng([location.latitude, location.longitude]);
      this.applyTaxiMarkerIcon(
        this.currentLocationMarker,
        MapComponent.WHITE_TAXI_ICON,
        size,
        azimuth,
        'current-location-marker'
      );
    } else {
      const carIcon = this.createTaxiDivIcon(
        MapComponent.WHITE_TAXI_ICON,
        size,
        azimuth,
        'current-location-marker'
      );

      this.currentLocationMarker = L.marker([location.latitude, location.longitude], { icon: carIcon })
        .addTo(this.map)
        .bindPopup('Driver');

      this.setTaxiMarkerMeta(this.currentLocationMarker, {
        iconUrl: MapComponent.WHITE_TAXI_ICON,
        size,
        azimuth,
      });
    }
  }

  setMarker(address: string): Observable<void> {
    return new Observable(observer => {
      this.nominatimService.search(address + " Novi Sad").subscribe((data) => {
        console.log('Geocoding data:', data);
        if (data && data.length > 0) {
          const lat = parseFloat(data[0].lat);
          const lon = parseFloat(data[0].lon);
          const newMarker = L.marker([lat, lon]);
          this.locationMarkers.set(address, newMarker);

          (newMarker as any).customAddress = address;
          newMarker.addTo(this.map);
          this.markers.push(newMarker);
          newMarker.bindPopup(address).openPopup();

          observer.next();
          observer.complete();
        } else {
          observer.error('No results found');
        }
      });
    });
  }

  removeMarker(address: string): void {
    this.markers = this.markers.filter(marker => {
      if ((marker as any).customAddress === address) {
        this.map.removeLayer(marker);
        this.locationMarkers.delete(address);
        return false;
      }
      return true;
    });
  }

  showDriverToPickupRoute(
    driverLocation: { latitude: number; longitude: number },
    pickupLocation: { latitude: number; longitude: number }
  ): void {
    if (!this.map || !this.routeControl) return;

    const waypoints: L.LatLng[] = [
      L.latLng(driverLocation.latitude, driverLocation.longitude),
      L.latLng(pickupLocation.latitude, pickupLocation.longitude)
    ];

    this.routeControl.setWaypoints(waypoints);
  }

  updateCurrentLocation(location: GeoPoint): void {
    if (!this._currentRide || !this.map) return;

    this.updateCurrentLocationMarker(location);

    if (!this.routeControl) return;

    // DRIVER COMING TO PICKUP
    if (this._currentRide.status === 'ACCEPTED') {
      const pickup = this._currentRide.route.startLocation;

      this.showDriverToPickupRoute(location, pickup);
      return;
    }

    // RIDE IN PROGRESS
    if (this._currentRide.status === 'IN_PROGRESS') {
      const route = this._currentRide.route;

      const remainingWaypoints = route.waypoints
        .filter(wp => !wp.isCompleted)
        .sort((a, b) => a.order - b.order)
        .map(wp => L.latLng(wp.location.latitude, wp.location.longitude));

      const waypoints: L.LatLng[] = [
        L.latLng(location.latitude, location.longitude),
        ...remainingWaypoints,
        L.latLng(route.endLocation.latitude, route.endLocation.longitude)
      ];

      this.routeControl.setWaypoints(waypoints);
    }
  }


  setMarkerWithCoords(address: string, lat: number, lng: number): void {
    const newMarker = L.marker([lat, lng]);
    (newMarker as any).customAddress = address;
    newMarker.addTo(this.map);
    this.markers.push(newMarker);
    this.locationMarkers.set(address, newMarker);
    newMarker.bindPopup(address).openPopup();
  }

  setLocationMarker(id: string, type: 'pickup' | 'waypoint' | 'dropoff', label: string, lat: number, lon: number): void {
    if (this.locationMarkers.has(id)) {
      const existingMarker = this.locationMarkers.get(id);
      this.map.removeLayer(existingMarker!);
      this.locationMarkers.delete(id);
    }

    let iconHtml = '';
    if (type === 'pickup') {
      iconHtml = '<img src="/map-pointer.svg" style="width: 28px; height: 28px; filter: invert(65%) sepia(74%) saturate(1200%) hue-rotate(65deg);" />';
    } else if (type === 'dropoff') {
      iconHtml = '<img src="/map-pointer.svg" style="width: 28px; height: 28px; filter: invert(35%) sepia(74%) saturate(1200%) hue-rotate(340deg);" />';
    } else {
      iconHtml = '<img src="/waypoint-circle.svg" style="width: 28px; height: 28px;" />';
    }

    const locationIcon = L.divIcon({
      html: iconHtml,
      className: 'location-marker-icon',
      iconSize: [28, 28],
      iconAnchor: [14, 28],
      popupAnchor: [0, -28],
    });

    const marker = L.marker([lat, lon], { icon: locationIcon })
      .addTo(this.map)

    this.locationMarkers.set(id, marker);

    this.map.panTo([lat, lon]);
  }

  removeLocationMarker(id: string): void {
    if (this.locationMarkers.has(id)) {
      const marker = this.locationMarkers.get(id);
      this.map.removeLayer(marker!);
      this.locationMarkers.delete(id);
    }
  }

  updateRoute(
    pickup: [number, number],
    dropoff: [number, number],
    waypoints: [number, number][] = []
  ): void {
    if (this.routeControl) {
      this.map.removeControl(this.routeControl);
      this.routeControl = null;
    }

    const waypointLatLngs = waypoints.map(wp => L.latLng(wp[0], wp[1]));
    const primaryColor = getComputedStyle(document.documentElement).getPropertyValue('--color-primary')?.trim() || '#FF9900';

    this.routeControl = this.routingService.addRoute(
      this.map,
      L.latLng(pickup[0], pickup[1]),
      L.latLng(dropoff[0], dropoff[1]),
      waypointLatLngs,
      {
        color: primaryColor,
        createMarker: (i, wp, n) => this.buildRouteMarker(i, wp, n)
      }
    );
  }

  private buildRouteMarker(index: number, wp: L.Routing.Waypoint, total: number): L.Marker {
    const isStart = index === 0;
    const isEnd = total > 0 && index === total - 1;
    const type: 'pickup' | 'waypoint' | 'dropoff' = isStart ? 'pickup' : (isEnd ? 'dropoff' : 'waypoint');

    let iconHtml = '';
    if (type === 'pickup') {
      iconHtml = '<img src="/map-pointer.svg" style="width: 28px; height: 28px; filter: invert(65%) sepia(74%) saturate(1200%) hue-rotate(65deg);" />';
    } else if (type === 'dropoff') {
      iconHtml = '<img src="/map-pointer.svg" style="width: 28px; height: 28px; filter: invert(35%) sepia(74%) saturate(1200%) hue-rotate(340deg);" />';
    } else {
      iconHtml = '<img src="/waypoint-circle.svg" style="width: 28px; height: 28px;" />';
    }

    const icon = L.divIcon({
      html: iconHtml,
      className: 'route-point-marker',
      iconSize: [28, 28],
      iconAnchor: [14, 28]
    });

    return L.marker(wp.latLng, { icon, title: type.toUpperCase() });
  }

  private applyStaticRoute(): void {
    if (!this._staticRoute || !this.map) {
      return;
    }

    this.updateRoute(
      this._staticRoute.pickup,
      this._staticRoute.dropoff,
      this._staticRoute.waypoints ?? []
    );
  }

  private displayVehicles(): void {
    if (!this.map) return;

    this.vehicleMarkers.forEach(marker => marker.remove());
    this.vehicleMarkers = [];

    this.vehicles.forEach(vehicle => {
      if (vehicle.isActive) {
        const marker = this.createVehicleMarker(vehicle);
        this.vehicleMarkers.push(marker);
      }
    });
  }

  private createVehicleMarker(vehicle: VehicleLocationDTO): L.Marker {
    const { latitude, longitude } = vehicle.currentLocation;
    const isAvailable = vehicle.isAvailable;
    const isPanic = vehicle.panicActivated === true;

    let carIcon: L.DivIcon;
    let iconSize: [number, number] = [40, 40];

    if (isPanic) {
      const html = `<div class="sos-marker-container" style="width: 45px; height: 45px;">SOS</div>`;
      iconSize = [45, 45];
      carIcon = L.divIcon({
        html,
        className: 'sos-icon-wrapper',
        iconSize,
        iconAnchor: [iconSize[0] / 2, iconSize[1] / 2],
        popupAnchor: [0, -20],
      });
    } else {
      const iconUrl = isAvailable
        ? MapComponent.YELLOW_TAXI_ICON
        : MapComponent.WHITE_TAXI_ICON;
      const azimuth = vehicle.currentLocation.azimuth ?? 0;
      const size = this.getTaxiIconSize();
      carIcon = this.createTaxiDivIcon(iconUrl, size, azimuth);
      iconSize = [size, size];
    }

    const marker = L.marker([latitude, longitude], {
      icon: carIcon,
      zIndexOffset: isPanic ? 1000 : 0
    }).addTo(this.map);

    if (!isPanic) {
      const iconUrl = isAvailable
        ? MapComponent.YELLOW_TAXI_ICON
        : MapComponent.WHITE_TAXI_ICON;
      this.setTaxiMarkerMeta(marker, {
        iconUrl,
        size: iconSize[0],
        azimuth: vehicle.currentLocation.azimuth ?? 0,
      });
    }

    if (isPanic && vehicle.rideId) {
      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);

        if(confirm(`Vehicle ${vehicle.model} is in PANIC. Do you want to resolve this event?`)) {
          this.rideService.handlePanic(vehicle.rideId!).subscribe({
            next: () => alert('Panic event handled successfully.'),
            error: (err) => console.error('Failed to handle panic', err)
          });
        }
      });
    } else {
      const availabilityText = isAvailable ? 'Available' : 'Occupied';
      const popupContent = `
        <div style="font-family: var(--font-primary);">
          <strong>${vehicle.model}</strong><br/>
          Type: ${vehicle.vehicleType}<br/>
          Status: <b>${availabilityText}</b>
        </div>
      `;
      marker.bindPopup(popupContent);
    }

    return marker;
  }
}
